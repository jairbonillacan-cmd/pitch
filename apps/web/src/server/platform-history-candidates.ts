import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  COMPETITION_BY_ID,
  LeagueInjuriesFileSchema,
  cleanTeamRouteSlug,
  getLeagueCapability,
  isSafePublicLabel,
  type LeagueSquadsFile,
  type PlatformSport,
  type TeamInjuryEntry,
  type TeamSquadEntry,
} from "@pitchlab/contracts";
import { resolvePersonPhotoUrl } from "@pitchlab/sports-assets";
import type {
  FootballPlayerMatchLog,
  FootballPlayerPropCandidateInput,
  NbaPlayerMatchLog,
  NbaPlayerPropCandidateInput,
  NbaPlayerPropStatKey,
} from "@pitchlab/ui/picks-catalog";
import type { PlatformDataset, PlatformGame } from "@pitchlab/ui/types";
import { BoundedStampCache, safeStatMtimeMs } from "./perf-cache";
import {
  FOOTBALL_STARTER_MIN_MINUTES,
  NBA_STARTER_MIN_MINUTES,
  normalizeSearchToken,
  parseStatNumeric,
  type CachedTeamHistoryEntry,
} from "./pick-lab-bars";
import { LEAGUE_LABELS, resolveSnapshotsRoot, type ProductLeague } from "./snapshots";
import { readSquadsFile as readSharedSquadsFile } from "./props-explorer";

export interface HistoryCandidateBundleContext {
  readonly teamHistoryIndexByLeague: Map<string, Map<string, readonly CachedTeamHistoryEntry[]>>;
  readonly teamLabelByLeagueAndCanon: Map<string, { readonly slug: string; readonly name: string; readonly shortName: string }>;
  readonly value: PlatformDataset;
}

export function clearPlatformHistoryCandidateCaches(): void {
  footballTeamCandidatesMemo.clear();
  nbaTeamCandidatesMemo.clear();
  injuriesFileCache.clear();
  rawSeasonResultsCache.clear();
  rawHistoryJsonlCache.clear();
}

interface RawSeasonResultRow {
  readonly id?: string;
  readonly date: string;
  readonly startTime?: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeScore: number;
  readonly awayScore: number;
}

const RawSeasonResultsFileSchema = z.object({
  matches: z.array(
    z.object({
      id: z.string().optional(),
      date: z.string().min(8),
      startTime: z.string().optional(),
      homeTeam: z.string().min(1),
      awayTeam: z.string().min(1),
      homeScore: z.number().int().nonnegative(),
      awayScore: z.number().int().nonnegative(),
    }),
  ),
});

const HISTORY_FILENAME_OVERRIDES: Readonly<Record<string, string>> = {
  laliga: "la-liga.jsonl",
  "uefa-nations": "international.jsonl",
  "concacaf-nations": "international.jsonl",
  amistosos: "international.jsonl",
  "copa-del-mundo": "international.jsonl",
  eliminatorias: "international.jsonl",
  "copa-america": "international.jsonl",
  eurocopa: "international.jsonl",
  "copa-oro": "international.jsonl",
  "copa-africana": "international.jsonl",
  "copa-asiatica": "international.jsonl",
};

const TEAM_SLUG_CANONICAL_ALIASES: Readonly<Record<string, string>> = {
  "atlas-guadalajara": "atlas",
  "deportivo-guadalajara": "chivas",
  chivas: "chivas",
  guadalajara: "chivas",
  "gallos-blancos": "queretaro",
  juarez: "fc-juarez",
  "uanl-tigres": "tigres-uanl",
  "deportivo-toluca": "toluca",
  bournemouth: "afc-bournemouth",
  athletic: "athletic-club",
  celta: "celta-vigo",
  "espanyol-barcelona": "espanyol",
  "real-racing-santander": "racing-santander",
  atalanta: "atalanta-bc",
  inter: "internazionale-milano",
  lens: "racing-lens",
  strasbourg: "strasbourg-alsace",
  "estac-troyes": "es-troyes",
};

const squadMtimeByFile = new WeakMap<LeagueSquadsFile, number>();
const squadTeamIndexCache = new WeakMap<LeagueSquadsFile, Map<string, TeamSquadEntry>>();
const footballTeamCandidatesMemo = new BoundedStampCache<
  readonly Omit<FootballPlayerPropCandidateInput, "teamSide" | "teamName">[]
>(512);
const nbaTeamCandidatesMemo = new BoundedStampCache<
  readonly Omit<NbaPlayerPropCandidateInput, "teamSide" | "teamName">[]
>(256);
const injuriesFileCache = new Map<string, { readonly mtimeMs: number; readonly entries: readonly TeamInjuryEntry[] }>();
const rawSeasonResultsCache = new Map<string, { readonly mtimeMs: number; readonly rows: readonly RawSeasonResultRow[] }>();
const rawHistoryJsonlCache = new Map<string, { readonly mtimeMs: number; readonly rows: readonly RawSeasonResultRow[] }>();

export function safeStatMtime(filePath: string): number {
  return safeStatMtimeMs(filePath);
}

export function canonicalTeamSlugKey(rawTeamIdOrSlug: string): string {
  const clean = cleanTeamRouteSlug(rawTeamIdOrSlug);
  return TEAM_SLUG_CANONICAL_ALIASES[clean] ?? clean;
}

function humanizeTeamSlug(slug: string): string {
  return slug
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function sanitizeServerPhotoKey(photoKey?: string | null): string | null {
  const trimmed = photoKey?.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return null;
  return resolvePersonPhotoUrl(trimmed) ? trimmed : null;
}

export function loadCachedLeagueSquads(league: string): LeagueSquadsFile | null {
  const root = resolveSnapshotsRoot();
  const data = readSharedSquadsFile(root, league);
  if (data && !squadMtimeByFile.has(data)) {
    const mtimeMs = safeStatMtime(path.join(root, league, "squads.json"));
    if (mtimeMs > 0) {
      squadMtimeByFile.set(data, mtimeMs);
    }
  }
  return data;
}

export function loadCachedLeagueInjuries(league: string): readonly TeamInjuryEntry[] {
  const filePath = path.join(resolveSnapshotsRoot(), league, "injuries.json");
  const mtimeMs = safeStatMtime(filePath);
  if (mtimeMs === 0) return [];
  const cached = injuriesFileCache.get(filePath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.entries;
  try {
    const parsed = LeagueInjuriesFileSchema.safeParse(
      JSON.parse(fs.readFileSync(filePath, "utf8")),
    );
    const entries = parsed.success ? parsed.data.entries : [];
    injuriesFileCache.set(filePath, { mtimeMs, entries });
    return entries;
  } catch (err) {
    void err;
    injuriesFileCache.set(filePath, { mtimeMs, entries: [] });
    return [];
  }
}

function loadCachedSeasonResultsRows(league: string): readonly RawSeasonResultRow[] {
  const filePath = path.join(resolveSnapshotsRoot(), league, "season-results.json");
  const mtimeMs = safeStatMtime(filePath);
  if (mtimeMs === 0) return [];
  const cached = rawSeasonResultsCache.get(filePath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.rows;
  try {
    const parsed = RawSeasonResultsFileSchema.safeParse(
      JSON.parse(fs.readFileSync(filePath, "utf8")),
    );
    const rows = parsed.success ? parsed.data.matches : [];
    rawSeasonResultsCache.set(filePath, { mtimeMs, rows });
    return rows;
  } catch (err) {
    void err;
    rawSeasonResultsCache.set(filePath, { mtimeMs, rows: [] });
    return [];
  }
}

function loadCachedHistoryJsonlRows(league: string): readonly RawSeasonResultRow[] {
  const filename = HISTORY_FILENAME_OVERRIDES[league] ?? `${league}.jsonl`;
  const historyRoot = path.resolve(resolveSnapshotsRoot(), "..", "history");
  const filePath = path.join(historyRoot, filename);
  const mtimeMs = safeStatMtime(filePath);
  if (mtimeMs === 0) return [];
  const cached = rawHistoryJsonlCache.get(filePath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.rows;
  try {
    const raw = fs.readFileSync(filePath, "utf8").trim();
    if (!raw) {
      rawHistoryJsonlCache.set(filePath, { mtimeMs, rows: [] });
      return [];
    }
    const lines = raw.split(/\r?\n/);
    const tail = lines.slice(-600);
    const rows: RawSeasonResultRow[] = [];
    for (const line of tail) {
      if (!line) continue;
      const obj = JSON.parse(line) as {
        id?: unknown;
        date?: unknown;
        homeTeam?: unknown;
        awayTeam?: unknown;
        homeScore?: unknown;
        awayScore?: unknown;
      };
      if (
        typeof obj.date === "string" &&
        typeof obj.homeTeam === "string" &&
        typeof obj.awayTeam === "string" &&
        typeof obj.homeScore === "number" &&
        Number.isFinite(obj.homeScore) &&
        typeof obj.awayScore === "number" &&
        Number.isFinite(obj.awayScore)
      ) {
        rows.push({
          id: typeof obj.id === "string" ? obj.id : undefined,
          date: obj.date,
          homeTeam: obj.homeTeam,
          awayTeam: obj.awayTeam,
          homeScore: obj.homeScore,
          awayScore: obj.awayScore,
        });
      }
    }
    rawHistoryJsonlCache.set(filePath, { mtimeMs, rows });
    return rows;
  } catch (err) {
    void err;
    rawHistoryJsonlCache.set(filePath, { mtimeMs, rows: [] });
    return [];
  }
}

export function buildTeamLabelLookup(
  dataset: PlatformDataset,
): Map<string, { readonly slug: string; readonly name: string; readonly shortName: string }> {
  const map = new Map<string, { readonly slug: string; readonly name: string; readonly shortName: string }>();
  const register = (league: string, slugRaw: string, name: string, shortName: string) => {
    const slug = cleanTeamRouteSlug(slugRaw);
    const canon = canonicalTeamSlugKey(slug);
    const key = `${league}|${canon}`;
    if (!map.has(key)) {
      map.set(key, {
        slug,
        name: isSafePublicLabel(name) ? name.trim() : humanizeTeamSlug(slug),
        shortName: isSafePublicLabel(shortName) ? shortName.trim() : humanizeTeamSlug(slug),
      });
    }
  };
  for (const g of dataset.games) {
    register(g.league, g.home.slug, g.home.name, g.home.shortName);
    register(g.league, g.away.slug, g.away.name, g.away.shortName);
  }
  for (const t of dataset.teams ?? []) {
    register(t.league, t.slug, t.name, t.shortName);
  }
  return map;
}

function getOrBuildLeagueHistoryIndex(
  bundle: HistoryCandidateBundleContext,
  league: string,
): Map<string, readonly CachedTeamHistoryEntry[]> {
  const existing = bundle.teamHistoryIndexByLeague.get(league);
  if (existing) return existing;

  const leagueLabel =
    LEAGUE_LABELS[league as ProductLeague] ??
    COMPETITION_BY_ID[league]?.label ??
    league;
  const dedupByTeam = new Map<string, Map<string, CachedTeamHistoryEntry>>();

  const resolveTeamMeta = (rawTeamId: string) => {
    const slug = cleanTeamRouteSlug(rawTeamId);
    const canon = canonicalTeamSlugKey(slug);
    const known = bundle.teamLabelByLeagueAndCanon.get(`${league}|${canon}`);
    if (known) return known;
    const label = humanizeTeamSlug(slug);
    return { slug, name: label, shortName: label };
  };

  const putEntry = (
    teamCanon: string,
    key: string,
    entry: CachedTeamHistoryEntry,
  ) => {
    let teamMap = dedupByTeam.get(teamCanon);
    if (!teamMap) {
      teamMap = new Map<string, CachedTeamHistoryEntry>();
      dedupByTeam.set(teamCanon, teamMap);
    }
    teamMap.set(key, entry);
  };

  const ingestRow = (row: RawSeasonResultRow) => {
    const homeCanon = canonicalTeamSlugKey(row.homeTeam);
    const awayCanon = canonicalTeamSlugKey(row.awayTeam);
    const dayKey = row.date.slice(0, 10);
    const dateIso = row.startTime ?? `${dayKey}T12:00:00.000Z`;
    const key = `${dayKey}|${homeCanon}|${awayCanon}`;
    const id = `${league}:${dayKey}:${homeCanon}:${awayCanon}`;
    const awayMeta = resolveTeamMeta(row.awayTeam);
    putEntry(homeCanon, key, {
      id,
      dateIso,
      leagueLabel,
      isHome: true,
      opponentSlug: awayMeta.slug,
      opponentName: awayMeta.name,
      opponentShort: awayMeta.shortName,
      goalsFor: row.homeScore,
      goalsAgainst: row.awayScore,
    });
    if (awayCanon !== homeCanon) {
      const homeMeta = resolveTeamMeta(row.homeTeam);
      putEntry(awayCanon, key, {
        id,
        dateIso,
        leagueLabel,
        isHome: false,
        opponentSlug: homeMeta.slug,
        opponentName: homeMeta.name,
        opponentShort: homeMeta.shortName,
        goalsFor: row.awayScore,
        goalsAgainst: row.homeScore,
      });
    }
  };

  for (const row of loadCachedHistoryJsonlRows(league)) {
    ingestRow(row);
  }
  for (const row of loadCachedSeasonResultsRows(league)) {
    ingestRow(row);
  }
  for (const g of bundle.value.games) {
    if (g.league !== league || g.status !== "FT" || !g.score) continue;
    ingestRow({
      id: g.id,
      date: g.dayId || g.kickoffUtc.slice(0, 10),
      startTime: g.kickoffUtc,
      homeTeam: g.home.slug,
      awayTeam: g.away.slug,
      homeScore: g.score.home,
      awayScore: g.score.away,
    });
  }

  const sortedByTeam = new Map<string, readonly CachedTeamHistoryEntry[]>();
  for (const [teamCanon, entries] of dedupByTeam.entries()) {
    sortedByTeam.set(
      teamCanon,
      Array.from(entries.values()).sort((a, b) => b.dateIso.localeCompare(a.dateIso)),
    );
  }
  bundle.teamHistoryIndexByLeague.set(league, sortedByTeam);
  return sortedByTeam;
}

export function loadTeamHistoryForGame(
  bundle: HistoryCandidateBundleContext,
  league: string,
  teamSlug: string,
  maxRecords = 20,
): readonly CachedTeamHistoryEntry[] {
  const targetCanon = canonicalTeamSlugKey(teamSlug);
  const leagueIndex = getOrBuildLeagueHistoryIndex(bundle, league);
  const entries = leagueIndex.get(targetCanon);
  return entries ? entries.slice(0, maxRecords) : [];
}

export function findSquadTeamEntry(
  squads: LeagueSquadsFile | null,
  teamSlug: string,
): TeamSquadEntry | null {
  if (!squads) return null;
  let index = squadTeamIndexCache.get(squads);
  if (!index) {
    index = new Map<string, TeamSquadEntry>();
    for (const t of squads.teams) {
      const kSlug = canonicalTeamSlugKey(t.teamSlug);
      const kId = canonicalTeamSlugKey(t.teamId);
      if (kSlug && !index.has(kSlug)) index.set(kSlug, t);
      if (kId && !index.has(kId)) index.set(kId, t);
    }
    squadTeamIndexCache.set(squads, index);
  }
  const targetCanon = canonicalTeamSlugKey(teamSlug);
  return index.get(targetCanon) ?? null;
}

export const SAFE_ENTITY_ID_RE = /^[A-Za-z0-9._:+-]+$/;

function isSeasonMinutesMetric(metric: { readonly key: string; readonly label: string }): boolean {
  const k = metric.key.trim().toLowerCase();
  const l = metric.label.trim().toUpperCase();
  return (
    k === "min" ||
    k === "minutes" ||
    k === "min_total" ||
    k === "total_minutes" ||
    k === "min_per_game" ||
    k === "mpg" ||
    l === "MIN" ||
    l === "MPG" ||
    l === "MIN/P"
  );
}

function normalizeSeasonMinutesPerGame(
  sport: PlatformSport,
  seasonMinMetric: { readonly key: string; readonly label: string; readonly value: string } | undefined,
  seasonGp: number,
  avgFromLogs: number | null,
): number | null {
  if (!seasonMinMetric) return null;
  const raw = parseStatNumeric(seasonMinMetric.value);
  if (raw === null || raw <= 0) return null;

  const k = seasonMinMetric.key.trim().toLowerCase();
  const l = seasonMinMetric.label.trim().toUpperCase();
  const isExplicitPerGame =
    k.includes("per_game") ||
    k.includes("avg") ||
    k === "mpg" ||
    l.includes("/P") ||
    l.includes("MPG");
  const isExplicitTotal = k.includes("total") || l.includes("TOTAL");

  if (sport === "basketball") {
    if (isExplicitPerGame) {
      return Math.round(raw * 10) / 10;
    }
    if (
      seasonGp > 1 &&
      (isExplicitTotal ||
        !seasonMinMetric.value.includes(".") ||
        (avgFromLogs !== null &&
          avgFromLogs > 0 &&
          raw / avgFromLogs >= Math.max(2, seasonGp * 0.6)))
    ) {
      return Math.round((raw / seasonGp) * 10) / 10;
    }
    return Math.round(raw * 10) / 10;
  }

  if (isExplicitPerGame) {
    return Math.round(raw * 10) / 10;
  }
  if (seasonGp > 1) {
    return Math.round((raw / seasonGp) * 10) / 10;
  }
  return Math.round(raw * 10) / 10;
}

export function extractFootballCandidatesForGame(
  game: PlatformGame,
): readonly FootballPlayerPropCandidateInput[] {
  if (game.sport !== "football") return [];
  const cap = getLeagueCapability(game.league);
  if (cap && !cap.supportedMarketFamilies.includes("player_props_football")) {
    return [];
  }
  const squads = loadCachedLeagueSquads(game.league);
  if (!squads) return [];
  const squadsStamp = String(squadMtimeByFile.get(squads) ?? 0);

  const out: FootballPlayerPropCandidateInput[] = [];
  const sides = [
    { side: "home" as const, slug: game.home.slug, name: game.home.name },
    { side: "away" as const, slug: game.away.slug, name: game.away.name },
  ];

  for (const s of sides) {
    const teamEntry = findSquadTeamEntry(squads, s.slug);
    if (!teamEntry) continue;

    const memoKey = `${game.league}|${canonicalTeamSlugKey(teamEntry.teamSlug)}`;
    const memoHit = footballTeamCandidatesMemo.get(memoKey, squadsStamp);
    if (memoHit) {
      for (const entry of memoHit) {
        out.push({ ...entry, teamSide: s.side, teamName: s.name });
      }
      continue;
    }

    const scoredPlayers: Array<{
      readonly rank: number;
      readonly input: Omit<FootballPlayerPropCandidateInput, "teamSide" | "teamName">;
    }> = [];

    for (const player of teamEntry.players) {
      if (
        player.positionGroup === "GK" ||
        player.availability === "injured" ||
        player.availability === "suspended"
      ) {
        continue;
      }

      const safePhotoKey = sanitizeServerPhotoKey(player.photoKey);
      const recentLogs: FootballPlayerMatchLog[] = [];
      for (const rg of player.recentGames ?? []) {
        const minHit = rg.stats.find((st) => {
          const u = st.label.trim().toUpperCase();
          return u === "MIN" || u === "MINS" || u === "MINUTOS";
        });
        const mins = minHit ? parseStatNumeric(minHit.value) : null;
        if (mins === null) continue;
        const findStat = (patterns: readonly string[]): number | undefined => {
          const hit = rg.stats.find((st) => {
            const norm = normalizeSearchToken(st.label);
            return patterns.some((p) => norm.includes(p));
          });
          if (!hit) return undefined;
          const val = parseStatNumeric(hit.value);
          return val !== null ? val : undefined;
        };
        recentLogs.push({
          minutesPlayed: mins,
          ...(rg.isHome === true || rg.isHome === false ? { isHome: rg.isHome } : {}),
          shots: findStat(["tiros", "remates", "shot"]),
          shotsOnTarget: findStat(["puerta", "sot", "arco"]),
          goals: findStat(["gol", "goal"]),
          assists: findStat(["asist", "assist"]),
          foulsCommitted: findStat(["falta", "foul"]),
          yellowCards: findStat(["amarill", "tarjeta", "yellow"]),
        });
      }

      const qualifiedRecent = recentLogs.filter(
        (l) => l.minutesPlayed >= FOOTBALL_STARTER_MIN_MINUTES,
      );
      if (qualifiedRecent.length >= 3) {
        const avgShots =
          qualifiedRecent.reduce((acc, l) => acc + (l.shots ?? 0), 0) / qualifiedRecent.length;
        scoredPlayers.push({
          rank: avgShots + 3,
          input: {
            playerName: player.name,
            playerSlug: player.slug,
            photoKey: safePhotoKey,
            teamSlug: teamEntry.teamSlug,
            position: player.positionGroup,
            minMinutes: FOOTBALL_STARTER_MIN_MINUTES,
            matchLogs: recentLogs,
          },
        });
        continue;
      }

      const apps = player.stats.appearances;
      if (apps < 4) continue;
      const activity =
        player.stats.shots +
        player.stats.shotsOnTarget +
        player.stats.goals +
        player.stats.assists +
        player.stats.foulsCommitted +
        player.stats.yellowCards;
      if (activity <= 0) continue;

      const minMetric = player.seasonMetrics?.find(isSeasonMinutesMetric);
      const avgMinutes = normalizeSeasonMinutesPerGame("football", minMetric, apps, null);

      if (avgMinutes === null || avgMinutes < FOOTBALL_STARTER_MIN_MINUTES) continue;

      const rank =
        (player.stats.shotsOnTarget * 2 +
          player.stats.shots +
          (player.stats.goals + player.stats.assists) * 3) /
        apps;

      scoredPlayers.push({
        rank,
        input: {
          playerName: player.name,
          playerSlug: player.slug,
          photoKey: safePhotoKey,
          teamSlug: teamEntry.teamSlug,
          position: player.positionGroup,
          minMinutes: FOOTBALL_STARTER_MIN_MINUTES,
          avgMinutes,
          seasonTotals: {
            appearances: apps,
            shots: player.stats.shots,
            shotsOnTarget: player.stats.shotsOnTarget,
            goals: player.stats.goals,
            assists: player.stats.assists,
            foulsCommitted: player.stats.foulsCommitted,
            yellowCards: player.stats.yellowCards,
            redCards: player.stats.redCards,
          },
        },
      });
    }

    const topCandidates = scoredPlayers
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
      .map((entry) => entry.input);
    footballTeamCandidatesMemo.set(memoKey, squadsStamp, topCandidates);
    for (const entry of topCandidates) {
      out.push({ ...entry, teamSide: s.side, teamName: s.name });
    }
  }

  return out;
}

export function extractNbaCandidatesForGame(
  game: PlatformGame,
): readonly NbaPlayerPropCandidateInput[] {
  if (game.sport !== "basketball") return [];
  const cap = getLeagueCapability(game.league);
  if (cap && !cap.supportedMarketFamilies.includes("nba_player_props")) {
    return [];
  }
  const squads = loadCachedLeagueSquads(game.league);
  if (!squads) return [];
  const squadsStamp = String(squadMtimeByFile.get(squads) ?? 0);

  const out: NbaPlayerPropCandidateInput[] = [];
  const sides = [
    { side: "home" as const, slug: game.home.slug, name: game.home.name },
    { side: "away" as const, slug: game.away.slug, name: game.away.name },
  ];

  const metricDefs: ReadonlyArray<{
    readonly code: NbaPlayerPropStatKey;
    readonly keys: readonly string[];
  }> = [
    { code: "PTS", keys: ["pts", "puntos"] },
    { code: "REB", keys: ["reb", "rebotes"] },
    { code: "AST", keys: ["ast", "asistencias"] },
    { code: "3PM", keys: ["3pm", "tpm", "triples"] },
  ];

  for (const s of sides) {
    const teamEntry = findSquadTeamEntry(squads, s.slug);
    if (!teamEntry) continue;

    const memoKey = `${game.league}|${canonicalTeamSlugKey(teamEntry.teamSlug)}`;
    const memoHit = nbaTeamCandidatesMemo.get(memoKey, squadsStamp);
    if (memoHit) {
      for (const entry of memoHit) {
        out.push({ ...entry, teamSide: s.side, teamName: s.name });
      }
      continue;
    }

    const scoredPlayers: Array<{
      readonly rank: number;
      readonly input: Omit<NbaPlayerPropCandidateInput, "teamSide" | "teamName">;
    }> = [];

    for (const player of teamEntry.players) {
      if (player.availability === "injured" || player.availability === "suspended") {
        continue;
      }

      const matchLogs: NbaPlayerMatchLog[] = [];
      for (const rg of player.recentGames ?? []) {
        const minHit = rg.stats.find((st) => {
          const u = st.label.trim().toUpperCase();
          return u === "MIN" || u === "MINS" || u === "MINUTOS";
        });
        const mins = minHit ? parseStatNumeric(minHit.value) : null;
        if (mins === null) continue;
        const findVal = (keys: readonly string[]): number | undefined => {
          const hit = rg.stats.find((st) => keys.includes(st.label.trim().toLowerCase()));
          if (!hit) return undefined;
          const v = parseStatNumeric(hit.value);
          return v !== null ? v : undefined;
        };
        matchLogs.push({
          minutesPlayed: mins,
          ...(rg.isHome === true || rg.isHome === false ? { isHome: rg.isHome } : {}),
          PTS: findVal(["pts", "puntos"]),
          REB: findVal(["reb", "rebotes"]),
          AST: findVal(["ast", "asistencias"]),
          "3PM": findVal(["3pm", "tpm", "triples"]),
        });
      }

      const minMetric = player.seasonMetrics?.find(isSeasonMinutesMetric);
      const gp = Math.max(1, player.stats.appearances);
      const allLogAvg =
        matchLogs.length > 0
          ? matchLogs.reduce((acc, l) => acc + l.minutesPlayed, 0) / matchLogs.length
          : null;
      const seasonAvgMin = normalizeSeasonMinutesPerGame("basketball", minMetric, gp, allLogAvg);

      const qualifiedLogs = matchLogs.filter((l) => l.minutesPlayed >= NBA_STARTER_MIN_MINUTES);
      if (matchLogs.length >= 3 && qualifiedLogs.length < 3) continue;
      const avgMinutes =
        qualifiedLogs.length >= 3
          ? Math.round(
              (qualifiedLogs.reduce((acc, l) => acc + l.minutesPlayed, 0) / qualifiedLogs.length) *
                10,
            ) / 10
          : seasonAvgMin;

      if (avgMinutes === null || avgMinutes < NBA_STARTER_MIN_MINUTES) continue;

      const statProjections: Partial<
        Record<
          NbaPlayerPropStatKey,
          { readonly line: number; readonly mean: number; readonly last10?: readonly number[] }
        >
      > = {};
      let ptsRank = 0;

      for (const def of metricDefs) {
        const hit = player.seasonMetrics?.find(
          (m) =>
            def.keys.includes(m.key.trim().toLowerCase()) ||
            def.keys.includes(m.label.trim().toLowerCase()),
        );
        const mean = hit ? parseStatNumeric(hit.value) : null;
        if (mean === null || mean <= 0.4) continue;
        if (def.code === "PTS") ptsRank = mean;
        const last10 = qualifiedLogs
          .map((l) => l[def.code])
          .filter((v): v is number => typeof v === "number" && Number.isFinite(v));
        const line = Math.max(0.5, Math.round(mean - 0.5) + 0.5);
        statProjections[def.code] = {
          line,
          mean: Math.round(mean * 100) / 100,
          ...(last10.length >= 3 ? { last10 } : {}),
        };
      }

      if (Object.keys(statProjections).length === 0) continue;

      scoredPlayers.push({
        rank: ptsRank || avgMinutes,
        input: {
          playerName: player.name,
          playerSlug: player.slug,
          photoKey: sanitizeServerPhotoKey(player.photoKey),
          teamSlug: teamEntry.teamSlug,
          position: player.positionLabel || player.positionGroup,
          minMinutes: NBA_STARTER_MIN_MINUTES,
          avgMinutes,
          ...(qualifiedLogs.length >= 3 ? { matchLogs: qualifiedLogs } : {}),
          statProjections,
        },
      });
    }

    const topCandidates = scoredPlayers
      .sort((a, b) => b.rank - a.rank)
      .slice(0, 3)
      .map((entry) => entry.input);
    nbaTeamCandidatesMemo.set(memoKey, squadsStamp, topCandidates);
    for (const entry of topCandidates) {
      out.push({ ...entry, teamSide: s.side, teamName: s.name });
    }
  }

  return out;
}

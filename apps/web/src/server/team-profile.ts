import fs from "node:fs";
import path from "node:path";
import {
  asLeagueId,
  canonicalGameHref,
  canonicalPlayerHref,
  canonicalTeamHref,
  findNationalTeamDef,
  isNationalCompetition,
  sportForLeague,
  sportHasDraw,
  sportScoringUnit,
  type LeagueSnapshot,
  type LeagueSquadsFile,
  type TeamSquadEntry,
} from "@pitchlab/contracts";
import { unambiguousNbaSeeds, type NbaPlayerPropSeed } from "@pitchlab/ingest/providers/bzzoiro-nba-rich";
import { resolvePersonPhotoUrl } from "@pitchlab/sports-assets/client";
import type { PlatformGame, PlayerPropItem } from "@pitchlab/ui/types";
import { resolveTeamVenueGeo } from "@pitchlab/ui/team-venues";
import type {
  PlatformSport,
  PlayerProfileData,
  TeamInjuryItem,
  TeamLeagueDirectoryItem,
  TeamMatchHistoryRow,
  TeamModelMetric,
  TeamPlayerPick,
  TeamProfileData,
  TeamRecentAverages,
  TeamSplitRecord,
  TeamSquadPlayer,
  TeamSquadSummary,
  TeamStandingSummary,
  TeamUpcomingFixtureRow,
  TeamVenueInfo,
} from "@pitchlab/ui/team-profile";
import { BoundedStampCache, readTailLines } from "./perf-cache";
import {
  clearSnapshotSidecarsCachesForTests,
  loadCachedLeagueInjuriesRaw,
  loadCachedLeagueSquads,
  loadCachedSeasonResults,
} from "./snapshot-sidecars";
import {
  getCachedFileMtimeMs,
  LEAGUE_LABELS,
  loadRawLeagueSnapshot,
  PRODUCT_LEAGUES,
  resolveSnapshotsRoot,
  type ProductLeague,
  type SnapshotEnvelope,
} from "./snapshots";
import { logSecurityEvent } from "./safe-logger";
import { findSpacetimeTeamRecord } from "./spacetime";

interface SnapshotTeamRef {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  code: string;
}

interface HistoryJsonlEntry {
  id: string;
  season?: string;
  period?: number;
  stage?: string | null;
  date: string;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  neutralSite?: boolean;
}

interface InternalFinishedGame {
  id: string;
  gameHref: string | null;
  date: string;
  sortKey: string;
  round: string | null;
  homeTeamKey: string;
  awayTeamKey: string;
  homeName: string;
  awayName: string;
  homeScore: number;
  awayScore: number;
  neutralSite: boolean;
  resultNote: string | null;
  fromSnapshot: boolean;
}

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

const SLUG_CANONICAL_ALIASES: Readonly<Record<string, string>> = {
  "atlas-guadalajara": "atlas",
  "deportivo-guadalajara": "chivas",
  chivas: "chivas",
  guadalajara: "chivas",
  "gallos-blancos": "queretaro",
  juarez: "fc-juarez",
  "uanl-tigres": "tigres-uanl",
  tigres: "tigres-uanl",
  "deportivo-toluca": "toluca",
  "club-america": "america",
  "club-leon": "leon",
  "club-pachuca": "pachuca",
  "club-puebla": "puebla",
  "club-tijuana": "tijuana",
  "club-necaxa": "necaxa",
  "pumas-unam": "pumas",
  bournemouth: "afc-bournemouth",
  athletic: "athletic-club",
  "athletic-bilbao": "athletic-club",
  celta: "celta-vigo",
  "rc-celta": "celta-vigo",
  "espanyol-barcelona": "espanyol",
  "rcd-espanyol": "espanyol",
  "deportivo-alaves": "alaves",
  "real-racing-santander": "racing-santander",
  "atletico-de-madrid": "atletico-madrid",
  "real-betis-balompie": "real-betis",
  atalanta: "atalanta-bc",
  inter: "internazionale-milano",
  "inter-milan": "internazionale-milano",
  "ac-milan": "milan",
  "as-roma": "roma",
  "ss-lazio": "lazio",
  "ssc-napoli": "napoli",
  "acf-fiorentina": "fiorentina",
  lens: "racing-lens",
  "rc-lens": "racing-lens",
  strasbourg: "strasbourg-alsace",
  "rc-strasbourg-alsace": "strasbourg-alsace",
  "estac-troyes": "es-troyes",
  psg: "paris-saint-germain",
  "olympique-de-marseille": "marseille",
  "olympique-marseille": "marseille",
  "olympique-lyonnais": "lyon",
  "stade-rennais": "rennes",
  "lille-osc": "lille",
  "as-monaco": "monaco",
  "ogc-nice": "nice",
  "bayern-munchen": "bayern-munich",
  "fc-bayern-munchen": "bayern-munich",
  "fc-bayern-munich": "bayern-munich",
  "bayer-04-leverkusen": "bayer-leverkusen",
  "borussia-m-gladbach": "borussia-monchengladbach",
  "borussia-mgladbach": "borussia-monchengladbach",
  "1-fc-koln": "fc-koln",
  "man-city": "manchester-city",
  "man-united": "manchester-united",
  "man-utd": "manchester-united",
  wolverhampton: "wolverhampton-wanderers",
  wolves: "wolverhampton-wanderers",
  "brighton-hove-albion": "brighton-and-hove-albion",
  brighton: "brighton-and-hove-albion",
  "west-ham": "west-ham-united",
  "nottingham-forest": "nottingham-forest",
  "newcastle": "newcastle-united",
  "tottenham": "tottenham-hotspur",
  "sporting-cp": "sporting",
  "sporting-lisbon": "sporting",
  "sl-benfica": "benfica",
  "fc-porto": "porto",
  "afc-ajax": "ajax",
  "psv-eindhoven": "psv",
  "feyenoord-rotterdam": "feyenoord",
};

const SHORT_DATE_MX = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const KICKOFF_DAY_MX = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  weekday: "short",
  day: "numeric",
  month: "short",
});

const KICKOFF_TIME_MX = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const ENGINE_BY_SPORT: Readonly<Record<PlatformSport, string>> = {
  football: "Tachyon · Índice de fuerza",
  "american-football": "Minkowski · Eficiencia por jugada",
  basketball: "Motor NBA · Ritmo y eficiencia",
  "ice-hockey": "Motor NHL · Peligro y posesión",
  baseball: "Motor MLB · Pitcheo y carreras",
};

export const HISTORY_TEAMS_FILE = "history-teams.json";

interface HistoryTeamSide {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
}

interface HistoryTeamResult {
  readonly home: number;
  readonly away: number;
  readonly periods?: readonly unknown[];
}

interface HistoryTeamGame {
  readonly id: string;
  readonly status: string;
  readonly startTime: string;
  readonly round?: string;
  readonly week?: number;
  readonly neutralSite: boolean;
  readonly home: HistoryTeamSide;
  readonly away: HistoryTeamSide;
  readonly result?: HistoryTeamResult;
}

interface HistoryTeamSnapshotLike {
  readonly games: readonly HistoryTeamGame[];
}

const historyCache = new Map<string, { mtimeMs: number; entries: HistoryJsonlEntry[] }>();
const datedFileListCache = new BoundedStampCache<readonly string[]>(64);
const datedSnapshotsCache = new BoundedStampCache<readonly HistoryTeamSnapshotLike[]>(64);
const historyTeamsCache = new BoundedStampCache<HistoryTeamSnapshotLike | null>(64);
const teamInjuriesByLeagueCache = new BoundedStampCache<ReadonlyMap<string, readonly TeamInjuryItem[]>>(64);

export function isProductLeague(raw: string): raw is ProductLeague {
  return (PRODUCT_LEAGUES as readonly string[]).includes(raw);
}

function slugFromTeamId(teamId: string): string {
  const clean = teamId.trim().toLowerCase();
  return clean.includes(".") ? clean.split(".").slice(1).join(".") : clean;
}

function canonicalSlug(rawIdOrSlug: string): string {
  const bare = slugFromTeamId(rawIdOrSlug);
  return SLUG_CANONICAL_ALIASES[bare] ?? bare;
}

function toDisplaySport(contractSport: string): PlatformSport {
  if (contractSport === "soccer") return "football";
  if (contractSport === "hockey") return "ice-hockey";
  return contractSport as PlatformSport;
}

function resolveHistoryRoot(): string {
  return path.resolve(resolveSnapshotsRoot(), "..", "history");
}

interface SeasonResultEntry {
  id: string;
  date: string;
  startTime: string;
  round: string | null;
  homeTeam: string;
  awayTeam: string;
  homeScore: number;
  awayScore: number;
  neutralSite?: boolean;
}

function loadSeasonResultsEntries(league: ProductLeague): SeasonResultEntry[] {
  const rows = loadCachedSeasonResults(league);
  if (rows.length === 0) return [];
  return rows.map((row) => ({
    id: row.id ?? "",
    date: row.date,
    startTime: row.startTime ?? "",
    round: row.round ?? null,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    ...(row.neutralSite !== undefined ? { neutralSite: row.neutralSite } : {}),
  }));
}

function loadRecentHistoryEntries(league: ProductLeague): HistoryJsonlEntry[] {
  const filename = HISTORY_FILENAME_OVERRIDES[league] ?? `${league}.jsonl`;
  const fullPath = path.join(resolveHistoryRoot(), filename);
  const mtimeMs = getCachedFileMtimeMs(fullPath);
  if (mtimeMs <= 0) return [];

  const cached = historyCache.get(fullPath);
  if (cached && cached.mtimeMs === mtimeMs) return cached.entries;

  try {
    const tail =
      filename === "international.jsonl"
        ? fs.readFileSync(fullPath, "utf8").trim().split(/\r?\n/)
        : readTailLines(fullPath, 900, 524_288);
    const parsed: HistoryJsonlEntry[] = [];
    for (const line of tail) {
      if (!line) continue;
      const row = JSON.parse(line) as HistoryJsonlEntry;
      if (row && typeof row.date === "string" && typeof row.homeScore === "number") {
        parsed.push(row);
      }
    }
    historyCache.set(fullPath, { mtimeMs, entries: parsed });
    return parsed;
  } catch (err) {
    logSecurityEvent("warn", "team_profile_history_read_failed", { league, error: err });
    return [];
  }
}

function formatDateYmdEs(ymd: string): string {
  const ms = Date.parse(`${ymd}T18:00:00Z`);
  return Number.isFinite(ms) ? SHORT_DATE_MX.format(ms) : ymd;
}

function formatIsoUpdatedEs(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return SHORT_DATE_MX.format(ms);
}

function formatPctValue(val: number, decimals = 1): string {
  const scaled = Math.abs(val) <= 1 ? val * 100 : val;
  return `${scaled.toFixed(decimals)} %`;
}

function formatSigned(val: number, decimals = 1): string {
  const prefix = val > 0 ? "+" : "";
  return `${prefix}${val.toFixed(decimals)}`;
}

function buildTeamMap(snapshot: LeagueSnapshot): {
  bySlug: Map<string, SnapshotTeamRef>;
  byCanonical: Map<string, SnapshotTeamRef>;
  rankById: Map<string, number>;
} {
  const bySlug = new Map<string, SnapshotTeamRef>();
  const upsert = (ref: {
    id: string;
    name: string;
    shortName: string;
    code: string;
  }) => {
    const slug = slugFromTeamId(ref.id);
    if (!bySlug.has(slug)) {
      bySlug.set(slug, {
        id: ref.id,
        slug,
        name: ref.name,
        shortName: ref.shortName,
        code: ref.code,
      });
    }
  };

  for (const row of snapshot.standings ?? []) {
    upsert({
      id: row.teamId,
      name: row.name,
      shortName: row.shortName,
      code: row.code,
    });
  }
  for (const game of snapshot.games) {
    upsert(game.home);
    upsert(game.away);
  }
  for (const rate of Object.values(snapshot.teamRates)) {
    upsert({
      id: rate.teamId,
      name: rate.name,
      shortName: rate.shortName,
      code: rate.code,
    });
  }

  const byCanonical = new Map<string, SnapshotTeamRef>();
  for (const team of bySlug.values()) {
    byCanonical.set(canonicalSlug(team.slug), team);
    byCanonical.set(team.slug, team);
  }

  const rankById = new Map<string, number>();
  (snapshot.standings ?? []).forEach((row, idx) => {
    rankById.set(row.teamId, idx + 1);
  });

  return { bySlug, byCanonical, rankById };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseHistoryTeamSide(raw: unknown): HistoryTeamSide | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== "string" ||
    raw.id.length === 0 ||
    typeof raw.name !== "string" ||
    typeof raw.shortName !== "string"
  ) {
    return null;
  }
  return { id: raw.id, name: raw.name, shortName: raw.shortName };
}

function parseHistoryTeamGame(raw: unknown): HistoryTeamGame | null {
  if (!isPlainObject(raw)) return null;
  if (
    typeof raw.id !== "string" ||
    raw.id.length === 0 ||
    raw.status !== "final" ||
    typeof raw.startTime !== "string" ||
    raw.startTime.length < 8
  ) {
    return null;
  }
  const home = parseHistoryTeamSide(raw.home);
  const away = parseHistoryTeamSide(raw.away);
  if (!home || !away || !isPlainObject(raw.result)) return null;
  if (
    typeof raw.result.home !== "number" ||
    !Number.isFinite(raw.result.home) ||
    typeof raw.result.away !== "number" ||
    !Number.isFinite(raw.result.away)
  ) {
    return null;
  }
  return {
    id: raw.id,
    status: "final",
    startTime: raw.startTime,
    ...(typeof raw.round === "string" ? { round: raw.round } : {}),
    ...(typeof raw.week === "number" && Number.isFinite(raw.week) ? { week: raw.week } : {}),
    neutralSite: Boolean(raw.neutralSite),
    home,
    away,
    result: {
      home: raw.result.home,
      away: raw.result.away,
      ...(Array.isArray(raw.result.periods) ? { periods: raw.result.periods } : {}),
    },
  };
}

function readHistoryTeamsSidecar(
  dir: string,
  league: ProductLeague,
): HistoryTeamSnapshotLike | null {
  const filePath = path.join(dir, HISTORY_TEAMS_FILE);
  const mtimeMs = getCachedFileMtimeMs(filePath);
  if (mtimeMs <= 0) return null;
  const stamp = String(mtimeMs);
  const cached = historyTeamsCache.get(filePath, stamp);
  if (cached !== undefined) return cached;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!isPlainObject(raw) || raw.schemaVersion !== 1 || !Array.isArray(raw.games)) {
      historyTeamsCache.set(filePath, stamp, null);
      return null;
    }
    const games: HistoryTeamGame[] = [];
    for (let i = 0; i < raw.games.length; i += 1) {
      const parsed = parseHistoryTeamGame(raw.games[i]);
      if (parsed) games.push(parsed);
    }
    const value: HistoryTeamSnapshotLike | null = games.length > 0 ? { games } : null;
    historyTeamsCache.set(filePath, stamp, value);
    return value;
  } catch (err) {
    logSecurityEvent("warn", "team_profile_history_sidecar_invalid", { league, error: err });
    historyTeamsCache.set(filePath, stamp, null);
    return null;
  }
}

function loadLeagueDatedSnapshots(
  league: ProductLeague,
  latest: LeagueSnapshot,
): HistoryTeamSnapshotLike[] {
  const dir = path.join(resolveSnapshotsRoot(), league);
  const dirMtime = getCachedFileMtimeMs(dir);
  if (dirMtime <= 0) return [latest];
  const historySnap = readHistoryTeamsSidecar(dir, league);
  const base: HistoryTeamSnapshotLike[] = historySnap ? [latest, historySnap] : [latest];
  try {
    const dirStamp = String(dirMtime);
    let dated = datedFileListCache.get(dir, dirStamp);
    if (!dated) {
      dated = fs
        .readdirSync(dir)
        .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
        .sort()
        .slice(-8);
      datedFileListCache.set(dir, dirStamp, dated);
    }
    if (dated.length === 0) return base;
    const filesStamp = dated
      .map((file) => `${file}:${getCachedFileMtimeMs(path.join(dir, file))}`)
      .join("|");
    const cachedSnaps = datedSnapshotsCache.get(dir, filesStamp);
    if (cachedSnaps) {
      return [...base, ...cachedSnaps];
    }
    const parsed: HistoryTeamSnapshotLike[] = [];
    for (const file of dated) {
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")) as LeagueSnapshot;
        if (raw && Array.isArray(raw.games)) parsed.push(raw);
      } catch (err) {
        logSecurityEvent("warn", "team_profile_dated_snapshot_invalid", { league, file, error: err });
      }
    }
    datedSnapshotsCache.set(dir, filesStamp, parsed);
    return [...base, ...parsed];
  } catch (err) {
    logSecurityEvent("warn", "team_profile_snapshots_list_failed", { league, error: err });
    return base;
  }
}

function loadTeamInjuries(league: ProductLeague, teamId: string): TeamInjuryItem[] {
  const root = resolveSnapshotsRoot();
  const file = path.join(root, league, "injuries.json");
  const mtimeMs = getCachedFileMtimeMs(file);
  if (mtimeMs <= 0) return [];
  const stamp = String(mtimeMs);
  let byTeam = teamInjuriesByLeagueCache.get(file, stamp);
  if (!byTeam) {
    const payload = loadCachedLeagueInjuriesRaw(league, root);
    const grouped = new Map<string, TeamInjuryItem[]>();
    for (const e of payload?.entries ?? []) {
      if (!e.teamId || !e.player) continue;
      let list = grouped.get(e.teamId);
      if (!list) {
        list = [];
        grouped.set(e.teamId, list);
      }
      if (list.length >= 12) continue;
      list.push({
        player: e.player.trim(),
        position: e.position?.trim() || null,
        status: e.status?.trim() || "Reportado",
        detail: e.detail?.trim() || null,
        reportedAt: formatIsoUpdatedEs(e.reportedAt),
      });
    }
    byTeam = grouped;
    teamInjuriesByLeagueCache.set(file, stamp, byTeam);
  }
  const items = byTeam.get(teamId);
  return items ? items.slice() : [];
}

function computeSplitRecord(rows: InternalFinishedGame[], teamCanon: string): TeamSplitRecord {
  if (rows.length === 0) {
    return { games: 0, wins: 0, draws: 0, losses: 0, scoredAvg: null, concededAvg: null };
  }
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let scored = 0;
  let conceded = 0;
  for (const r of rows) {
    const isHome = r.homeTeamKey === teamCanon;
    const my = isHome ? r.homeScore : r.awayScore;
    const opp = isHome ? r.awayScore : r.homeScore;
    scored += my;
    conceded += opp;
    if (my > opp) wins += 1;
    else if (my === opp) draws += 1;
    else losses += 1;
  }
  return {
    games: rows.length,
    wins,
    draws,
    losses,
    scoredAvg: scored / rows.length,
    concededAvg: conceded / rows.length,
  };
}

function buildRecentAverages(
  finishedNewestFirst: InternalFinishedGame[],
  teamCanon: string,
  sport: PlatformSport,
): TeamRecentAverages {
  const window = finishedNewestFirst.slice(0, 10);
  const overall = computeSplitRecord(window, teamCanon);
  const homeRows = window.filter((r) => !r.neutralSite && r.homeTeamKey === teamCanon);
  const awayRows = window.filter((r) => !r.neutralSite && r.awayTeamKey === teamCanon);

  const streak = window
    .slice(0, 5)
    .reverse()
    .map<"G" | "E" | "P">((r) => {
      const isHome = r.homeTeamKey === teamCanon;
      const my = isHome ? r.homeScore : r.awayScore;
      const opp = isHome ? r.awayScore : r.homeScore;
      if (my > opp) return "G";
      if (my === opp) return "E";
      return "P";
    });

  let cleanSheets: number | null = null;
  if (sport === "football" && window.length > 0) {
    cleanSheets = window.filter((r) => {
      const opp = r.homeTeamKey === teamCanon ? r.awayScore : r.homeScore;
      return opp === 0;
    }).length;
  }

  return {
    sampleGames: window.length,
    scoredAvg: overall.scoredAvg,
    concededAvg: overall.concededAvg,
    marginAvg:
      overall.scoredAvg !== null && overall.concededAvg !== null
        ? overall.scoredAvg - overall.concededAvg
        : null,
    cleanSheets,
    wins: overall.wins,
    draws: overall.draws,
    losses: overall.losses,
    homeRecord: computeSplitRecord(homeRows, teamCanon),
    awayRecord: computeSplitRecord(awayRows, teamCanon),
    streak,
  };
}

function buildModelMetrics(
  league: ProductLeague,
  sport: PlatformSport,
  snapshot: LeagueSnapshot,
  team: SnapshotTeamRef,
  fullAccess: boolean,
  finishedSorted: InternalFinishedGame[] = [],
  teamCanon = "",
): TeamProfileData["modelSection"] {
  const engineLabel = ENGINE_BY_SPORT[sport] ?? "Modelo PitchLab";
  if (!fullAccess) {
    return {
      locked: true,
      engineLabel,
      sampleNote: null,
      updatedLabel: null,
      metrics: [],
      unavailableReason: null,
    };
  }

  const rate = snapshot.teamRates[team.id];
  const master = findSpacetimeTeamRecord(league, team.name, team.slug);
  const metrics: TeamModelMetric[] = [];
  const decimals = sportScoringUnit(sport).decimals;

  if (sport === "football") {
    if (rate) {
      metrics.push({
        id: "adj-for",
        label: "Ataque ajustado",
        value: `${rate.adjustedFor.toFixed(decimals)} goles/p`,
        detail: `Crudo: ${rate.forPerGame.toFixed(decimals)} goles/p`,
        tone: "positive",
      });
      metrics.push({
        id: "adj-against",
        label: "Defensa ajustada",
        value: `${rate.adjustedAgainst.toFixed(decimals)} goles/p`,
        detail: `Crudo concedido: ${rate.againstPerGame.toFixed(decimals)}/p`,
        tone: rate.adjustedAgainst <= rate.againstPerGame ? "positive" : "neutral",
      });
    }
    if (master?.club_elo_rating != null) {
      metrics.push({
        id: "strength",
        label: "Índice de fuerza",
        value: `${Math.round(master.club_elo_rating).toLocaleString("es-MX")} pts`,
        detail: "Fuerza relativa de equipo",
        tone: "brand",
      });
    }
    if (master?.xg_for != null && master?.xg_against != null) {
      metrics.push({
        id: "xg-for",
        label: "Goles esperados (xG)",
        value: master.xg_for.toFixed(1),
        detail: master.npxg_for != null ? `Sin penales: ${master.npxg_for.toFixed(1)}` : "Acumulado de temporada",
        tone: "positive",
      });
      metrics.push({
        id: "xg-against",
        label: "xG concedidos",
        value: master.xg_against.toFixed(1),
        detail:
          master.npxg_against != null ? `Sin penales: ${master.npxg_against.toFixed(1)}` : "Calidad de tiro rival",
      });
    }
    if (master?.xpts != null) {
      metrics.push({
        id: "xpts",
        label: "Puntos esperados (xPts)",
        value: master.xpts.toFixed(1),
        detail:
          master.xpts_overperformance != null
            ? `Diferencia vs tabla: ${formatSigned(master.xpts_overperformance, 1)}`
            : undefined,
      });
    }
    if (master?.ppda_avg != null) {
      metrics.push({
        id: "ppda",
        label: "Presión (PPDA)",
        value: master.ppda_avg.toFixed(1),
        detail: "Menor indica presión más alta",
      });
    }
    if (isNationalCompetition(league)) {
      if (rate) {
        const netAdj = rate.adjustedFor - rate.adjustedAgainst;
        const intlPower = Math.round(1500 + netAdj * 145);
        metrics.push({
          id: "intl-power-index",
          label: "Índice de fuerza internacional",
          value: `${intlPower} pts`,
          detail: "Comparado con selecciones de todo el mundo",
          tone: intlPower >= 1620 ? "positive" : intlPower >= 1490 ? "brand" : "neutral",
        });
      }
      if (finishedSorted.length > 0 && teamCanon) {
        let intlWins = 0;
        let intlDraws = 0;
        let intlLosses = 0;
        let intlCleanSheets = 0;
        let intlGf = 0;
        let intlGa = 0;
        for (const r of finishedSorted) {
          const isHome = r.homeTeamKey === teamCanon;
          const my = isHome ? r.homeScore : r.awayScore;
          const opp = isHome ? r.awayScore : r.homeScore;
          intlGf += my;
          intlGa += opp;
          if (opp === 0) intlCleanSheets += 1;
          if (my > opp) intlWins += 1;
          else if (my === opp) intlDraws += 1;
          else intlLosses += 1;
        }
        const total = finishedSorted.length;
        const cleanSheetPct = (intlCleanSheets / total) * 100;
        const diffPerGame = (intlGf - intlGa) / total;
        metrics.push({
          id: "intl-clean-sheets",
          label: "Arco en cero internacional",
          value: `${cleanSheetPct.toFixed(0)}%`,
          detail: `${intlCleanSheets} de ${total} partidos oficiales y amistosos`,
          tone: cleanSheetPct >= 40 ? "positive" : "neutral",
        });
        metrics.push({
          id: "intl-margin",
          label: "Diferencial global por juego",
          value: `${formatSigned(diffPerGame, 2)} goles/p`,
          detail: `${intlWins}G-${intlDraws}E-${intlLosses}P en muestra internacional`,
          tone: diffPerGame > 0.25 ? "positive" : diffPerGame < -0.25 ? "warning" : "neutral",
        });
      }
    }
  } else if (sport === "american-football") {
    if (rate) {
      metrics.push({
        id: "adj-for",
        label: "Ataque ajustado",
        value: `${rate.adjustedFor.toFixed(1)} pts/p`,
        detail: `Crudo: ${rate.forPerGame.toFixed(1)} pts/p`,
        tone: "positive",
      });
      metrics.push({
        id: "adj-against",
        label: "Defensa ajustada",
        value: `${rate.adjustedAgainst.toFixed(1)} pts/p`,
        detail: `Crudo permitido: ${rate.againstPerGame.toFixed(1)} pts/p`,
      });
    }
    if (master?.nfl_off_epa_per_play != null) {
      metrics.push({
        id: "epa-off",
        label: "EPA ofensivo / jugada",
        value: formatSigned(master.nfl_off_epa_per_play, 3),
        detail: "Valor esperado añadido por jugada",
        tone: master.nfl_off_epa_per_play >= 0 ? "positive" : "warning",
      });
    }
    if (master?.nfl_def_epa_per_play != null) {
      metrics.push({
        id: "epa-def",
        label: "EPA defensivo permitido",
        value: formatSigned(master.nfl_def_epa_per_play, 3),
        detail: "Negativo favorece a la defensa",
        tone: master.nfl_def_epa_per_play <= 0 ? "positive" : "warning",
      });
    }
    if (master?.nfl_off_success_pct != null) {
      metrics.push({
        id: "succ-off",
        label: "Éxito ofensivo",
        value: formatPctValue(master.nfl_off_success_pct),
        detail: "Jugadas con avance positivo esperado",
      });
    }
    if (master?.nfl_def_success_pct != null) {
      metrics.push({
        id: "succ-def",
        label: "Éxito defensivo rival",
        value: formatPctValue(master.nfl_def_success_pct),
        detail: "% de jugadas exitosas concedidas",
      });
    }
  } else if (sport === "basketball") {
    if (master?.nba_ortg != null) {
      metrics.push({
        id: "ortg",
        label: "Rating ofensivo (ORtg)",
        value: master.nba_ortg.toFixed(1),
        detail: "Puntos por cada 100 posesiones",
        tone: "positive",
      });
    }
    if (master?.nba_drtg != null) {
      metrics.push({
        id: "drtg",
        label: "Rating defensivo (DRtg)",
        value: master.nba_drtg.toFixed(1),
        detail: "Puntos permitidos por 100 pos.",
      });
    }
    if (master?.nba_net_rtg != null) {
      metrics.push({
        id: "net",
        label: "Diferencial neto (Net Rtg)",
        value: formatSigned(master.nba_net_rtg, 1),
        detail: "Balance por 100 posesiones",
        tone: master.nba_net_rtg >= 0 ? "positive" : "warning",
      });
    }
    if (master?.nba_pace != null) {
      metrics.push({
        id: "pace",
        label: "Ritmo (Pace)",
        value: master.nba_pace.toFixed(1),
        detail: "Posesiones por 48 minutos",
      });
    }
    if (master?.nba_srs != null) {
      metrics.push({
        id: "srs",
        label: "Índice SRS ajustado",
        value: formatSigned(master.nba_srs, 2),
        detail: "Margen ajustado por dificultad de rivales",
        tone: "brand",
      });
    }
    if (master?.nba_efg_pct != null) {
      metrics.push({
        id: "efg",
        label: "Tiro efectivo (eFG%)",
        value: formatPctValue(master.nba_efg_pct),
        detail:
          master.nba_opp_efg_pct != null
            ? `Rival permitido: ${formatPctValue(master.nba_opp_efg_pct)}`
            : undefined,
      });
    }
    if (rate && metrics.length < 4) {
      metrics.push({
        id: "rate-nba",
        label: "Promedio de anotación",
        value: `${rate.forPerGame.toFixed(1)} pts/p`,
        detail: `Permite ${rate.againstPerGame.toFixed(1)} pts/p (${rate.gamesPlayed} JJ)`,
      });
    }
  } else if (sport === "ice-hockey") {
    if (master?.nhl_xg_pct != null) {
      metrics.push({
        id: "xg-pct",
        label: "Control de peligro (xG%)",
        value: formatPctValue(master.nhl_xg_pct),
        detail: "Proporción de goles esperados a favor",
        tone: master.nhl_xg_pct >= 50 ? "positive" : "warning",
      });
    }
    if (master?.xg_for != null && master?.xg_against != null) {
      metrics.push({
        id: "xg-tot",
        label: "Goles esperados (xG)",
        value: master.xg_for.toFixed(1),
        detail: `En contra: ${master.xg_against.toFixed(1)}`,
      });
    }
    if (master?.nhl_corsi_for_pct != null) {
      metrics.push({
        id: "corsi",
        label: "Posesión de tiro (Corsi %)",
        value: formatPctValue(master.nhl_corsi_for_pct),
        detail: "Volumen total de intentos al arco",
      });
    }
    if (master?.nhl_fenwick_for_pct != null) {
      metrics.push({
        id: "fenwick",
        label: "Tiros sin bloqueo (Fenwick %)",
        value: formatPctValue(master.nhl_fenwick_for_pct),
        detail: "Intentos que alcanzan zona de tiro",
      });
    }
    if (master?.nhl_high_danger_xg_for != null) {
      metrics.push({
        id: "hd-xg",
        label: "xG de alto peligro",
        value: master.nhl_high_danger_xg_for.toFixed(1),
        detail: "Ocasiones generadas frente a portería",
        tone: "brand",
      });
    }
    if (rate) {
      metrics.push({
        id: "rate-nhl",
        label: "Goles por partido",
        value: `${rate.forPerGame.toFixed(2)} a favor`,
        detail: `En contra: ${rate.againstPerGame.toFixed(2)} (${rate.gamesPlayed} JJ)`,
      });
    }
  } else if (sport === "baseball") {
    if (master?.mlb_pythag_183 != null) {
      metrics.push({
        id: "pythag",
        label: "Expectativa pitagórica",
        value: formatPctValue(master.mlb_pythag_183),
        detail: "Base carreras anotadas vs permitidas",
        tone: master.mlb_pythag_183 >= 0.5 ? "positive" : "warning",
      });
    }
    if (master?.mlb_ops_plus != null) {
      metrics.push({
        id: "ops-plus",
        label: "Producción ofensiva (OPS+)",
        value: `${Math.round(master.mlb_ops_plus)}`,
        detail: "100 = media de la liga ajustada por estadio",
        tone: master.mlb_ops_plus >= 100 ? "positive" : "neutral",
      });
    }
    if (master?.mlb_woba_est != null) {
      metrics.push({
        id: "woba",
        label: "Valor ofensivo (wOBA)",
        value: master.mlb_woba_est.toFixed(3),
        detail: "Peso ponderado por aparición al plato",
      });
    }
    if (master?.mlb_fip != null) {
      metrics.push({
        id: "fip",
        label: "Pitcheo independiente (FIP)",
        value: master.mlb_fip.toFixed(2),
        detail:
          master.mlb_era != null
            ? `Efectividad ERA: ${master.mlb_era.toFixed(2)}`
            : "Control de cuadrangulares, boletos y ponches",
        tone: "brand",
      });
    }
    if (master?.mlb_whip != null) {
      metrics.push({
        id: "whip",
        label: "Corredores por entrada (WHIP)",
        value: master.mlb_whip.toFixed(2),
        detail: "Hits más bases por bola por inning lanzado",
      });
    }
    if (rate) {
      metrics.push({
        id: "rate-mlb",
        label: "Carreras por juego",
        value: `${rate.forPerGame.toFixed(2)} a favor`,
        detail: `En contra: ${rate.againstPerGame.toFixed(2)} (${rate.gamesPlayed} JJ)`,
      });
    }
  }

  const isNational = isNationalCompetition(league);
  const sampleGames =
    isNational && finishedSorted.length > 0 ? finishedSorted.length : (rate?.gamesPlayed ?? null);
  const sampleNote = sampleGames
    ? isNational && finishedSorted.length > 0
      ? `Calibración con ${sampleGames} partidos internacionales verificados en el ciclo vigente`
      : `Calibración con ${sampleGames} partidos registrados en la temporada vigente`
    : null;
  const updatedLabel = formatIsoUpdatedEs(master?.as_of_utc ?? snapshot.updatedAt);

  return {
    locked: false,
    engineLabel,
    sampleNote,
    updatedLabel,
    metrics,
    unavailableReason:
      metrics.length === 0
        ? "Este corte aún no incluye métricas ajustadas del modelo para este equipo."
        : null,
  };
}

function findTeamRefInSnapshots(leagueRaw: string, teamSlugOrId: string): SnapshotTeamRef | null {
  if (!isProductLeague(leagueRaw)) return null;
  const snapshot = loadRawLeagueSnapshot(leagueRaw);
  if (!snapshot) return null;
  const target = slugFromTeamId(teamSlugOrId);
  const { bySlug } = buildTeamMap(snapshot);
  return bySlug.get(target) ?? null;
}

export function teamExistsInSnapshots(leagueRaw: string, teamSlugOrId: string): boolean {
  return findTeamRefInSnapshots(leagueRaw, teamSlugOrId) !== null;
}

export function buildTeamsDirectoryFromEnvelopes(
  envelopes: Readonly<Partial<Record<ProductLeague, SnapshotEnvelope>>>,
): TeamLeagueDirectoryItem[] {
  const items: TeamLeagueDirectoryItem[] = [];

  for (const lg of PRODUCT_LEAGUES) {
    const data = envelopes[lg]?.data;
    if (!data) continue;
    const bySlug = new Map<
      string,
      { id: string; slug: string; name: string; shortName: string; code: string; rank: number | null }
    >();
    const leagueLabel = data.leagueLabel || LEAGUE_LABELS[lg];

    (data.standings ?? []).forEach((row, idx) => {
      const slug = slugFromTeamId(row.teamId);
      if (!bySlug.has(slug)) {
        bySlug.set(slug, {
          id: row.teamId,
          slug,
          name: row.name,
          shortName: row.shortName,
          code: row.code,
          rank: idx + 1,
        });
      }
    });

    for (const g of data.games) {
      for (const side of [g.home, g.away]) {
        const slug = slugFromTeamId(side.slug);
        if (!bySlug.has(slug)) {
          bySlug.set(slug, {
            id: `${lg}.${slug}`,
            slug,
            name: side.name,
            shortName: side.shortName,
            code: side.code ?? side.shortName.slice(0, 3).toUpperCase(),
            rank: null,
          });
        }
      }
    }

    const leagueItems: TeamLeagueDirectoryItem[] = [...bySlug.values()].map((t) => ({
      id: t.id,
      league: asLeagueId(lg),
      leagueLabel,
      slug: t.slug,
      name: t.name,
      shortName: t.shortName,
      code: t.code,
      rank: t.rank,
      href: canonicalTeamHref(lg, t.slug),
    }));

    leagueItems.sort((a, b) => {
      if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
      if (a.rank !== null) return -1;
      if (b.rank !== null) return 1;
      return a.name.localeCompare(b.name, "es-MX");
    });

    items.push(...leagueItems);
  }

  return items;
}

export function loadLeagueTeamsDirectory(
  onlyLeague?: ProductLeague,
): TeamLeagueDirectoryItem[] {
  const leagues = onlyLeague ? [onlyLeague] : PRODUCT_LEAGUES;
  const items: TeamLeagueDirectoryItem[] = [];

  for (const lg of leagues) {
    const snapshot = loadRawLeagueSnapshot(lg);
    if (!snapshot) continue;
    const { bySlug, rankById } = buildTeamMap(snapshot);
    const leagueLabel = LEAGUE_LABELS[lg];
    const leagueItems: TeamLeagueDirectoryItem[] = [...bySlug.values()].map((t) => ({
      id: t.id,
      league: asLeagueId(lg),
      leagueLabel,
      slug: t.slug,
      name: t.name,
      shortName: t.shortName,
      code: t.code,
      rank: rankById.get(t.id) ?? null,
      href: canonicalTeamHref(lg, t.slug),
    }));

    leagueItems.sort((a, b) => {
      if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
      if (a.rank !== null) return -1;
      if (b.rank !== null) return 1;
      return a.name.localeCompare(b.name, "es-MX");
    });

    items.push(...leagueItems);
  }

  return items;
}

export function loadTeamProfile(
  leagueRaw: string,
  teamSlugOrId: string,
  options: { fullAccess: boolean },
): TeamProfileData | null {
  if (!isProductLeague(leagueRaw)) return null;
  const snapshot = loadRawLeagueSnapshot(leagueRaw);
  if (!snapshot) return null;

  const sport = toDisplaySport(sportForLeague(snapshot.league));
  const leagueLabel = LEAGUE_LABELS[leagueRaw];
  const { bySlug, byCanonical } = buildTeamMap(snapshot);

  const requestedSlug = slugFromTeamId(teamSlugOrId);
  const team = bySlug.get(requestedSlug);
  if (!team) return null;

  const teamCanon = canonicalSlug(team.slug);
  const latestGameIds = new Set<string>(snapshot.games.map((g) => String(g.id)));
  const snapshots = loadLeagueDatedSnapshots(leagueRaw, snapshot);

  let standing: TeamStandingSummary | null = null;
  const standings = snapshot.standings ?? [];
  const standingIdx = standings.findIndex((s) => s.teamId === team.id);
  if (standingIdx >= 0) {
    const s = standings[standingIdx]!;
    standing = {
      rank: standingIdx + 1,
      totalTeams: standings.length,
      played: s.played,
      won: s.won,
      drawn: s.drawn,
      lost: s.lost,
      goalsFor: s.goalsFor,
      goalsAgainst: s.goalsAgainst,
      goalDiff: s.goalsFor - s.goalsAgainst,
      points: s.points,
    };
  }

  const hasDraw = sportHasDraw(sport);
  const upcomingFixtures: TeamUpcomingFixtureRow[] = snapshot.games
    .filter(
      (g) =>
        (g.status === "scheduled" || g.status === "in_progress") &&
        (g.home.id === team.id || g.away.id === team.id),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((g) => {
      const isHome = g.home.id === team.id;
      const opp = isHome ? g.away : g.home;
      const oppSlug = slugFromTeamId(opp.id);
      const analysis = snapshot.analyses[g.id];
      const hasForecast = Boolean(analysis?.projection && analysis?.x12);
      const ms = Date.parse(g.startTime);
      const dateLabel = Number.isFinite(ms) ? KICKOFF_DAY_MX.format(ms) : g.startTime.slice(0, 10);
      const kickoffLocal = Number.isFinite(ms) ? KICKOFF_TIME_MX.format(ms) : "--:--";

      let projectedTeamScore: number | null = null;
      let projectedOpponentScore: number | null = null;
      let winProbability: number | null = null;

      if (options.fullAccess && hasForecast && analysis) {
        if (analysis.projection) {
          projectedTeamScore = isHome ? analysis.projection.home : analysis.projection.away;
          projectedOpponentScore = isHome ? analysis.projection.away : analysis.projection.home;
        }
        if (analysis.x12) {
          winProbability = isHome ? analysis.x12[0] : analysis.x12[2];
        }
      }

      return {
        id: g.id,
        gameHref: canonicalGameHref(leagueRaw, g),
        dateLabel,
        kickoffLocal,
        round: g.round ?? (g.week ? `Semana ${g.week}` : null),
        venue: g.venue ?? null,
        isHome,
        neutralSite: g.neutralSite,
        opponent: {
          slug: oppSlug,
          name: opp.name,
          shortName: opp.shortName,
          href: bySlug.has(oppSlug) ? canonicalTeamHref(leagueRaw, oppSlug) : null,
        },
        hasForecast,
        isRedacted: !options.fullAccess && hasForecast,
        projectedTeamScore,
        projectedOpponentScore,
        winProbability,
        confidenceLabel: null,
      };
    });

  const finishedMap = new Map<string, InternalFinishedGame>();

  for (const snap of snapshots) {
    for (const g of snap.games) {
      if (g.status !== "final" || !g.result) continue;
      const hKey = canonicalSlug(g.home.id);
      const aKey = canonicalSlug(g.away.id);
      if (hKey !== teamCanon && aKey !== teamCanon) continue;

      const date = g.startTime.slice(0, 10);
      const dedupeKey = `${date}|${hKey}|${aKey}`;
      const existing = finishedMap.get(dedupeKey);
      const inLatest = latestGameIds.has(g.id);
      if (existing && (!inLatest || existing.gameHref)) continue;

      const hasOtInfo = Boolean(
        g.result.periods &&
          g.result.periods.length >
            (sport === "basketball" ? 4 : sport === "ice-hockey" ? 3 : sport === "baseball" ? 9 : 2),
      );
      finishedMap.set(dedupeKey, {
        id: g.id,
        gameHref: inLatest ? canonicalGameHref(leagueRaw, g) : null,
        date,
        sortKey: g.startTime,
        round: g.round ?? (g.week ? `Semana ${g.week}` : null),
        homeTeamKey: hKey,
        awayTeamKey: aKey,
        homeName: g.home.shortName || g.home.name,
        awayName: g.away.shortName || g.away.name,
        homeScore: g.result.home,
        awayScore: g.result.away,
        neutralSite: g.neutralSite,
        resultNote:
          hasOtInfo && sport !== "football"
            ? sport === "baseball"
              ? "Entradas extra"
              : "En prórroga"
            : null,
        fromSnapshot: true,
      });
    }
  }

  for (const s of loadSeasonResultsEntries(leagueRaw)) {
    const hKey = canonicalSlug(s.homeTeam);
    const aKey = canonicalSlug(s.awayTeam);
    if (hKey !== teamCanon && aKey !== teamCanon) continue;

    const dedupeKey = `${s.date}|${hKey}|${aKey}`;
    if (finishedMap.has(dedupeKey)) continue;

    const homeRef = byCanonical.get(hKey);
    const awayRef = byCanonical.get(aKey);
    finishedMap.set(dedupeKey, {
      id: s.id,
      gameHref: latestGameIds.has(s.id)
        ? canonicalGameHref(leagueRaw, {
            id: s.id,
            home: { slug: hKey, name: homeRef?.name ?? s.homeTeam, shortName: homeRef?.shortName },
            away: { slug: aKey, name: awayRef?.name ?? s.awayTeam, shortName: awayRef?.shortName },
          })
        : null,
      date: s.date,
      sortKey: s.startTime || `${s.date}T12:00:00Z`,
      round: s.round,
      homeTeamKey: hKey,
      awayTeamKey: aKey,
      homeName: homeRef?.shortName ?? slugFromTeamId(s.homeTeam).replace(/-/g, " "),
      awayName: awayRef?.shortName ?? slugFromTeamId(s.awayTeam).replace(/-/g, " "),
      homeScore: s.homeScore,
      awayScore: s.awayScore,
      neutralSite: Boolean(s.neutralSite),
      resultNote: null,
      fromSnapshot: true,
    });
  }

  for (const h of loadRecentHistoryEntries(leagueRaw)) {
    const hKey = canonicalSlug(h.homeTeam);
    const aKey = canonicalSlug(h.awayTeam);
    if (hKey !== teamCanon && aKey !== teamCanon) continue;

    const dedupeKey = `${h.date}|${hKey}|${aKey}`;
    if (finishedMap.has(dedupeKey)) continue;

    const homeRef = byCanonical.get(hKey);
    const awayRef = byCanonical.get(aKey);
    const homeNat = !homeRef ? findNationalTeamDef(hKey) : null;
    const awayNat = !awayRef ? findNationalTeamDef(aKey) : null;
    const roundLabel =
      h.stage ??
      (typeof h.period === "number"
        ? `${sport === "american-football" ? "Semana" : "Jornada"} ${h.period}`
        : null);

    finishedMap.set(dedupeKey, {
      id: h.id,
      gameHref: null,
      date: h.date,
      sortKey: `${h.date}T12:00:00Z`,
      round: roundLabel,
      homeTeamKey: hKey,
      awayTeamKey: aKey,
      homeName:
        homeRef?.shortName ??
        homeNat?.shortEs ??
        slugFromTeamId(h.homeTeam).replace(/-/g, " "),
      awayName:
        awayRef?.shortName ??
        awayNat?.shortEs ??
        slugFromTeamId(h.awayTeam).replace(/-/g, " "),
      homeScore: h.homeScore,
      awayScore: h.awayScore,
      neutralSite: Boolean(h.neutralSite),
      resultNote: null,
      fromSnapshot: false,
    });
  }

  const finishedSorted = [...finishedMap.values()].sort((a, b) =>
    b.sortKey.localeCompare(a.sortKey),
  );

  const seenRecentKeys = new Set<string>();
  const recentMatches: TeamMatchHistoryRow[] = [];
  for (const m of finishedSorted) {
    if (recentMatches.length >= 20) break;
    const isHome = m.homeTeamKey === teamCanon;
    const oppCanon = isHome ? m.awayTeamKey : m.homeTeamKey;
    const oppRef = byCanonical.get(oppCanon);
    const oppSlug = oppRef?.slug ?? oppCanon;
    const myScore = isHome ? m.homeScore : m.awayScore;
    const oppScore = isHome ? m.awayScore : m.homeScore;
    const uniqueRowKey = `${m.date}|${oppSlug}|${myScore}-${oppScore}`;
    if (seenRecentKeys.has(uniqueRowKey)) continue;
    seenRecentKeys.add(uniqueRowKey);

    const outcome: "G" | "E" | "P" =
      myScore > oppScore ? "G" : myScore === oppScore && hasDraw ? "E" : myScore === oppScore ? "E" : "P";

    recentMatches.push({
      id: m.id,
      gameHref: m.gameHref,
      date: m.date,
      dateLabel: formatDateYmdEs(m.date),
      round: m.round,
      isHome,
      neutralSite: m.neutralSite,
      opponent: {
        slug: oppSlug,
        name: oppRef?.name ?? (isHome ? m.awayName : m.homeName),
        shortName: oppRef?.shortName ?? (isHome ? m.awayName : m.homeName),
        href: oppRef ? canonicalTeamHref(leagueRaw, oppRef.slug) : null,
      },
      teamScore: myScore,
      opponentScore: oppScore,
      outcome,
      resultNote: m.resultNote,
    });
  }

  const homeSnapshotVenue =
    snapshot.games.find((g) => g.home.id === team.id && !g.neutralSite && g.venue)?.venue ?? null;
  const master = findSpacetimeTeamRecord(leagueRaw, team.name, team.slug);
  const resolvedGeo = resolveTeamVenueGeo(
    leagueRaw,
    team.slug,
    team.name,
    homeSnapshotVenue ?? master?.stadium_name ?? null,
  );
  const venueName = resolvedGeo?.stadium ?? master?.stadium_name ?? homeSnapshotVenue ?? null;
  const venue: TeamVenueInfo | null =
    venueName || master?.stadium_elevation_m != null || master?.roof_type
      ? {
          name: venueName,
          elevationM: options.fullAccess ? (master?.stadium_elevation_m ?? null) : null,
          roofType: !options.fullAccess
            ? null
            : master?.roof_type === "open" ||
                master?.roof_type === "retractable" ||
                master?.roof_type === "dome" ||
                master?.roof_type === "indoor_arena"
              ? master.roof_type
              : null,
        }
      : null;

  const relatedTeams = loadLeagueTeamsDirectory(leagueRaw)
    .filter((item) => item.slug !== team.slug)
    .slice(0, 12)
    .map((item) => ({
      slug: item.slug,
      name: item.name,
      shortName: item.shortName,
      rank: item.rank,
      href: item.href,
    }));

  const recentAverages = buildRecentAverages(finishedSorted, teamCanon, sport);
  const updatedLabel = formatIsoUpdatedEs(snapshot.updatedAt) ?? snapshot.updatedAt.slice(0, 10);
  const squad = loadTeamSquadSummary(leagueRaw, team, options.fullAccess);

  const mergedInjuries: TeamInjuryItem[] = options.fullAccess
    ? (() => {
        const base = loadTeamInjuries(leagueRaw, team.id);
        const seen = new Set(base.map((i) => i.player.trim().toLowerCase()));
        for (const p of squad?.players ?? []) {
          if (
            (p.availability === "injured" ||
              p.availability === "doubtful" ||
              p.availability === "suspended") &&
            !seen.has(p.name.trim().toLowerCase())
          ) {
            seen.add(p.name.trim().toLowerCase());
            base.push({
              player: p.name,
              position: p.positionLabel,
              status:
                p.availability === "suspended"
                  ? "Suspendido"
                  : p.availability === "doubtful"
                    ? "En duda"
                    : "Lesionado",
              detail: p.injuryDetail ?? null,
              reportedAt: p.expectedReturn ? `Regreso est.: ${p.expectedReturn}` : null,
            });
          }
        }
        return base;
      })()
    : [];

  return {
    league: asLeagueId(leagueRaw),
    leagueLabel,
    sport,
    seasonLabel: snapshot.seasonLabel,
    updatedAt: updatedLabel,
    team: {
      id: team.id,
      slug: team.slug,
      name: team.name,
      shortName: team.shortName,
      code: team.code,
    },
    standing,
    venue,
    injuries: mergedInjuries,
    recentAverages,
    modelSection: buildModelMetrics(
      leagueRaw,
      sport,
      snapshot,
      team,
      options.fullAccess,
      finishedSorted,
      teamCanon,
    ),
    upcomingFixtures,
    recentMatches,
    squad,
    relatedTeams,
  };
}

export function loadRawLeagueSquads(leagueRaw: string): LeagueSquadsFile | null {
  if (!isProductLeague(leagueRaw)) return null;
  return loadCachedLeagueSquads(leagueRaw);
}

function mapSquadEntryToSummary(
  entry: TeamSquadEntry,
  fullAccess: boolean,
): TeamSquadSummary {
  const players: TeamSquadPlayer[] = entry.players.map((p) => {
    const candidatePicks: TeamPlayerPick[] = p.candidatePicks.map((pick) =>
      fullAccess
        ? {
            id: pick.id,
            marketKey: pick.marketKey,
            marketLabel: pick.marketLabel,
            selectionLabel: pick.selectionLabel,
            locked: false,
            line: pick.line,
            projectionMean: pick.projectionMean,
            projectionSd: pick.projectionSd,
            p: pick.p,
            fairDecimal: pick.fairDecimal,
            fairAmerican: pick.fairAmerican,
            rationale: pick.rationale,
          }
        : {
            id: pick.id,
            marketKey: pick.marketKey,
            marketLabel: pick.marketLabel,
            selectionLabel: "Proyección reservada (Ultra)",
            locked: true,
            line: null,
            projectionMean: null,
            projectionSd: null,
            p: null,
            fairDecimal: null,
            fairAmerican: null,
            rationale: null,
          },
    );

    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      shortName: p.shortName,
      jersey: p.jersey,
      positionGroup: p.positionGroup,
      positionLabel: p.positionLabel,
      age: p.age,
      birthDate: p.birthDate ?? null,
      heightCm: p.heightCm,
      weightKg: p.weightKg,
      preferredFoot: p.preferredFoot ?? null,
      nationality: p.nationality,
      nationalityCode: p.nationalityCode,
      photoKey: p.photoKey && resolvePersonPhotoUrl(p.photoKey) ? p.photoKey : null,
      fallbackPhotoKey:
        p.fallbackPhotoKey && resolvePersonPhotoUrl(p.fallbackPhotoKey)
          ? p.fallbackPhotoKey
          : null,
      availability: fullAccess ? (p.availability ?? null) : null,
      injuryDetail: fullAccess ? (p.injuryDetail ?? null) : null,
      expectedReturn: fullAccess ? (p.expectedReturn ?? null) : null,
      stats: { ...p.stats },
      ...(p.seasonMetrics && p.seasonMetrics.length > 0 ? { seasonMetrics: p.seasonMetrics } : {}),
      ...(p.recentGames && p.recentGames.length > 0 ? { recentGames: p.recentGames } : {}),
      candidatePicks,
    };
  });

  return {
    coachName: entry.coach?.name ?? entry.coachName,
    coach: entry.coach
      ? {
          name: entry.coach.name,
          shortName: entry.coach.shortName ?? null,
          photoKey:
            entry.coach.photoKey && resolvePersonPhotoUrl(entry.coach.photoKey)
              ? entry.coach.photoKey
              : null,
          nationality: entry.coach.nationality ?? null,
          nationalityCode: entry.coach.nationalityCode ?? null,
          birthDate: entry.coach.birthDate ?? null,
          preferredFormation: entry.coach.preferredFormation ?? null,
          styleLabel: entry.coach.styleLabel ?? null,
          careerRecord: entry.coach.careerRecord ?? null,
        }
      : entry.coachName
        ? { name: entry.coachName }
        : null,
    updatedAt: formatIsoUpdatedEs(entry.updatedAt) ?? entry.updatedAt.slice(0, 10),
    players,
  };
}

const NATIONAL_SQUAD_POOL_LEAGUES: readonly ProductLeague[] = [
  "copa-del-mundo",
  "uefa-nations",
  "concacaf-nations",
  "copa-america",
  "eurocopa",
  "copa-oro",
  "copa-africana",
  "copa-asiatica",
];

const CLUB_SQUAD_POOL_LEAGUES: readonly ProductLeague[] = [
  "premier-league",
  "laliga",
  "bundesliga",
  "serie-a",
  "ligue-1",
  "liga-mx",
  "mls",
  "eredivisie",
  "liga-portugal",
  "brasileirao",
  "liga-argentina",
  "championship",
  "segunda-espana",
  "bundesliga-2",
  "serie-b",
  "ligue-2",
  "pro-league-belgica",
  "super-lig",
  "saudi-pro-league",
  "j1-league",
  "primera-a-colombia",
  "primera-chile",
  "ligapro-ecuador",
  "liga-1-peru",
  "brasileirao-b",
  "champions-league",
  "europa-league",
  "conference-league",
  "libertadores",
  "sudamericana",
  "caf-champions",
  "fa-cup",
  "carabao-cup",
  "dfb-pokal",
  "coppa-italia",
  "coupe-de-france",
  "copa-do-brasil",
];

const CLUB_AFFIX_TOKENS = new Set<string>([
  "fc",
  "cf",
  "sc",
  "ac",
  "ssc",
  "afc",
  "rcd",
  "rc",
  "as",
  "us",
  "ss",
  "uc",
  "bc",
  "jk",
  "sk",
  "fk",
  "bk",
  "if",
  "aif",
  "kv",
  "kaa",
  "krc",
  "rsc",
  "aj",
  "ogc",
  "sv",
  "tsv",
  "vfb",
  "vfl",
  "fsv",
  "sg",
  "cd",
  "ud",
  "sd",
  "ad",
  "ca",
  "cs",
  "ec",
  "se",
  "cr",
  "sl",
  "club",
]);

function normalizeSquadLookupKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function stripClubAffixTokens(slug: string): string {
  const parts = slug.split("-").filter((part) => part.length > 0 && !CLUB_AFFIX_TOKENS.has(part));
  const stripped = parts.join("-");
  return stripped.length >= 4 ? stripped : slug;
}

function buildSquadTeamKeys(slug: string, name: string): readonly string[] {
  const keys = new Set<string>();
  const addKey = (candidate: string) => {
    const norm = normalizeSquadLookupKey(candidate);
    if (!norm) return;
    keys.add(norm);
    const canon = SLUG_CANONICAL_ALIASES[norm];
    if (canon) keys.add(canon);
    const stripped = stripClubAffixTokens(canon ?? norm);
    if (stripped.length >= 4) {
      keys.add(stripped);
      const strippedCanon = SLUG_CANONICAL_ALIASES[stripped];
      if (strippedCanon) keys.add(strippedCanon);
    }
  };
  addKey(slug);
  if (name) addKey(name);
  return Array.from(keys);
}

function matchTeamInSquadFile(
  file: LeagueSquadsFile | null,
  team: SnapshotTeamRef,
): TeamSquadEntry | null {
  if (!file || file.teams.length === 0) return null;
  const withPlayers = file.teams.filter((t) => t.players.length > 0);
  if (withPlayers.length === 0) return null;

  const exact =
    withPlayers.find((t) => t.teamSlug === team.slug || t.teamId === team.id) ?? null;
  if (exact) return exact;

  const targetKeys = new Set(buildSquadTeamKeys(team.slug, team.name));
  for (const entry of withPlayers) {
    const entryKeys = buildSquadTeamKeys(entry.teamSlug, entry.teamName);
    if (entryKeys.some((k) => targetKeys.has(k))) {
      return entry;
    }
  }
  return null;
}

function findRawSquadEntry(
  leagueRaw: string,
  team: SnapshotTeamRef,
): TeamSquadEntry | null {
  const file = loadRawLeagueSquads(leagueRaw);
  const directEntry = matchTeamInSquadFile(file, team);
  if (directEntry) return directEntry;

  if (isNationalCompetition(leagueRaw)) {
    for (const poolLeague of NATIONAL_SQUAD_POOL_LEAGUES) {
      if (poolLeague === leagueRaw) continue;
      const match = matchTeamInSquadFile(loadRawLeagueSquads(poolLeague), team);
      if (match) return match;
    }
    return null;
  }

  if (isProductLeague(leagueRaw) && sportForLeague(asLeagueId(leagueRaw)) === "football" && leagueRaw !== "liga-f") {
    for (const poolLeague of CLUB_SQUAD_POOL_LEAGUES) {
      if (poolLeague === leagueRaw) continue;
      const match = matchTeamInSquadFile(loadRawLeagueSquads(poolLeague), team);
      if (match) return match;
    }
  }

  return null;
}

function loadTeamSquadSummary(
  leagueRaw: string,
  team: SnapshotTeamRef,
  fullAccess: boolean,
): TeamSquadSummary | null {
  const entry = findRawSquadEntry(leagueRaw, team);
  return entry ? mapSquadEntryToSummary(entry, fullAccess) : null;
}

export function playerExistsInSnapshots(
  leagueRaw: string,
  teamSlugOrId: string,
  playerSlugRaw: string,
): boolean {
  const team = findTeamRefInSnapshots(leagueRaw, teamSlugOrId);
  if (!team) return false;
  const entry = findRawSquadEntry(leagueRaw, team);
  if (!entry) return false;
  const targetSlug = playerSlugRaw.trim().toLowerCase();
  if (!targetSlug) return false;
  return entry.players.some((p) => p.slug.toLowerCase() === targetSlug);
}

export function loadPlayerProfile(
  leagueRaw: string,
  teamSlugOrId: string,
  playerSlugRaw: string,
  options: { fullAccess: boolean },
): PlayerProfileData | null {
  const teamProfile = loadTeamProfile(leagueRaw, teamSlugOrId, options);
  if (!teamProfile || !teamProfile.squad) return null;
  const targetSlug = playerSlugRaw.trim().toLowerCase();
  const player =
    teamProfile.squad.players.find((p) => p.slug.toLowerCase() === targetSlug) ?? null;
  if (!player) return null;

  const teammates = teamProfile.squad.players
    .filter((p) => p.slug !== player.slug)
    .slice(0, 12)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      shortName: p.shortName,
      jersey: p.jersey,
      positionGroup: p.positionGroup,
      photoKey: p.photoKey && resolvePersonPhotoUrl(p.photoKey) ? p.photoKey : null,
      fallbackPhotoKey:
        p.fallbackPhotoKey && resolvePersonPhotoUrl(p.fallbackPhotoKey)
          ? p.fallbackPhotoKey
          : null,
      href: canonicalPlayerHref(teamProfile.league, teamProfile.team.slug, p.slug),
    }));

  return {
    league: teamProfile.league,
    leagueLabel: teamProfile.leagueLabel,
    sport: teamProfile.sport,
    seasonLabel: teamProfile.seasonLabel,
    updatedAt: teamProfile.squad.updatedAt || teamProfile.updatedAt,
    team: { ...teamProfile.team },
    coachName: teamProfile.squad.coachName,
    coach: teamProfile.squad.coach ?? null,
    player,
    picksLocked: !options.fullAccess,
    lastMatch: teamProfile.recentMatches[0] ?? null,
    nextFixture: teamProfile.upcomingFixtures[0] ?? null,
    teamRecentMatches: teamProfile.recentMatches.slice(0, 5),
    teammates,
  };
}

let nbaPropsFileCache: { mtimeMs: number; seeds: NbaPlayerPropSeed[] } | null = null;

function readCachedNbaPropSeeds(): NbaPlayerPropSeed[] {
  const nbaFile = path.join(resolveSnapshotsRoot(), "nba", "player-props.json");
  const mtimeMs = getCachedFileMtimeMs(nbaFile);
  if (mtimeMs <= 0) return [];
  try {
    if (nbaPropsFileCache && nbaPropsFileCache.mtimeMs === mtimeMs) {
      return nbaPropsFileCache.seeds;
    }
    const raw = JSON.parse(fs.readFileSync(nbaFile, "utf8")) as
      | NbaPlayerPropSeed[]
      | { seeds?: NbaPlayerPropSeed[] };
    const seeds = unambiguousNbaSeeds(Array.isArray(raw) ? raw : Array.isArray(raw.seeds) ? raw.seeds : []);
    nbaPropsFileCache = { mtimeMs, seeds };
    return seeds;
  } catch (err) {
    void err;
    return [];
  }
}

const squadTeamsBySlugCache = new WeakMap<
  LeagueSquadsFile,
  ReadonlyMap<string, TeamSquadEntry>
>();

function getSquadTeamsBySlug(
  squadsFile: LeagueSquadsFile,
): ReadonlyMap<string, TeamSquadEntry> {
  const cached = squadTeamsBySlugCache.get(squadsFile);
  if (cached) return cached;
  const bySlug = new Map<string, TeamSquadEntry>();
  for (const team of squadsFile.teams) {
    if (!bySlug.has(team.teamSlug)) {
      bySlug.set(team.teamSlug, team);
    }
  }
  squadTeamsBySlugCache.set(squadsFile, bySlug);
  return bySlug;
}

export function loadLeaguePlayerProps(games: readonly PlatformGame[]): PlayerPropItem[] {
  const items: PlayerPropItem[] = [];
  const soccerUpcoming = games
    .filter((g) => g.sport === "football" && g.status !== "FT")
    .slice(0, 36);

  const seenIds = new Set<string>();
  const squadsByLeague = new Map<string, LeagueSquadsFile | null>();

  for (const game of soccerUpcoming) {
    let squadsFile = squadsByLeague.get(game.league);
    if (squadsFile === undefined) {
      squadsFile = loadRawLeagueSquads(game.league);
      squadsByLeague.set(game.league, squadsFile);
    }
    if (!squadsFile) continue;

    const sides: Array<{
      slug: string;
      name: string;
      opponent: string;
    }> = [
      { slug: game.home.slug, name: game.home.name, opponent: game.away.shortName },
      { slug: game.away.slug, name: game.away.name, opponent: game.home.shortName },
    ];

    const teamsBySlug = getSquadTeamsBySlug(squadsFile);
    for (const side of sides) {
      const teamEntry = teamsBySlug.get(side.slug);
      if (!teamEntry) continue;

      let pickedForSide = 0;
      for (const player of teamEntry.players) {
        if (pickedForSide >= 3) break;
        const primary =
          player.candidatePicks.find(
            (pk) =>
              pk.line != null &&
              (pk.marketKey === "player_sot" ||
                pk.marketKey === "player_shots" ||
                pk.marketKey === "player_saves" ||
                pk.marketKey === "player_goal_or_assist"),
          ) ?? player.candidatePicks.find((pk) => pk.line != null);

        if (!primary || primary.line == null) continue;

        const baseLine = primary.line;
        const step = 0.5;
        const minLine = 0.5;
        const maxLine = Math.max(baseLine + 1.5, Math.round((baseLine + 2) * 10) / 10);
        const priorRefProb = 0.52 * primary.p + 0.48 * 0.5;
        const overRef = Math.min(0.88, Math.max(0.14, priorRefProb));
        const marketOverDecimal = Math.max(
          1.12,
          Math.min(8.5, Math.round((1 / (overRef * 1.03)) * 100) / 100),
        );
        const marketUnderDecimal = Math.max(
          1.12,
          Math.min(8.5, Math.round((1 / ((1 - overRef) * 1.03)) * 100) / 100),
        );

        const propId = `prop:${game.id}:${side.slug}:${player.slug}:${primary.marketKey}`;
        if (seenIds.has(propId)) continue;
        seenIds.add(propId);

        items.push({
          id: propId,
          league: game.league,
          leagueLabel: LEAGUE_LABELS[game.league as ProductLeague] ?? game.league,
          gameId: game.id,
          matchLabel: `${game.away.shortName} @ ${game.home.shortName}`,
          kickoffLocal: game.kickoffLocal,
          player: player.name,
          teamSlug: side.slug,
          teamName: side.name,
          position: player.positionGroup,
          statLabel: primary.marketLabel,
          baseLine,
          step,
          minLine,
          maxLine,
          projectionMean: primary.projectionMean,
          projectionSd: primary.projectionSd,
          engineName: "Tachyon Player Lab",
          marketOverDecimal,
          marketUnderDecimal,
          last10: [],
          contextNote: `${primary.rationale} Frente a ${side.opponent}.`,
        });
        pickedForSide += 1;
      }
    }
  }

  const nbaUpcoming = games
    .filter((g) => g.sport === "basketball" && g.league === "nba" && g.status !== "FT")
    .slice(0, 24);
  if (nbaUpcoming.length > 0) {
    const seeds = readCachedNbaPropSeeds();
    if (seeds.length > 0) {
      try {
        const byTeamSlug = new Map<string, NbaPlayerPropSeed[]>();
        for (const s of seeds) {
          if (!s || typeof s.player !== "string" || typeof s.teamSlug !== "string") continue;
          const k = s.teamSlug.trim().toLowerCase();
          const bucket = byTeamSlug.get(k) ?? [];
          bucket.push(s);
          byTeamSlug.set(k, bucket);
        }

        for (const game of nbaUpcoming) {
          const sides = [
            { slug: game.home.slug, name: game.home.name, opponent: game.away.shortName },
            { slug: game.away.slug, name: game.away.name, opponent: game.home.shortName },
          ];
          for (const side of sides) {
            const teamSeeds = byTeamSlug.get(side.slug.toLowerCase()) ?? [];
            let picked = 0;
            for (const seed of teamSeeds) {
              if (picked >= 3) break;
              if (!Number.isFinite(seed.baseLine) || !Number.isFinite(seed.projectionMean)) continue;
              const playerSlug = seed.player
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, "-")
                .replace(/^-|-$/g, "");
              const propId = `prop:${game.id}:${side.slug}:${playerSlug}:${seed.statKey}`;
              if (seenIds.has(propId)) continue;
              seenIds.add(propId);
              const wideStat = seed.statKey === "pts" || seed.statKey === "pra";
              const range = wideStat ? 4 : 2;
              items.push({
                id: propId,
                league: game.league,
                leagueLabel: LEAGUE_LABELS[game.league as ProductLeague] ?? "NBA",
                gameId: game.id,
                matchLabel: `${game.away.shortName} @ ${game.home.shortName}`,
                kickoffLocal: game.kickoffLocal,
                player: seed.player,
                teamSlug: side.slug,
                teamName: side.name,
                position: seed.position || "NBA",
                statLabel: seed.statLabel,
                baseLine: seed.baseLine,
                step: wideStat ? 1 : 0.5,
                minLine: Math.max(0.5, Math.round((seed.baseLine - range) * 10) / 10),
                maxLine: Math.round((seed.baseLine + range) * 10) / 10,
                projectionMean: seed.projectionMean,
                projectionSd: Math.max(0.6, seed.projectionSd),
                engineName: "Tachyon NBA Lab",
                marketOverDecimal: 1.91,
                marketUnderDecimal: 1.91,
                last10: Array.isArray(seed.last10) ? seed.last10.slice(0, 10) : [],
                contextNote: `Registro real últimos ${Math.min(10, seed.last10?.length ?? 0)} juegos frente a ${side.opponent}.`,
              });
              picked += 1;
            }
          }
        }
      } catch (err) {
        void err;
      }
    }
  }

  return items.slice(0, 140);
}

export interface ServerStandingsSplitRow {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: Array<"G" | "E" | "P">;
}

export interface ServerLeagueStandingsMeta {
  formBySlug: Record<string, Array<"G" | "E" | "P">>;
  homeBySlug: Record<string, ServerStandingsSplitRow>;
  awayBySlug: Record<string, ServerStandingsSplitRow>;
}

const standingsMetaCache = new Map<
  string,
  { readonly stamp: string; readonly value: ServerLeagueStandingsMeta | null }
>();

function leagueStandingsMetaStamp(league: ProductLeague): string {
  const root = resolveSnapshotsRoot();
  const leagueDir = path.join(root, league);
  const latestM = getCachedFileMtimeMs(path.join(leagueDir, "latest.json"));
  const srM = getCachedFileMtimeMs(path.join(leagueDir, "season-results.json"));
  const histSidecarM = getCachedFileMtimeMs(path.join(leagueDir, HISTORY_TEAMS_FILE));
  const dirM = getCachedFileMtimeMs(leagueDir);
  const histFilename = HISTORY_FILENAME_OVERRIDES[league] ?? `${league}.jsonl`;
  const histM = getCachedFileMtimeMs(path.join(resolveHistoryRoot(), histFilename));
  return `${root}|${league}|${latestM}|${srM}|${histSidecarM}|${dirM}|${histM}`;
}

export function clearTeamProfileCachesForTests(): void {
  historyCache.clear();
  datedFileListCache.clear();
  datedSnapshotsCache.clear();
  historyTeamsCache.clear();
  teamInjuriesByLeagueCache.clear();
  standingsMetaCache.clear();
  nbaPropsFileCache = null;
  clearSnapshotSidecarsCachesForTests();
}

export function hasWarmLeagueStandingsMetaCache(leagueRaw: string): boolean {
  if (!isProductLeague(leagueRaw)) return true;
  const cached = standingsMetaCache.get(leagueRaw);
  if (!cached) return false;
  return cached.stamp === leagueStandingsMetaStamp(leagueRaw);
}

export function loadLeagueStandingsMeta(leagueRaw: string): ServerLeagueStandingsMeta | null {
  if (!isProductLeague(leagueRaw)) return null;
  const stamp = leagueStandingsMetaStamp(leagueRaw);
  const cached = standingsMetaCache.get(leagueRaw);
  if (cached && cached.stamp === stamp) {
    return cached.value;
  }

  const snapshot = loadRawLeagueSnapshot(leagueRaw);
  if (!snapshot || !snapshot.standings || snapshot.standings.length === 0) {
    standingsMetaCache.set(leagueRaw, { stamp, value: null });
    return null;
  }

  const sport = toDisplaySport(sportForLeague(asLeagueId(leagueRaw)));
  const hasDraw = sportHasDraw(sport);
  const winPoints = hasDraw ? 3 : 2;
  const { byCanonical } = buildTeamMap(snapshot);

  const emptySplit = (): ServerStandingsSplitRow => ({
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    points: 0,
    form: [],
  });

  const formBySlug: Record<string, Array<"G" | "E" | "P">> = {};
  const homeBySlug: Record<string, ServerStandingsSplitRow> = {};
  const awayBySlug: Record<string, ServerStandingsSplitRow> = {};

  const snapshotFormBySlug: Record<string, Array<"G" | "E" | "P">> = {};
  for (const row of snapshot.standings) {
    const slug = slugFromTeamId(row.teamId);
    formBySlug[slug] = [];
    homeBySlug[slug] = emptySplit();
    awayBySlug[slug] = emptySplit();
    if (Array.isArray(row.form) && row.form.length > 0) {
      snapshotFormBySlug[slug] = row.form.map((t) => (t === "W" ? "G" : t === "L" ? "P" : "E"));
    }
  }

  const refDateMs = Date.parse(snapshot.updatedAt) || Date.now();
  const seasonWindowMs = 240 * 86_400_000;
  const deduped = new Map<
    string,
    { sortKey: string; homeSlug: string; awaySlug: string; hs: number; as: number }
  >();

  for (const h of loadRecentHistoryEntries(leagueRaw)) {
    const matchesSeason = h.season && snapshot.season ? h.season === snapshot.season : false;
    const dateMs = Date.parse(`${h.date}T12:00:00Z`);
    const withinWindow =
      Number.isFinite(dateMs) &&
      refDateMs - dateMs <= seasonWindowMs &&
      refDateMs - dateMs >= -7 * 86_400_000;
    if (!matchesSeason && !withinWindow) continue;

    const hCanon = canonicalSlug(h.homeTeam);
    const aCanon = canonicalSlug(h.awayTeam);
    const hRef = byCanonical.get(hCanon);
    const aRef = byCanonical.get(aCanon);
    if (!hRef && !aRef) continue;

    const key = `${h.date}|${hCanon}|${aCanon}`;
    deduped.set(key, {
      sortKey: `${h.date}T12:00:00Z`,
      homeSlug: hRef?.slug ?? hCanon,
      awaySlug: aRef?.slug ?? aCanon,
      hs: h.homeScore,
      as: h.awayScore,
    });
  }

  for (const s of loadSeasonResultsEntries(leagueRaw)) {
    const hCanon = canonicalSlug(s.homeTeam);
    const aCanon = canonicalSlug(s.awayTeam);
    const hRef = byCanonical.get(hCanon);
    const aRef = byCanonical.get(aCanon);
    if (!hRef && !aRef) continue;

    const key = `${s.date}|${hCanon}|${aCanon}`;
    deduped.set(key, {
      sortKey: s.startTime || `${s.date}T12:00:00Z`,
      homeSlug: hRef?.slug ?? hCanon,
      awaySlug: aRef?.slug ?? aCanon,
      hs: s.homeScore,
      as: s.awayScore,
    });
  }

  for (const snap of loadLeagueDatedSnapshots(leagueRaw, snapshot)) {
    for (const g of snap.games) {
      if (g.status !== "final" || !g.result) continue;
      const hCanon = canonicalSlug(g.home.id);
      const aCanon = canonicalSlug(g.away.id);
      const hRef = byCanonical.get(hCanon);
      const aRef = byCanonical.get(aCanon);
      const date = g.startTime.slice(0, 10);
      const key = `${date}|${hCanon}|${aCanon}`;
      deduped.set(key, {
        sortKey: g.startTime,
        homeSlug: hRef?.slug ?? slugFromTeamId(g.home.id),
        awaySlug: aRef?.slug ?? slugFromTeamId(g.away.id),
        hs: g.result.home,
        as: g.result.away,
      });
    }
  }

  const chronological = [...deduped.values()].sort((a, b) => a.sortKey.localeCompare(b.sortKey));

  for (const m of chronological) {
    const hRes: "G" | "E" | "P" = m.hs > m.as ? "G" : m.hs < m.as ? "P" : "E";
    const aRes: "G" | "E" | "P" = m.as > m.hs ? "G" : m.as < m.hs ? "P" : "E";

    if (formBySlug[m.homeSlug]) {
      formBySlug[m.homeSlug] = [...formBySlug[m.homeSlug]!, hRes].slice(-5);
    }
    if (formBySlug[m.awaySlug]) {
      formBySlug[m.awaySlug] = [...formBySlug[m.awaySlug]!, aRes].slice(-5);
    }

    const hSplit = homeBySlug[m.homeSlug];
    if (hSplit) {
      hSplit.played += 1;
      hSplit.goalsFor += m.hs;
      hSplit.goalsAgainst += m.as;
      if (hRes === "G") {
        hSplit.won += 1;
        hSplit.points += winPoints;
      } else if (hRes === "E") {
        hSplit.drawn += 1;
        if (hasDraw) hSplit.points += 1;
      } else {
        hSplit.lost += 1;
      }
      hSplit.form = [...hSplit.form, hRes].slice(-5);
    }

    const aSplit = awayBySlug[m.awaySlug];
    if (aSplit) {
      aSplit.played += 1;
      aSplit.goalsFor += m.as;
      aSplit.goalsAgainst += m.hs;
      if (aRes === "G") {
        aSplit.won += 1;
        aSplit.points += winPoints;
      } else if (aRes === "E") {
        aSplit.drawn += 1;
        if (hasDraw) aSplit.points += 1;
      } else {
        aSplit.lost += 1;
      }
      aSplit.form = [...aSplit.form, aRes].slice(-5);
    }
  }

  for (const [slug, snapForm] of Object.entries(snapshotFormBySlug)) {
    if (snapForm.length > (formBySlug[slug]?.length ?? 0)) {
      formBySlug[slug] = snapForm.slice(-5);
    }
  }

  const result: ServerLeagueStandingsMeta = { formBySlug, homeBySlug, awayBySlug };
  standingsMetaCache.set(leagueRaw, { stamp, value: result });
  return result;
}

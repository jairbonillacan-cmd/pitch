import { z } from "zod";
import { asGameId, asLeagueId, asSeasonId, type GameDTO, type Team } from "@pitchlab/contracts";
import type { FootballTeamRateInput } from "@pitchlab/engines-reference";
import { listAllTeamsForLeague, resolveCanonicalTeam, UnmappedTeamError, type TeamLeague } from "../mappings.js";
import { nameSimilarity } from "./football-data-merge.js";
import type { NormalizedOpenFootballSeason } from "./openfootball.js";

export const BZZOIRO_SEASON_BASE_URL = "https://sports.bzzoiro.com";

const BzSeasonEventSchema = z.object({
  id: z.number().int().positive(),
  season_id: z.number().int().nullable().optional(),
  home_team: z.string().min(1),
  away_team: z.string().min(1),
  event_date: z.string().min(10),
  status: z.string().min(1),
  home_score: z.number().int().nullable().optional(),
  away_score: z.number().int().nullable().optional(),
  round_number: z.number().int().nullable().optional(),
  round_name: z.string().nullable().optional(),
  stage_name: z.string().nullable().optional(),
});
export type BzSeasonEvent = z.infer<typeof BzSeasonEventSchema>;

const BzPageSchema = z.object({
  results: z.array(z.unknown()).default([]),
  next: z.string().nullable().optional(),
});

export type BzFetchJson = (url: string) => Promise<unknown>;

export function createBzzoiroFetchJson(token: string): BzFetchJson {
  return async (url) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const res = await fetch(url, {
        headers: { Authorization: `Token ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 1_000 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`Bzzoiro respondió ${res.status}`);
      return res.json();
    }
    throw new Error("Bzzoiro no respondió tras 3 intentos");
  };
}

function isoDay(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export async function fetchBzzoiroSeasonEvents(options: {
  leagueIds: readonly number[];
  referenceDate: string;
  fetchJson: BzFetchJson;
  backDays?: number;
  aheadDays?: number;
}): Promise<BzSeasonEvent[]> {
  const refMs = Date.parse(`${options.referenceDate}T12:00:00Z`);
  const from = isoDay(refMs - (options.backDays ?? 240) * 86_400_000);
  const to = isoDay(refMs + (options.aheadDays ?? 28) * 86_400_000);
  const byId = new Map<number, BzSeasonEvent>();
  for (const leagueId of options.leagueIds) {
    let url: string | null =
      `${BZZOIRO_SEASON_BASE_URL}/api/v2/events/?league=${leagueId}&date_from=${from}&date_to=${to}&limit=200`;
    for (let page = 0; url && page < 10; page += 1) {
      if (!url.startsWith(`${BZZOIRO_SEASON_BASE_URL}/`)) throw new Error("Paginación de Bzzoiro fuera del dominio esperado");
      const parsed = BzPageSchema.parse(await options.fetchJson(url));
      for (const raw of parsed.results) {
        const ev = BzSeasonEventSchema.safeParse(raw);
        if (ev.success) byId.set(ev.data.id, ev.data);
      }
      url = parsed.next ?? null;
    }
  }
  const events = [...byId.values()];
  return keepCurrentSeason(events, refMs);
}

export function keepCurrentSeason(events: readonly BzSeasonEvent[], refMs: number): BzSeasonEvent[] {
  if (events.length === 0) return [];
  const nearest = [...events].sort(
    (a, b) => Math.abs(Date.parse(a.event_date) - refMs) - Math.abs(Date.parse(b.event_date) - refMs),
  )[0]!;
  const seasonId = nearest.season_id ?? null;
  return events
    .filter((ev) => seasonId === null || ev.season_id === seasonId)
    .sort((a, b) => a.event_date.localeCompare(b.event_date));
}

export function mapBzzoiroStatus(ev: BzSeasonEvent): GameDTO["status"] | null {
  const s = ev.status.toLowerCase().replace(/[^a-z]/g, "");
  const hasScore = [ev.home_score, ev.away_score].every((v) => typeof v === "number" && Number.isSafeInteger(v) && v >= 0);
  if (s === "finished" || s === "ended" || s === "aet" || s === "ap" || s === "awarded") return hasScore ? "final" : null;
  if (s === "postponed" || s === "suspended" || s === "interrupted" || s === "delayed") return "postponed";
  if (s === "canceled" || s === "cancelled" || s === "abandoned") return "canceled";
  if (s === "notstarted" || s === "scheduled" || s === "tbd") return "scheduled";
  return ["live", "inprogress", "firsthalf", "secondhalf", "halftime", "break", "extratime", "penalties"].includes(s) ? "in_progress" : null;
}

const STAGE_LABELS_ES: Readonly<Record<string, string>> = {
  "play-in": "Play-in",
  playin: "Play-in",
  "round of 16": "Octavos de final",
  "quarterfinals": "Cuartos de final",
  "quarter-finals": "Cuartos de final",
  "semifinals": "Semifinales",
  "semi-finals": "Semifinales",
  final: "Final",
};

function isPlayoffEvent(ev: BzSeasonEvent): boolean {
  const name = (ev.round_name ?? "").trim();
  if (name) return true;
  const stage = (ev.stage_name ?? "").toLowerCase();
  return stage !== "" && !stage.includes("regular") && !stage.includes("league phase");
}

function roundLabel(ev: BzSeasonEvent, week: number): string {
  if (!isPlayoffEvent(ev)) return `Jornada ${week}`;
  const raw = (ev.round_name || ev.stage_name || "").trim();
  return STAGE_LABELS_ES[raw.toLowerCase()] ?? raw;
}

export interface BzzoiroSeasonConfig {
  league: TeamLeague;
  seasonId: string;
  seasonLabel: string;
  idStyle: { kind: "matchday"; prefix: string } | { kind: "liga-mx"; prefix: string };
  playoffPeriodLabel?: string;
  venueFor?: (homeTeamId: string) => string | undefined;
  defaultVenue: string;
}

export interface KnownGameRef {
  id: string;
  homeId: string;
  awayId: string;
  startTime: string;
}

export interface BzzoiroSeasonReport {
  events: number;
  games: number;
  unmappedTeams: string[];
  reusedIds: number;
}

export const BZZOIRO_TEAM_ALIASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  bundesliga: { "Borussia M'gladbach": "borussia-monchengladbach" },
};

function buildTeamResolver(league: TeamLeague) {
  const catalog = listAllTeamsForLeague(league);
  const catalogById = new Map(catalog.map((t) => [String(t.id), t]));
  const aliases = BZZOIRO_TEAM_ALIASES[league] ?? {};
  const cache = new Map<string, Team | null>();
  const fromCatalog = (t: Team): Team => {
    try {
      const full = resolveCanonicalTeam(league, t.name);
      return String(full.id) === String(t.id) ? full : t;
    } catch (inner) {
      if (!(inner instanceof UnmappedTeamError)) throw inner;
      return t;
    }
  };
  return (rawName: string): Team | null => {
    if (cache.has(rawName)) return cache.get(rawName) ?? null;
    let team: Team | null = null;
    const aliasSlug = aliases[rawName];
    const aliasTeam = aliasSlug ? catalogById.get(`${league}.${aliasSlug}`) : undefined;
    if (aliasTeam) {
      team = fromCatalog(aliasTeam);
    } else {
      try {
        const resolved = resolveCanonicalTeam(league, rawName);
        if (catalog.length === 0 || catalogById.has(String(resolved.id))) team = resolved;
      } catch (err) {
        if (!(err instanceof UnmappedTeamError)) throw err;
      }
    }
    if (!team) {
      let best: { t: Team; s: number } | null = null;
      let runnerUp = 0;
      for (const t of catalog) {
        const s = Math.max(nameSimilarity(rawName, t.name), nameSimilarity(rawName, t.shortName));
        if (!best || s > best.s) {
          runnerUp = best?.s ?? 0;
          best = { t, s };
        } else if (s > runnerUp) {
          runnerUp = s;
        }
      }
      if (best && best.s >= 1 && runnerUp < 1) team = fromCatalog(best.t);
    }
    cache.set(rawName, team);
    return team;
  };
}

const REUSABLE_GAME_ID_RE = /^[a-zA-Z0-9._-]{3,}$/;

function findKnownId(known: readonly KnownGameRef[], homeId: string, awayId: string, startMs: number): string | null {
  let best: { id: string; diff: number } | null = null;
  for (const k of known) {
    if (k.homeId !== homeId || k.awayId !== awayId || !REUSABLE_GAME_ID_RE.test(k.id)) continue;
    const diff = Math.abs(Date.parse(k.startTime) - startMs);
    if (!Number.isFinite(diff) || diff > 4 * 86_400_000) continue;
    if (!best || diff < best.diff) best = { id: k.id, diff };
  }
  return best?.id ?? null;
}

export function normalizeBzzoiroSeason(
  events: readonly BzSeasonEvent[],
  config: BzzoiroSeasonConfig,
  options: { referenceDate: string; knownGames?: readonly KnownGameRef[]; observedAt?: string },
): { season: NormalizedOpenFootballSeason; report: BzzoiroSeasonReport } {
  if (events.length === 0) throw new Error(`Bzzoiro no devolvió partidos de ${config.league}.`);
  const refMs = Date.parse(`${options.referenceDate}T12:00:00Z`);
  const observedAt = options.observedAt ?? new Date(refMs).toISOString();
  const resolveTeam = buildTeamResolver(config.league);
  const known = options.knownGames ?? [];
  const unmapped = new Set<string>();
  const usedIds = new Set<string>();
  let reusedIds = 0;
  let lastRegularWeek = 0;

  const allGames: GameDTO[] = [];
  for (const ev of events) {
    const home = resolveTeam(ev.home_team);
    const away = resolveTeam(ev.away_team);
    if (!home) unmapped.add(ev.home_team);
    if (!away) unmapped.add(ev.away_team);
    if (!home || !away) continue;

    const playoff = isPlayoffEvent(ev);
    const week = ev.round_number ?? (playoff ? lastRegularWeek + 1 : 1);
    if (!playoff) lastRegularWeek = Math.max(lastRegularWeek, week);
    const startMs = Date.parse(ev.event_date);
    const startTime = new Date(startMs).toISOString();
    const status = mapBzzoiroStatus(ev);
    if (!status) continue;
    const homeSlug = String(home.id).split(".")[1]!;
    const awaySlug = String(away.id).split(".")[1]!;

    const reused = findKnownId(known, String(home.id), String(away.id), startMs);
    let id: string;
    if (reused && !usedIds.has(reused)) {
      id = reused;
      reusedIds += 1;
    } else if (config.idStyle.kind === "matchday") {
      id = `${config.idStyle.prefix}-md${week}-${homeSlug}-${awaySlug}`;
      if (usedIds.has(id)) id = `${id}-bz${ev.id}`;
    } else {
      id = `${config.idStyle.prefix}-${playoff ? "lg" : `j${week}`}-${homeSlug}-${awaySlug}-bz${ev.id}`;
    }
    usedIds.add(id);

    const game: GameDTO = {
      id: asGameId(id),
      league: asLeagueId(config.league),
      season: asSeasonId(config.seasonId),
      week,
      round: roundLabel(ev, week),
      startTime,
      status,
      home,
      away,
      venue: config.venueFor?.(String(home.id)) ?? config.defaultVenue,
      neutralSite: false,
    };
    if (status === "final" && typeof ev.home_score === "number" && typeof ev.away_score === "number") {
      game.result = { home: ev.home_score, away: ev.away_score, observedAt, source: "bzzoiro" };
    }
    allGames.push(game);
  }

  if (allGames.length === 0) {
    throw new Error(`Bzzoiro: ningún partido de ${config.league} se pudo mapear (${[...unmapped].join(", ")}).`);
  }

  const weeks = [...new Set(allGames.map((g) => g.week ?? 0))].sort((a, b) => a - b);
  const open = weeks.filter((w) =>
    allGames.some(
      (g) =>
        g.week === w &&
        g.status !== "final" &&
        g.status !== "canceled" &&
        g.status !== "postponed" &&
        Date.parse(g.startTime) >= refMs - 3 * 86_400_000,
    ),
  );
  const activeMatchday = open[0] ?? weeks[weeks.length - 1] ?? 1;
  const activeRoundGames = allGames
    .filter((g) => g.week === activeMatchday)
    .sort((a, b) => a.startTime.localeCompare(b.startTime));
  const sample = activeRoundGames[0];
  const playoffActive = Boolean(sample && sample.round && !sample.round.startsWith("Jornada"));
  const periodLabel = playoffActive
    ? config.playoffPeriodLabel
      ? `${config.playoffPeriodLabel} · ${sample!.round}`
      : sample!.round!
    : `Jornada ${activeMatchday}`;

  const stats = new Map<string, { gf: number; ga: number; gp: number }>();
  const catalog = listAllTeamsForLeague(config.league);
  for (const t of catalog) stats.set(String(t.id), { gf: 0, ga: 0, gp: 0 });
  for (const g of allGames) {
    if (g.status !== "final" || !g.result || Date.parse(g.startTime) >= refMs) continue;
    if ((g.week ?? 0) >= activeMatchday && !playoffActive) continue;
    const h = stats.get(String(g.home.id));
    const a = stats.get(String(g.away.id));
    if (h) {
      h.gf += g.result.home;
      h.ga += g.result.away;
      h.gp += 1;
    }
    if (a) {
      a.gf += g.result.away;
      a.ga += g.result.home;
      a.gp += 1;
    }
  }
  const teamRateInputs: FootballTeamRateInput[] = catalog.map((t) => {
    const st = stats.get(String(t.id)) ?? { gf: 0, ga: 0, gp: 0 };
    return {
      teamId: t.id,
      name: t.name,
      shortName: t.shortName,
      code: t.code,
      goalsFor: st.gf,
      goalsAgainst: st.ga,
      gamesPlayed: st.gp,
    };
  });

  return {
    season: {
      seasonId: config.seasonId,
      seasonLabel: config.seasonLabel,
      activeMatchday,
      periodLabel,
      allGames,
      activeRoundGames,
      teamRateInputs,
    },
    report: { events: events.length, games: allGames.length, unmappedTeams: [...unmapped].sort(), reusedIds },
  };
}

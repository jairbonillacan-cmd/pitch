import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { z } from "zod";
import {
  asGameId,
  asLeagueId,
  asSeasonId,
  parseStrictFiniteNumber,
  type GameDTO,
} from "@pitchlab/contracts";
import type { FootballTeamRateInput } from "@pitchlab/engines-reference";
import { listAllTeamsForLeague, resolveCanonicalTeam } from "../mappings.js";
import type { NormalizedLigaMxSeason } from "./api-football.js";
export const ESPN_LIGA_MX_SCOREBOARD =
  "https://site.api.espn.com/apis/site/v2/sports/soccer/mex.1/scoreboard";
export const LIGA_MX_REGULAR_ROUNDS = 17;
const SAFE_DAY_KEY_RE = /^\d{8}$/;
const SAFE_ESPN_ID_RE = /^\d{1,20}$/;
export function resolveSafeEspnCachePath(rootDir: string, relativePath: string): string {
  if (!relativePath || relativePath.includes("..") || relativePath.includes("\0")) {
    throw new Error(`Ruta de caché ESPN insegura rechazada: ${relativePath}`);
  }
  const resolvedRoot = resolve(rootDir);
  const resolvedTarget = resolve(resolvedRoot, relativePath);
  if (!resolvedTarget.startsWith(resolvedRoot + sep)) {
    throw new Error(`Escape de directorio en caché ESPN bloqueado: ${relativePath}`);
  }
  return resolvedTarget;
}
const EspnEventSchema = z.object({
  id: z.string().regex(SAFE_ESPN_ID_RE),
  date: z.string().min(10),
  status: z.object({ type: z.object({ name: z.string(), completed: z.boolean().optional() }) }),
  competitions: z
    .array(
      z.object({
        venue: z.object({ fullName: z.string().optional() }).optional(),
        competitors: z
          .array(
            z.object({
              homeAway: z.enum(["home", "away"]),
              score: z.string().optional(),
              team: z.object({ displayName: z.string() }),
            }),
          )
          .length(2),
      }),
    )
    .min(1),
});
export type EspnLigaMxEvent = z.infer<typeof EspnEventSchema>;
const ScoreboardSchema = z.object({
  leagues: z
    .array(
      z.object({
        season: z.object({ year: z.number().int(), displayName: z.string().optional() }).optional(),
        calendar: z.array(z.string()).optional(),
      }),
    )
    .optional(),
  events: z.array(z.unknown()).optional(),
});
export type FetchJson = (url: string) => Promise<unknown>;
const defaultFetchJson: FetchJson = async (url) => {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`ESPN respondió ${res.status} para ${url}`);
  return res.json();
};
function dayKey(isoDate: string): string {
  return isoDate.slice(0, 10).replaceAll("-", "");
}

function parseEvents(payload: unknown): EspnLigaMxEvent[] {
  const parsed = ScoreboardSchema.parse(payload);
  const out: EspnLigaMxEvent[] = [];
  for (const raw of parsed.events ?? []) {
    const ev = EspnEventSchema.safeParse(raw);
    if (ev.success) out.push(ev.data);
  }
  return out;
}

export async function fetchEspnLigaMxSeason(options: {
  cacheDir: string;
  referenceDate: string;
  horizonDays?: number;
  fetchJson?: FetchJson;
}): Promise<{ seasonYear: number; seasonLabel: string; events: EspnLigaMxEvent[] }> {
  const fetchJson = options.fetchJson ?? defaultFetchJson;
  const horizon = options.horizonDays ?? 21;
  const limitDay = dayKey(
    new Date(Date.parse(`${options.referenceDate}T12:00:00Z`) + horizon * 86_400_000).toISOString(),
  );
  const todayKey = dayKey(options.referenceDate);
  const root = ScoreboardSchema.parse(await fetchJson(ESPN_LIGA_MX_SCOREBOARD));
  const league = root.leagues?.[0];
  const seasonYear =
    league?.season?.year ?? parseStrictFiniteNumber(options.referenceDate.slice(0, 4)) ?? Number.NaN;
  if (!Number.isInteger(seasonYear) || seasonYear < 1990 || seasonYear > 2100) {
    throw new Error(`Año de temporada ESPN fuera de rango: ${String(seasonYear)}`);
  }
  if (!SAFE_DAY_KEY_RE.test(todayKey) || !SAFE_DAY_KEY_RE.test(limitDay)) {
    throw new Error(`Fecha de referencia inválida para calendario ESPN: ${options.referenceDate}`);
  }
  const calendar = (league?.calendar ?? [])
    .map(dayKey)
    .filter((d) => SAFE_DAY_KEY_RE.test(d) && d <= limitDay);
  const cacheRoot = resolveSafeEspnCachePath(options.cacheDir, join("espn-liga-mx", String(seasonYear)));
  mkdirSync(cacheRoot, { recursive: true });
  const byId = new Map<string, EspnLigaMxEvent>();
  for (const day of [...new Set(calendar)].sort()) {
    const file = resolveSafeEspnCachePath(cacheRoot, `${day}.json`);
    const closed = day < todayKey && Number.parseInt(todayKey, 10) - Number.parseInt(day, 10) > 1;
    let payload: unknown;
    if (closed && existsSync(file)) {
      payload = JSON.parse(readFileSync(file, "utf8"));
    } else {
      payload = await fetchJson(`${ESPN_LIGA_MX_SCOREBOARD}?dates=${day}`);
      writeFileSync(file, JSON.stringify(payload), "utf8");
    }
    for (const ev of parseEvents(payload)) byId.set(ev.id, ev);
  }
  const label = league?.season?.displayName ?? `${seasonYear}`;
  return {
    seasonYear,
    seasonLabel: label,
    events: [...byId.values()].sort((a, b) => a.date.localeCompare(b.date)),
  };
}
export interface LigaMxTournamentMeta {
  readonly tournament: "apertura" | "clausura";
  readonly tournamentYear: number;
  readonly seasonId: string;
  readonly seasonLabel: string;
  readonly events: readonly EspnLigaMxEvent[];
}
export function resolveLigaMxTournament(
  referenceDate: string,
  events: readonly EspnLigaMxEvent[],
  fallbackYear: number,
): LigaMxTournamentMeta {
  const refYear = parseStrictFiniteNumber(referenceDate.slice(0, 4)) ?? fallbackYear;
  const refMonth = parseStrictFiniteNumber(referenceDate.slice(5, 7)) ?? 7;
  const initialIsClausura = refMonth <= 6;
  const start = initialIsClausura ? `${refYear}-01-01` : `${refYear}-07-01`;
  const end = initialIsClausura ? `${refYear}-06-30` : `${refYear}-12-31`;
  const inWindow = events.filter((ev) => {
    const day = ev.date.slice(0, 10);
    return day >= start && day <= end;
  });
  if (inWindow.length > 0) {
    const tournament = initialIsClausura ? "clausura" : "apertura";
    return {
      tournament,
      tournamentYear: refYear,
      seasonId: `liga-mx-${refYear}-${tournament}`,
      seasonLabel: `${initialIsClausura ? "Clausura" : "Apertura"} ${refYear}`,
      events: inWindow,
    };
  }
  const latestEvent = [...events].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  const latestYear =
    (latestEvent ? parseStrictFiniteNumber(latestEvent.date.slice(0, 4)) : null) ?? fallbackYear;
  const latestMonth =
    (latestEvent ? parseStrictFiniteNumber(latestEvent.date.slice(5, 7)) : null) ?? refMonth;
  const fallbackIsClausura = latestMonth <= 6;
  const fbStart = fallbackIsClausura ? `${latestYear}-01-01` : `${latestYear}-07-01`;
  const fbEnd = fallbackIsClausura ? `${latestYear}-06-30` : `${latestYear}-12-31`;
  const fbWindow = events.filter((ev) => {
    const day = ev.date.slice(0, 10);
    return day >= fbStart && day <= fbEnd;
  });
  const tournament = fallbackIsClausura ? "clausura" : "apertura";
  return {
    tournament,
    tournamentYear: latestYear,
    seasonId: `liga-mx-${latestYear}-${tournament}`,
    seasonLabel: `${fallbackIsClausura ? "Clausura" : "Apertura"} ${latestYear}`,
    events: fbWindow.length > 0 ? fbWindow : events,
  };
}
export function normalizeEspnLigaMx(
  season: { seasonYear: number; events: readonly EspnLigaMxEvent[] },
  options: { referenceDate: string; windowBackDays?: number; windowAheadDays?: number },
): NormalizedLigaMxSeason {
  if (season.events.length === 0) {
    throw new Error("ESPN no devolvió partidos de Liga MX para la temporada actual.");
  }
  const tournamentMeta = resolveLigaMxTournament(
    options.referenceDate,
    season.events,
    season.seasonYear,
  );
  const { seasonId, seasonLabel, tournamentYear, events: tournamentEvents } = tournamentMeta;
  const refMs = Date.parse(`${options.referenceDate}T12:00:00Z`);
  const observedAt = new Date(refMs).toISOString();
  const gamesPerTeam = new Map<string, number>();
  const allGames: GameDTO[] = [];
  for (const ev of tournamentEvents) {
    const comp = ev.competitions[0]!;
    const homeC = comp.competitors.find((c) => c.homeAway === "home")!;
    const awayC = comp.competitors.find((c) => c.homeAway === "away")!;
    const home = resolveCanonicalTeam("liga-mx", homeC.team.displayName);
    const away = resolveCanonicalTeam("liga-mx", awayC.team.displayName);
    const nHome = (gamesPerTeam.get(home.id) ?? 0) + 1;
    const nAway = (gamesPerTeam.get(away.id) ?? 0) + 1;
    gamesPerTeam.set(home.id, nHome);
    gamesPerTeam.set(away.id, nAway);
    const roundNum = Math.max(nHome, nAway);
    const isPlayoff = roundNum > LIGA_MX_REGULAR_ROUNDS;
    const final = ev.status.type.name === "STATUS_FULL_TIME" || ev.status.type.completed === true;
    const hs = parseStrictFiniteNumber(homeC.score) ?? Number.NaN;
    const as = parseStrictFiniteNumber(awayC.score) ?? Number.NaN;
    const hasScore = final && Number.isFinite(hs) && Number.isFinite(as);
    const homeSlug = home.id.split(".")[1]!;
    const awaySlug = away.id.split(".")[1]!;
    allGames.push({
      id: asGameId(`mx-${tournamentYear}-${isPlayoff ? "lg" : `j${roundNum}`}-${homeSlug}-${awaySlug}-${ev.id}`),
      league: asLeagueId("liga-mx"),
      season: asSeasonId(seasonId),
      week: roundNum,
      round: isPlayoff ? "Liguilla" : `Jornada ${roundNum}`,
      startTime: ev.date,
      status: hasScore ? "final" : "scheduled",
      home,
      away,
      venue: comp.venue?.fullName ?? "México",
      neutralSite: false,
      result: hasScore ? { home: hs, away: as, observedAt, source: "espn" } : undefined,
    });
  }
  const back = (options.windowBackDays ?? 5) * 86_400_000;
  const ahead = (options.windowAheadDays ?? 14) * 86_400_000;
  let activeRoundGames = allGames.filter((g) => {
    const t = Date.parse(g.startTime);
    return t >= refMs - back && t <= refMs + ahead;
  });
  if (activeRoundGames.length === 0) {
    const nextScheduled = allGames.find((g) => g.status === "scheduled");
    activeRoundGames = nextScheduled
      ? allGames.filter((g) => g.week === nextScheduled.week)
      : allGames.slice(-9);
  }
  const upcoming = activeRoundGames.find((g) => g.status === "scheduled") ?? activeRoundGames.at(-1)!;
  const activeRound = upcoming.week ?? LIGA_MX_REGULAR_ROUNDS;
  if (activeRound > LIGA_MX_REGULAR_ROUNDS) {
    const mergedPlayoffs = new Map<string, GameDTO>();
    for (const g of allGames) {
      if ((g.week ?? 0) > LIGA_MX_REGULAR_ROUNDS) {
        mergedPlayoffs.set(g.id, g);
      }
    }
    for (const g of activeRoundGames) {
      mergedPlayoffs.set(g.id, g);
    }
    activeRoundGames = [...mergedPlayoffs.values()].sort((a, b) =>
      a.startTime.localeCompare(b.startTime),
    );
  }
  const periodLabel = activeRound > LIGA_MX_REGULAR_ROUNDS ? "Liguilla" : `Jornada ${activeRound}`;
  const stats = new Map<string, { gf: number; ga: number; gp: number }>();
  const catalog = listAllTeamsForLeague("liga-mx");
  for (const t of catalog) stats.set(t.id, { gf: 0, ga: 0, gp: 0 });
  for (const g of allGames) {
    if (g.status !== "final" || !g.result || Date.parse(g.startTime) >= refMs) continue;
    const h = stats.get(g.home.id);
    const a = stats.get(g.away.id);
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
    const st = stats.get(t.id) ?? { gf: 0, ga: 0, gp: 0 };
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
    seasonId,
    seasonLabel,
    activeRound,
    periodLabel,
    allGames,
    activeRoundGames: activeRoundGames.sort((a, b) => a.startTime.localeCompare(b.startTime)),
    teamRateInputs,
  };
}

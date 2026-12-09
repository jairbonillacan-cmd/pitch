import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getLeagueCapability } from "@pitchlab/contracts";
import {
  createBzzoiroFetchJson,
  fetchBzzoiroSeasonEvents,
  normalizeBzzoiroSeason,
  type BzFetchJson,
  type BzzoiroSeasonConfig,
  type KnownGameRef,
} from "./adapters/bzzoiro-season.js";
import {
  BUNDESLIGA_CONFIG,
  LALIGA_CONFIG,
  LIGUE_1_CONFIG,
  PREMIER_LEAGUE_CONFIG,
  SERIE_A_CONFIG,
  type NormalizedOpenFootballSeason,
  type OpenFootballLeagueConfig,
} from "./adapters/openfootball.js";
import { loadPreviousSnapshot } from "./pipeline.js";

export type CoreBzzoiroLeague = "liga-mx" | "premier-league" | "laliga" | "bundesliga" | "serie-a" | "ligue-1";

export const MIN_BZZOIRO_MAPPED_RATIO = 0.9;

function fromOpenFootball(cfg: OpenFootballLeagueConfig): Omit<BzzoiroSeasonConfig, "venueFor"> & { stadiums: Record<string, string> } {
  return {
    league: cfg.league,
    seasonId: cfg.seasonId,
    seasonLabel: cfg.seasonLabel,
    idStyle: { kind: "matchday", prefix: cfg.idPrefix },
    defaultVenue: cfg.defaultVenue,
    stadiums: cfg.stadiums,
  };
}

const CORE_CONFIGS: Readonly<Record<CoreBzzoiroLeague, Omit<BzzoiroSeasonConfig, "venueFor"> & { stadiums: Record<string, string> }>> = {
  "liga-mx": {
    league: "liga-mx",
    seasonId: "liga-mx-2026-apertura",
    seasonLabel: "Apertura 2026",
    idStyle: { kind: "liga-mx", prefix: "mx-2026" },
    playoffPeriodLabel: "Liguilla",
    defaultVenue: "México",
    stadiums: {},
  },
  "premier-league": fromOpenFootball(PREMIER_LEAGUE_CONFIG),
  laliga: fromOpenFootball(LALIGA_CONFIG),
  bundesliga: fromOpenFootball(BUNDESLIGA_CONFIG),
  "serie-a": fromOpenFootball(SERIE_A_CONFIG),
  "ligue-1": fromOpenFootball(LIGUE_1_CONFIG),
};

export function ligaMxConfigFor(seasonStartIso: string): (typeof CORE_CONFIGS)["liga-mx"] {
  const year = Number.parseInt(seasonStartIso.slice(0, 4), 10);
  const month = Number.parseInt(seasonStartIso.slice(5, 7), 10);
  const apertura = month >= 6;
  const tournament = apertura ? "apertura" : "clausura";
  return {
    ...CORE_CONFIGS["liga-mx"],
    seasonId: `liga-mx-${year}-${tournament}`,
    seasonLabel: `${apertura ? "Apertura" : "Clausura"} ${year}`,
    idStyle: { kind: "liga-mx", prefix: apertura ? `mx-${year}` : `mx-${year}-cl` },
  };
}

function withZone(iso: string): string {
  return /[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`;
}

const FORBIDDEN_GAME_ID_BRAND_RE =
  /(?:^|[-_.:])(espn|bzzoiro|sofascore|openfootball|api-football|nflverse|understat|polymarket|kalshi)(?:$|[-_.:])/i;

export function isCleanPublicGameId(id: string): boolean {
  return id.trim().length > 0 && !FORBIDDEN_GAME_ID_BRAND_RE.test(id);
}

export function loadKnownGames(snapshotsRoot: string, league: string): { known: KnownGameRef[]; venues: Map<string, string> } {
  const known: KnownGameRef[] = [];
  const venues = new Map<string, string>();
  const previous = loadPreviousSnapshot(snapshotsRoot, league);
  for (const g of previous?.games ?? []) {
    const id = String(g.id);
    if (isCleanPublicGameId(id)) {
      known.push({ id, homeId: String(g.home.id), awayId: String(g.away.id), startTime: withZone(g.startTime) });
    }
    if (g.venue) venues.set(String(g.home.id), g.venue);
  }
  const seasonFile = resolve(snapshotsRoot, league, "season-results.json");
  if (existsSync(seasonFile)) {
    try {
      const parsed = JSON.parse(readFileSync(seasonFile, "utf8")) as { matches?: unknown };
      for (const m of Array.isArray(parsed.matches) ? parsed.matches : []) {
        const row = m as { id?: unknown; homeTeam?: unknown; awayTeam?: unknown; startTime?: unknown };
        if (typeof row.id !== "string" || typeof row.homeTeam !== "string" || typeof row.awayTeam !== "string" || typeof row.startTime !== "string") continue;
        if (!isCleanPublicGameId(row.id)) continue;
        known.push({ id: row.id, homeId: row.homeTeam, awayId: row.awayTeam, startTime: withZone(row.startTime) });
      }
    } catch (err) {
      void err;
    }
  }
  return { known, venues };
}

export async function loadCoreSeasonFromBzzoiro(
  league: CoreBzzoiroLeague,
  options: { snapshotsRoot: string; referenceDate: string; observedAt: string; fetchJson?: BzFetchJson },
): Promise<{ season: NormalizedOpenFootballSeason; source: "bzzoiro" } | null> {
  const token = process.env.BZZOIRO_API_KEY?.trim();
  const fetchJson = options.fetchJson ?? (token ? createBzzoiroFetchJson(token) : null);
  if (!fetchJson) {
    console.warn(`[snapshot] ${league}: sin BZZOIRO_API_KEY; se usa la fuente de respaldo.`);
    return null;
  }
  const leagueIds = getLeagueCapability(league)?.bzzoiroLeagueIds ?? [];
  if (leagueIds.length === 0) return null;
  try {
    const events = await fetchBzzoiroSeasonEvents({ leagueIds, referenceDate: options.referenceDate, fetchJson });
    const base = league === "liga-mx" ? ligaMxConfigFor(events[0]?.event_date ?? options.referenceDate) : CORE_CONFIGS[league];
    const { known, venues } = loadKnownGames(options.snapshotsRoot, league);
    const { season, report } = normalizeBzzoiroSeason(
      events,
      { ...base, venueFor: (homeId) => base.stadiums[homeId] ?? venues.get(homeId) },
      { referenceDate: options.referenceDate, knownGames: known, observedAt: options.observedAt },
    );
    if (report.games < report.events * MIN_BZZOIRO_MAPPED_RATIO || season.activeRoundGames.length === 0) {
      console.warn(
        `[snapshot] ${league}: Bzzoiro mapeó ${report.games}/${report.events} partidos (sin mapear: ${report.unmappedTeams.join(", ") || "ninguno"}); se usa la fuente de respaldo.`,
      );
      return null;
    }
    if (report.unmappedTeams.length > 0) {
      console.warn(`[snapshot] ${league}: equipos de Bzzoiro sin mapear: ${report.unmappedTeams.join(", ")}`);
    }
    console.log(
      `[snapshot] ${league}: Bzzoiro ${report.games} partidos, ${report.reusedIds} IDs publicados conservados, ${season.periodLabel}.`,
    );
    return { season, source: "bzzoiro" };
  } catch (err) {
    console.warn(
      `[snapshot] ${league}: Bzzoiro no disponible (${err instanceof Error ? err.message : "error desconocido"}); se usa la fuente de respaldo.`,
    );
    return null;
  }
}

import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  LeagueInjuriesFileSchema,
  LeagueSnapshotSchema,
  parseStrictFiniteNumber,
} from "@pitchlab/contracts";
import {
  OUTLOOK_SCHEMA_VERSION,
  SERVICE_CONSTANTS_V3_2,
  buildMatchOutlook,
  buildTeamMasterIndex,
  synthesizeFootballSnapshotRowFromMaster,
  synthesizeNflSnapshotRowFromMaster,
  type LiveMatchupEdgeRecord,
  type MatchOutlook,
  type ModelArtifact,
  type NFLLiveArtifactConfig,
  type NFLModelArtifact,
  type OddsSnapshotRow,
  type TeamMasterFeatureRecord,
} from "@pitchlab/spacetime";
import {
  evaluateSoccer57V61,
  projectMultiSportMatchupV61,
  type LiveCausalStateV61,
  type MultiSportModelArtifactV60,
  type Soccer57ModelArtifactV60,
} from "@pitchlab/spacetime/v6";
import type { CanonicalLeague } from "../mappings.js";
import {
  BLOCKED_BOOK_IDS,
  LIVE_OUTLOOKS_SCHEMA_VERSION,
  PERMITTED_BOOK_IDS,
  parseStrictIsoMs,
  validateOddsTickBatch,
  type LiveOutlooksSnapshotPayload,
} from "../validation/snapshot-validator.js";

export const LIVE_OUTLOOK_TARGET_LEAGUES: readonly CanonicalLeague[] = [
  "nfl",
  "premier-league",
  "laliga",
  "bundesliga",
  "serie-a",
  "ligue-1",
  "liga-mx",
];

const APP_LEAGUE_TO_V3_LIVE: Readonly<Record<string, string>> = {
  nfl: "nfl",
  "premier-league": "epl",
  laliga: "laliga",
  bundesliga: "bundesliga",
  "serie-a": "serie-a",
  "ligue-1": "ligue-1",
  "liga-mx": "liga-mx",
};

const SOCCER_V3_TO_DIV_LIVE: Readonly<Record<string, string>> = {
  bundesliga: "D1",
  epl: "E0",
  laliga: "SP1",
  "liga-mx": "MEX",
  "ligue-1": "F1",
  "serie-a": "I1",
};

const APP_LEAGUE_TO_ODDS_CODE: Readonly<Record<string, string>> = {
  nfl: "NFL",
  "premier-league": "E0",
  laliga: "SP1",
  bundesliga: "D1",
  "serie-a": "I1",
  "ligue-1": "F1",
  "liga-mx": "MEX",
};

const LIVE_FIXTURE_LOOKBACK_MS = 24 * 3_600_000;
const LIVE_FIXTURE_HORIZON_MS = 14 * 86_400_000;
const TICK_KICKOFF_TOLERANCE_MS = 36 * 3_600_000;

export interface LiveOutlookFixture {
  readonly gameId: string;
  readonly league: CanonicalLeague;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly kickoffUtc: string;
  readonly kickoffMs: number;
  readonly neutralSite?: boolean;
}

interface TeamSeasonAggregate {
  games: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
}

interface MarketLinesRowRaw {
  readonly gameId?: unknown;
  readonly homeName?: unknown;
  readonly awayName?: unknown;
  readonly market?: unknown;
  readonly outcome?: unknown;
  readonly line?: unknown;
  readonly book?: unknown;
  readonly decimal?: unknown;
  readonly openingDecimal?: unknown;
  readonly movement?: unknown;
  readonly capturedAtUtc?: unknown;
}

interface SeasonResultsMatchRaw {
  readonly homeTeam?: unknown;
  readonly awayTeam?: unknown;
  readonly homeScore?: unknown;
  readonly awayScore?: unknown;
}

export interface LiveTickMatchMeta {
  readonly appLeague: CanonicalLeague;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
}

export interface LiveOutlooksV6Context {
  readonly soccer57Artifact: Soccer57ModelArtifactV60;
  readonly multisportArtifact: MultiSportModelArtifactV60;
  readonly liveState: LiveCausalStateV61 | null;
}

export interface BuildLiveOutlooksParams {
  readonly snapshotsRoot: string;
  readonly teamMasterRecords: readonly TeamMasterFeatureRecord[];
  readonly footballModel: ModelArtifact;
  readonly nflModel: NFLModelArtifact & NFLLiveArtifactConfig;
  readonly validTicks: readonly OddsSnapshotRow[];
  readonly activeSources: readonly string[];
  readonly nowIso: string;
  readonly nowMs: number;
  readonly maxQuoteAgeHours: number;
  readonly timeseriesFilesScanned: number;
  readonly startedAtMs: number;
  readonly extractRowMatchMeta: (row: OddsSnapshotRow) => LiveTickMatchMeta | null;
  readonly teamSimilarityScore: (a: string, b: string) => number;
  readonly leagues?: readonly CanonicalLeague[];
  readonly v6Context?: LiveOutlooksV6Context | null;
}

export interface BuildLiveOutlooksResult {
  readonly payload: LiveOutlooksSnapshotPayload;
  readonly upcomingFixturesSeen: number;
  readonly upcomingFixturesCovered: number;
  readonly nWithFreshSharp: number;
  readonly nWithAnyFresh: number;
  readonly totalFreshTicksUsed: number;
}

function slugToken(raw: string | null | undefined): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function slugUnderscore(raw: string): string {
  return slugToken(raw).replace(/\s+/g, "_");
}

function normalizeMarketLinesMarket(rawMarket: string): string | null {
  const m = rawMarket.trim().toLowerCase();
  if (m === "1x2" || m === "h2h") return "1x2";
  if (m === "moneyline" || m === "ml") return "moneyline";
  if (m === "totals" || m === "over_under" || m === "total") return "totals";
  if (m === "btts" || m === "both_teams_to_score") return "btts";
  if (m === "double_chance") return "double_chance";
  if (m === "spread" || m === "handicap") return "spread";
  return null;
}

function normalizeMarketLinesSelection(market: string, rawOutcome: string): string | null {
  const o = rawOutcome.trim().toLowerCase();
  if (market === "1x2") {
    if (o === "home" || o === "1") return "home";
    if (o === "draw" || o === "x") return "draw";
    if (o === "away" || o === "2") return "away";
    return null;
  }
  if (market === "moneyline" || market === "spread") {
    if (o === "home" || o === "1") return "home";
    if (o === "away" || o === "2") return "away";
    return null;
  }
  if (market === "totals") {
    if (o === "over") return "over";
    if (o === "under") return "under";
    return null;
  }
  if (market === "btts") {
    if (o === "yes" || o === "si") return "yes";
    if (o === "no") return "no";
    return null;
  }
  if (market === "double_chance") {
    if (o === "1x") return "1X";
    if (o === "12") return "12";
    if (o === "x2") return "X2";
    return null;
  }
  return null;
}

export function loadLiveOutlookFixtures(
  snapshotsRoot: string,
  nowMs: number,
  leagues: readonly CanonicalLeague[] = LIVE_OUTLOOK_TARGET_LEAGUES,
): LiveOutlookFixture[] {
  const fixtures: LiveOutlookFixture[] = [];
  const floorMs = nowMs - LIVE_FIXTURE_LOOKBACK_MS;
  const ceilingMs = nowMs + LIVE_FIXTURE_HORIZON_MS;

  for (const league of leagues) {
    const latestPath = resolve(snapshotsRoot, league, "latest.json");
    if (!existsSync(latestPath)) continue;
    try {
      const parsed = LeagueSnapshotSchema.safeParse(JSON.parse(readFileSync(latestPath, "utf8")));
      if (!parsed.success) continue;
      for (const game of parsed.data.games) {
        if (game.status === "final") continue;
        const kickoffMs = parseStrictIsoMs(game.startTime);
        if (kickoffMs === null) continue;
        if (kickoffMs < floorMs || kickoffMs > ceilingMs) continue;
        if (game.home.name.trim().toLowerCase() === game.away.name.trim().toLowerCase()) continue;
        fixtures.push({
          gameId: game.id,
          league,
          homeTeamId: game.home.id,
          awayTeamId: game.away.id,
          homeTeam: game.home.name,
          awayTeam: game.away.name,
          kickoffUtc: new Date(kickoffMs).toISOString().replace(".000Z", "Z"),
          kickoffMs,
          neutralSite: Boolean(game.neutralSite ?? false),
        });
      }
    } catch (err) {
      void err;
    }
  }

  return fixtures.sort((a, b) => {
    if (a.league !== b.league) return a.league.localeCompare(b.league);
    if (a.kickoffMs !== b.kickoffMs) return a.kickoffMs - b.kickoffMs;
    return a.gameId.localeCompare(b.gameId);
  });
}

function loadLeagueInjuryCounts(
  snapshotsRoot: string,
  league: CanonicalLeague,
): Map<string, { injured: number; suspended: number }> {
  const counts = new Map<string, { injured: number; suspended: number }>();
  const injuriesPath = resolve(snapshotsRoot, league, "injuries.json");
  if (!existsSync(injuriesPath)) return counts;
  try {
    const parsed = LeagueInjuriesFileSchema.safeParse(JSON.parse(readFileSync(injuriesPath, "utf8")));
    if (!parsed.success) return counts;
    for (const entry of parsed.data.entries) {
      const current = counts.get(entry.teamId) ?? { injured: 0, suspended: 0 };
      const statusNorm = entry.status.trim().toLowerCase();
      if (statusNorm === "suspended") {
        current.suspended += 1;
      } else if (statusNorm === "out" || statusNorm === "doubtful") {
        current.injured += 1;
      }
      counts.set(entry.teamId, current);
    }
  } catch (err) {
    void err;
  }
  return counts;
}

function loadLeagueSeasonStats(
  snapshotsRoot: string,
  league: CanonicalLeague,
): Map<string, TeamSeasonAggregate> {
  const stats = new Map<string, TeamSeasonAggregate>();
  const resultsPath = resolve(snapshotsRoot, league, "season-results.json");
  if (!existsSync(resultsPath)) return stats;
  try {
    const raw = JSON.parse(readFileSync(resultsPath, "utf8")) as { matches?: unknown };
    if (!Array.isArray(raw.matches)) return stats;
    for (const item of raw.matches) {
      if (!item || typeof item !== "object") continue;
      const row = item as SeasonResultsMatchRaw;
      if (typeof row.homeTeam !== "string" || typeof row.awayTeam !== "string") continue;
      const hs = parseStrictFiniteNumber(row.homeScore);
      const as = parseStrictFiniteNumber(row.awayScore);
      if (hs === null || as === null) continue;
      const homeAgg = stats.get(row.homeTeam) ?? { games: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
      const awayAgg = stats.get(row.awayTeam) ?? { games: 0, goalsFor: 0, goalsAgainst: 0, points: 0 };
      homeAgg.games += 1;
      homeAgg.goalsFor += hs;
      homeAgg.goalsAgainst += as;
      awayAgg.games += 1;
      awayAgg.goalsFor += as;
      awayAgg.goalsAgainst += hs;
      if (hs > as) {
        homeAgg.points += 3;
      } else if (hs < as) {
        awayAgg.points += 3;
      } else {
        homeAgg.points += 1;
        awayAgg.points += 1;
      }
      stats.set(row.homeTeam, homeAgg);
      stats.set(row.awayTeam, awayAgg);
    }
  } catch (err) {
    void err;
  }
  return stats;
}

export function loadFreshMarketLineTicks(params: {
  readonly snapshotsRoot: string;
  readonly fixtures: readonly LiveOutlookFixture[];
  readonly nowMs: number;
  readonly maxQuoteAgeHours: number;
}): OddsSnapshotRow[] {
  const maxAgeMs = params.maxQuoteAgeHours * 3_600_000;
  const fixturesByLeague = new Map<CanonicalLeague, Map<string, LiveOutlookFixture>>();
  for (const fx of params.fixtures) {
    const map = fixturesByLeague.get(fx.league) ?? new Map<string, LiveOutlookFixture>();
    map.set(fx.gameId, fx);
    fixturesByLeague.set(fx.league, map);
  }

  const rawRows: OddsSnapshotRow[] = [];

  for (const [league, fixtureById] of fixturesByLeague.entries()) {
    const mlPath = resolve(params.snapshotsRoot, league, "market-lines.json");
    const oddsCode = APP_LEAGUE_TO_ODDS_CODE[league];
    if (!oddsCode || !existsSync(mlPath)) continue;
    try {
      const parsed = JSON.parse(readFileSync(mlPath, "utf8")) as { lines?: unknown };
      if (!Array.isArray(parsed.lines)) continue;
      const sport = league === "nfl" ? "nfl" : "football";
      for (const item of parsed.lines) {
        if (!item || typeof item !== "object") continue;
        const row = item as MarketLinesRowRaw;
        if (typeof row.gameId !== "string") continue;
        const fixture = fixtureById.get(row.gameId);
        if (!fixture) continue;
        if (typeof row.book !== "string" || typeof row.market !== "string" || typeof row.outcome !== "string") {
          continue;
        }
        const bookNorm = row.book.trim().toLowerCase();
        if (BLOCKED_BOOK_IDS.has(bookNorm) || !PERMITTED_BOOK_IDS.has(bookNorm)) continue;
        const market = normalizeMarketLinesMarket(row.market);
        if (!market) continue;
        const selection = normalizeMarketLinesSelection(market, row.outcome);
        if (!selection) continue;
        const priceDecimal = parseStrictFiniteNumber(row.decimal);
        if (priceDecimal === null) continue;
        const capRaw = typeof row.capturedAtUtc === "string" ? row.capturedAtUtc : null;
        const capMs = parseStrictIsoMs(capRaw, { requireTimezone: true });
        if (capMs === null) continue;
        if (params.nowMs - capMs > maxAgeMs || capMs > params.nowMs + 10 * 60_000) continue;
        if (capMs > fixture.kickoffMs) continue;

        const lineVal = row.line === null || row.line === undefined ? null : parseStrictFiniteNumber(row.line);
        const openingVal =
          row.openingDecimal === null || row.openingDecimal === undefined
            ? null
            : parseStrictFiniteNumber(row.openingDecimal);
        const datePart = fixture.kickoffUtc.slice(0, 10).replace(/-/g, "");
        const homeSlug = fixture.homeTeamId.includes(".")
          ? fixture.homeTeamId.split(".").slice(1).join("_").replace(/-/g, "_")
          : slugUnderscore(fixture.homeTeam);
        const awaySlug = fixture.awayTeamId.includes(".")
          ? fixture.awayTeamId.split(".").slice(1).join("_").replace(/-/g, "_")
          : slugUnderscore(fixture.awayTeam);
        const movement =
          row.movement === "shortening" || row.movement === "drifting" || row.movement === "stable"
            ? row.movement
            : undefined;

        rawRows.push({
          event_id: `ws:${sport}:${oddsCode}:${datePart}:${homeSlug}:${awaySlug}`,
          sport,
          league: oddsCode,
          market,
          line: lineVal,
          selection,
          book: bookNorm,
          price_decimal: priceDecimal,
          ...(openingVal !== null ? { opening_price: openingVal } : {}),
          ...(movement ? { movement_direction: movement } : {}),
          ts_captured: new Date(capMs).toISOString().replace(".000Z", "Z"),
          ts_event_start: fixture.kickoffUtc,
          source: "scraped_ws",
        });
      }
    } catch (err) {
      void err;
    }
  }

  if (rawRows.length === 0) return [];
  return validateOddsTickBatch(rawRows, { nowMs: params.nowMs }).acceptedRows;
}

function resolveEnrichedTeamMaster(params: {
  readonly v3League: string;
  readonly sportRaw: string;
  readonly teamId: string;
  readonly teamName: string;
  readonly teamIndex: ReturnType<typeof buildTeamMasterIndex>;
  readonly mastersByLeague: ReadonlyMap<string, readonly TeamMasterFeatureRecord[]>;
  readonly injuryCounts: ReadonlyMap<string, { injured: number; suspended: number }>;
  readonly seasonStats: ReadonlyMap<string, TeamSeasonAggregate>;
  readonly teamSimilarityScore: (a: string, b: string) => number;
}): TeamMasterFeatureRecord | null {
  const sTeam = slugToken(params.teamName);
  let matched: TeamMasterFeatureRecord | null =
    params.teamIndex.byLeagueSlug.get(`${params.v3League}::${sTeam}`) ??
    params.teamIndex.bySportSlug.get(`${params.sportRaw}::${sTeam}`) ??
    null;

  if (!matched) {
    const candidates = params.mastersByLeague.get(params.v3League) ?? [];
    let bestScore = 0;
    for (const candidate of candidates) {
      const score = params.teamSimilarityScore(candidate.team_name, params.teamName);
      if (score > bestScore) {
        bestScore = score;
        matched = candidate;
      }
    }
  }

  const injuries = params.injuryCounts.get(params.teamId);
  if (matched) {
    if (!injuries) return matched;
    return {
      ...matched,
      injured_players_count: injuries.injured,
      suspended_players_count: injuries.suspended,
    };
  }

  const seasonAgg = params.seasonStats.get(params.teamId);
  if (!seasonAgg || seasonAgg.games < 3 || params.v3League === "nfl") {
    return null;
  }

  const ppg = seasonAgg.points / seasonAgg.games;
  const estElo = Math.round(1500 + (ppg - 1.38) * 140);
  return {
    team_id: `${params.v3League}_${slugUnderscore(params.teamName)}`,
    team_name: params.teamName,
    league: params.v3League,
    sport: "soccer",
    club_elo_rating: estElo,
    xg_for: Number.parseFloat(seasonAgg.goalsFor.toFixed(2)),
    xg_against: Number.parseFloat(seasonAgg.goalsAgainst.toFixed(2)),
    xpts: Number.parseFloat(seasonAgg.points.toFixed(2)),
    xg_overperformance: 0,
    xpts_overperformance: 0,
    injured_players_count: injuries?.injured ?? 0,
    suspended_players_count: injuries?.suspended ?? 0,
  };
}

function buildSynthesizedEdgeRecord(params: {
  readonly matchId: string;
  readonly sportRaw: string;
  readonly v3League: string;
  readonly fixture: LiveOutlookFixture;
  readonly homeMaster: TeamMasterFeatureRecord | null;
  readonly awayMaster: TeamMasterFeatureRecord | null;
  readonly nowIso: string;
}): LiveMatchupEdgeRecord {
  const h = params.homeMaster;
  const a = params.awayMaster;
  const elevHome = h?.stadium_elevation_m ?? null;
  const elevAway = a?.stadium_elevation_m ?? null;
  const xgDiff =
    typeof h?.xg_for === "number" &&
    typeof h?.xg_against === "number" &&
    typeof a?.xg_for === "number" &&
    typeof a?.xg_against === "number"
      ? Number.parseFloat((h.xg_for - h.xg_against - (a.xg_for - a.xg_against)).toFixed(4))
      : null;
  const epaDiff =
    typeof h?.nfl_off_epa_per_play === "number" &&
    typeof h?.nfl_def_epa_per_play === "number" &&
    typeof a?.nfl_off_epa_per_play === "number" &&
    typeof a?.nfl_def_epa_per_play === "number"
      ? Number.parseFloat(
          (
            h.nfl_off_epa_per_play -
            h.nfl_def_epa_per_play -
            (a.nfl_off_epa_per_play - a.nfl_def_epa_per_play)
          ).toFixed(4),
        )
      : null;
  const valueRatioDiff =
    typeof h?.value_ratio_vs_league_median === "number" &&
    typeof a?.value_ratio_vs_league_median === "number"
      ? Number.parseFloat(
          (h.value_ratio_vs_league_median - a.value_ratio_vs_league_median).toFixed(4),
        )
      : null;
  const missingValueRatioDiff =
    typeof h?.missing_market_value_ratio === "number" &&
    typeof a?.missing_market_value_ratio === "number"
      ? Number.parseFloat((h.missing_market_value_ratio - a.missing_market_value_ratio).toFixed(4))
      : null;

  return {
    matchup_id: params.matchId,
    sport: params.sportRaw,
    league: params.v3League,
    kickoff_utc: params.fixture.kickoffUtc,
    home_team: params.fixture.homeTeam,
    away_team: params.fixture.awayTeam,
    market_sources: [],
    p_home_novig: null,
    p_draw_novig: null,
    p_away_novig: null,
    market_overround: null,
    value_ratio_diff: valueRatioDiff,
    missing_value_ratio_diff: missingValueRatioDiff,
    xg_diff: xgDiff,
    epa_diff: epaDiff,
    altitude_diff_m: elevHome !== null && elevAway !== null ? elevHome - elevAway : null,
    home_stadium_name: h?.stadium_name ?? null,
    home_stadium_elevation_m: elevHome,
    home_surface_pressure_hpa: h?.surface_pressure_hpa ?? null,
    home_high_altitude_flag: h?.high_altitude_flag ?? null,
    home_max_wind_speed_mph_7d: h?.max_wind_speed_mph_7d ?? null,
    as_of_utc: params.nowIso,
  };
}

function enrichEdgeRecordWithPrimaryMarket(
  rec: LiveMatchupEdgeRecord,
  outlook: MatchOutlook,
): LiveMatchupEdgeRecord {
  const primaryKey = outlook.sport === "nfl" ? "moneyline" : "1x2";
  const primary = outlook.marketsByKey[primaryKey];
  const mkt = primary?.market;
  if (!primary || !mkt) return rec;
  const oddsBySel = mkt.oddsBySelection;
  let pHome: number | null = null;
  let pDraw: number | null = null;
  let pAway: number | null = null;
  let oddsArr: readonly number[] | null = null;

  if (
    outlook.sport === "nfl" &&
    typeof oddsBySel?.home === "number" &&
    typeof oddsBySel?.away === "number" &&
    oddsBySel.home > 1 &&
    oddsBySel.away > 1
  ) {
    const invH = 1 / oddsBySel.home;
    const invA = 1 / oddsBySel.away;
    const invSum = invH + invA;
    pHome = Number.parseFloat((invH / invSum).toFixed(6));
    pAway = Number.parseFloat((invA / invSum).toFixed(6));
    oddsArr = [oddsBySel.home, oddsBySel.away];
  } else if (
    outlook.sport !== "nfl" &&
    typeof oddsBySel?.home === "number" &&
    typeof oddsBySel?.draw === "number" &&
    typeof oddsBySel?.away === "number" &&
    oddsBySel.home > 1 &&
    oddsBySel.draw > 1 &&
    oddsBySel.away > 1
  ) {
    const invH = 1 / oddsBySel.home;
    const invD = 1 / oddsBySel.draw;
    const invA = 1 / oddsBySel.away;
    const invSum = invH + invD + invA;
    pHome = Number.parseFloat((invH / invSum).toFixed(6));
    pDraw = Number.parseFloat((invD / invSum).toFixed(6));
    pAway = Number.parseFloat((invA / invSum).toFixed(6));
    oddsArr = [oddsBySel.home, oddsBySel.draw, oddsBySel.away];
  }

  return {
    ...rec,
    market_sources: [mkt.book],
    odds_book: mkt.book,
    ts_captured: mkt.tsCaptured,
    as_of_utc: mkt.tsCaptured,
    p_home_novig: pHome,
    p_draw_novig: pDraw,
    p_away_novig: pAway,
    market_overround: mkt.overround,
    ...(oddsArr ? { odds: oddsArr } : {}),
  };
}

interface IndexedLiveTick {
  readonly row: OddsSnapshotRow;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
  readonly eventStartMs: number | null;
}

export function buildLiveOutlooksSnapshot(params: BuildLiveOutlooksParams): BuildLiveOutlooksResult {
  const leagues = params.leagues ?? LIVE_OUTLOOK_TARGET_LEAGUES;
  const fixtures = loadLiveOutlookFixtures(params.snapshotsRoot, params.nowMs, leagues);
  const marketLineTicks = loadFreshMarketLineTicks({
    snapshotsRoot: params.snapshotsRoot,
    fixtures,
    nowMs: params.nowMs,
    maxQuoteAgeHours: params.maxQuoteAgeHours,
  });

  const combinedTicksMap = new Map<string, OddsSnapshotRow>();
  for (const tick of [...params.validTicks, ...marketLineTicks]) {
    const meta = params.extractRowMatchMeta(tick);
    if (!meta) continue;
    const key = [
      meta.appLeague,
      meta.homeTeamId,
      meta.awayTeamId,
      tick.ts_event_start,
      tick.market.toLowerCase(),
      tick.line === null || tick.line === undefined ? "null" : String(tick.line),
      tick.selection.toLowerCase(),
      tick.book.toLowerCase(),
    ].join("|");
    const prev = combinedTicksMap.get(key);
    if (!prev) {
      combinedTicksMap.set(key, tick);
      continue;
    }
    const prevMs = parseStrictIsoMs(prev.ts_captured, { requireTimezone: true }) ?? 0;
    const nextMs = parseStrictIsoMs(tick.ts_captured, { requireTimezone: true }) ?? 0;
    if (nextMs >= prevMs) {
      combinedTicksMap.set(key, tick);
    }
  }

  const allTicks = [...combinedTicksMap.values()];
  const ticksByLeague = new Map<CanonicalLeague, IndexedLiveTick[]>();
  for (const row of allTicks) {
    const meta = params.extractRowMatchMeta(row);
    if (!meta) continue;
    const list = ticksByLeague.get(meta.appLeague) ?? [];
    list.push({
      row,
      homeTeamName: meta.homeTeamName,
      awayTeamName: meta.awayTeamName,
      eventStartMs: parseStrictIsoMs(row.ts_event_start, { requireTimezone: true }),
    });
    ticksByLeague.set(meta.appLeague, list);
  }

  const teamIndex = buildTeamMasterIndex(params.teamMasterRecords, params.nflModel);
  const mastersByLeague = new Map<string, TeamMasterFeatureRecord[]>();
  for (const master of params.teamMasterRecords) {
    const key = String(master.league ?? "").trim().toLowerCase();
    const list = mastersByLeague.get(key) ?? [];
    list.push(master);
    mastersByLeague.set(key, list);
  }

  const injuriesByLeague = new Map<CanonicalLeague, Map<string, { injured: number; suspended: number }>>();
  const seasonStatsByLeague = new Map<CanonicalLeague, Map<string, TeamSeasonAggregate>>();
  for (const league of leagues) {
    injuriesByLeague.set(league, loadLeagueInjuryCounts(params.snapshotsRoot, league));
    seasonStatsByLeague.set(league, loadLeagueSeasonStats(params.snapshotsRoot, league));
  }

  const outlooks: MatchOutlook[] = [];
  const edgeMatrixLive: LiveMatchupEdgeRecord[] = [];
  const countsByLeague: Record<string, number> = {};
  let nFootball = 0;
  let nNfl = 0;
  let nWithFreshSharp = 0;
  let nWithAnyFresh = 0;
  let kickoffMinUtc: string | null = null;
  let kickoffMaxUtc: string | null = null;

  for (const fixture of fixtures) {
    const v3League = APP_LEAGUE_TO_V3_LIVE[fixture.league];
    if (!v3League) continue;
    const isNfl = v3League === "nfl";
    const soccerDiv = SOCCER_V3_TO_DIV_LIVE[v3League];
    if (!isNfl && !soccerDiv) continue;

    const sportRaw = isNfl ? "nfl" : "soccer";
    const datePart = fixture.kickoffUtc.slice(0, 10).replace(/-/g, "");
    const matchId = `${v3League}_${slugUnderscore(fixture.homeTeam)}_vs_${slugUnderscore(fixture.awayTeam)}_${datePart}`;

    const leagueInjuries = injuriesByLeague.get(fixture.league) ?? new Map();
    const leagueSeasonStats = seasonStatsByLeague.get(fixture.league) ?? new Map();

    const homeMaster = resolveEnrichedTeamMaster({
      v3League,
      sportRaw,
      teamId: fixture.homeTeamId,
      teamName: fixture.homeTeam,
      teamIndex,
      mastersByLeague,
      injuryCounts: leagueInjuries,
      seasonStats: leagueSeasonStats,
      teamSimilarityScore: params.teamSimilarityScore,
    });
    const awayMaster = resolveEnrichedTeamMaster({
      v3League,
      sportRaw,
      teamId: fixture.awayTeamId,
      teamName: fixture.awayTeam,
      teamIndex,
      mastersByLeague,
      injuryCounts: leagueInjuries,
      seasonStats: leagueSeasonStats,
      teamSimilarityScore: params.teamSimilarityScore,
    });

    const baseEdgeRec = buildSynthesizedEdgeRecord({
      matchId,
      sportRaw,
      v3League,
      fixture,
      homeMaster,
      awayMaster,
      nowIso: params.nowIso,
    });

    const leagueTicks = ticksByLeague.get(fixture.league) ?? [];
    const matchedTicks = leagueTicks
      .filter((entry) => {
        const hScore = params.teamSimilarityScore(fixture.homeTeam, entry.homeTeamName);
        const aScore = params.teamSimilarityScore(fixture.awayTeam, entry.awayTeamName);
        if (hScore <= 0 || aScore <= 0) return false;
        if (
          entry.eventStartMs !== null &&
          Math.abs(entry.eventStartMs - fixture.kickoffMs) > TICK_KICKOFF_TOLERANCE_MS
        ) {
          return false;
        }
        const capMs = parseStrictIsoMs(entry.row.ts_captured, { requireTimezone: true });
        if (capMs === null || capMs > params.nowMs) return false;
        if (capMs > fixture.kickoffMs) return false;
        return true;
      })
      .map((entry) => ({
        ...entry.row,
        event_id: matchId,
      }));

    const v6Ctx = params.v6Context;
    const outlook = isNfl
      ? (() => {
          if (v6Ctx?.liveState) {
            try {
              const nflProj = projectMultiSportMatchupV61({
                sport: "nfl",
                homeTeam: fixture.homeTeam,
                awayTeam: fixture.awayTeam,
                gameDate: fixture.kickoffUtc.slice(0, 10),
                neutralSite: fixture.neutralSite,
                artifact: v6Ctx.multisportArtifact,
                liveState: v6Ctx.liveState,
                marketAnchor: null,
              });
              if (nflProj.usedLiveState && nflProj.modelOutlook.sport === "nfl") {
                const mod = nflProj.modelOutlook;
                return buildMatchOutlook({
                  matchId,
                  sport: "nfl",
                  league: v3League,
                  homeTeam: fixture.homeTeam,
                  awayTeam: fixture.awayTeam,
                  tsDecision: params.nowIso,
                  kickoffUtc: fixture.kickoffUtc,
                  nfl: {
                    pHome: mod.nfl_3way.p_home,
                    pDraw: mod.nfl_3way.p_tie,
                    pAway: mod.nfl_3way.p_away,
                    expectedMargin: mod.expected_margin,
                    expectedTotal: mod.expected_total,
                    featureCoverageRatio: 1.0,
                  },
                  oddsSnapshots: matchedTicks,
                  maxQuoteAgeMinutes: params.maxQuoteAgeHours * 60,
                });
              }
            } catch (err) {
              void err;
            }
          }
          const homeSlug = slugToken(homeMaster?.team_name ?? fixture.homeTeam);
          const awaySlug = slugToken(awayMaster?.team_name ?? fixture.awayTeam);
          const homeAbbr = teamIndex.nflSlugToAbbr.get(homeSlug) ?? "";
          const awayAbbr = teamIndex.nflSlugToAbbr.get(awaySlug) ?? "";
          const synthNfl = synthesizeNflSnapshotRowFromMaster(
            homeAbbr,
            awayAbbr,
            homeMaster,
            awayMaster,
            baseEdgeRec,
            params.nflModel,
            SERVICE_CONSTANTS_V3_2,
          );
          return buildMatchOutlook({
            matchId,
            sport: "nfl",
            league: v3League,
            homeTeam: fixture.homeTeam,
            awayTeam: fixture.awayTeam,
            tsDecision: params.nowIso,
            kickoffUtc: fixture.kickoffUtc,
            nfl: {
              nflRow: synthNfl.row,
              nflModel: params.nflModel,
              liveContext: synthNfl.liveContext,
              liveConfig: params.nflModel,
            },
            oddsSnapshots: matchedTicks,
            maxQuoteAgeMinutes: params.maxQuoteAgeHours * 60,
          });
        })()
      : (() => {
          const synth = synthesizeFootballSnapshotRowFromMaster(
            soccerDiv!,
            homeMaster,
            awayMaster,
            baseEdgeRec,
            params.footballModel,
            SERVICE_CONSTANTS_V3_2,
          );
          if (
            v6Ctx?.liveState &&
            Object.prototype.hasOwnProperty.call(
              v6Ctx.soccer57Artifact.competitions,
              fixture.league,
            )
          ) {
            try {
              const idxLamH = params.footballModel.features.indexOf("dc_lam_home");
              const idxLamA = params.footballModel.features.indexOf("dc_lam_away");
              const rawLamH =
                idxLamH >= 0 ? parseStrictFiniteNumber(synth.row.features[idxLamH]) : null;
              const rawLamA =
                idxLamA >= 0 ? parseStrictFiniteNumber(synth.row.features[idxLamA]) : null;
              const v6Eval = evaluateSoccer57V61({
                league: fixture.league,
                homeTeam: fixture.homeTeam,
                awayTeam: fixture.awayTeam,
                homeTeamId: fixture.homeTeamId,
                awayTeamId: fixture.awayTeamId,
                rawProjHome: rawLamH !== null && rawLamH > 0.1 ? rawLamH : null,
                rawProjAway: rawLamA !== null && rawLamA > 0.1 ? rawLamA : null,
                neutralSite: fixture.neutralSite,
                soccer57Artifact: v6Ctx.soccer57Artifact,
                liveState: v6Ctx.liveState,
                marketAnchor: null,
              });
              if (v6Eval.usedLiveWalkforward) {
                return buildMatchOutlook({
                  matchId,
                  sport: "football",
                  league: v3League,
                  homeTeam: fixture.homeTeam,
                  awayTeam: fixture.awayTeam,
                  tsDecision: params.nowIso,
                  kickoffUtc: fixture.kickoffUtc,
                  football: {
                    lamHome: v6Eval.muHome,
                    lamAway: v6Eval.muAway,
                    rho: v6Eval.rhoEff,
                    featureCoverageRatio: 1.0,
                  },
                  oddsSnapshots: matchedTicks,
                  maxQuoteAgeMinutes: params.maxQuoteAgeHours * 60,
                });
              }
            } catch (err) {
              void err;
            }
          }
          return buildMatchOutlook({
            matchId,
            sport: "football",
            league: v3League,
            homeTeam: fixture.homeTeam,
            awayTeam: fixture.awayTeam,
            tsDecision: params.nowIso,
            kickoffUtc: fixture.kickoffUtc,
            football: {
              footballRow: synth.row,
              footballModel: params.footballModel,
            },
            oddsSnapshots: matchedTicks,
            maxQuoteAgeMinutes: params.maxQuoteAgeHours * 60,
          });
        })();

    outlooks.push(outlook);
    edgeMatrixLive.push(enrichEdgeRecordWithPrimaryMarket(baseEdgeRec, outlook));
    countsByLeague[v3League] = (countsByLeague[v3League] ?? 0) + 1;
    if (outlook.sport === "football") nFootball += 1;
    else nNfl += 1;
    if (outlook.dataQuality.sharpMarketAvailable) nWithFreshSharp += 1;
    if (outlook.markets.some((m) => m.market !== null)) nWithAnyFresh += 1;
    if (kickoffMinUtc === null || fixture.kickoffUtc < kickoffMinUtc) {
      kickoffMinUtc = fixture.kickoffUtc;
    }
    if (kickoffMaxUtc === null || fixture.kickoffUtc > kickoffMaxUtc) {
      kickoffMaxUtc = fixture.kickoffUtc;
    }
  }

  const orderedCounts: Record<string, number> = {};
  for (const key of Object.keys(countsByLeague).sort()) {
    orderedCounts[key] = countsByLeague[key]!;
  }

  const effectiveSources =
    marketLineTicks.length > 0 && !params.activeSources.includes("market_lines_sidecar")
      ? [...params.activeSources, "market_lines_sidecar"]
      : [...params.activeSources];

  const elapsedMs = Number.parseFloat((performance.now() - params.startedAtMs).toFixed(4));
  const payload: LiveOutlooksSnapshotPayload = {
    schema_version: LIVE_OUTLOOKS_SCHEMA_VERSION,
    generated_at: params.nowIso,
    outlooks_meta: {
      schema_version: OUTLOOK_SCHEMA_VERSION,
      generated_at_utc: params.nowIso,
      max_quote_age_hours: params.maxQuoteAgeHours,
      n_outlooks_total: outlooks.length,
      n_football: nFootball,
      n_nfl: nNfl,
      counts_by_league: orderedCounts,
      n_upcoming_fixtures_seen: fixtures.length,
      n_upcoming_fixtures_covered: outlooks.length,
      kickoff_min_utc: kickoffMinUtc,
      kickoff_max_utc: kickoffMaxUtc,
      n_with_fresh_sharp_quotes_lt_72h: nWithFreshSharp,
      n_with_any_fresh_quotes_lt_72h: nWithAnyFresh,
      timeseries_files_scanned: params.timeseriesFilesScanned,
      timeseries_rows_validated: allTicks.length,
      timeseries_rows_fresh_lt_72h: allTicks.length,
      capture_status:
        nWithAnyFresh > 0
          ? "active_permitted_capture"
          : effectiveSources.length > 0 || allTicks.length > 0
            ? "active_no_matching_events"
            : "prospective_capture_pending",
      health_generated_at_utc: params.nowIso,
      regeneration_latency_ms: elapsedMs,
      active_sources: effectiveSources,
    },
    outlooks,
    edge_matrix_live: edgeMatrixLive,
  };

  return {
    payload,
    upcomingFixturesSeen: fixtures.length,
    upcomingFixturesCovered: outlooks.length,
    nWithFreshSharp,
    nWithAnyFresh,
    totalFreshTicksUsed: allTicks.length,
  };
}

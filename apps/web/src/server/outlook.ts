import {
  asMarketKey,
  isPermittedMarketQuoteBook,
  parseStrictFiniteNumber,
  type AnalysisMarketGroup,
  type AnalysisMarketRow,
  type MatchAnalysis,
} from "@pitchlab/contracts";
import {
  probabilityToFairOdds,
  type MarketOutlook,
  type MatchOutlook,
} from "@pitchlab/spacetime/outlook";
import type { MatchOutlookSummary, PlatformMarketRow, PreGameIntel, SpacetimeSignal } from "@pitchlab/ui/types";
import {
  bookLabelWithDate,
  formatBookLabel,
  isMarketFresh,
  LEAGUE_TO_V3,
  readLiveOutlooksJsonIfExists,
  readLiveSnapshotGeneratedAtFast,
  readSpacetimeDataJson,
  teamScore,
  V3_FIXTURE_OUTLOOK_LEAGUES,
} from "./spacetime";
import {
  annotatePublishedRows,
  buildDerivedOutlookExtras,
} from "./outlook-derived-rows";
import {
  extractNhlGoalieConfirmationV61,
  extractSoccerMarketAnchorFromPulseV61,
  extractSoccerMarketAnchorFromSignalV61,
  extractUsMarketAnchorFromPulseOrSignalV61,
} from "./market-anchor-v61";
import {
  calibrateGlobalOddsV61,
  getLiveCausalStateV61,
  getLiveFeedbackArtifactV52,
  getSoccer57CompetitionSpecV6,
  isSoccer57LeagueV6,
  recalibrateSoccer57MatchServerV6,
  tryProjectMultiSportFromStateV6,
  type CoherentSoccerMarketsV60,
  type MultiSportLeagueV60,
  type MultiSportWalkforwardOutlookV60,
  type Soccer57PrekickoffRecalibratedOutlookV60,
  type Soccer57V61Outlook,
  type SoccerMarketAnchorInputV61,
  type VennAbersPlayableEvaluationV60,
} from "./spacetime-v6";

interface OutlookSnapshot {
  generated_at?: string;
  outlooks_meta?: { generated_at_utc?: string };
  outlooks?: MatchOutlook[];
}

function parseOutlookSnapshot(raw: unknown): OutlookSnapshot {
  if (!raw || typeof raw !== "object") return {};
  const obj = raw as {
    generated_at?: unknown;
    outlooks_meta?: unknown;
    outlooks?: unknown;
  };
  const meta =
    obj.outlooks_meta && typeof obj.outlooks_meta === "object"
      ? (obj.outlooks_meta as { generated_at_utc?: unknown })
      : null;
  return {
    ...(typeof obj.generated_at === "string" ? { generated_at: obj.generated_at } : {}),
    ...(meta && typeof meta.generated_at_utc === "string"
      ? { outlooks_meta: { generated_at_utc: meta.generated_at_utc } }
      : {}),
    ...(Array.isArray(obj.outlooks) ? { outlooks: obj.outlooks as MatchOutlook[] } : {}),
  };
}

function readOutlookSnapshotGeneratedAt(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as {
    generated_at?: unknown;
    outlooks_meta?: unknown;
  };
  if (typeof obj.generated_at === "string") return obj.generated_at;
  if (obj.outlooks_meta && typeof obj.outlooks_meta === "object") {
    const meta = obj.outlooks_meta as { generated_at_utc?: unknown };
    if (typeof meta.generated_at_utc === "string") return meta.generated_at_utc;
  }
  return null;
}

const FIND_OUTLOOK_MEMO_MAX = 4_000;
const findOutlookMemo = new Map<string, MatchOutlook | null>();

let fixtureSnapshotMemo: OutlookSnapshot | null = null;
let liveSnapshotState: {
  stamp: string;
  snapshot: OutlookSnapshot | null;
  byLeague: Map<string, MatchOutlook[]>;
} | null = null;
let fixtureByLeagueMemo: Map<string, MatchOutlook[]> | null = null;

function getFixtureOutlookSnapshot(): OutlookSnapshot {
  if (!fixtureSnapshotMemo) {
    fixtureSnapshotMemo = parseOutlookSnapshot(
      readSpacetimeDataJson<unknown>("live_matchday_v3_snapshot.json"),
    );
  }
  return fixtureSnapshotMemo;
}

function indexOutlooksByLeague(outlooks: readonly MatchOutlook[] | undefined): Map<string, MatchOutlook[]> {
  const map = new Map<string, MatchOutlook[]>();
  for (const o of outlooks ?? []) {
    const list = map.get(o.league) ?? [];
    list.push(o);
    map.set(o.league, list);
  }
  return map;
}

function getLiveOutlooksLayer(): {
  stamp: string;
  snapshot: OutlookSnapshot | null;
  byLeague: Map<string, MatchOutlook[]>;
} {
  const live = readLiveOutlooksJsonIfExists<unknown>();
  const stamp = live ? `${live.filePath}:${live.mtimeMs}` : "none";
  if (liveSnapshotState && liveSnapshotState.stamp === stamp) {
    return liveSnapshotState;
  }
  findOutlookMemo.clear();
  if (!live) {
    liveSnapshotState = { stamp, snapshot: null, byLeague: new Map() };
    return liveSnapshotState;
  }
  const parsed = parseOutlookSnapshot(live.data);
  liveSnapshotState = {
    stamp,
    snapshot: parsed,
    byLeague: indexOutlooksByLeague(parsed.outlooks),
  };
  return liveSnapshotState;
}

function getOutlookSnapshot(): OutlookSnapshot {
  const live = getLiveOutlooksLayer().snapshot;
  if (live && (live.outlooks?.length ?? 0) > 0) {
    return live;
  }
  return getFixtureOutlookSnapshot();
}

function getFixtureOutlooksByLeague(): Map<string, MatchOutlook[]> {
  if (!fixtureByLeagueMemo) {
    fixtureByLeagueMemo = indexOutlooksByLeague(getFixtureOutlookSnapshot().outlooks);
  }
  return fixtureByLeagueMemo;
}

export function getLiveOutlookGeneratedAt(): string | null {
  return readLiveSnapshotGeneratedAtFast() ?? readOutlookSnapshotGeneratedAt(getOutlookSnapshot());
}

export const OUTLOOK_SNAPSHOT_GENERATED_AT: string | null = getLiveOutlookGeneratedAt();

const STALE_OUTLOOK_DELTA_MS = 24 * 3_600_000;
const MAX_OUTLOOK_TOTAL_INFLATION = 0.35;
const MAX_OUTLOOK_OVER35_INFLATION = 0.06;

const ES_SHORT_MONTH_INDEX: Readonly<Record<string, number>> = {
  ene: 0,
  feb: 1,
  mar: 2,
  abr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  ago: 7,
  sep: 8,
  sept: 8,
  oct: 9,
  nov: 10,
  dic: 11,
};

const MARKET_GROUPS: Readonly<Record<string, { group: string; market: string }>> = {
  "1x2": { group: "Resultado 1X2", market: "1x2" },
  moneyline: { group: "Ganador", market: "moneyline" },
  double_chance: { group: "Doble oportunidad", market: "double_chance" },
  totals_1_5: { group: "Total de goles", market: "totals" },
  totals_2_5: { group: "Total de goles", market: "totals" },
  totals_3_5: { group: "Total de goles", market: "totals" },
  btts: { group: "Ambos anotan", market: "btts" },
  dnb: { group: "Empate no acción", market: "dnb" },
  "ah_-1_0": { group: "Hándicap asiático", market: "handicap" },
  "ah_-0_5": { group: "Hándicap asiático", market: "handicap" },
  ah_0_5: { group: "Hándicap asiático", market: "handicap" },
  ah_1_0: { group: "Hándicap asiático", market: "handicap" },
  spread: { group: "Hándicap", market: "spread" },
  totals: { group: "Total de puntos", market: "totals" },
};

interface TeamNames {
  league: string;
  home: { name: string };
  away: { name: string };
}

interface TotalRowLike {
  readonly market: string;
  readonly selection: string;
  readonly line?: number | null;
  readonly p: number;
}

export interface OutlookGameInput extends TeamNames {
  projection?: { total: number } | null;
  markets?: readonly TotalRowLike[];
  marketGroups?: readonly AnalysisMarketGroup[];
  generatedAt?: string | null;
  inputsAsOf?: string | null;
  updatedAt?: string | null;
  updatedAtLabel?: string | null;
}

function findBestOutlookInList(
  candidates: readonly MatchOutlook[] | undefined,
  game: TeamNames,
): MatchOutlook | null {
  let top: MatchOutlook | null = null;
  let topScore = 0;
  for (const o of candidates ?? []) {
    const home = teamScore(o.homeTeam, game.home.name);
    const away = teamScore(o.awayTeam, game.away.name);
    const score = home > 0 && away > 0 ? home + away : 0;
    if (score > topScore) {
      top = o;
      topScore = score;
    }
  }
  return top;
}

export function findOutlook(game: TeamNames): MatchOutlook | null {
  if (game.league === "nba" || game.league === "nhl" || game.league === "mlb") return null;
  const liveLayer = getLiveOutlooksLayer();
  const key = `${liveLayer.stamp}|${game.league}|${game.home.name}|${game.away.name}`;
  if (findOutlookMemo.has(key)) {
    return findOutlookMemo.get(key) ?? null;
  }
  const league = LEAGUE_TO_V3[game.league] ?? game.league;
  const top =
    findBestOutlookInList(liveLayer.byLeague.get(league), game) ??
    (V3_FIXTURE_OUTLOOK_LEAGUES.has(league)
      ? findBestOutlookInList(getFixtureOutlooksByLeague().get(league), game)
      : null);
  if (findOutlookMemo.size >= FIND_OUTLOOK_MEMO_MAX) {
    const oldestKey = findOutlookMemo.keys().next().value;
    if (oldestKey !== undefined) {
      findOutlookMemo.delete(oldestKey);
    }
  }
  findOutlookMemo.set(key, top);
  return top;
}

function parseTimestampMs(raw: string | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const direct = Date.parse(trimmed);
  if (Number.isFinite(direct)) return direct;
  const esMatch =
    /^(\d{1,2})\s+([a-záéíóúñ]+)\.?\s+(?:de\s+)?(\d{4})(?:,?\s+(\d{1,2}):(\d{2}))?/i.exec(trimmed);
  if (!esMatch) return null;
  const day = Number.parseInt(esMatch[1] ?? "", 10);
  const monthKey = (esMatch[2] ?? "").toLowerCase();
  const month = ES_SHORT_MONTH_INDEX[monthKey];
  const year = Number.parseInt(esMatch[3] ?? "", 10);
  const hour = esMatch[4] ? Number.parseInt(esMatch[4], 10) : 0;
  const minute = esMatch[5] ? Number.parseInt(esMatch[5], 10) : 0;
  if (
    month === undefined ||
    !Number.isFinite(day) ||
    !Number.isFinite(year) ||
    !Number.isFinite(hour) ||
    !Number.isFinite(minute)
  ) {
    return null;
  }
  return Date.UTC(year, month, day, hour + 6, minute);
}

function resolveOutlookGeneratedAtMs(o: MatchOutlook): number | null {
  const snap = getOutlookSnapshot();
  const candidates = [
    o.tsDecision,
    snap.generated_at,
    snap.outlooks_meta?.generated_at_utc,
  ];
  for (const iso of candidates) {
    const parsed = parseTimestampMs(iso);
    if (parsed !== null) return parsed;
  }
  return null;
}

function resolveGameGeneratedAtMs(
  game: OutlookGameInput,
  snapshotGeneratedAt?: string | null,
): number | null {
  const candidates = [
    snapshotGeneratedAt,
    game.generatedAt,
    game.inputsAsOf,
    game.updatedAt,
    game.updatedAtLabel,
  ];
  for (const candidate of candidates) {
    const parsed = parseTimestampMs(candidate);
    if (parsed !== null) return parsed;
  }
  return null;
}

function isOver35Row(row: TotalRowLike): boolean {
  const market = row.market.toLowerCase();
  const selection = row.selection.toLowerCase();
  if (market === "totals_3_5") {
    return selection === "over" || selection === "over_3.5" || selection === "over_3_5";
  }
  if (market !== "totals") return false;
  if (selection === "over_3.5" || selection === "over_3_5") return true;
  return (selection === "over" || selection.startsWith("over_")) && row.line === 3.5;
}

function extractLocalOver35Prob(rows: readonly TotalRowLike[] | undefined): number | null {
  if (!rows || rows.length === 0) return null;
  for (const r of rows) {
    if (isOver35Row(r) && typeof r.p === "number" && Number.isFinite(r.p)) {
      return r.p;
    }
  }
  return null;
}

function extractMatchOver35Prob(
  groups: readonly AnalysisMarketGroup[] | undefined,
): number | null {
  if (!groups || groups.length === 0) return null;
  for (const grp of groups) {
    const found = extractLocalOver35Prob(grp.rows);
    if (found !== null) return found;
  }
  return null;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function poissonOver35(totalGoals: number): number {
  if (!Number.isFinite(totalGoals) || totalGoals <= 0) return 0;
  const expNeg = Math.exp(-totalGoals);
  const pLe3 =
    expNeg *
    (1 + totalGoals + (totalGoals * totalGoals) / 2 + (totalGoals * totalGoals * totalGoals) / 6);
  return clamp01(1 - pLe3);
}

function outlookOver35Prob(outlook: MatchOutlook): number | null {
  const fromKey = sel(outlook, "totals_3_5", "over")?.p;
  if (typeof fromKey === "number" && Number.isFinite(fromKey)) return fromKey;
  const fromMarkets = outlook.markets
    .find((m) => m.marketKey === "totals_3_5")
    ?.selections.find((s) => s.selection === "over")?.p;
  return typeof fromMarkets === "number" && Number.isFinite(fromMarkets) ? fromMarkets : null;
}

export function isStaleInflatedFootballOutlook(
  outlook: MatchOutlook,
  matchTotalGoals: number | null | undefined,
  matchGeneratedAtMs: number | null | undefined,
  outlookGeneratedAtMs: number | null | undefined,
  localOver35Prob?: number | null,
): boolean {
  if (outlook.sport !== "football" || !outlook.dixonColesParams) return false;
  if (
    typeof matchGeneratedAtMs !== "number" ||
    !Number.isFinite(matchGeneratedAtMs) ||
    typeof outlookGeneratedAtMs !== "number" ||
    !Number.isFinite(outlookGeneratedAtMs)
  ) {
    return false;
  }
  if (matchGeneratedAtMs - outlookGeneratedAtMs <= STALE_OUTLOOK_DELTA_MS) {
    return false;
  }
  if (
    typeof matchTotalGoals !== "number" ||
    !Number.isFinite(matchTotalGoals) ||
    matchTotalGoals <= 0.5
  ) {
    return false;
  }
  const outlookTotal = outlook.dixonColesParams.lamHome + outlook.dixonColesParams.lamAway;
  if (!Number.isFinite(outlookTotal)) return false;
  if (outlookTotal - matchTotalGoals > MAX_OUTLOOK_TOTAL_INFLATION) {
    return true;
  }
  const over35Outlook = outlookOver35Prob(outlook);
  if (over35Outlook === null) return false;
  const baselineOver35 =
    typeof localOver35Prob === "number" &&
    Number.isFinite(localOver35Prob) &&
    localOver35Prob >= 0 &&
    localOver35Prob <= 1
      ? localOver35Prob
      : poissonOver35(matchTotalGoals);
  return over35Outlook - baselineOver35 > MAX_OUTLOOK_OVER35_INFLATION;
}

function relabel(label: string, o: MatchOutlook, game: TeamNames): string {
  return label.split(o.homeTeam).join(game.home.name).split(o.awayTeam).join(game.away.name);
}

function isPermittedFreshMarketBlock(
  market: MarketOutlook["market"],
  nowMs: number,
): market is NonNullable<MarketOutlook["market"]> {
  if (!market || !isMarketFresh(market.tsCaptured, nowMs)) return false;
  return isPermittedMarketQuoteBook(market.book, formatBookLabel(market.book));
}

function rowsOf(
  m: MarketOutlook,
  o: MatchOutlook,
  game: TeamNames,
  nowMs: number = Date.now(),
): PlatformMarketRow[] {
  const meta = MARKET_GROUPS[m.marketKey];
  if (!meta) return [];
  const freshQuote = isPermittedFreshMarketBlock(m.market, nowMs) ? m.market : null;
  const quoteBookLabel = freshQuote ? formatBookLabel(freshQuote.book) : null;
  const baseLine = typeof m.line === "number" && Number.isFinite(m.line) ? m.line : undefined;
  return m.selections.map((s) => {
    const rawPrice = freshQuote?.oddsBySelection?.[s.selection];
    const currentDecimal =
      typeof rawPrice === "number" && Number.isFinite(rawPrice) && rawPrice > 1 ? rawPrice : null;
    const rowLine =
      baseLine === undefined
        ? undefined
        : (meta.market === "handicap" || meta.market === "spread") &&
            s.selection.toLowerCase() === "away"
          ? baseLine === 0
            ? 0
            : -baseLine
          : baseLine;
    return {
      group: meta.group,
      market: meta.market,
      selection: s.selection,
      label: relabel(s.label, o, game),
      ...(rowLine !== undefined ? { line: rowLine } : {}),
      p: s.p,
      fairDecimal: s.fairOdds.decimal,
      fairAmerican: s.fairOdds.american,
      openDecimal: null,
      currentDecimal,
      quoteBookLabel: currentDecimal !== null ? quoteBookLabel : null,
      quoteCapturedAtUtc: currentDecimal !== null && freshQuote ? freshQuote.tsCaptured : null,
      edgePts: null,
    };
  });
}

export interface OutlookDetail {
  markets: PlatformMarketRow[];
  outlook: MatchOutlookSummary;
}

export function outlookDetailFromMatchOutlook(
  o: MatchOutlook,
  game: TeamNames,
  options: { generatedAtUtc?: string; nowMs?: number } = {},
): OutlookDetail | null {
  const nowMs = options.nowMs ?? Date.now();
  const publishedMarkets = o.markets.flatMap((m) =>
    annotatePublishedRows(
      m.marketKey,
      m.line,
      m.headline.selection,
      rowsOf(m, o, game, nowMs),
    ),
  );
  if (publishedMarkets.length === 0) return null;
  const derivedExtras = buildDerivedOutlookExtras(o, game);
  const markets = [...publishedMarkets, ...derivedExtras.rows];

  const result = o.marketsByKey["1x2"] ?? o.marketsByKey.moneyline ?? null;
  const freshBlocks = o.markets.filter((m) => isPermittedFreshMarketBlock(m.market, nowMs));
  const preferredFresh =
    result?.market && isPermittedFreshMarketBlock(result.market, nowMs)
      ? result.market
      : freshBlocks[0]?.market ?? null;

  return {
    markets,
    outlook: {
      generatedAtUtc: options.generatedAtUtc ?? getOutlookSnapshot().outlooks_meta?.generated_at_utc ?? o.tsDecision,
      mostLikely: result
        ? {
            label:
              result.headline.selection === "home"
                ? `Gana ${game.home.name}`
                : result.headline.selection === "away"
                  ? `Gana ${game.away.name}`
                  : "Empate",
            p: result.headline.p,
            fairDecimal: result.headline.fairOdds.decimal,
          }
        : null,
      scorelines: derivedExtras.scorelines,
      quality: {
        flag: o.dataQuality.flag,
        coveragePct: Math.round(o.dataQuality.coverageRatio * 100),
      },
      hasRecentQuote: freshBlocks.length > 0,
      latestQuote: preferredFresh
        ? {
            bookLabel: formatBookLabel(preferredFresh.book),
            capturedAtUtc: preferredFresh.tsCaptured,
          }
        : null,
    },
  };
}

export function outlookDetailFor(
  game: OutlookGameInput,
  nowMs: number = Date.now(),
  snapshotGeneratedAt?: string | null,
): OutlookDetail | null {
  const o = findOutlook(game);
  if (!o) return null;
  const matchGeneratedAtMs = resolveGameGeneratedAtMs(game, snapshotGeneratedAt);
  const outlookGeneratedAtMs = resolveOutlookGeneratedAtMs(o);
  const localOver35 =
    extractLocalOver35Prob(game.markets) ?? extractMatchOver35Prob(game.marketGroups);
  if (
    isStaleInflatedFootballOutlook(
      o,
      game.projection?.total,
      matchGeneratedAtMs,
      outlookGeneratedAtMs,
      localOver35,
    )
  ) {
    return null;
  }
  return outlookDetailFromMatchOutlook(o, game, { nowMs });
}

const round4 = (v: number) => Math.round(v * 10_000) / 10_000;

function fairOddsOf(p: number): { decimal: number; american: number } {
  const safeP = Number.isFinite(p) ? Math.max(0.01, Math.min(0.99, p)) : 0.5;
  const { decimal, american } = probabilityToFairOdds(safeP);
  return { decimal, american };
}

function row(
  market: string,
  selection: string,
  label: string,
  p: number,
  fairOdds: number,
  line?: number,
): AnalysisMarketRow {
  return {
    market: asMarketKey(market),
    selection,
    label,
    ...(line !== undefined ? { line } : {}),
    p,
    fairOdds,
  };
}

function sel(o: MatchOutlook, key: string, selection: string) {
  return o.marketsByKey[key as keyof MatchOutlook["marketsByKey"]]?.selections.find(
    (s) => s.selection === selection,
  );
}

const COUNT_MARKETS = new Set(["corners_total", "fouls_total", "yellow_total"]);
const CORE_V6_SOCCER_MARKETS = new Set([
  "h2h",
  "1x2",
  "double_chance",
  "totals",
  "btts",
  "dnb",
  "correct_score",
]);

function preserveCountGroups(groups: readonly AnalysisMarketGroup[] | undefined): AnalysisMarketGroup[] {
  if (!groups || groups.length === 0) return [];
  return groups.filter((group) => group.rows.some((r) => COUNT_MARKETS.has(r.market)));
}

function preserveNonCoreSoccerGroups(
  groups: readonly AnalysisMarketGroup[] | undefined,
): AnalysisMarketGroup[] {
  if (!groups || groups.length === 0) return [];
  return groups.filter((group) => group.rows.some((r) => !CORE_V6_SOCCER_MARKETS.has(r.market)));
}

export interface SoccerV6OutlookEnrichment {
  readonly league: string;
  readonly recalibrated: Soccer57V61Outlook;
  readonly playableVennAbers: Soccer57PrekickoffRecalibratedOutlookV60["playableVennAbers"];
}

export interface PureModelPreKickoffAnchorV61 {
  readonly x12: readonly [number, number, number];
  readonly projection: {
    readonly home: number;
    readonly away: number;
    readonly total: number;
    readonly margin: number;
  };
  readonly soccerModelMarkets?: CoherentSoccerMarketsV60;
  readonly usModelOutlook?: MultiSportWalkforwardOutlookV60;
  readonly calibratedByV61: boolean;
}

const PURE_MODEL_ANCHOR_MAX = 4_000;
const pureModelPreKickoffByGameId = new Map<string, PureModelPreKickoffAnchorV61>();

function setPureModelPreKickoffAnchorV6(
  gameId: string,
  entry: PureModelPreKickoffAnchorV61,
): void {
  if (!gameId) return;
  if (pureModelPreKickoffByGameId.size >= PURE_MODEL_ANCHOR_MAX && !pureModelPreKickoffByGameId.has(gameId)) {
    const oldest = pureModelPreKickoffByGameId.keys().next().value;
    if (oldest !== undefined) pureModelPreKickoffByGameId.delete(oldest);
  }
  pureModelPreKickoffByGameId.set(gameId, Object.freeze(entry));
}

export function getPureModelPreKickoffAnchorV6(
  gameId: string,
): PureModelPreKickoffAnchorV61 | null {
  return pureModelPreKickoffByGameId.get(gameId) ?? null;
}

export function clearPureModelPreKickoffCacheForTests(): void {
  pureModelPreKickoffByGameId.clear();
  v6OutlookMemo.clear();
}

export function calibrateOutlookPlayableProbV6(
  pRaw: number,
  league: string,
): VennAbersPlayableEvaluationV60 {
  return calibrateGlobalOddsV61({ pRaw, league });
}

const V6_OUTLOOK_MEMO_MAX = 4_000;
const v6OutlookMemo = new Map<string, SoccerV6OutlookEnrichment | null>();

function normalizeV6LeagueSlug(league: string): string {
  const clean = league.trim().toLowerCase();
  return clean === "la-liga" ? "laliga" : clean;
}

function resolveCausalEnvKeyV6(normLeague: string): number {
  const liveLeague = getLiveCausalStateV61()?.soccer.leagues[normLeague];
  if (liveLeague && liveLeague.games_ingested > 0 && Number.isFinite(liveLeague.shrunk_env_goals)) {
    return liveLeague.shrunk_env_goals;
  }
  const compSpec = getSoccer57CompetitionSpecV6(normLeague);
  if (
    compSpec &&
    typeof compSpec.causal_env_goals_final === "number" &&
    Number.isFinite(compSpec.causal_env_goals_final)
  ) {
    return compSpec.causal_env_goals_final;
  }
  const feedback = getLiveFeedbackArtifactV52().league_scoring_environments_2026;
  const fromFeedback = Object.prototype.hasOwnProperty.call(feedback, normLeague)
    ? feedback[normLeague]?.shrunk_env_goals
    : undefined;
  return typeof fromFeedback === "number" && Number.isFinite(fromFeedback) ? fromFeedback : 2.7;
}

function getOrComputeV6SoccerOutlook(
  league: string,
  projHome: number,
  projAway: number,
  rawH: number,
  rawD: number,
  rawA: number,
  extra?: {
    readonly homeTeam?: string | null;
    readonly awayTeam?: string | null;
    readonly homeTeamId?: string | null;
    readonly awayTeamId?: string | null;
    readonly neutralSite?: boolean;
    readonly roundLabel?: string | null;
    readonly marketAnchor?: SoccerMarketAnchorInputV61 | null;
  },
): SoccerV6OutlookEnrichment | null {
  const normLeague = normalizeV6LeagueSlug(league);
  const causalEnv = resolveCausalEnvKeyV6(normLeague);
  const anchorKey = extra?.marketAnchor
    ? `${extra.marketAnchor.source}:${(extra.marketAnchor.x12 ?? []).join(",")}:${extra.marketAnchor.over25 ?? ""}:${extra.marketAnchor.bttsYes ?? ""}`
    : "";
  const key = `${normLeague}|${extra?.homeTeamId ?? ""}|${extra?.awayTeamId ?? ""}|${extra?.homeTeam ?? ""}|${extra?.awayTeam ?? ""}|${extra?.roundLabel ?? ""}|${extra?.neutralSite ? "1" : "0"}|${projHome}|${projAway}|${rawH}|${rawD}|${rawA}|${causalEnv}|${anchorKey}`;
  if (v6OutlookMemo.has(key)) {
    return v6OutlookMemo.get(key) ?? null;
  }
  const recalibrated = recalibrateSoccer57MatchServerV6({
    league: normLeague,
    homeTeam: extra?.homeTeam ?? null,
    awayTeam: extra?.awayTeam ?? null,
    homeTeamId: extra?.homeTeamId ?? null,
    awayTeamId: extra?.awayTeamId ?? null,
    neutralSite: extra?.neutralSite ?? false,
    roundLabel: extra?.roundLabel ?? null,
    marketAnchor: extra?.marketAnchor ?? null,
    rawProjHome: projHome,
    rawProjAway: projAway,
    rawX12: [rawH, rawD, rawA],
  });
  let result: SoccerV6OutlookEnrichment | null = null;
  if (recalibrated) {
    result = Object.freeze({
      league: recalibrated.league,
      recalibrated,
      playableVennAbers: recalibrated.playableVennAbers,
    });
  }
  if (v6OutlookMemo.size >= V6_OUTLOOK_MEMO_MAX) {
    const oldestKey = v6OutlookMemo.keys().next().value;
    if (oldestKey !== undefined) {
      v6OutlookMemo.delete(oldestKey);
    }
  }
  v6OutlookMemo.set(key, result);
  return result;
}

export function recalibrateSoccerOutlookV6(
  match: Pick<MatchAnalysis, "sport" | "league" | "x12" | "projection"> & {
    readonly home?: { readonly id?: string; readonly slug?: string; readonly name?: string };
    readonly away?: { readonly id?: string; readonly slug?: string; readonly name?: string };
    readonly round?: string | null;
    readonly neutralSite?: boolean;
    readonly marketPulse?: MatchAnalysis["marketPulse"];
  },
  signalMarket?: SpacetimeSignal["market"] | null,
): SoccerV6OutlookEnrichment | null {
  if (match.sport !== "football") return null;
  const league = String(match.league);
  if (!isSoccer57LeagueV6(league)) return null;
  if (!match.x12 || !match.projection) return null;
  const [rawH, rawD, rawA] = match.x12;
  const sum = rawH + rawD + rawA;
  if (
    !Number.isFinite(sum) ||
    sum <= 0 ||
    !Number.isFinite(match.projection.home) ||
    !Number.isFinite(match.projection.away) ||
    match.projection.home <= 0 ||
    match.projection.away <= 0
  ) {
    return null;
  }
  const marketAnchor =
    extractSoccerMarketAnchorFromSignalV61(signalMarket) ??
    extractSoccerMarketAnchorFromPulseV61(match.marketPulse);
  return getOrComputeV6SoccerOutlook(
    league,
    match.projection.home,
    match.projection.away,
    rawH,
    rawD,
    rawA,
    {
      homeTeam: match.home?.name ?? null,
      awayTeam: match.away?.name ?? null,
      homeTeamId: match.home?.id ?? match.home?.slug ?? null,
      awayTeamId: match.away?.id ?? match.away?.slug ?? null,
      neutralSite: Boolean(match.neutralSite ?? false),
      roundLabel: match.round ?? null,
      marketAnchor,
    },
  );
}

function footballGroupsFromV6(
  rec: Soccer57PrekickoffRecalibratedOutlookV60,
  match: MatchAnalysis,
): AnalysisMarketGroup[] {
  const m = rec.markets;
  const tot25Over = round4(Math.max(0.002, Math.min(0.998, m.totals_2_5.over)));
  const tot25Under = round4(1 - tot25Over);
  const bttsYes = round4(Math.max(0.002, Math.min(0.998, m.btts.yes)));
  const bttsNo = round4(1 - bttsYes);
  const groups: AnalysisMarketGroup[] = [
    {
      group: "Resultado",
      rows: [
        row("h2h", "home", `${match.home.name} gana`, round4(m["1x2"].home), fairOddsOf(m["1x2"].home).decimal),
        row("h2h", "draw", "Empate", round4(m["1x2"].draw), fairOddsOf(m["1x2"].draw).decimal),
        row("h2h", "away", `${match.away.name} gana`, round4(m["1x2"].away), fairOddsOf(m["1x2"].away).decimal),
      ],
    },
    {
      group: "Doble oportunidad",
      rows: [
        row(
          "double_chance",
          "1x",
          `${match.home.name} o empate`,
          round4(m.double_chance["1X"]),
          fairOddsOf(m.double_chance["1X"]).decimal,
        ),
        row(
          "double_chance",
          "x2",
          `${match.away.name} o empate`,
          round4(m.double_chance.X2),
          fairOddsOf(m.double_chance.X2).decimal,
        ),
        row(
          "double_chance",
          "12",
          "Sin empate",
          round4(m.double_chance["12"]),
          fairOddsOf(m.double_chance["12"]).decimal,
        ),
      ],
    },
    {
      group: "Goles totales",
      rows: [
        row("totals", "over_1.5", "Más de 1.5 goles", round4(m.totals_1_5.over), fairOddsOf(m.totals_1_5.over).decimal, 1.5),
        row("totals", "under_1.5", "Menos de 1.5 goles", round4(m.totals_1_5.under), fairOddsOf(m.totals_1_5.under).decimal, 1.5),
        row("totals", "over_2.5", "Más de 2.5 goles", tot25Over, fairOddsOf(tot25Over).decimal, 2.5),
        row("totals", "under_2.5", "Menos de 2.5 goles", tot25Under, fairOddsOf(tot25Under).decimal, 2.5),
        row("totals", "over_3.5", "Más de 3.5 goles", round4(m.totals_3_5.over), fairOddsOf(m.totals_3_5.over).decimal, 3.5),
        row("totals", "under_3.5", "Menos de 3.5 goles", round4(m.totals_3_5.under), fairOddsOf(m.totals_3_5.under).decimal, 3.5),
      ],
    },
    {
      group: "Ambos anotan",
      rows: [
        row("btts", "yes", "Sí", bttsYes, fairOddsOf(bttsYes).decimal),
        row("btts", "no", "No", bttsNo, fairOddsOf(bttsNo).decimal),
      ],
    },
    {
      group: "Empate no acción",
      rows: [
        row("dnb", "home", match.home.name, round4(m.dnb.home), fairOddsOf(m.dnb.home).decimal),
        row("dnb", "away", match.away.name, round4(m.dnb.away), fairOddsOf(m.dnb.away).decimal),
      ],
    },
    {
      group: "Marcador exacto (más probables)",
      rows: m.topScorelines.map((s) =>
        row(
          "correct_score",
          `${s.homeGoals}-${s.awayGoals}`,
          `${s.homeGoals}–${s.awayGoals}`,
          round4(s.probability),
          s.fairOdds.decimal,
        ),
      ),
    },
  ];
  return groups;
}

export function buildV6SoccerOutlookDetail(
  game: OutlookGameInput & {
    readonly x12?: readonly [number, number, number] | null;
    readonly projection?: { readonly home: number; readonly away: number; readonly total: number } | null;
    readonly kickoffUtc?: string | null;
  },
): OutlookDetail | null {
  if (!isSoccer57LeagueV6(game.league)) return null;
  if (!game.x12 || !game.projection) return null;
  const [rawH, rawD, rawA] = game.x12;
  const sum = rawH + rawD + rawA;
  if (
    !Number.isFinite(sum) ||
    sum <= 0 ||
    !Number.isFinite(game.projection.home) ||
    !Number.isFinite(game.projection.away) ||
    game.projection.home <= 0 ||
    game.projection.away <= 0
  ) {
    return null;
  }
  const v6 = getOrComputeV6SoccerOutlook(
    game.league,
    game.projection.home,
    game.projection.away,
    rawH,
    rawD,
    rawA,
    {
      homeTeam: game.home.name,
      awayTeam: game.away.name,
    },
  );
  if (!v6) return null;
  const rec = v6.recalibrated;
  const m = rec.markets;
  const tot25Over = round4(Math.max(0.002, Math.min(0.998, m.totals_2_5.over)));
  const tot25 = { over: tot25Over, under: round4(1 - tot25Over) };
  const bttsYes = round4(Math.max(0.002, Math.min(0.998, m.btts.yes)));
  const btts = { yes: bttsYes, no: round4(1 - bttsYes) };
  const makeRow = (
    group: string,
    market: string,
    selection: string,
    label: string,
    p: number,
    cardCategory: NonNullable<PlatformMarketRow["cardCategory"]>,
    cardTitle: string,
    isMostLikely: boolean,
    line?: number,
  ): PlatformMarketRow => {
    const fair = fairOddsOf(p);
    return {
      group,
      market,
      selection,
      label,
      ...(line !== undefined ? { line } : {}),
      p: round4(p),
      fairDecimal: fair.decimal,
      fairAmerican: fair.american,
      openDecimal: null,
      currentDecimal: null,
      quoteBookLabel: null,
      quoteCapturedAtUtc: null,
      edgePts: null,
      isDerived: false,
      cardCategory,
      cardTitle,
      isMostLikely,
    };
  };

  const pH = m["1x2"].home;
  const pD = m["1x2"].draw;
  const pA = m["1x2"].away;
  const top1x2 = pH >= pD && pH >= pA ? "home" : pA >= pD ? "away" : "draw";

  const markets: PlatformMarketRow[] = [
    makeRow("Resultado 1X2", "1x2", "home", `Gana ${game.home.name}`, pH, "resultado", "Resultado 1X2", top1x2 === "home"),
    makeRow("Resultado 1X2", "1x2", "draw", "Empate", pD, "resultado", "Resultado 1X2", top1x2 === "draw"),
    makeRow("Resultado 1X2", "1x2", "away", `Gana ${game.away.name}`, pA, "resultado", "Resultado 1X2", top1x2 === "away"),
    makeRow("Doble oportunidad", "double_chance", "1X", `${game.home.name} o empate`, m.double_chance["1X"], "resultado", "Doble oportunidad", m.double_chance["1X"] >= m.double_chance.X2 && m.double_chance["1X"] >= m.double_chance["12"]),
    makeRow("Doble oportunidad", "double_chance", "12", "Sin empate", m.double_chance["12"], "resultado", "Doble oportunidad", m.double_chance["12"] > m.double_chance["1X"] && m.double_chance["12"] >= m.double_chance.X2),
    makeRow("Doble oportunidad", "double_chance", "X2", `${game.away.name} o empate`, m.double_chance.X2, "resultado", "Doble oportunidad", m.double_chance.X2 > m.double_chance["1X"] && m.double_chance.X2 > m.double_chance["12"]),
    makeRow("Total de goles", "totals", "over", "Más de 1.5 goles", m.totals_1_5.over, "goles", "Total de goles (1.5)", m.totals_1_5.over >= m.totals_1_5.under, 1.5),
    makeRow("Total de goles", "totals", "under", "Menos de 1.5 goles", m.totals_1_5.under, "goles", "Total de goles (1.5)", m.totals_1_5.under > m.totals_1_5.over, 1.5),
    makeRow("Total de goles", "totals", "over", "Más de 2.5 goles", tot25.over, "goles", "Total de goles (2.5)", tot25.over >= tot25.under, 2.5),
    makeRow("Total de goles", "totals", "under", "Menos de 2.5 goles", tot25.under, "goles", "Total de goles (2.5)", tot25.under > tot25.over, 2.5),
    makeRow("Total de goles", "totals", "over", "Más de 3.5 goles", m.totals_3_5.over, "goles", "Total de goles (3.5)", m.totals_3_5.over >= m.totals_3_5.under, 3.5),
    makeRow("Total de goles", "totals", "under", "Menos de 3.5 goles", m.totals_3_5.under, "goles", "Total de goles (3.5)", m.totals_3_5.under > m.totals_3_5.over, 3.5),
    makeRow("Ambos anotan", "btts", "yes", "Sí", btts.yes, "goles", "Ambos anotan", btts.yes >= btts.no),
    makeRow("Ambos anotan", "btts", "no", "No", btts.no, "goles", "Ambos anotan", btts.no > btts.yes),
    makeRow("Empate no acción", "dnb", "home", game.home.name, m.dnb.home, "resultado", "Empate no acción", m.dnb.home >= m.dnb.away),
    makeRow("Empate no acción", "dnb", "away", game.away.name, m.dnb.away, "resultado", "Empate no acción", m.dnb.away > m.dnb.home),
  ];

  const mostLikely =
    top1x2 === "home"
      ? { label: `Gana ${game.home.name}`, p: round4(pH), fairDecimal: m["1x2"].fairOddsHome.decimal }
      : top1x2 === "away"
        ? { label: `Gana ${game.away.name}`, p: round4(pA), fairDecimal: m["1x2"].fairOddsAway.decimal }
        : { label: "Empate", p: round4(pD), fairDecimal: m["1x2"].fairOddsDraw.decimal };

  const isActive = rec.competitionStatus === "causal_walk_forward_2026_active";
  return {
    markets,
    outlook: {
      generatedAtUtc: game.generatedAt ?? game.kickoffUtc ?? new Date().toISOString(),
      mostLikely,
      scorelines: m.topScorelines.map((s) => ({
        home: s.homeGoals,
        away: s.awayGoals,
        p: round4(s.probability),
        fairDecimal: s.fairOdds.decimal,
      })),
      quality: {
        flag: isActive ? "ok" : "fallback_base_rate",
        coveragePct: isActive ? 92 : 75,
      },
      hasRecentQuote: false,
      latestQuote: null,
    },
  };
}

function footballGroups(o: MatchOutlook, match: MatchAnalysis): AnalysisMarketGroup[] {
  const groups: AnalysisMarketGroup[] = [];
  const home = sel(o, "1x2", "home");
  const draw = sel(o, "1x2", "draw");
  const away = sel(o, "1x2", "away");
  if (home && draw && away) {
    groups.push({
      group: "Resultado",
      rows: [
        row("h2h", "home", `${match.home.name} gana`, home.p, home.fairOdds.decimal),
        row("h2h", "draw", "Empate", draw.p, draw.fairOdds.decimal),
        row("h2h", "away", `${match.away.name} gana`, away.p, away.fairOdds.decimal),
      ],
    });
  }
  const dc = [
    ["1X", "1x", `${match.home.name} o empate`],
    ["X2", "x2", `${match.away.name} o empate`],
    ["12", "12", "Sin empate"],
  ] as const;
  const dcRows = dc.flatMap(([key, selection, label]) => {
    const s = sel(o, "double_chance", key);
    return s ? [row("double_chance", selection, label, s.p, s.fairOdds.decimal)] : [];
  });
  if (dcRows.length > 0) groups.push({ group: "Doble oportunidad", rows: dcRows });

  const totals = (
    [
      ["1_5", 1.5],
      ["2_5", 2.5],
      ["3_5", 3.5],
    ] as const
  ).flatMap(([k, line]) => {
    const over = sel(o, `totals_${k}`, "over");
    const under = sel(o, `totals_${k}`, "under");
    return [
      ...(over
        ? [row("totals", `over_${line}`, `Más de ${line} goles`, over.p, over.fairOdds.decimal, line)]
        : []),
      ...(under
        ? [
            row(
              "totals",
              `under_${line}`,
              `Menos de ${line} goles`,
              under.p,
              under.fairOdds.decimal,
              line,
            ),
          ]
        : []),
    ];
  });
  if (totals.length > 0) groups.push({ group: "Goles totales", rows: totals });

  const yes = sel(o, "btts", "yes");
  const no = sel(o, "btts", "no");
  if (yes && no) {
    groups.push({
      group: "Ambos anotan",
      rows: [
        row("btts", "yes", "Sí", yes.p, yes.fairOdds.decimal),
        row("btts", "no", "No", no.p, no.fairOdds.decimal),
      ],
    });
  }

  if (o.topScorelines.length > 0) {
    groups.push({
      group: "Marcador exacto (más probables)",
      rows: o.topScorelines.map((s) =>
        row(
          "correct_score",
          `${s.homeGoals}-${s.awayGoals}`,
          `${s.homeGoals}–${s.awayGoals}`,
          s.p,
          s.fairOdds.decimal,
        ),
      ),
    });
  }
  return groups;
}

const CONF_ALTA = 62;
const CONF_MEDIA = 45;
const gamesPlayed = (record: string): number | null => {
  const raw = /(\d+)\s*PJ/i.exec(record)?.[1];
  return raw ? parseStrictFiniteNumber(raw) : null;
};

export function outlookConfidence(
  o: MatchOutlook,
  match: MatchAnalysis,
  favorite: number,
): NonNullable<MatchAnalysis["confidence"]> {
  const isNfl = o.sport === "nfl";
  const floor = isNfl ? 0.5 : 0.34;
  const ceil = isNfl ? 0.85 : 0.75;
  const fav = clamp01((favorite - floor) / (ceil - floor));
  const coverage = clamp01(o.dataQuality.coverageRatio);
  const homeGames = gamesPlayed(match.home.record);
  const awayGames = gamesPlayed(match.away.record);
  const minGames =
    homeGames !== null && awayGames !== null ? Math.min(homeGames, awayGames) : null;
  const sample = minGames !== null ? clamp01(minGames / 10) : 0.5;
  const score = Math.round(100 * (0.5 * fav + 0.3 * coverage + 0.2 * sample));
  const level = score >= CONF_ALTA ? "alta" : score >= CONF_MEDIA ? "media" : "baja";
  const pct = (v: number) => `${Math.round(v * 100)} %`;

  const reasons: string[] = [];
  if (fav >= 0.6) reasons.push("Favorito claro");
  else if (fav <= 0.2) reasons.push("Partido parejo");
  if (o.dataQuality.flag === "fallback_base_rate") reasons.push("Base histórica de la liga");
  else if (coverage < 0.5) reasons.push(`Cobertura en progreso (${pct(coverage)} del modelo)`);
  else reasons.push("Cobertura calibrada");
  if (sample < 0.5) reasons.push("Poca muestra esta temporada");

  return {
    score,
    level,
    reasons: reasons.slice(0, 3),
    factors: [
      {
        key: "favorite",
        label: "Favorito",
        value: fav,
        weight: 0.5,
        detail: `El resultado más probable tiene ${pct(favorite)}. Entre más se separa del resto, más claro es el partido.`,
      },
      {
        key: "coverage",
        label: "Datos disponibles",
        value: coverage,
        weight: 0.3,
        detail: `El modelo tiene ${pct(coverage)} de los datos que usa (alineaciones, bajas, forma, mercado).`,
      },
      {
        key: "sample",
        label: "Partidos jugados",
        value: sample,
        weight: 0.2,
        detail:
          minGames !== null
            ? `El equipo con menos juegos lleva ${minGames} esta temporada; con 10 o más la muestra es suficiente.`
            : "No hay registro de partidos jugados esta temporada.",
      },
    ],
  };
}

export interface OutlookApplied {
  match: MatchAnalysis;
  signal: SpacetimeSignal | null;
}

function freshSignalMarket(
  o: MatchOutlook,
  isNfl: boolean,
  nowMs: number,
): NonNullable<SpacetimeSignal["market"]> | null {
  const mkt = isNfl ? o.marketsByKey.moneyline?.market : o.marketsByKey["1x2"]?.market;
  if (!mkt || !isPermittedFreshMarketBlock(mkt, nowMs) || !mkt.oddsBySelection) {
    return null;
  }
  const homeOdds = mkt.oddsBySelection.home;
  const awayOdds = mkt.oddsBySelection.away;
  const drawOdds = isNfl ? null : (mkt.oddsBySelection.draw ?? null);
  if (
    typeof homeOdds !== "number" ||
    !Number.isFinite(homeOdds) ||
    homeOdds <= 1 ||
    typeof awayOdds !== "number" ||
    !Number.isFinite(awayOdds) ||
    awayOdds <= 1 ||
    (!isNfl && (typeof drawOdds !== "number" || !Number.isFinite(drawOdds) || drawOdds <= 1))
  ) {
    return null;
  }

  const invHome = 1 / homeOdds;
  const invDraw = drawOdds ? 1 / drawOdds : 0;
  const invAway = 1 / awayOdds;
  const overroundRaw = invHome + invDraw + invAway;
  if (!Number.isFinite(overroundRaw) || overroundRaw <= 0) return null;

  const bookName = formatBookLabel(mkt.book);
  return {
    bookLabel: bookLabelWithDate(bookName, mkt.tsCaptured),
    asOfUtc: mkt.tsCaptured,
    overround: mkt.overround > 0 ? mkt.overround : round4(overroundRaw),
    noVig: {
      home: round4(invHome / overroundRaw),
      draw: drawOdds ? round4(invDraw / overroundRaw) : 0,
      away: round4(invAway / overroundRaw),
    },
    odds: {
      home: Math.round(homeOdds * 100) / 100,
      draw: drawOdds ? Math.round(drawOdds * 100) / 100 : null,
      away: Math.round(awayOdds * 100) / 100,
    },
  };
}

function alignSignalToLocalMatch(
  match: MatchAnalysis,
  signal: SpacetimeSignal | null,
  nowMs: number,
): SpacetimeSignal | null {
  if (!signal) return null;
  const freshMarket =
    signal.market && isMarketFresh(signal.market.asOfUtc, nowMs) ? signal.market : null;
  return {
    ...signal,
    outlookDriven: true,
    probs: match.x12
      ? { home: match.x12[0], draw: match.x12[1], away: match.x12[2] }
      : signal.probs,
    market: freshMarket,
    value: [],
    expectedTotal: match.projection?.total ?? signal.expectedTotal,
    expectedMargin:
      match.projection?.margin ??
      (match.projection
        ? match.projection.home - match.projection.away
        : signal.expectedMargin),
  };
}

export function applyOutlookWithMatchOutlook(
  match: MatchAnalysis,
  signal: SpacetimeSignal | null,
  o: MatchOutlook,
  nowMs: number = Date.now(),
): OutlookApplied {
  const isNfl = match.sport === "american-football" || match.league === "nfl";
  const market = freshSignalMarket(o, isNfl, nowMs);

  if (isNfl) {
    const hasSharpMarket = Boolean(
      o.marketsByKey.moneyline?.selections.some((s) => s.dataQuality?.sharpMarketAvailable),
    );
    const isFallbackLowCoverage =
      o.dataQuality.flag === "low_coverage" || o.dataQuality.flag === "fallback_base_rate";
    const snapshotHasSignal = Boolean(
      match.x12 &&
        Number.isFinite(match.x12[0]) &&
        Number.isFinite(match.x12[2]) &&
        match.x12[0] > 0 &&
        match.x12[2] > 0,
    );
    if (isFallbackLowCoverage && !market && !hasSharpMarket && snapshotHasSignal && match.x12) {
      return {
        match,
        signal: signal
          ? {
              ...signal,
              outlookDriven: true,
              probs: { home: match.x12[0], draw: 0, away: match.x12[2] },
              value: signal.market ? signal.value : [],
              expectedTotal: match.projection?.total ?? signal.expectedTotal,
              expectedMargin:
                match.projection?.margin ??
                (match.projection
                  ? match.projection.home - match.projection.away
                  : signal.expectedMargin),
            }
          : null,
      };
    }

    const home = sel(o, "moneyline", "home");
    const away = sel(o, "moneyline", "away");
    if (!home || !away) return { match, signal };
    const total = home.p + away.p;
    const pHome = home.p / total;
    const pAway = away.p / total;
    const marketGroups = (match.marketGroups ?? []).map((g) =>
      g.rows.some((r) => r.market === "h2h")
        ? {
            ...g,
            rows: g.rows.map((r) =>
              r.market !== "h2h"
                ? r
                : r.selection === "home"
                  ? { ...r, p: pHome, fairOdds: 1 / pHome }
                  : r.selection === "away"
                    ? { ...r, p: pAway, fairOdds: 1 / pAway }
                    : r,
            ),
          }
        : g,
    );
    return {
      match: {
        ...match,
        x12: [round4(pHome), 0, round4(pAway)],
        marketGroups,
        picks: [],
        confidence: outlookConfidence(o, match, Math.max(pHome, pAway)),
        outcomes: match.outcomes.map((oc) =>
          oc.key === "home" ? { ...oc, probability: pHome } : oc.key === "away" ? { ...oc, probability: pAway } : oc,
        ),
      },
      signal: signal
        ? { ...signal, probs: { home: pHome, draw: 0, away: pAway }, market, value: [] }
        : null,
    };
  }

  const home = sel(o, "1x2", "home");
  const draw = sel(o, "1x2", "draw");
  const away = sel(o, "1x2", "away");
  if (!home || !draw || !away) return { match, signal };

  const dc = o.dixonColesParams;
  const projection = dc
    ? { home: dc.lamHome, away: dc.lamAway, total: dc.lamHome + dc.lamAway, margin: dc.lamHome - dc.lamAway }
    : match.projection;
  const top = o.topScorelines[0];
  const probs = { home: home.p, draw: draw.p, away: away.p };
  const outcomeP: Record<string, number> = probs;

  return {
    match: {
      ...match,
      x12: [round4(home.p), round4(draw.p), round4(away.p)],
      marketGroups: [...footballGroups(o, match), ...preserveCountGroups(match.marketGroups)],
      mostLikelyScore: top ? { home: top.homeGoals, away: top.awayGoals, p: top.p } : match.mostLikelyScore,
      projection,
      picks: [],
      confidence: outlookConfidence(o, match, Math.max(home.p, draw.p, away.p)),
      outcomes: match.outcomes.map((oc) =>
        outcomeP[oc.key] !== undefined
          ? {
              ...oc,
              probability: outcomeP[oc.key]!,
              fairOdds: fairOddsOf(outcomeP[oc.key]!),
            }
          : oc,
      ),
    },
    signal: signal
      ? {
          ...signal,
          outlookDriven: true,
          probs,
          market,
          value: [],
          expectedTotal: projection?.total ?? signal.expectedTotal,
          expectedMargin: projection ? projection.home - projection.away : signal.expectedMargin,
        }
      : null,
  };
}

function resolveUsSportFromMatch(
  match: Pick<MatchAnalysis, "sport" | "league">,
): MultiSportLeagueV60 | null {
  if (match.sport === "basketball" || match.league === "nba") return "nba";
  if (match.sport === "ice-hockey" || match.league === "nhl") return "nhl";
  if (match.sport === "american-football" || match.league === "nfl") return "nfl";
  if (match.sport === "baseball" || match.league === "mlb") return "mlb";
  return null;
}

const CORE_US_V61_MARKETS = new Set([
  "moneyline",
  "h2h",
  "spread",
  "spreads",
  "handicap",
  "puck_line",
  "run_line",
  "totals",
]);

function formatSignedUsLine(line: number): string {
  const clean = line === 0 ? 0 : line;
  const text = Number.isInteger(clean) ? `${clean}.0` : String(clean);
  return clean > 0 ? `+${text}` : text;
}

function usMarketGroupsFromV61(
  out: MultiSportWalkforwardOutlookV60,
  match: MatchAnalysis,
): AnalysisMarketGroup[] {
  const pHome = round4(out.p_home);
  const pAway = round4(out.p_away);
  const groups: AnalysisMarketGroup[] = [
    {
      group: out.sport === "nhl" ? "Ganador (incluye tiempo extra)" : "Ganador",
      rows: [
        row("moneyline", "home", `${match.home.name} gana`, pHome, fairOddsOf(pHome).decimal),
        row("moneyline", "away", `${match.away.name} gana`, pAway, fairOddsOf(pAway).decimal),
      ],
    },
  ];

  if (out.sport === "nba") {
    const hLine = out.spread_line_home;
    const aLine = hLine === 0 ? 0 : -hLine;
    const pHomeSp = round4(out.p_spread_home_cover_no_push);
    const pAwaySp = round4(1 - pHomeSp);
    groups.push({
      group: "Hándicap (Spread)",
      rows: [
        row(
          "spread",
          `home_${formatSignedUsLine(hLine)}`,
          `${match.home.name} ${formatSignedUsLine(hLine)} puntos`,
          pHomeSp,
          fairOddsOf(pHomeSp).decimal,
          hLine,
        ),
        row(
          "spread",
          `away_${formatSignedUsLine(aLine)}`,
          `${match.away.name} ${formatSignedUsLine(aLine)} puntos`,
          pAwaySp,
          fairOddsOf(pAwaySp).decimal,
          aLine,
        ),
      ],
    });
    const totRows: AnalysisMarketRow[] = [];
    for (const entry of Object.values(out.totals_by_line)) {
      const pOv = round4(entry.p_over_no_push);
      const pUn = round4(entry.p_under_no_push);
      totRows.push(
        row("totals", `over_${entry.line}`, `Más de ${entry.line} puntos`, pOv, fairOddsOf(pOv).decimal, entry.line),
        row("totals", `under_${entry.line}`, `Menos de ${entry.line} puntos`, pUn, fairOddsOf(pUn).decimal, entry.line),
      );
    }
    if (totRows.length > 0) groups.push({ group: "Totales", rows: totRows });
  } else if (out.sport === "nhl") {
    const pHm15 = round4(out.p_puckline_home_minus_1_5);
    const pAp15 = round4(out.p_puckline_away_plus_1_5);
    const pHp15 = round4(out.p_puckline_home_plus_1_5);
    const pAm15 = round4(out.p_puckline_away_minus_1_5);
    groups.push({
      group: "Puck Line",
      rows: [
        row("puck_line", "home_-1.5", `${match.home.name} -1.5 goles`, pHm15, fairOddsOf(pHm15).decimal, -1.5),
        row("puck_line", "away_+1.5", `${match.away.name} +1.5 goles`, pAp15, fairOddsOf(pAp15).decimal, 1.5),
        row("puck_line", "home_+1.5", `${match.home.name} +1.5 goles`, pHp15, fairOddsOf(pHp15).decimal, 1.5),
        row("puck_line", "away_-1.5", `${match.away.name} -1.5 goles`, pAm15, fairOddsOf(pAm15).decimal, -1.5),
      ],
    });
    const totRows: AnalysisMarketRow[] = [];
    for (const entry of Object.values(out.totals_by_line)) {
      const pOv = round4(entry.p_over_no_push);
      const pUn = round4(entry.p_under_no_push);
      totRows.push(
        row("totals", `over_${entry.line}`, `Más de ${entry.line} goles`, pOv, fairOddsOf(pOv).decimal, entry.line),
        row("totals", `under_${entry.line}`, `Menos de ${entry.line} goles`, pUn, fairOddsOf(pUn).decimal, entry.line),
      );
    }
    if (totRows.length > 0) groups.push({ group: "Goles totales", rows: totRows });
  } else if (out.sport === "nfl") {
    const hLine = out.spread_line_home;
    const aLine = hLine === 0 ? 0 : -hLine;
    const pHomeSp = round4(out.p_spread_home_cover_no_push);
    const pAwaySp = round4(1 - pHomeSp);
    groups.push({
      group: "Hándicap (Spread)",
      rows: [
        row(
          "spread",
          `home_${formatSignedUsLine(hLine)}`,
          `${match.home.name} ${formatSignedUsLine(hLine)} puntos`,
          pHomeSp,
          fairOddsOf(pHomeSp).decimal,
          hLine,
        ),
        row(
          "spread",
          `away_${formatSignedUsLine(aLine)}`,
          `${match.away.name} ${formatSignedUsLine(aLine)} puntos`,
          pAwaySp,
          fairOddsOf(pAwaySp).decimal,
          aLine,
        ),
      ],
    });
    const totRows: AnalysisMarketRow[] = [];
    for (const entry of Object.values(out.totals_by_line)) {
      const pOv = round4(entry.p_over_no_push);
      const pUn = round4(entry.p_under_no_push);
      totRows.push(
        row("totals", `over_${entry.line}`, `Más de ${entry.line} puntos`, pOv, fairOddsOf(pOv).decimal, entry.line),
        row("totals", `under_${entry.line}`, `Menos de ${entry.line} puntos`, pUn, fairOddsOf(pUn).decimal, entry.line),
      );
    }
    if (totRows.length > 0) groups.push({ group: "Puntos totales", rows: totRows });
  } else if (out.sport === "mlb") {
    const pHm15 = round4(out.full_game.p_runline_home_minus_1_5);
    const pAp15 = round4(out.full_game.p_runline_away_plus_1_5);
    groups.push({
      group: "Run Line",
      rows: [
        row("run_line", "home_-1.5", `${match.home.name} -1.5 carreras`, pHm15, fairOddsOf(pHm15).decimal, -1.5),
        row("run_line", "away_+1.5", `${match.away.name} +1.5 carreras`, pAp15, fairOddsOf(pAp15).decimal, 1.5),
      ],
    });
    const totRows: AnalysisMarketRow[] = [];
    for (const entry of Object.values(out.full_game.totals_by_line)) {
      const pOv = round4(entry.p_over_no_push);
      const pUn = round4(entry.p_under_no_push);
      totRows.push(
        row("totals", `over_${entry.line}`, `Más de ${entry.line} carreras`, pOv, fairOddsOf(pOv).decimal, entry.line),
        row("totals", `under_${entry.line}`, `Menos de ${entry.line} carreras`, pUn, fairOddsOf(pUn).decimal, entry.line),
      );
    }
    if (totRows.length > 0) groups.push({ group: "Carreras totales", rows: totRows });
  }

  const preservedExtra = (match.marketGroups ?? []).filter((g) =>
    g.rows.some((r) => !CORE_US_V61_MARKETS.has(String(r.market).trim().toLowerCase())),
  );
  return [...groups, ...preservedExtra];
}

function registerPureModelAnchorForLiveOutlookMatch(match: MatchAnalysis): void {
  const isNfl = match.sport === "american-football" || match.league === "nfl";
  if (isNfl) {
    const nflPure = tryProjectMultiSportFromStateV6({
      sport: "nfl",
      homeTeam: match.home.name,
      awayTeam: match.away.name,
      homeCode: match.home.code,
      awayCode: match.away.code,
      gameDate: match.day || match.kickoffUtc.slice(0, 10),
      neutralSite: Boolean(match.neutralSite ?? false),
      marketAnchor: null,
    });
    if (nflPure && nflPure.usedLiveState && nflPure.modelOutlook.sport === "nfl") {
      const mod = nflPure.modelOutlook;
      const total = round4(mod.expected_total);
      const margin = round4(mod.expected_margin);
      setPureModelPreKickoffAnchorV6(match.id, {
        x12: [round4(nflPure.pHomeModel), 0, round4(1 - nflPure.pHomeModel)],
        projection: {
          home: round4(0.5 * (total + margin)),
          away: round4(0.5 * (total - margin)),
          total,
          margin,
        },
        usModelOutlook: mod,
        calibratedByV61: true,
      });
    }
    return;
  }

  const pureSoccer = recalibrateSoccerOutlookV6(match, null);
  if (pureSoccer) {
    const rec = pureSoccer.recalibrated;
    const modelX12 = rec.modelMarkets["1x2"];
    const modelHomeGoals = round4(rec.totalGoalsTarget * (modelX12.home + 0.5 * modelX12.draw));
    const modelAwayGoals = round4(Math.max(0.1, rec.totalGoalsTarget - modelHomeGoals));
    setPureModelPreKickoffAnchorV6(match.id, {
      x12: [round4(modelX12.home), round4(modelX12.draw), round4(modelX12.away)],
      projection: {
        home: modelHomeGoals,
        away: modelAwayGoals,
        total: round4(rec.totalGoalsTarget),
        margin: round4(modelHomeGoals - modelAwayGoals),
      },
      soccerModelMarkets: rec.modelMarkets,
      calibratedByV61: true,
    });
  }
}

export function applyOutlook(
  match: MatchAnalysis & {
    generatedAt?: string | null;
    inputsAsOf?: string | null;
    preGame?: PreGameIntel | null;
  },
  signal: SpacetimeSignal | null,
  nowMs: number = Date.now(),
  snapshotGeneratedAt?: string | null,
): OutlookApplied {
  if (match.status === "FT") return { match, signal };
  const o = findOutlook(match);
  if (!o) {
    const freshSigMarket =
      signal?.market && isMarketFresh(signal.market.asOfUtc, nowMs) ? signal.market : null;
    const v6 = recalibrateSoccerOutlookV6(match, freshSigMarket);
    if (v6) {
      const rec = v6.recalibrated;
      const x12Probs = rec.markets["1x2"];
      const modelX12Probs = rec.modelMarkets["1x2"];
      const pHome = round4(x12Probs.home);
      const pDraw = round4(x12Probs.draw);
      const pAway = round4(x12Probs.away);
      const top = rec.markets.topScorelines[0];
      const projection = {
        home: round4(rec.muHome),
        away: round4(rec.muAway),
        total: round4(rec.expectedTotalImplied),
        margin: round4(rec.muHome - rec.muAway),
      };
      const modelHomeGoals = round4(rec.totalGoalsTarget * (modelX12Probs.home + 0.5 * modelX12Probs.draw));
      const modelAwayGoals = round4(Math.max(0.1, rec.totalGoalsTarget - modelHomeGoals));
      setPureModelPreKickoffAnchorV6(match.id, {
        x12: [round4(modelX12Probs.home), round4(modelX12Probs.draw), round4(modelX12Probs.away)],
        projection: {
          home: modelHomeGoals,
          away: modelAwayGoals,
          total: round4(rec.totalGoalsTarget),
          margin: round4(modelHomeGoals - modelAwayGoals),
        },
        soccerModelMarkets: rec.modelMarkets,
        calibratedByV61: true,
      });
      const outcomeP: Record<string, number> = {
        home: x12Probs.home,
        draw: x12Probs.draw,
        away: x12Probs.away,
      };
      const updatedMatch: MatchAnalysis = {
        ...match,
        x12: [pHome, pDraw, pAway],
        projection,
        picks: [],
        mostLikelyScore: top
          ? { home: top.homeGoals, away: top.awayGoals, p: round4(top.probability) }
          : match.mostLikelyScore,
        marketGroups: [
          ...footballGroupsFromV6(rec, match),
          ...preserveNonCoreSoccerGroups(match.marketGroups),
        ],
        outcomes: match.outcomes.map((oc) =>
          outcomeP[oc.key] !== undefined
            ? {
                ...oc,
                probability: round4(outcomeP[oc.key]!),
                fairOdds: fairOddsOf(outcomeP[oc.key]!),
              }
            : oc,
        ),
      };
      return {
        match: updatedMatch,
        signal: alignSignalToLocalMatch(updatedMatch, signal, nowMs),
      };
    }

    const usSport = resolveUsSportFromMatch(match);
    if (usSport) {
      const usMarketAnchor = extractUsMarketAnchorFromPulseOrSignalV61({
        pulse: match.marketPulse,
        signalMarket: freshSigMarket,
      });
      const usProj = tryProjectMultiSportFromStateV6({
        sport: usSport,
        homeTeam: match.home.name,
        awayTeam: match.away.name,
        homeCode: match.home.code,
        awayCode: match.away.code,
        gameDate: match.day || match.kickoffUtc.slice(0, 10),
        neutralSite: Boolean(match.neutralSite ?? false),
        nhlGoalies: usSport === "nhl" ? extractNhlGoalieConfirmationV61(match.preGame) : null,
        marketAnchor: usMarketAnchor,
      });
      if (usProj && usProj.usedLiveState) {
        const out = usProj.outlook;
        const modOut = usProj.modelOutlook;
        const pHome = round4(out.p_home);
        const pAway = round4(out.p_away);
        const extractUsProj = (oUs: MultiSportWalkforwardOutlookV60) => {
          if (oUs.sport === "nba" || oUs.sport === "nfl") {
            const total = round4(oUs.expected_total);
            const margin = round4(oUs.expected_margin);
            return {
              home: round4(0.5 * (total + margin)),
              away: round4(0.5 * (total - margin)),
              total,
              margin,
            };
          }
          if (oUs.sport === "nhl") {
            const home = round4(oUs.expected_goals_home_full);
            const away = round4(oUs.expected_goals_away_full);
            return {
              home,
              away,
              total: round4(oUs.expected_total_goals),
              margin: round4(home - away),
            };
          }
          const home = round4(oUs.full_game.expected_runs_home);
          const away = round4(oUs.full_game.expected_runs_away);
          return {
            home,
            away,
            total: round4(oUs.full_game.expected_total_runs),
            margin: round4(home - away),
          };
        };
        const pubProj = extractUsProj(out);
        const modProj = extractUsProj(modOut);
        setPureModelPreKickoffAnchorV6(match.id, {
          x12: [round4(usProj.pHomeModel), 0, round4(1 - usProj.pHomeModel)],
          projection: modProj,
          usModelOutlook: modOut,
          calibratedByV61: true,
        });
        const updatedUs: MatchAnalysis = {
          ...match,
          x12: [pHome, 0, pAway],
          projection: pubProj.total > 0 ? pubProj : match.projection,
          marketGroups: usMarketGroupsFromV61(out, match),
          outcomes: match.outcomes.map((oc) =>
            oc.key === "home"
              ? { ...oc, probability: pHome, fairOdds: fairOddsOf(pHome) }
              : oc.key === "away"
                ? { ...oc, probability: pAway, fairOdds: fairOddsOf(pAway) }
                : oc,
          ),
        };
        return {
          match: updatedUs,
          signal: alignSignalToLocalMatch(updatedUs, signal, nowMs),
        };
      }
    }

    return { match, signal };
  }
  const matchGeneratedAtMs = resolveGameGeneratedAtMs(match, snapshotGeneratedAt);
  const outlookGeneratedAtMs = resolveOutlookGeneratedAtMs(o);
  const localOver35 = extractMatchOver35Prob(match.marketGroups);
  if (
    isStaleInflatedFootballOutlook(
      o,
      match.projection?.total,
      matchGeneratedAtMs,
      outlookGeneratedAtMs,
      localOver35,
    )
  ) {
    registerPureModelAnchorForLiveOutlookMatch(match);
    return {
      match,
      signal: alignSignalToLocalMatch(match, signal, nowMs),
    };
  }
  registerPureModelAnchorForLiveOutlookMatch(match);
  return applyOutlookWithMatchOutlook(match, signal, o, nowMs);
}

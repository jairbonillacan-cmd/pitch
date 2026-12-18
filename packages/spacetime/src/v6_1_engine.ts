import { clamp, DEFAULT_LOGIT_EPS, logit, normalCdf, sigmoid } from "./math";
import {
  evaluateBrownianEarlyPayoutV60,
  evaluateNhlEarlyPayoutDpV60,
  evalNflSpreadFromPmfV60,
  evalNflTotalFromPmfV60,
  projectMlbWalkforwardOutlookV60,
  resolveMultiSportFranchiseCodeV60,
  solveNflDiscreteKeyTotalPmfV60,
  solveNflKeyMarginPmfV60,
  type EarlyPayoutOutlookV60,
  type MultiSportLeagueV60,
  type MultiSportModelArtifactV60,
  type MultiSportWalkforwardOutlookV60,
  type NbaWalkforwardInputV60,
  type NbaWalkforwardOutlookV60,
  type NflWalkforwardInputV60,
  type NflWalkforwardOutlookV60,
  type NhlWalkforwardInputV60,
  type NhlWalkforwardOutlookV60,
  type PostWalkforwardTeamStateV60,
  type SpreadLineProjectionV60,
  type TotalLineProjectionV60,
} from "./multisport_v6_0";
import { probabilityToFairOdds, type FairOdds } from "./outlook";
import {
  calibratePlayableVennAbersLogitV60,
  clusterBootstrapDiffV60,
  DEFAULT_SOCCER_V60_MAX_GOALS,
  deriveCoherentSoccerMarketsV60,
  solveDiagonalScoreMatrix4ParamV60,
  type CoherentSoccerMarketsV60,
  type CompetitionStatusV60,
  type ConfederationGroupV60,
  type Soccer57ModelArtifactV60,
  type VennAbersPlayableCalibratorConfigV60,
  type VennAbersPlayableEvaluationV60,
} from "./soccer_57_v6_0";

export const SPACETIME_V61_SCHEMA_VERSION = "pitchlab_spacetime_v6_1_1.0.0" as const;
export const LIVE_CAUSAL_STATE_V61_SCHEMA_VERSION =
  "pitchlab_live_causal_state_v6_1_1.0.0" as const;

export const SOCCER_V61_DISPERSION_R = 20.0;
export const SOCCER_V61_KNOCKOUT_GOAL_MULT = 0.8878;
export const SOCCER_V61_RAW_TEMPER_TAU_CORE = 1.25;
export const SOCCER_V61_RAW_TEMPER_TAU_EXPANSION = 1.3;
export const SOCCER_V61_WF_WEIGHT_1X2 = 0.7;
export const SOCCER_V61_WF_WEIGHT_TOTALS = 1.0;

export const MARKET_ANCHOR_WEIGHTS_V61 = Object.freeze({
  pinnacle: 0.62,
  consensus: 0.6,
  polymarket: 0.58,
  soft: 0.45,
});

export type MarketAnchorSourceV61 = keyof typeof MARKET_ANCHOR_WEIGHTS_V61;

export const SOCCER_V61_SEASON_BREAK_DAYS = 50;
export const SOCCER_V61_NATIONAL_SEASON_BREAK_DAYS = 180;
export const SOCCER_V61_SEASON_ELO_REGRESS = 0.35;
export const SOCCER_V61_NATIONAL_ELO_REGRESS = 0.25;

export const NHL_V61_PHYSICS = Object.freeze({
  base60EnvMult: 0.946,
  homeIceGoalsBoost: 0.055,
  awayIceGoalsOffset: -0.055,
  eloHomeAdv: 20.0,
  regulationTieDiagBoost: 1.38,
  otStrengthHomeBias: 0.008,
  homeB2bGoalDelta: 0.12,
  awayB2bGoalDelta: 0.18,
  homeB2bBackupSvDrop: 0.008,
  awayB2bBackupSvDrop: 0.01,
  ewmAlpha: 0.12,
  ewmBlend: 0.25,
});

export const NBA_V61_PHYSICS = Object.freeze({
  sigmaMarginBase: 14.3,
  sigmaTotalBase: 19.0,
  hcaBasePts: 2.15,
  eloHomeAdv: 52.0,
  highAltitudeHcaBonusPts: 1.0,
  maxInjuryFreshnessDays: 5,
  minStarterMinutesForInjuryWeight: 20,
  eloK: 20.0,
  priorGames: 12.0,
  stalePriorShrink: 0.5,
  ewmAlpha: 0.14,
  ewmBlend: 0.25,
});

export const NFL_V61_PHYSICS = Object.freeze({
  hcaBasePts: 1.75,
  eloHomeAdv: 44.0,
  epaMarginBlendWeight: 0.15,
  epaPtsPerPlayScale: 62.0,
  seasonBreakDays: 90,
  seasonEloRegress: 0.33,
});

export interface LiveSoccerLeagueStateV61 {
  readonly league: string;
  readonly games_ingested: number;
  readonly ewm_goals: number;
  readonly shrunk_env_goals: number;
  readonly last_match_date: string | null;
}

export interface LiveSoccerTeamStateV61 {
  readonly league: string;
  readonly team_key: string;
  readonly team_name: string;
  readonly elo: number;
  readonly att_ewm: number;
  readonly def_ewm: number;
  readonly games: number;
  readonly last_game_date: string | null;
}

export interface LiveGlobalClubStateV61 {
  readonly club_key: string;
  readonly team_name: string;
  readonly primary_league: string;
  readonly elo: number;
  readonly att_rel_ewm: number;
  readonly def_rel_ewm: number;
  readonly games: number;
  readonly last_game_date: string | null;
}

export interface LiveMultisportLeagueEnvV61 {
  readonly games_ingested: number;
  readonly shrunk_team_scoring_env: number;
  readonly mean_observed_game_total: number;
  readonly last_match_date: string | null;
}

export interface LiveNflTeamEpaPriorV61 {
  readonly team_code: string;
  readonly off_epa_per_play: number;
  readonly def_epa_per_play: number;
  readonly net_epa_per_play: number;
  readonly games_sampled: number;
  readonly updated_as_of: string;
  readonly source?: "nflverse" | "causal_scoring_proxy";
}

export interface LiveNbaWeightedInjuryV61 {
  readonly team_code: string;
  readonly observed_at_utc: string;
  readonly missing_impact_pts: number;
  readonly questionable_impact_pts: number;
  readonly starters_out_count: number;
  readonly verified_by_minutes: boolean;
}

export interface LiveMultisportTeamStateV61 extends PostWalkforwardTeamStateV60 {
  readonly ewm_for?: number;
  readonly ewm_against?: number;
}

export interface LiveCausalStateV61 {
  readonly schema_version: typeof LIVE_CAUSAL_STATE_V61_SCHEMA_VERSION;
  readonly generated_at_utc: string;
  readonly as_of_date: string;
  readonly total_results_ingested: number;
  readonly soccer: {
    readonly leagues: Readonly<Record<string, LiveSoccerLeagueStateV61>>;
    readonly teams_by_league: Readonly<Record<string, LiveSoccerTeamStateV61>>;
    readonly global_club_elo: Readonly<Record<string, LiveGlobalClubStateV61>>;
  };
  readonly multisport: {
    readonly league_environments: Readonly<Record<MultiSportLeagueV60, LiveMultisportLeagueEnvV61>>;
    readonly teams: Readonly<Record<string, LiveMultisportTeamStateV61>>;
    readonly nfl_epa_priors: Readonly<Record<string, LiveNflTeamEpaPriorV61>>;
    readonly nba_weighted_injuries: Readonly<Record<string, LiveNbaWeightedInjuryV61>>;
  };
}

export interface CausalSoccerMatchResultInputV61 {
  readonly league: string;
  readonly date: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeGoals: number;
  readonly awayGoals: number;
  readonly neutralSite?: boolean;
  readonly round?: string | null;
}

export interface CausalMultisportMatchResultInputV61 {
  readonly sport: MultiSportLeagueV60;
  readonly date: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly neutralSite?: boolean;
}

export interface GlobalMonotoneCalibrationResultV61 {
  readonly pRaw: number;
  readonly pCalibrated: number;
  readonly p0Lower: number;
  readonly p1Upper: number;
  readonly vennAbersWidth: number;
  readonly inPlayableZone: boolean;
  readonly fairOdds: FairOdds;
}

export interface SoccerMarketAnchorInputV61 {
  readonly source: MarketAnchorSourceV61;
  readonly weightOverride?: number | null;
  readonly x12?: readonly [number, number, number] | null;
  readonly over25?: number | null;
  readonly bttsYes?: number | null;
}

export interface EvaluateSoccer57V61Input {
  readonly league: string;
  readonly homeTeam?: string | null;
  readonly awayTeam?: string | null;
  readonly homeTeamId?: string | null;
  readonly awayTeamId?: string | null;
  readonly rawProjHome?: number | null;
  readonly rawProjAway?: number | null;
  readonly rawX12?: readonly number[] | null;
  readonly neutralSite?: boolean;
  readonly roundLabel?: string | null;
  readonly causalLeagueEnvGoals?: number | null;
  readonly marketAnchor?: SoccerMarketAnchorInputV61 | null;
  readonly soccer57Artifact: Soccer57ModelArtifactV60;
  readonly liveState?: LiveCausalStateV61 | null;
}

export interface Soccer57V61Outlook {
  readonly schemaVersion: typeof SPACETIME_V61_SCHEMA_VERSION;
  readonly league: string;
  readonly confederationGroup: ConfederationGroupV60;
  readonly competitionStatus: CompetitionStatusV60;
  readonly usedLiveWalkforward: boolean;
  readonly usedGlobalClubElo: boolean;
  readonly knockoutCompressionApplied: boolean;
  readonly marketAnchorSource: MarketAnchorSourceV61 | null;
  readonly marketAnchorWeight: number;
  readonly homeResolvedGames: number;
  readonly awayResolvedGames: number;
  readonly envScaleApplied: number;
  readonly pHomeTarget: number;
  readonly pDrawTarget: number;
  readonly pAwayTarget: number;
  readonly totalGoalsTarget: number;
  readonly expectedTotalImplied: number;
  readonly muHome: number;
  readonly muAway: number;
  readonly rhoEff: number;
  readonly dispersionR: number;
  readonly modelMarkets: CoherentSoccerMarketsV60;
  readonly markets: CoherentSoccerMarketsV60;
  readonly matrix: readonly (readonly number[])[];
  readonly playableVennAbers: {
    readonly home: VennAbersPlayableEvaluationV60;
    readonly away: VennAbersPlayableEvaluationV60;
    readonly over25: VennAbersPlayableEvaluationV60;
    readonly under25: VennAbersPlayableEvaluationV60;
    readonly bttsYes: VennAbersPlayableEvaluationV60;
  };
}

export interface UsMarketAnchorInputV61 {
  readonly source: MarketAnchorSourceV61;
  readonly weightOverride?: number | null;
  readonly pHomeMarket?: number | null;
  readonly marketSpreadHome?: number | null;
  readonly marketTotalLine?: number | null;
  readonly pOverMarket?: number | null;
}

export interface NhlGoalieConfirmationInputV61 {
  readonly homeConfirmed?: boolean;
  readonly awayConfirmed?: boolean;
  readonly homeSvPct?: number | null;
  readonly awaySvPct?: number | null;
}

export interface ProjectMultiSportV61Params {
  readonly sport: MultiSportLeagueV60;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly gameDate: string;
  readonly neutralSite?: boolean;
  readonly totalLine?: number | null;
  readonly spreadLineHome?: number | null;
  readonly nhlGoalies?: NhlGoalieConfirmationInputV61 | null;
  readonly marketAnchor?: UsMarketAnchorInputV61 | null;
  readonly artifact: MultiSportModelArtifactV60;
  readonly liveState?: LiveCausalStateV61 | null;
}

export interface MultiSportV61ProjectionResult {
  readonly schemaVersion: typeof SPACETIME_V61_SCHEMA_VERSION;
  readonly sport: MultiSportLeagueV60;
  readonly usedLiveState: boolean;
  readonly homeCode: string;
  readonly awayCode: string;
  readonly pHomeModel: number;
  readonly pHomePublished: number;
  readonly marketAnchorSource: MarketAnchorSourceV61 | null;
  readonly nflEpaApplied: boolean;
  readonly modelOutlook: MultiSportWalkforwardOutlookV60;
  readonly outlook: MultiSportWalkforwardOutlookV60;
}

export interface ProspectiveClvObservationV61 {
  readonly clusterId: string;
  readonly clvPct: number;
  readonly closingLeadMinutes: number;
}

export interface ProspectiveClvGateResultV61 {
  readonly passed: boolean;
  readonly nPicks: number;
  readonly nClusters: number;
  readonly medianClosingLeadMinutes: number | null;
  readonly meanClvPct: number | null;
  readonly ci95LoPct: number | null;
  readonly ci95HiPct: number | null;
  readonly reasons: readonly string[];
}

const KNOCKOUT_ROUND_PATTERN_V61 =
  /\b(octavos|cuartos|semifinal(?:es)?|final|round\s+of\s+(?:16|32)|quarter[-\s]?final|semi[-\s]?final|knockout|play[-\s]?off|eliminatoria|liguilla|repechaje|repesca|1st\s+leg|2nd\s+leg|ida|vuelta)\b/i;

const CLUB_STOP_TOKENS_V61 = new Set([
  "fc",
  "cf",
  "sc",
  "ac",
  "cd",
  "ca",
  "ud",
  "sd",
  "rc",
  "rcd",
  "club",
  "futbol",
  "football",
  "xolos",
  "chivas",
  "rayados",
  "de",
  "del",
  "la",
  "el",
  "los",
  "las",
  "the",
  "and",
  "sv",
  "vfb",
  "vfl",
  "tsg",
  "fsv",
  "rb",
  "spvgg",
  "losc",
  "ogc",
  "osc",
  "sco",
  "estac",
  "alsace",
  "as",
  "us",
  "ss",
  "ssc",
  "afc",
  "fk",
  "sk",
  "nk",
  "bk",
  "if",
  "ik",
  "ac",
]);

function isFinitePos(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function daysBetweenIsoDatesV61(d1: string, d2: string): number {
  const t1 = Date.parse(`${d1.slice(0, 10)}T00:00:00Z`);
  const t2 = Date.parse(`${d2.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return 99;
  return Math.round((t2 - t1) / 86_400_000);
}

function roundHalfEvenV61(v: number): number {
  const fl = Math.floor(v);
  const diff = v - fl;
  if (Math.abs(diff - 0.5) < 1e-12) {
    return fl % 2 === 0 ? fl : fl + 1;
  }
  return Math.floor(v + 0.5);
}

function poissonPmfExactV61(lam: number, maxK: number): Float64Array {
  const safeLam = clamp(lam, 0.001, 25.0);
  const out = new Float64Array(maxK + 1);
  let cur = Math.exp(-safeLam);
  out[0] = cur;
  let sum = cur;
  for (let k = 1; k <= maxK; k += 1) {
    cur = (cur * safeLam) / k;
    out[k] = cur;
    sum += cur;
  }
  if (sum > 0) {
    const inv = 1.0 / sum;
    for (let k = 0; k <= maxK; k += 1) {
      out[k] = (out[k] ?? 0.0) * inv;
    }
  }
  return out;
}

function evalTotalLineFrom2dGridV61(
  grid: Float64Array,
  nSide: number,
  line: number,
): TotalLineProjectionV60 {
  let pOver = 0.0;
  let pUnder = 0.0;
  let pPush = 0.0;
  for (let ih = 0; ih < nSide; ih += 1) {
    const base = ih * nSide;
    for (let ia = 0; ia < nSide; ia += 1) {
      const p = grid[base + ia] ?? 0.0;
      if (p <= 0.0) continue;
      const tot = ih + ia;
      if (Math.abs(tot - line) < 1e-9) pPush += p;
      else if (tot > line) pOver += p;
      else pUnder += p;
    }
  }
  const active = Math.max(pOver + pUnder, 1e-12);
  const pOverNp = clamp(pOver / active, 1e-6, 1.0 - 1e-6);
  const pUnderNp = 1.0 - pOverNp;
  return Object.freeze({
    line,
    p_over: pOver,
    p_under: pUnder,
    p_push: pPush,
    p_over_no_push: pOverNp,
    p_under_no_push: pUnderNp,
    fair_odds_over: probabilityToFairOdds(clamp(pOverNp, 0.001, 0.999)),
    fair_odds_under: probabilityToFairOdds(clamp(pUnderNp, 0.001, 0.999)),
  });
}

export function normalizeSoccerTeamKeyV61(rawName: string): string {
  let clean = rawName.trim();
  const dblIdx = clean.indexOf("::");
  if (dblIdx >= 0) clean = clean.slice(dblIdx + 2);
  if (/^[a-z0-9-]+\.[a-z0-9-]+$/i.test(clean)) {
    const dotIdx = clean.indexOf(".");
    if (dotIdx >= 0) clean = clean.slice(dotIdx + 1);
  }
  const ascii = clean
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  if (!ascii) return "";
  const rawTokens = ascii.split(/\s+/).filter((t) => t.length > 0 && !CLUB_STOP_TOKENS_V61.has(t));
  const nonNumericTokens = rawTokens.filter((t) => !/^\d+$/.test(t));
  if (nonNumericTokens.length > 0) return nonNumericTokens.join("-");
  if (rawTokens.length > 0) return rawTokens.join("-");
  return ascii.replace(/\s+/g, "-");
}

function invNormalCdfV61(p: number): number {
  const target = clamp(p, 1e-6, 1.0 - 1e-6);
  let lo = -5.5;
  let hi = 5.5;
  for (let i = 0; i < 36; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (normalCdf(mid) < target) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

export function isSoccerKnockoutRoundV61(roundLabel?: string | null): boolean {
  if (!roundLabel || typeof roundLabel !== "string") return false;
  return KNOCKOUT_ROUND_PATTERN_V61.test(roundLabel.trim());
}

export function anchorProbabilitiesLogLinearV61(
  pModel: readonly number[],
  pMarket: readonly number[],
  marketWeight: number,
): readonly number[] {
  const n = pModel.length;
  if (n === 0 || pMarket.length !== n) return pModel;
  const w = clamp(marketWeight, 0.0, 1.0);
  if (w <= 0.0) {
    let s = 0.0;
    const clean = pModel.map((p) => {
      const c = clamp(isFiniteNum(p) ? p : 1.0 / n, 1e-6, 1.0 - 1e-6);
      s += c;
      return c;
    });
    return Object.freeze(clean.map((p) => p / s));
  }
  const logVals: number[] = [];
  let maxLog = -1e30;
  for (let i = 0; i < n; i += 1) {
    const pm = clamp(isFiniteNum(pModel[i]) ? pModel[i]! : 1.0 / n, 1e-6, 1.0 - 1e-6);
    const pk = clamp(isFiniteNum(pMarket[i]) ? pMarket[i]! : 1.0 / n, 1e-6, 1.0 - 1e-6);
    const lv = (1.0 - w) * Math.log(pm) + w * Math.log(pk);
    logVals.push(lv);
    if (lv > maxLog) maxLog = lv;
  }
  const exps: number[] = [];
  let sumExp = 0.0;
  for (let i = 0; i < n; i += 1) {
    const e = Math.exp((logVals[i] ?? maxLog) - maxLog);
    exps.push(e);
    sumExp += e;
  }
  const inv = 1.0 / Math.max(sumExp, 1e-30);
  return Object.freeze(exps.map((e) => clamp(e * inv, 1e-6, 1.0 - 1e-6)));
}

const GLOBAL_CAL_Z_LO_V61 = -1.51634749;
const GLOBAL_CAL_Z_HI_V61 = 1.38629436;

export function calibrateGlobalMonotoneV61(
  pRaw: number,
  isExpansionOrCup: boolean,
  calibratorCfg: VennAbersPlayableCalibratorConfigV60,
): GlobalMonotoneCalibrationResultV61 {
  const pIn = clamp(isFiniteNum(pRaw) ? pRaw : 0.5, 0.002, 0.998);
  const vaBase = calibratePlayableVennAbersLogitV60(pIn, isExpansionOrCup, calibratorCfg);
  const tauGlobal = isExpansionOrCup ? 1.24 : 1.14;
  const zIn = logit(pIn);
  const wVa = 0.6;

  const evalInteriorEta = (z: number): number => {
    const pAtZ = clamp(sigmoid(z), 0.002, 0.998);
    const vaAtZ = calibratePlayableVennAbersLogitV60(pAtZ, isExpansionOrCup, calibratorCfg);
    const etaVa = logit(clamp(vaAtZ.pCalibrated, 0.002, 0.998));
    const etaTemp = z / tauGlobal;
    return wVa * etaVa + (1.0 - wVa) * etaTemp;
  };

  let etaOut: number;
  if (zIn < GLOBAL_CAL_Z_LO_V61) {
    const etaLo = evalInteriorEta(GLOBAL_CAL_Z_LO_V61);
    etaOut = etaLo + (zIn - GLOBAL_CAL_Z_LO_V61) / tauGlobal;
  } else if (zIn > GLOBAL_CAL_Z_HI_V61) {
    const etaHi = evalInteriorEta(GLOBAL_CAL_Z_HI_V61);
    etaOut = etaHi + (zIn - GLOBAL_CAL_Z_HI_V61) / tauGlobal;
  } else {
    etaOut = evalInteriorEta(zIn);
  }

  const pCal = clamp(sigmoid(etaOut), 0.002, 0.998);
  const halfW = Math.min(0.18, 0.5 * vaBase.vennAbersWidth);
  const p0 = clamp(Math.min(pCal, pCal - halfW), 0.001, 0.998);
  const p1 = clamp(Math.max(pCal, pCal + halfW), 0.002, 0.999);

  return Object.freeze({
    pRaw: pIn,
    pCalibrated: pCal,
    p0Lower: p0,
    p1Upper: p1,
    vennAbersWidth: p1 - p0,
    inPlayableZone: vaBase.inPlayableZone,
    fairOdds: probabilityToFairOdds(pCal),
  });
}

export function calibrateGlobalBinaryPartitionV61(
  pFirstRaw: number,
  pSecondRaw: number,
  isExpansionOrCup: boolean,
  calibratorCfg: VennAbersPlayableCalibratorConfigV60,
): { readonly first: number; readonly second: number } {
  const sA = isFiniteNum(pFirstRaw) ? Math.max(0.0, pFirstRaw) : 0.5;
  const sB = isFiniteNum(pSecondRaw) ? Math.max(0.0, pSecondRaw) : 0.5;
  const sum = sA + sB;
  const normA = sum > 0 ? clamp(sA / sum, 0.002, 0.998) : 0.5;
  const normB = clamp(1.0 - normA, 0.002, 0.998);
  const calA = calibrateGlobalMonotoneV61(normA, isExpansionOrCup, calibratorCfg).pCalibrated;
  const calB = calibrateGlobalMonotoneV61(normB, isExpansionOrCup, calibratorCfg).pCalibrated;
  const calSum = Math.max(calA + calB, 1e-12);
  const first = clamp(calA / calSum, 0.002, 0.998);
  return Object.freeze({ first, second: clamp(1.0 - first, 0.002, 0.998) });
}

export function calibrateGlobalThreeWayPartitionV61(
  pHomeRaw: number,
  pDrawRaw: number,
  pAwayRaw: number,
  isExpansionOrCup: boolean,
  calibratorCfg: VennAbersPlayableCalibratorConfigV60,
): {
  readonly home: number;
  readonly draw: number;
  readonly away: number;
} {
  const sH = isFiniteNum(pHomeRaw) ? Math.max(0.0, pHomeRaw) : 0.42;
  const sD = isFiniteNum(pDrawRaw) ? Math.max(0.0, pDrawRaw) : 0.27;
  const sA = isFiniteNum(pAwayRaw) ? Math.max(0.0, pAwayRaw) : 0.31;
  const sum = Math.max(sH + sD + sA, 1e-12);
  const nH = clamp(sH / sum, 0.002, 0.996);
  const nD = clamp(sD / sum, 0.002, 0.996);
  const nA = clamp(sA / sum, 0.002, 0.996);
  const cH = calibrateGlobalMonotoneV61(nH, isExpansionOrCup, calibratorCfg).pCalibrated;
  const cD = calibrateGlobalMonotoneV61(nD, isExpansionOrCup, calibratorCfg).pCalibrated;
  const cA = calibrateGlobalMonotoneV61(nA, isExpansionOrCup, calibratorCfg).pCalibrated;
  const calSum = Math.max(cH + cD + cA, 1e-12);
  const home = clamp(cH / calSum, 0.002, 0.996);
  const draw = clamp(cD / calSum, 0.002, 0.996);
  const away = clamp(1.0 - home - draw, 0.002, 0.996);
  const finalSum = home + draw + away;
  return Object.freeze({
    home: home / finalSum,
    draw: draw / finalSum,
    away: away / finalSum,
  });
}

export function buildLiveSoccerCausalStateV61(params: {
  readonly results: readonly CausalSoccerMatchResultInputV61[];
  readonly soccer57Artifact: Soccer57ModelArtifactV60;
  readonly asOfDate?: string | null;
}): LiveCausalStateV61["soccer"] {
  const cutoff = params.asOfDate ? params.asOfDate.slice(0, 10) : null;
  const sorted = params.results
    .filter((r) => {
      if (!r.date || !r.league || !r.homeTeam || !r.awayTeam) return false;
      if (!isFiniteNum(r.homeGoals) || !isFiniteNum(r.awayGoals)) return false;
      if (r.homeGoals < 0 || r.awayGoals < 0) return false;
      if (cutoff && r.date.slice(0, 10) >= cutoff) return false;
      return Object.prototype.hasOwnProperty.call(params.soccer57Artifact.competitions, r.league);
    })
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const leagues = new Map<
    string,
    {
      league: string;
      games_ingested: number;
      ewm_goals: number;
      shrunk_env_goals: number;
      last_match_date: string | null;
    }
  >();
  const teams = new Map<
    string,
    {
      league: string;
      team_key: string;
      team_name: string;
      elo: number;
      att_ewm: number;
      def_ewm: number;
      games: number;
      last_game_date: string | null;
    }
  >();
  const globalClubs = new Map<
    string,
    {
      club_key: string;
      team_name: string;
      primary_league: string;
      elo: number;
      att_rel_ewm: number;
      def_rel_ewm: number;
      games: number;
      last_game_date: string | null;
    }
  >();

  for (const [leagueKey, comp] of Object.entries(params.soccer57Artifact.competitions)) {
    leagues.set(leagueKey, {
      league: leagueKey,
      games_ingested: 0,
      ewm_goals: comp.pre2025_goal_prior,
      shrunk_env_goals: comp.pre2025_goal_prior,
      last_match_date: null,
    });
  }

  for (const r of sorted) {
    const comp = params.soccer57Artifact.competitions[r.league];
    if (!comp) continue;
    const conf = params.soccer57Artifact.confederation_priors[comp.confederation_group];
    const lgSt = leagues.get(r.league);
    if (!lgSt) continue;

    const hKey = normalizeSoccerTeamKeyV61(r.homeTeam);
    const aKey = normalizeSoccerTeamKeyV61(r.awayTeam);
    if (!hKey || !aKey || hKey === aKey) continue;

    const dateIso = r.date.slice(0, 10);
    if (
      !comp.is_cup &&
      lgSt.last_match_date !== null &&
      daysBetweenIsoDatesV61(lgSt.last_match_date, dateIso) > SOCCER_V61_SEASON_BREAK_DAYS
    ) {
      lgSt.ewm_goals = comp.pre2025_goal_prior;
      lgSt.shrunk_env_goals = comp.pre2025_goal_prior;
      lgSt.games_ingested = 0;
    }
    const curEnv = lgSt.shrunk_env_goals;
    const halfEnv = Math.max(0.45, 0.5 * curEnv);

    const hComposite = `${r.league}::${hKey}`;
    const aComposite = `${r.league}::${aKey}`;
    let hSt = teams.get(hComposite);
    if (!hSt) {
      hSt = {
        league: r.league,
        team_key: hKey,
        team_name: r.homeTeam,
        elo: 1500.0,
        att_ewm: halfEnv,
        def_ewm: halfEnv,
        games: 0,
        last_game_date: null,
      };
      teams.set(hComposite, hSt);
    }
    let aSt = teams.get(aComposite);
    if (!aSt) {
      aSt = {
        league: r.league,
        team_key: aKey,
        team_name: r.awayTeam,
        elo: 1500.0,
        att_ewm: halfEnv,
        def_ewm: halfEnv,
        games: 0,
        last_game_date: null,
      };
      teams.set(aComposite, aSt);
    }

    let hGlobal = globalClubs.get(hKey);
    if (!hGlobal) {
      hGlobal = {
        club_key: hKey,
        team_name: r.homeTeam,
        primary_league: r.league,
        elo: 1500.0,
        att_rel_ewm: 1.0,
        def_rel_ewm: 1.0,
        games: 0,
        last_game_date: null,
      };
      globalClubs.set(hKey, hGlobal);
    }
    let aGlobal = globalClubs.get(aKey);
    if (!aGlobal) {
      aGlobal = {
        club_key: aKey,
        team_name: r.awayTeam,
        primary_league: r.league,
        elo: 1500.0,
        att_rel_ewm: 1.0,
        def_rel_ewm: 1.0,
        games: 0,
        last_game_date: null,
      };
      globalClubs.set(aKey, aGlobal);
    }

    const breakDays = comp.is_cup
      ? SOCCER_V61_NATIONAL_SEASON_BREAK_DAYS
      : SOCCER_V61_SEASON_BREAK_DAYS;
    const eloReg = comp.is_cup ? SOCCER_V61_NATIONAL_ELO_REGRESS : SOCCER_V61_SEASON_ELO_REGRESS;
    if (hSt.last_game_date !== null && daysBetweenIsoDatesV61(hSt.last_game_date, dateIso) > breakDays) {
      hSt.elo = 1500.0 + (1.0 - eloReg) * (hSt.elo - 1500.0);
      hSt.att_ewm = halfEnv;
      hSt.def_ewm = halfEnv;
      hSt.games = comp.is_cup ? Math.min(hSt.games, 4) : 0;
    }
    if (aSt.last_game_date !== null && daysBetweenIsoDatesV61(aSt.last_game_date, dateIso) > breakDays) {
      aSt.elo = 1500.0 + (1.0 - eloReg) * (aSt.elo - 1500.0);
      aSt.att_ewm = halfEnv;
      aSt.def_ewm = halfEnv;
      aSt.games = comp.is_cup ? Math.min(aSt.games, 4) : 0;
    }
    if (
      hGlobal.last_game_date !== null &&
      daysBetweenIsoDatesV61(hGlobal.last_game_date, dateIso) > breakDays
    ) {
      hGlobal.elo = 1500.0 + (1.0 - eloReg) * (hGlobal.elo - 1500.0);
      hGlobal.att_rel_ewm = 1.0;
      hGlobal.def_rel_ewm = 1.0;
      hGlobal.games = comp.is_cup ? Math.min(hGlobal.games, 4) : 0;
    }
    if (
      aGlobal.last_game_date !== null &&
      daysBetweenIsoDatesV61(aGlobal.last_game_date, dateIso) > breakDays
    ) {
      aGlobal.elo = 1500.0 + (1.0 - eloReg) * (aGlobal.elo - 1500.0);
      aGlobal.att_rel_ewm = 1.0;
      aGlobal.def_rel_ewm = 1.0;
      aGlobal.games = comp.is_cup ? Math.min(aGlobal.games, 4) : 0;
    }

    const hfaElo = r.neutralSite ? 0.0 : conf.hfa_elo;
    const actualScore = r.homeGoals > r.awayGoals ? 1.0 : r.homeGoals === r.awayGoals ? 0.5 : 0.0;
    const movMult = Math.min(1.65, 1.0 + 0.18 * Math.log1p(Math.abs(r.homeGoals - r.awayGoals)));

    const expLeague = 1.0 / (1.0 + Math.pow(10.0, -(hSt.elo - aSt.elo + hfaElo) / 400.0));
    const deltaLeague = conf.elo_k * movMult * (actualScore - expLeague);
    hSt.elo += deltaLeague;
    aSt.elo -= deltaLeague;

    const aTeam = conf.team_ewm_alpha;
    hSt.att_ewm = (1.0 - aTeam) * hSt.att_ewm + aTeam * r.homeGoals;
    hSt.def_ewm = (1.0 - aTeam) * hSt.def_ewm + aTeam * r.awayGoals;
    aSt.att_ewm = (1.0 - aTeam) * aSt.att_ewm + aTeam * r.awayGoals;
    aSt.def_ewm = (1.0 - aTeam) * aSt.def_ewm + aTeam * r.homeGoals;
    hSt.games += 1;
    aSt.games += 1;
    hSt.last_game_date = dateIso;
    aSt.last_game_date = dateIso;

    const expGlobal =
      1.0 / (1.0 + Math.pow(10.0, -(hGlobal.elo - aGlobal.elo + hfaElo) / 400.0));
    const kGlobal = comp.is_cup ? conf.elo_k * 1.15 : conf.elo_k;
    const deltaGlobal = kGlobal * movMult * (actualScore - expGlobal);
    hGlobal.elo += deltaGlobal;
    aGlobal.elo -= deltaGlobal;
    const relHAtt = clamp(r.homeGoals / halfEnv, 0.2, 3.2);
    const relHDef = clamp(r.awayGoals / halfEnv, 0.2, 3.2);
    const relAAtt = clamp(r.awayGoals / halfEnv, 0.2, 3.2);
    const relADef = clamp(r.homeGoals / halfEnv, 0.2, 3.2);
    hGlobal.att_rel_ewm = (1.0 - aTeam) * hGlobal.att_rel_ewm + aTeam * relHAtt;
    hGlobal.def_rel_ewm = (1.0 - aTeam) * hGlobal.def_rel_ewm + aTeam * relHDef;
    aGlobal.att_rel_ewm = (1.0 - aTeam) * aGlobal.att_rel_ewm + aTeam * relAAtt;
    aGlobal.def_rel_ewm = (1.0 - aTeam) * aGlobal.def_rel_ewm + aTeam * relADef;
    hGlobal.games += 1;
    aGlobal.games += 1;
    hGlobal.last_game_date = dateIso;
    aGlobal.last_game_date = dateIso;
    if (!comp.is_cup) {
      hGlobal.primary_league = r.league;
      aGlobal.primary_league = r.league;
    }

    const totalG = r.homeGoals + r.awayGoals;
    const aLg = conf.league_ewm_alpha;
    lgSt.ewm_goals = (1.0 - aLg) * lgSt.ewm_goals + aLg * totalG;
    lgSt.games_ingested += 1;
    lgSt.last_match_date = dateIso;
    const priorLgG = conf.prior_league_games;
    const wLg = lgSt.games_ingested / (lgSt.games_ingested + priorLgG);
    lgSt.shrunk_env_goals = wLg * lgSt.ewm_goals + (1.0 - wLg) * comp.pre2025_goal_prior;
  }

  const leaguesObj: Record<string, LiveSoccerLeagueStateV61> = {};
  for (const [k, v] of leagues.entries()) leaguesObj[k] = Object.freeze({ ...v });
  const teamsObj: Record<string, LiveSoccerTeamStateV61> = {};
  for (const [k, v] of teams.entries()) teamsObj[k] = Object.freeze({ ...v });
  const globalObj: Record<string, LiveGlobalClubStateV61> = {};
  for (const [k, v] of globalClubs.entries()) globalObj[k] = Object.freeze({ ...v });

  return Object.freeze({
    leagues: Object.freeze(leaguesObj),
    teams_by_league: Object.freeze(teamsObj),
    global_club_elo: Object.freeze(globalObj),
  });
}

function tryResolveFranchiseSafeV61(
  sport: MultiSportLeagueV60,
  rawName: string,
  artifact: Pick<MultiSportModelArtifactV60, "team_slug_aliases" | "teams_post_walkforward_state_2026">,
): string | null {
  try {
    return resolveMultiSportFranchiseCodeV60(sport, rawName, artifact);
  } catch (err) {
    void err;
  }
  const cleanUpper = rawName.trim().toUpperCase();
  const stateMap = artifact.teams_post_walkforward_state_2026;
  if (stateMap && Object.prototype.hasOwnProperty.call(stateMap, `${sport}::${cleanUpper}`)) {
    return cleanUpper;
  }
  const slug = rawName
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const aliases = artifact.team_slug_aliases[sport];
  if (aliases && Object.prototype.hasOwnProperty.call(aliases, slug)) {
    return aliases[slug] ?? null;
  }
  const compact = slug.replace(/-/g, "");
  if (aliases && Object.prototype.hasOwnProperty.call(aliases, compact)) {
    return aliases[compact] ?? null;
  }
  if (stateMap) {
    for (const entry of Object.values(stateMap)) {
      if (entry.sport !== sport) continue;
      const entrySlug = entry.team_name
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      if (entrySlug === slug || (slug.length >= 4 && entrySlug.endsWith(`-${slug}`))) {
        return entry.team_key;
      }
    }
  }
  return null;
}

export function buildLiveMultisportCausalStateV61(params: {
  readonly results: readonly CausalMultisportMatchResultInputV61[];
  readonly multisportArtifact: MultiSportModelArtifactV60;
  readonly asOfDate?: string | null;
  readonly nflEpaPriors?: Readonly<Record<string, LiveNflTeamEpaPriorV61>>;
  readonly nbaWeightedInjuries?: Readonly<Record<string, LiveNbaWeightedInjuryV61>>;
}): LiveCausalStateV61["multisport"] {
  const cutoff = params.asOfDate ? params.asOfDate.slice(0, 10) : null;
  const frozenTeams = params.multisportArtifact.teams_post_walkforward_state_2026 ?? {};

  const sorted = params.results
    .filter((r) => {
      if (!r.date || !isFiniteNum(r.homeScore) || !isFiniteNum(r.awayScore)) return false;
      if (r.homeScore < 0 || r.awayScore < 0) return false;
      if (cutoff && r.date.slice(0, 10) >= cutoff) return false;
      return true;
    })
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  let minNflDate: string | null = null;
  let maxNflDate: string | null = null;
  for (const r of sorted) {
    if (r.sport !== "nfl") continue;
    const d = r.date.slice(0, 10);
    if (minNflDate === null || d < minNflDate) minNflDate = d;
    if (maxNflDate === null || d > maxNflDate) maxNflDate = d;
  }
  const hasMultiSeasonNfl =
    minNflDate !== null &&
    maxNflDate !== null &&
    daysBetweenIsoDatesV61(minNflDate, maxNflDate) > 160;

  const teams = new Map<
    string,
    {
      sport: MultiSportLeagueV60;
      team_key: string;
      team_name: string;
      elevation_m: number;
      is_dome: boolean;
      elo: number;
      games_played: number;
      cum_for: number;
      cum_against: number;
      ewm_for?: number;
      ewm_against?: number;
      last_game_date: string | null;
      prev_game_date: string | null;
      structural_priors: Readonly<Record<string, number>>;
    }
  >();

  for (const [k, st] of Object.entries(frozenTeams)) {
    const regressedPrior = st.structural_priors["regressed_elo_prior"];
    let initialElo = 1500.0;
    if (st.sport === "nfl" && !hasMultiSeasonNfl && isFiniteNum(regressedPrior)) {
      initialElo = regressedPrior;
    } else if (st.sport === "nba") {
      initialElo = 1500.0;
    } else if (
      st.sport === "nhl" &&
      isFiniteNum(st.structural_priors["xgf_5v5"]) &&
      isFiniteNum(st.structural_priors["xga_5v5"])
    ) {
      initialElo =
        1500.0 +
        clamp((st.structural_priors["xgf_5v5"] - st.structural_priors["xga_5v5"]) * 40.0, -65.0, 65.0);
    } else if (
      st.sport === "mlb" &&
      isFiniteNum(st.structural_priors["runs_pg"]) &&
      isFiniteNum(st.structural_priors["runs_allowed_pg"])
    ) {
      initialElo =
        1500.0 +
        clamp(
          (st.structural_priors["runs_pg"] - st.structural_priors["runs_allowed_pg"]) * 32.0,
          -75.0,
          75.0,
        );
    }
    teams.set(k, {
      sport: st.sport,
      team_key: st.team_key,
      team_name: st.team_name,
      elevation_m: st.elevation_m,
      is_dome: st.is_dome,
      elo: initialElo,
      games_played: 0,
      cum_for: 0.0,
      cum_against: 0.0,
      last_game_date: null,
      prev_game_date: null,
      structural_priors: st.structural_priors,
    });
  }

  const sports: readonly MultiSportLeagueV60[] = ["mlb", "nhl", "nba", "nfl"];
  const envAcc = new Map<
    MultiSportLeagueV60,
    { games: number; sumTeamPoints: number; sumGameTotal: number; lastDate: string | null }
  >();
  for (const s of sports) {
    envAcc.set(s, { games: 0, sumTeamPoints: 0.0, sumGameTotal: 0.0, lastDate: null });
  }

  for (const r of sorted) {
    const hCode = tryResolveFranchiseSafeV61(r.sport, r.homeTeam, params.multisportArtifact);
    const aCode = tryResolveFranchiseSafeV61(r.sport, r.awayTeam, params.multisportArtifact);
    if (!hCode || !aCode || hCode === aCode) continue;
    const hSt = teams.get(`${r.sport}::${hCode}`);
    const aSt = teams.get(`${r.sport}::${aCode}`);
    if (!hSt || !aSt) continue;

    const dateIso = r.date.slice(0, 10);
    if (r.sport === "nfl") {
      const reg = NFL_V61_PHYSICS.seasonEloRegress;
      const gap = NFL_V61_PHYSICS.seasonBreakDays;
      if (hSt.last_game_date !== null && daysBetweenIsoDatesV61(hSt.last_game_date, dateIso) > gap) {
        hSt.elo = 1500.0 + (1.0 - reg) * (hSt.elo - 1500.0);
        hSt.games_played = 0;
        hSt.cum_for = 0.0;
        hSt.cum_against = 0.0;
        hSt.last_game_date = null;
        hSt.prev_game_date = null;
      }
      if (aSt.last_game_date !== null && daysBetweenIsoDatesV61(aSt.last_game_date, dateIso) > gap) {
        aSt.elo = 1500.0 + (1.0 - reg) * (aSt.elo - 1500.0);
        aSt.games_played = 0;
        aSt.cum_for = 0.0;
        aSt.cum_against = 0.0;
        aSt.last_game_date = null;
        aSt.prev_game_date = null;
      }
      const nflAcc = envAcc.get("nfl")!;
      if (nflAcc.lastDate !== null && daysBetweenIsoDatesV61(nflAcc.lastDate, dateIso) > gap) {
        nflAcc.games = 0;
        nflAcc.sumTeamPoints = 0.0;
        nflAcc.sumGameTotal = 0.0;
        nflAcc.lastDate = null;
      }
    }

    const wf = params.multisportArtifact.physics_config[r.sport].walkforward;
    const hfaElo =
      r.neutralSite
        ? 0.0
        : r.sport === "nhl"
          ? NHL_V61_PHYSICS.eloHomeAdv
          : r.sport === "nba"
            ? NBA_V61_PHYSICS.eloHomeAdv
            : r.sport === "nfl"
              ? NFL_V61_PHYSICS.eloHomeAdv
              : wf.elo_home_adv;
    const eloK = r.sport === "nba" ? NBA_V61_PHYSICS.eloK : wf.elo_k;
    const actual = r.homeScore > r.awayScore ? 1.0 : r.homeScore === r.awayScore ? 0.5 : 0.0;
    const expH = 1.0 / (1.0 + Math.pow(10.0, -(hSt.elo - aSt.elo + hfaElo) / 400.0));
    const absDiff = Math.abs(r.homeScore - r.awayScore);
    const winnerEloDiff =
      r.homeScore > r.awayScore
        ? hSt.elo + hfaElo - aSt.elo
        : r.awayScore > r.homeScore
          ? aSt.elo - (hSt.elo + hfaElo)
          : 0.0;
    let movMult = 1.0;
    if (absDiff > 0) {
      if (r.sport === "nfl") {
        movMult = clamp(
          Math.log(absDiff + 1.0) * (2.2 / (Math.max(-350.0, winnerEloDiff) * 0.001 + 2.2)),
          0.65,
          2.6,
        );
      } else if (r.sport === "nba") {
        movMult = clamp(
          Math.pow(absDiff + 3.0, 0.8) / (7.5 + 0.006 * Math.max(-350.0, winnerEloDiff)),
          0.6,
          2.4,
        );
      } else if (r.sport === "nhl") {
        movMult = clamp(Math.log(absDiff + 1.0) * 1.12, 0.8, 1.9);
      } else {
        movMult = clamp(Math.log(absDiff + 1.0) * 0.9, 0.75, 1.75);
      }
    }
    const delta = eloK * movMult * (actual - expH);

    hSt.elo += delta;
    aSt.elo -= delta;
    hSt.games_played += 1;
    aSt.games_played += 1;
    hSt.cum_for += r.homeScore;
    hSt.cum_against += r.awayScore;
    aSt.cum_for += r.awayScore;
    aSt.cum_against += r.homeScore;
    if (r.sport === "nba" || r.sport === "nhl") {
      const alpha = r.sport === "nba" ? NBA_V61_PHYSICS.ewmAlpha : NHL_V61_PHYSICS.ewmAlpha;
      hSt.ewm_for =
        hSt.games_played === 1 || !isFiniteNum(hSt.ewm_for)
          ? r.homeScore
          : (1.0 - alpha) * hSt.ewm_for + alpha * r.homeScore;
      hSt.ewm_against =
        hSt.games_played === 1 || !isFiniteNum(hSt.ewm_against)
          ? r.awayScore
          : (1.0 - alpha) * hSt.ewm_against + alpha * r.awayScore;
      aSt.ewm_for =
        aSt.games_played === 1 || !isFiniteNum(aSt.ewm_for)
          ? r.awayScore
          : (1.0 - alpha) * aSt.ewm_for + alpha * r.awayScore;
      aSt.ewm_against =
        aSt.games_played === 1 || !isFiniteNum(aSt.ewm_against)
          ? r.homeScore
          : (1.0 - alpha) * aSt.ewm_against + alpha * r.homeScore;
    }
    hSt.prev_game_date = hSt.last_game_date;
    hSt.last_game_date = dateIso;
    aSt.prev_game_date = aSt.last_game_date;
    aSt.last_game_date = dateIso;

    const acc = envAcc.get(r.sport)!;
    acc.games += 1;
    acc.sumTeamPoints += r.homeScore + r.awayScore;
    acc.sumGameTotal += r.homeScore + r.awayScore;
    acc.lastDate = dateIso;
  }

  for (const [k, st] of teams.entries()) {
    if (st.games_played === 0 && frozenTeams[k]) {
      const fr = frozenTeams[k]!;
      st.elo = fr.elo;
      st.games_played = fr.games_played;
      st.cum_for = fr.cum_for;
      st.cum_against = fr.cum_against;
      st.last_game_date = fr.last_game_date;
      st.prev_game_date = fr.prev_game_date;
    }
  }

  const leagueEnvs = {} as Record<MultiSportLeagueV60, LiveMultisportLeagueEnvV61>;
  for (const sport of sports) {
    const acc = envAcc.get(sport)!;
    const frozenEnv = params.multisportArtifact.league_environments_2026?.[sport];
    const priorTeamScoring =
      sport === "mlb"
        ? params.multisportArtifact.physics_config.mlb.walkforward.prior_team_runs
        : sport === "nhl"
          ? params.multisportArtifact.physics_config.nhl.walkforward.prior_team_goals
          : sport === "nba"
            ? params.multisportArtifact.physics_config.nba.walkforward.prior_team_pts
            : params.multisportArtifact.physics_config.nfl.walkforward.prior_team_pts;
    const priorEnvTeamGames = params.multisportArtifact.physics_config[sport].walkforward.prior_env_team_games;
    if (acc.games > 0) {
      const teamGames = 2.0 * acc.games;
      const shrunk =
        (acc.sumTeamPoints + priorEnvTeamGames * priorTeamScoring) /
        (teamGames + priorEnvTeamGames);
      leagueEnvs[sport] = Object.freeze({
        games_ingested: acc.games,
        shrunk_team_scoring_env: shrunk,
        mean_observed_game_total: acc.sumGameTotal / acc.games,
        last_match_date: acc.lastDate,
      });
    } else {
      leagueEnvs[sport] = Object.freeze({
        games_ingested: frozenEnv?.games_ingested ?? 0,
        shrunk_team_scoring_env: frozenEnv?.shrunk_team_scoring_env ?? priorTeamScoring,
        mean_observed_game_total: frozenEnv?.mean_observed_game_total ?? 2.0 * priorTeamScoring,
        last_match_date: null,
      });
    }
  }

  const teamsObj: Record<string, LiveMultisportTeamStateV61> = {};
  for (const [k, v] of teams.entries()) {
    teamsObj[k] = Object.freeze({ ...v });
  }

  return Object.freeze({
    league_environments: Object.freeze(leagueEnvs),
    teams: Object.freeze(teamsObj),
    nfl_epa_priors: Object.freeze({ ...(params.nflEpaPriors ?? {}) }),
    nba_weighted_injuries: Object.freeze({ ...(params.nbaWeightedInjuries ?? {}) }),
  });
}

function findUnambiguousGlobalClubFallbackV61(
  key: string,
  globalClubs: Readonly<Record<string, LiveGlobalClubStateV61>>,
): LiveGlobalClubStateV61 | undefined {
  if (key.length < 5) return undefined;
  let matched: LiveGlobalClubStateV61 | undefined;
  for (const [clubKey, entry] of Object.entries(globalClubs)) {
    if (entry.games <= 0) continue;
    const isPrefix = clubKey.startsWith(`${key}-`) || key.startsWith(`${clubKey}-`);
    const isSuffix = clubKey.endsWith(`-${key}`) || key.endsWith(`-${clubKey}`);
    if (!isPrefix && !isSuffix) continue;
    if (matched) return undefined;
    matched = entry;
  }
  return matched;
}

function resolveSoccerTeamInputsV61(params: {
  readonly league: string;
  readonly teamName: string | null | undefined;
  readonly teamId?: string | null;
  readonly halfEnv: number;
  readonly isCup: boolean;
  readonly liveState: LiveCausalStateV61 | null | undefined;
}): {
  readonly elo: number;
  readonly attEwm: number;
  readonly defEwm: number;
  readonly games: number;
  readonly usedGlobalClub: boolean;
} {
  if ((!params.teamId && !params.teamName) || !params.liveState) {
    return {
      elo: 1500.0,
      attEwm: params.halfEnv,
      defEwm: params.halfEnv,
      games: 0,
      usedGlobalClub: false,
    };
  }
  const candidateKeys: string[] = [];
  for (const raw of [params.teamId, params.teamName]) {
    if (!raw) continue;
    const normalized = normalizeSoccerTeamKeyV61(raw);
    if (normalized && !candidateKeys.includes(normalized)) {
      candidateKeys.push(normalized);
    }
  }
  if (candidateKeys.length === 0) {
    return {
      elo: 1500.0,
      attEwm: params.halfEnv,
      defEwm: params.halfEnv,
      games: 0,
      usedGlobalClub: false,
    };
  }

  let leagueSt: LiveSoccerTeamStateV61 | undefined;
  let globalSt: LiveGlobalClubStateV61 | undefined;
  for (const key of candidateKeys) {
    if (!leagueSt) {
      leagueSt = params.liveState.soccer.teams_by_league[`${params.league}::${key}`];
    }
    if (!globalSt) {
      globalSt = params.liveState.soccer.global_club_elo[key];
    }
  }
  if (!leagueSt && !globalSt) {
    for (const key of candidateKeys) {
      const fb = findUnambiguousGlobalClubFallbackV61(
        key,
        params.liveState.soccer.global_club_elo,
      );
      if (fb) {
        globalSt = fb;
        break;
      }
    }
  }

  const safeLgElo = (st: LiveSoccerTeamStateV61) => (isFiniteNum(st.elo) ? st.elo : 1500.0);
  const safeLgAtt = (st: LiveSoccerTeamStateV61) =>
    isFinitePos(st.att_ewm) ? st.att_ewm : params.halfEnv;
  const safeLgDef = (st: LiveSoccerTeamStateV61) =>
    isFinitePos(st.def_ewm) ? st.def_ewm : params.halfEnv;
  const safeGlElo = (st: LiveGlobalClubStateV61) => (isFiniteNum(st.elo) ? st.elo : 1500.0);
  const safeGlAtt = (st: LiveGlobalClubStateV61) =>
    isFinitePos(st.att_rel_ewm) ? st.att_rel_ewm : 1.0;
  const safeGlDef = (st: LiveGlobalClubStateV61) =>
    isFinitePos(st.def_rel_ewm) ? st.def_rel_ewm : 1.0;

  if (leagueSt && !params.isCup && leagueSt.games >= 3) {
    return {
      elo: safeLgElo(leagueSt),
      attEwm: safeLgAtt(leagueSt),
      defEwm: safeLgDef(leagueSt),
      games: leagueSt.games,
      usedGlobalClub: false,
    };
  }

  if (globalSt && globalSt.games > 0) {
    if (leagueSt && leagueSt.games > 0) {
      const wLeague = params.isCup
        ? clamp(leagueSt.games / (leagueSt.games + 6.0), 0.15, 0.55)
        : clamp(leagueSt.games / (leagueSt.games + 3.0), 0.25, 0.75);
      const wGlobal = 1.0 - wLeague;
      return {
        elo: wLeague * safeLgElo(leagueSt) + wGlobal * safeGlElo(globalSt),
        attEwm: wLeague * safeLgAtt(leagueSt) + wGlobal * (safeGlAtt(globalSt) * params.halfEnv),
        defEwm: wLeague * safeLgDef(leagueSt) + wGlobal * (safeGlDef(globalSt) * params.halfEnv),
        games: Math.max(leagueSt.games, Math.round(0.65 * globalSt.games)),
        usedGlobalClub: true,
      };
    }
    return {
      elo: safeGlElo(globalSt),
      attEwm: safeGlAtt(globalSt) * params.halfEnv,
      defEwm: safeGlDef(globalSt) * params.halfEnv,
      games: Math.round(0.65 * globalSt.games),
      usedGlobalClub: true,
    };
  }

  if (leagueSt && leagueSt.games > 0) {
    return {
      elo: safeLgElo(leagueSt),
      attEwm: safeLgAtt(leagueSt),
      defEwm: safeLgDef(leagueSt),
      games: leagueSt.games,
      usedGlobalClub: false,
    };
  }

  return {
    elo: 1500.0,
    attEwm: params.halfEnv,
    defEwm: params.halfEnv,
    games: 0,
    usedGlobalClub: false,
  };
}

export function evaluateSoccer57V61(input: EvaluateSoccer57V61Input): Soccer57V61Outlook {
  const compSpec = input.soccer57Artifact.competitions[input.league];
  if (!compSpec) {
    throw new Error(`Unregistered competition in Soccer-57 v6.1: ${input.league}`);
  }
  const confGroup = compSpec.confederation_group;
  const confCfg = input.soccer57Artifact.confederation_priors[confGroup];
  const vaCfg = input.soccer57Artifact.venn_abers_playable_calibrator;
  const isExpOrCup = Boolean(compSpec.is_cup || confGroup !== "UEFA_TOP");

  const liveLeague = input.liveState?.soccer.leagues[input.league];
  const envG = clamp(
    isFinitePos(input.causalLeagueEnvGoals)
      ? input.causalLeagueEnvGoals
      : liveLeague && liveLeague.games_ingested > 0 && isFinitePos(liveLeague.shrunk_env_goals)
        ? liveLeague.shrunk_env_goals
        : compSpec.causal_env_goals_final,
    1.4,
    4.5,
  );
  const halfEnv = 0.5 * envG;

  const hResolved = resolveSoccerTeamInputsV61({
    league: input.league,
    teamName: input.homeTeam,
    teamId: input.homeTeamId,
    halfEnv,
    isCup: compSpec.is_cup,
    liveState: input.liveState,
  });
  const aResolved = resolveSoccerTeamInputsV61({
    league: input.league,
    teamName: input.awayTeam,
    teamId: input.awayTeamId,
    halfEnv,
    isCup: compSpec.is_cup,
    liveState: input.liveState,
  });

  const usedLiveWf = Boolean(
    input.liveState && (hResolved.games > 0 || aResolved.games > 0),
  );
  const usedGlobalClubElo = hResolved.usedGlobalClub || aResolved.usedGlobalClub;
  const neutral = Boolean(input.neutralSite ?? false);

  const kappaT = confCfg.prior_team_games;
  const wH = hResolved.games / (hResolved.games + kappaT);
  const wA = aResolved.games / (aResolved.games + kappaT);
  const hAttRel = clamp(wH * (hResolved.attEwm / Math.max(0.35, halfEnv)) + (1.0 - wH) * 1.0, 0.55, 1.8);
  const hDefRel = clamp(wH * (hResolved.defEwm / Math.max(0.35, halfEnv)) + (1.0 - wH) * 1.0, 0.55, 1.8);
  const aAttRel = clamp(wA * (aResolved.attEwm / Math.max(0.35, halfEnv)) + (1.0 - wA) * 1.0, 0.55, 1.8);
  const aDefRel = clamp(wA * (aResolved.defEwm / Math.max(0.35, halfEnv)) + (1.0 - wA) * 1.0, 0.55, 1.8);

  const eloHfa = neutral ? 0.0 : confCfg.hfa_elo;
  const eloDiff = hResolved.elo - aResolved.elo + eloHfa;
  const absEloDiff = Math.abs(eloDiff);
  const eloGoalTilt = clamp(eloDiff * 0.00135, -0.55, 0.55);
  const mismatchBoost = 1.0 + Math.min(0.14, 0.00022 * Math.max(0.0, absEloDiff - 90.0));
  const hfaMult = neutral ? 1.0 : confCfg.hfa_goal_mult;
  const afaMult = neutral ? 1.0 : 2.0 - confCfg.hfa_goal_mult;

  const lamHRate = halfEnv * hAttRel * aDefRel * hfaMult * Math.exp(0.55 * eloGoalTilt);
  const lamARate = halfEnv * aAttRel * hDefRel * afaMult * Math.exp(-0.55 * eloGoalTilt);
  let wfTotalTarget = clamp((lamHRate + lamARate) * mismatchBoost, 1.35, 4.75);

  const knockoutApplied = isSoccerKnockoutRoundV61(input.roundLabel);
  if (knockoutApplied) {
    wfTotalTarget = clamp(wfTotalTarget * SOCCER_V61_KNOCKOUT_GOAL_MULT, 1.3, 4.5);
  }

  const drawBase = confCfg.draw_base_rate;
  const pDrawElo = clamp(drawBase * Math.exp(-0.0000052 * (eloDiff * eloDiff)), 0.08, 0.36);
  const p2WayElo = 1.0 / (1.0 + Math.pow(10.0, -eloDiff / 400.0));
  const pHomeElo = (1.0 - pDrawElo) * p2WayElo;
  const pAwayElo = (1.0 - pDrawElo) * (1.0 - p2WayElo);

  const rateLogRatio = Math.log(Math.max(lamHRate, 0.08) / Math.max(lamARate, 0.08));
  const p2WayRate = sigmoid(1.18 * rateLogRatio);
  const pDrawRate = clamp(
    drawBase *
      Math.exp(-0.18 * (rateLogRatio * rateLogRatio)) *
      Math.exp(-0.06 * (wfTotalTarget - 2.65)),
    0.08,
    0.38,
  );
  const pHomeRate = (1.0 - pDrawRate) * p2WayRate;
  const pAwayRate = (1.0 - pDrawRate) * (1.0 - p2WayRate);

  const wElo = 0.58;
  const wfH0 = wElo * pHomeElo + (1.0 - wElo) * pHomeRate;
  const wfD0 = wElo * pDrawElo + (1.0 - wElo) * pDrawRate;
  const wfA0 = wElo * pAwayElo + (1.0 - wElo) * pAwayRate;
  const wfSum = wfH0 + wfD0 + wfA0;
  const pWfH = wfH0 / wfSum;
  const pWfD = wfD0 / wfSum;
  const pWfA = wfA0 / wfSum;

  const hasRawX12 = Boolean(
    input.rawX12 &&
      input.rawX12.length >= 3 &&
      isFinitePos((input.rawX12[0] ?? 0) + (input.rawX12[1] ?? 0) + (input.rawX12[2] ?? 0)),
  );

  let pTempH = pWfH;
  let pTempD = pWfD;
  let pTempA = pWfA;
  if (hasRawX12 && input.rawX12) {
    const r0 = Math.max(DEFAULT_LOGIT_EPS, input.rawX12[0] ?? 0.44);
    const r1 = Math.max(DEFAULT_LOGIT_EPS, input.rawX12[1] ?? 0.26);
    const r2 = Math.max(DEFAULT_LOGIT_EPS, input.rawX12[2] ?? 0.3);
    const sR = r0 + r1 + r2;
    const pn0 = r0 / sR;
    const pn1 = r1 / sR;
    const pn2 = r2 / sR;

    const tauRaw = isExpOrCup
      ? SOCCER_V61_RAW_TEMPER_TAU_EXPANSION
      : SOCCER_V61_RAW_TEMPER_TAU_CORE;
    const bp0 = 0.5 * (1.0 - drawBase) + 0.065;
    const bp1 = drawBase;
    const bp2 = 0.5 * (1.0 - drawBase) - 0.065;
    const u0 = bp0 * Math.exp(Math.log(pn0 / bp0) / tauRaw);
    const u1 = bp1 * Math.exp(Math.log(pn1 / bp1) / tauRaw);
    const u2 = bp2 * Math.exp(Math.log(pn2 / bp2) / tauRaw);
    const su = u0 + u1 + u2;
    pTempH = u0 / su;
    pTempD = u1 / su;
    pTempA = u2 / su;
  }

  const wWf1x2 = usedLiveWf
    ? hasRawX12
      ? SOCCER_V61_WF_WEIGHT_1X2
      : 1.0
    : hasRawX12
      ? 0.2
      : 1.0;
  const mixH = wWf1x2 * pWfH + (1.0 - wWf1x2) * pTempH;
  const mixD = wWf1x2 * pWfD + (1.0 - wWf1x2) * pTempD;
  const mixA = wWf1x2 * pWfA + (1.0 - wWf1x2) * pTempA;
  const mixSum = Math.max(mixH + mixD + mixA, 1e-12);
  const pModelH = mixH / mixSum;
  const pModelD = mixD / mixSum;
  const pModelA = mixA / mixSum;

  let targetTot = wfTotalTarget;
  const hasRawProj = isFinitePos(input.rawProjHome) && isFinitePos(input.rawProjAway);
  if (!usedLiveWf && hasRawProj && input.rawProjHome && input.rawProjAway) {
    const rawTot = clamp(input.rawProjHome + input.rawProjAway, 1.35, 4.6);
    const shrunkRawTot = 0.45 * rawTot + 0.55 * envG;
    targetTot = clamp(
      knockoutApplied ? shrunkRawTot * SOCCER_V61_KNOCKOUT_GOAL_MULT : shrunkRawTot,
      1.3,
      4.65,
    );
  }

  const dispersionR = Math.min(compSpec.dispersion_r, SOCCER_V61_DISPERSION_R);
  const solvedModel = solveDiagonalScoreMatrix4ParamV60({
    pHome: pModelH,
    pDraw: pModelD,
    pAway: pModelA,
    totalGoalsTarget: targetTot,
    rhoPrior: compSpec.rho_prior,
    dispersionR,
    maxGoals: DEFAULT_SOCCER_V60_MAX_GOALS,
    rhoDrawBlendWeight: 0.0,
  });
  const modelMarkets = deriveCoherentSoccerMarketsV60(solvedModel.matrix);

  let pubSolved = solvedModel;
  let pubMarkets = modelMarkets;
  let anchorSource: MarketAnchorSourceV61 | null = null;
  let anchorWeight = 0.0;

  const ma = input.marketAnchor;
  if (ma) {
    anchorSource = ma.source;
    anchorWeight = clamp(
      isFiniteNum(ma.weightOverride)
        ? ma.weightOverride
        : MARKET_ANCHOR_WEIGHTS_V61[ma.source],
      0.0,
      0.9,
    );
    let pubH = modelMarkets["1x2"].home;
    let pubD = modelMarkets["1x2"].draw;
    let pubA = modelMarkets["1x2"].away;
    if (ma.x12 && ma.x12.length === 3) {
      const mSum = ma.x12[0] + ma.x12[1] + ma.x12[2];
      if (Number.isFinite(mSum) && mSum > 0) {
        const pooled = anchorProbabilitiesLogLinearV61(
          [pubH, pubD, pubA],
          [ma.x12[0] / mSum, ma.x12[1] / mSum, ma.x12[2] / mSum],
          anchorWeight,
        );
        pubH = pooled[0] ?? pubH;
        pubD = pooled[1] ?? pubD;
        pubA = pooled[2] ?? pubA;
      }
    }

    let pubTotalTarget = targetTot;
    if (isFiniteNum(ma.over25) && ma.over25 > 0.02 && ma.over25 < 0.98) {
      const pooledO25 = anchorProbabilitiesLogLinearV61(
        [modelMarkets.totals_2_5.over, modelMarkets.totals_2_5.under],
        [ma.over25, 1.0 - ma.over25],
        anchorWeight,
      );
      const targetO25 = pooledO25[0] ?? modelMarkets.totals_2_5.over;
      let lo = 1.25;
      let hi = 4.95;
      for (let iter = 0; iter < 18; iter += 1) {
        const mid = 0.5 * (lo + hi);
        const probe = solveDiagonalScoreMatrix4ParamV60({
          pHome: pubH,
          pDraw: pubD,
          pAway: pubA,
          totalGoalsTarget: mid,
          rhoPrior: compSpec.rho_prior,
          dispersionR,
          maxGoals: DEFAULT_SOCCER_V60_MAX_GOALS,
          rhoDrawBlendWeight: 0.0,
        });
        const probeO25 = deriveCoherentSoccerMarketsV60(probe.matrix).totals_2_5.over;
        if (probeO25 < targetO25) lo = mid;
        else hi = mid;
      }
      pubTotalTarget = 0.5 * (lo + hi);
    }

    pubSolved = solveDiagonalScoreMatrix4ParamV60({
      pHome: pubH,
      pDraw: pubD,
      pAway: pubA,
      totalGoalsTarget: pubTotalTarget,
      rhoPrior: compSpec.rho_prior,
      dispersionR,
      maxGoals: DEFAULT_SOCCER_V60_MAX_GOALS,
      rhoDrawBlendWeight: 0.0,
    });
    const derivedPub = deriveCoherentSoccerMarketsV60(pubSolved.matrix);
    if (isFiniteNum(ma.bttsYes) && ma.bttsYes > 0.02 && ma.bttsYes < 0.98) {
      const pooledBtts = anchorProbabilitiesLogLinearV61(
        [derivedPub.btts.yes, derivedPub.btts.no],
        [ma.bttsYes, 1.0 - ma.bttsYes],
        anchorWeight,
      );
      const bYes = pooledBtts[0] ?? derivedPub.btts.yes;
      const bNo = 1.0 - bYes;
      pubMarkets = Object.freeze({
        ...derivedPub,
        btts: Object.freeze({
          yes: bYes,
          no: bNo,
          fairOddsYes: probabilityToFairOdds(bYes),
          fairOddsNo: probabilityToFairOdds(bNo),
        }),
      });
    } else {
      pubMarkets = derivedPub;
    }
  }

  const vaHome = calibrateGlobalMonotoneV61(pubMarkets["1x2"].home, isExpOrCup, vaCfg);
  const vaAway = calibrateGlobalMonotoneV61(pubMarkets["1x2"].away, isExpOrCup, vaCfg);
  const vaOver25 = calibrateGlobalMonotoneV61(pubMarkets.totals_2_5.over, isExpOrCup, vaCfg);
  const vaUnder25 = calibrateGlobalMonotoneV61(pubMarkets.totals_2_5.under, isExpOrCup, vaCfg);
  const vaBttsYes = calibrateGlobalMonotoneV61(pubMarkets.btts.yes, isExpOrCup, vaCfg);

  return Object.freeze({
    schemaVersion: SPACETIME_V61_SCHEMA_VERSION,
    league: input.league,
    confederationGroup: confGroup,
    competitionStatus:
      liveLeague && liveLeague.games_ingested > 0
        ? "causal_walk_forward_2026_active"
        : compSpec.competition_status,
    usedLiveWalkforward: usedLiveWf,
    usedGlobalClubElo,
    knockoutCompressionApplied: knockoutApplied,
    marketAnchorSource: anchorSource,
    marketAnchorWeight: anchorWeight,
    homeResolvedGames: hResolved.games,
    awayResolvedGames: aResolved.games,
    envScaleApplied: envG / Math.max(0.5, compSpec.pre2025_goal_prior),
    pHomeTarget: pubMarkets["1x2"].home,
    pDrawTarget: pubMarkets["1x2"].draw,
    pAwayTarget: pubMarkets["1x2"].away,
    totalGoalsTarget: targetTot,
    expectedTotalImplied: pubSolved.expectedTotalImplied,
    muHome: pubSolved.muHome,
    muAway: pubSolved.muAway,
    rhoEff: pubSolved.rhoEff,
    dispersionR: pubSolved.dispersionR,
    modelMarkets,
    markets: pubMarkets,
    matrix: pubSolved.matrix,
    playableVennAbers: Object.freeze({
      home: vaHome,
      away: vaAway,
      over25: vaOver25,
      under25: vaUnder25,
      bttsYes: vaBttsYes,
    }),
  });
}

export function projectNhlWalkforwardV61(
  inp: NhlWalkforwardInputV60,
  artifact: Pick<MultiSportModelArtifactV60, "physics_config" | "early_payout_config">,
): NhlWalkforwardOutlookV60 {
  const c = artifact.physics_config.nhl;
  const wf = c.walkforward;
  const epCfg = artifact.early_payout_config.nhl;

  const kappaG = wf.prior_games;
  const envGoals = Math.max(1.8, inp.league_team_scoring_env ?? wf.prior_team_goals);

  const hElo = inp.home_elo ?? 1500.0;
  const aElo = inp.away_elo ?? 1500.0;
  const hGames = Math.trunc(inp.home_games ?? 0);
  const aGames = Math.trunc(inp.away_games ?? 0);
  const hFor = inp.home_cum_for ?? 0.0;
  const hAg = inp.home_cum_against ?? 0.0;
  const aFor = inp.away_cum_for ?? 0.0;
  const aAg = inp.away_cum_against ?? 0.0;

  const hXgf = inp.home_prior_xgf_5v5 ?? 2.55;
  const hXga = inp.home_prior_xga_5v5 ?? 2.55;
  const aXgf = inp.away_prior_xgf_5v5 ?? 2.55;
  const aXga = inp.away_prior_xga_5v5 ?? 2.55;

  const hPriorOff = clamp((hXgf + 0.45) / 3.0, 0.72, 1.35);
  const hPriorDef = clamp((hXga + 0.45) / 3.0, 0.72, 1.35);
  const aPriorOff = clamp((aXgf + 0.45) / 3.0, 0.72, 1.35);
  const aPriorDef = clamp((aXga + 0.45) / 3.0, 0.72, 1.35);

  const hPostOff = (hFor / envGoals + kappaG * hPriorOff) / (hGames + kappaG);
  const hPostDef = (hAg / envGoals + kappaG * hPriorDef) / (hGames + kappaG);
  const aPostOff = (aFor / envGoals + kappaG * aPriorOff) / (aGames + kappaG);
  const aPostDef = (aAg / envGoals + kappaG * aPriorDef) / (aGames + kappaG);

  const neutral = Boolean(inp.neutral_site ?? false);
  const hB2b = Boolean(inp.home_b2b ?? false);
  const aB2b = Boolean(inp.away_b2b ?? false);
  const h3in4 = Boolean(inp.home_3in4 ?? false);
  const a3in4 = Boolean(inp.away_3in4 ?? false);

  const b2bEloShift =
    (aB2b ? NHL_V61_PHYSICS.awayB2bGoalDelta * 140.0 : 0.0) -
    (hB2b ? NHL_V61_PHYSICS.homeB2bGoalDelta * 140.0 : 0.0);
  const eloTilt = clamp(
    (((hElo - aElo + b2bEloShift) / 100.0) * wf.elo_goals60_tilt_per_100),
    -0.48,
    0.48,
  );
  const hIce = neutral ? 0.0 : NHL_V61_PHYSICS.homeIceGoalsBoost;
  const aIce = neutral ? 0.0 : NHL_V61_PHYSICS.awayIceGoalsOffset;
  const h34Pen = h3in4 ? c.three_in_four_goals_penalty : 0.0;
  const a34Pen = a3in4 ? c.three_in_four_goals_penalty : 0.0;

  const base60H =
    isFiniteNum(inp.base_goals_60_home_override)
      ? inp.base_goals_60_home_override
      : clamp(
          NHL_V61_PHYSICS.base60EnvMult * envGoals * hPostOff * aPostDef +
            hIce +
            0.5 * eloTilt -
            h34Pen,
          1.6,
          4.9,
        );
  const base60A =
    isFiniteNum(inp.base_goals_60_away_override)
      ? inp.base_goals_60_away_override
      : clamp(
          NHL_V61_PHYSICS.base60EnvMult * envGoals * aPostOff * hPostDef +
            aIce -
            0.5 * eloTilt -
            a34Pen,
          1.6,
          4.9,
        );

  const hPp = inp.home_pp_pct ?? 20.5;
  const aPk = inp.away_pk_pct ?? 79.5;
  const aPp = inp.away_pp_pct ?? 20.5;
  const hPk = inp.home_pk_pct ?? 79.5;
  const ppOpp = c.avg_pp_opportunities;

  const stDeltaH = ppOpp * ((hPp - (100.0 - aPk)) / 200.0);
  const stDeltaA = ppOpp * ((aPp - (100.0 - hPk)) / 200.0);

  const lgSv = c.league_sv_pct;
  const hConf = Boolean(inp.home_goalie_confirmed ?? false);
  const aConf = Boolean(inp.away_goalie_confirmed ?? false);
  const hSv =
    (inp.home_goalie_sv_pct ?? lgSv) -
    (hB2b ? c.b2b_sv_pct_penalty + (!hConf ? NHL_V61_PHYSICS.homeB2bBackupSvDrop : 0.0) : 0.0);
  const aSv =
    (inp.away_goalie_sv_pct ?? lgSv) -
    (aB2b ? c.b2b_sv_pct_penalty + (!aConf ? NHL_V61_PHYSICS.awayB2bBackupSvDrop : 0.0) : 0.0);
  const wGh = hConf ? c.confirmed_goalie_weight : c.unconfirmed_goalie_weight;
  const wGa = aConf ? c.confirmed_goalie_weight : c.unconfirmed_goalie_weight;

  const gsaaH = wGh * clamp(hSv - lgSv, -0.035, 0.03) * c.shots_per_game;
  const gsaaA = wGa * clamp(aSv - lgSv, -0.035, 0.03) * c.shots_per_game;

  const lam60H = clamp(base60H + stDeltaH - gsaaA, 1.5, 5.15);
  const lam60A = clamp(base60A + stDeltaA - gsaaH, 1.5, 5.15);

  const maxG = 14;
  const pmf57H = poissonPmfExactV61(0.95 * lam60H, maxG);
  const pmf57A = poissonPmfExactV61(0.95 * lam60A, maxG);
  const q3H = poissonPmfExactV61(0.05 * lam60H, 3);
  const q3A = poissonPmfExactV61(0.05 * lam60A, 3);

  const pEnL1 = c.empty_net_leader_goal_prob;
  const pEnT1 = c.empty_net_puller_tie_prob;
  const pEnL2 = c.empty_net_diff2_leader_prob;
  const pEnT2 = c.empty_net_diff2_puller_prob;
  const pEn2g = c.empty_net_two_goal_prob;

  const nReg = maxG + 4;
  const mReg = new Float64Array(nReg * nReg);

  for (let ih = 0; ih <= maxG; ih += 1) {
    for (let ia = 0; ia <= maxG; ia += 1) {
      const p57 = (pmf57H[ih] ?? 0.0) * (pmf57A[ia] ?? 0.0);
      if (p57 <= 0.0) continue;
      const diff = ih - ia;
      if (diff === 1 || diff === 2) {
        const pL = diff === 2 ? pEnL2 : pEnL1;
        const pT = diff === 2 ? pEnT2 : pEnT1;
        const pStay = Math.max(0.0, 1.0 - pL - pT - pEn2g);
        mReg[(ih + 1) * nReg + ia] = (mReg[(ih + 1) * nReg + ia] ?? 0.0) + p57 * pL;
        mReg[ih * nReg + (ia + 1)] = (mReg[ih * nReg + (ia + 1)] ?? 0.0) + p57 * pT;
        mReg[(ih + 2) * nReg + ia] = (mReg[(ih + 2) * nReg + ia] ?? 0.0) + p57 * (0.65 * pEn2g);
        mReg[(ih + 1) * nReg + (ia + 1)] =
          (mReg[(ih + 1) * nReg + (ia + 1)] ?? 0.0) + p57 * (0.35 * pEn2g);
        mReg[ih * nReg + ia] = (mReg[ih * nReg + ia] ?? 0.0) + p57 * pStay;
      } else if (diff === -1 || diff === -2) {
        const pL = diff === -2 ? pEnL2 : pEnL1;
        const pT = diff === -2 ? pEnT2 : pEnT1;
        const pStay = Math.max(0.0, 1.0 - pL - pT - pEn2g);
        mReg[ih * nReg + (ia + 1)] = (mReg[ih * nReg + (ia + 1)] ?? 0.0) + p57 * pL;
        mReg[(ih + 1) * nReg + ia] = (mReg[(ih + 1) * nReg + ia] ?? 0.0) + p57 * pT;
        mReg[ih * nReg + (ia + 2)] = (mReg[ih * nReg + (ia + 2)] ?? 0.0) + p57 * (0.65 * pEn2g);
        mReg[(ih + 1) * nReg + (ia + 1)] =
          (mReg[(ih + 1) * nReg + (ia + 1)] ?? 0.0) + p57 * (0.35 * pEn2g);
        mReg[ih * nReg + ia] = (mReg[ih * nReg + ia] ?? 0.0) + p57 * pStay;
      } else {
        for (let dh = 0; dh <= 3; dh += 1) {
          for (let da = 0; da <= 3; da += 1) {
            const dst = (ih + dh) * nReg + (ia + da);
            mReg[dst] = (mReg[dst] ?? 0.0) + p57 * (q3H[dh] ?? 0.0) * (q3A[da] ?? 0.0);
          }
        }
      }
    }
  }

  for (let i = 0; i < nReg; i += 1) {
    const idx = i * nReg + i;
    mReg[idx] = (mReg[idx] ?? 0.0) * NHL_V61_PHYSICS.regulationTieDiagBoost;
  }

  let sReg = 0.0;
  for (let i = 0; i < mReg.length; i += 1) sReg += mReg[i] ?? 0.0;
  for (let i = 0; i < mReg.length; i += 1) mReg[i] = (mReg[i] ?? 0.0) / Math.max(sReg, 1e-15);

  let pHReg = 0.0;
  let pOtReg = 0.0;
  let pAReg = 0.0;
  let egHReg = 0.0;
  let egAReg = 0.0;
  for (let ih = 0; ih < nReg; ih += 1) {
    const base = ih * nReg;
    for (let ia = 0; ia < nReg; ia += 1) {
      const p = mReg[base + ia] ?? 0.0;
      egHReg += ih * p;
      egAReg += ia * p;
      if (ih > ia) pHReg += p;
      else if (ih === ia) pOtReg += p;
      else pAReg += p;
    }
  }

  const strengthShareH = clamp(
    0.5 +
      0.35 * (lam60H / (lam60H + lam60A) - 0.5) +
      (neutral ? 0.0 : NHL_V61_PHYSICS.otStrengthHomeBias),
    0.38,
    0.62,
  );

  const nFull = nReg + 1;
  const mFull = new Float64Array(nFull * nFull);
  for (let ih = 0; ih < nReg; ih += 1) {
    for (let ia = 0; ia < nReg; ia += 1) {
      const p = mReg[ih * nReg + ia] ?? 0.0;
      if (p <= 0.0) continue;
      if (ih === ia) {
        const dH = (ih + 1) * nFull + ia;
        const dA = ih * nFull + (ia + 1);
        mFull[dH] = (mFull[dH] ?? 0.0) + p * strengthShareH;
        mFull[dA] = (mFull[dA] ?? 0.0) + p * (1.0 - strengthShareH);
      } else {
        const dS = ih * nFull + ia;
        mFull[dS] = (mFull[dS] ?? 0.0) + p;
      }
    }
  }

  let pHomeMl = 0.0;
  let egHFull = 0.0;
  let egAFull = 0.0;
  let pPlHM15 = 0.0;
  let pPlAP15 = 0.0;
  let pPlHP15 = 0.0;
  let pPlAM15 = 0.0;
  for (let ih = 0; ih < nFull; ih += 1) {
    const base = ih * nFull;
    for (let ia = 0; ia < nFull; ia += 1) {
      const p = mFull[base + ia] ?? 0.0;
      if (p <= 0.0) continue;
      egHFull += ih * p;
      egAFull += ia * p;
      if (ih > ia) pHomeMl += p;
      if (ih - ia >= 2) pPlHM15 += p;
      else pPlAP15 += p;
      if (ia - ih >= 2) pPlAM15 += p;
      else pPlHP15 += p;
    }
  }

  const otResidual = Math.abs(egHFull - egHReg + (egAFull - egAReg) - pOtReg);
  const pHomeC = clamp(pHomeMl, 1e-6, 1.0 - 1e-6);
  const pAwayC = 1.0 - pHomeC;

  const totalLine = inp.total_line ?? 6.0;
  const totPrimary = evalTotalLineFrom2dGridV61(mFull, nFull, totalLine);
  const totalsByLine: Record<string, TotalLineProjectionV60> = {};
  for (const ln of wf.canonical_total_lines) {
    totalsByLine[ln.toFixed(1)] = evalTotalLineFrom2dGridV61(mFull, nFull, ln);
  }

  const ep = evaluateNhlEarlyPayoutDpV60({
    lam60Home: lam60H,
    lam60Away: lam60A,
    pHomeFull: pHomeC,
    pAwayFull: pAwayC,
    strengthShareHome: strengthShareH,
    epCfg,
  });

  return Object.freeze({
    sport: "nhl",
    goalie_confirmed_home: hConf,
    goalie_confirmed_away: aConf,
    goalie_quality_flag: hConf && aConf ? "ok" : "unconfirmed_goalie_warning",
    lambda60_home: lam60H,
    lambda60_away: lam60A,
    p_home: pHomeC,
    p_away: pAwayC,
    fair_odds_home: probabilityToFairOdds(clamp(pHomeC, 0.001, 0.999)),
    fair_odds_away: probabilityToFairOdds(clamp(pAwayC, 0.001, 0.999)),
    p_home_reg: pHReg,
    p_ot_reg: pOtReg,
    p_away_reg: pAReg,
    expected_goals_home_reg: egHReg,
    expected_goals_away_reg: egAReg,
    expected_goals_home_full: egHFull,
    expected_goals_away_full: egAFull,
    expected_total_goals: egHFull + egAFull,
    ot_conservation_residual: otResidual,
    p_puckline_home_minus_1_5: pPlHM15,
    p_puckline_away_plus_1_5: pPlAP15,
    p_puckline_home_plus_1_5: pPlHP15,
    p_puckline_away_minus_1_5: pPlAM15,
    total_line: totalLine,
    p_over: totPrimary.p_over,
    p_under: totPrimary.p_under,
    p_push: totPrimary.p_push,
    p_over_no_push: totPrimary.p_over_no_push,
    totals_by_line: Object.freeze(totalsByLine),
    early_payout: ep,
  });
}

export function projectNbaWalkforwardV61(
  inp: NbaWalkforwardInputV60,
  artifact: Pick<MultiSportModelArtifactV60, "physics_config" | "early_payout_config">,
): NbaWalkforwardOutlookV60 {
  const c = artifact.physics_config.nba;
  const wf = c.walkforward;
  const epCfg = artifact.early_payout_config.nba;

  const kappaG = Math.min(wf.prior_games, NBA_V61_PHYSICS.priorGames);
  const priorLgPts = wf.prior_team_pts;
  const envPts = Math.max(95.0, inp.league_team_scoring_env ?? priorLgPts);
  const envRatio = envPts / priorLgPts;

  const hElo = inp.home_elo ?? 1500.0;
  const aElo = inp.away_elo ?? 1500.0;
  const hGames = Math.trunc(inp.home_games ?? 0);
  const aGames = Math.trunc(inp.away_games ?? 0);
  const hFor = inp.home_cum_for ?? 0.0;
  const hAg = inp.home_cum_against ?? 0.0;
  const aFor = inp.away_cum_for ?? 0.0;
  const aAg = inp.away_cum_against ?? 0.0;

  const priorShrink = NBA_V61_PHYSICS.stalePriorShrink;
  const hOrtg = 114.5 + priorShrink * ((inp.home_prior_ortg ?? 114.5) - 114.5);
  const hDrtg = 114.5 + priorShrink * ((inp.home_prior_drtg ?? 114.5) - 114.5);
  const hPace = inp.home_prior_pace ?? 99.5;
  const aOrtg = 114.5 + priorShrink * ((inp.away_prior_ortg ?? 114.5) - 114.5);
  const aDrtg = 114.5 + priorShrink * ((inp.away_prior_drtg ?? 114.5) - 114.5);
  const aPace = inp.away_prior_pace ?? 99.5;

  const hPriorOff = priorLgPts + 0.45 * (hOrtg * (hPace / 100.0) - priorLgPts);
  const hPriorDef = priorLgPts + 0.45 * (hDrtg * (hPace / 100.0) - priorLgPts);
  const aPriorOff = priorLgPts + 0.45 * (aOrtg * (aPace / 100.0) - priorLgPts);
  const aPriorDef = priorLgPts + 0.45 * (aDrtg * (aPace / 100.0) - priorLgPts);

  const hOff = (hFor + kappaG * (hPriorOff * envRatio)) / (hGames + kappaG);
  const hDef = (hAg + kappaG * (hPriorDef * envRatio)) / (hGames + kappaG);
  const aOff = (aFor + kappaG * (aPriorOff * envRatio)) / (aGames + kappaG);
  const aDef = (aAg + kappaG * (aPriorDef * envRatio)) / (aGames + kappaG);

  const neutral = Boolean(inp.neutral_site ?? false);
  const hElev = inp.home_elevation_m ?? 150.0;
  const hcaPts = neutral
    ? 0.0
    : NBA_V61_PHYSICS.hcaBasePts +
      (hElev >= 1200.0 ? NBA_V61_PHYSICS.highAltitudeHcaBonusPts : 0.0);

  let baseMargin: number;
  if (isFiniteNum(inp.structural_margin_override)) {
    baseMargin = inp.structural_margin_override;
  } else {
    const rateExpH = (hOff * aDef) / envPts;
    const rateExpA = (aOff * hDef) / envPts;
    const rateMargin = rateExpH - rateExpA + hcaPts;
    const eloDiff = hElo - aElo + (neutral ? 0.0 : NBA_V61_PHYSICS.eloHomeAdv);
    const eloMargin = eloDiff * 0.036;
    const wElo = wf.elo_margin_weight;
    baseMargin = wElo * eloMargin + (1.0 - wElo) * rateMargin;
  }

  const baseTotal = isFiniteNum(inp.structural_total_override)
    ? inp.structural_total_override
    : (hOff * aDef) / envPts + (aOff * hDef) / envPts;

  const hMissPts = isFiniteNum(inp.home_missing_impact_pts) ? Math.max(0.0, inp.home_missing_impact_pts) : 0.0;
  const aMissPts = isFiniteNum(inp.away_missing_impact_pts) ? Math.max(0.0, inp.away_missing_impact_pts) : 0.0;
  const hDudaPts = isFiniteNum(inp.home_questionable_impact_pts)
    ? Math.max(0.0, inp.home_questionable_impact_pts)
    : 0.0;
  const aDudaPts = isFiniteNum(inp.away_questionable_impact_pts)
    ? Math.max(0.0, inp.away_questionable_impact_pts)
    : 0.0;

  const injMarginDelta = clamp(aMissPts - hMissPts + 0.45 * (aDudaPts - hDudaPts), -10.5, 10.5);

  const hB2b = Boolean(inp.home_b2b ?? false);
  const aB2b = Boolean(inp.away_b2b ?? false);
  const h3in4 = Boolean(inp.home_3in4 ?? false);
  const a3in4 = Boolean(inp.away_3in4 ?? false);

  const restDelta =
    (aB2b ? c.away_b2b_penalty_pts : 0.0) -
    (hB2b ? c.home_b2b_penalty_pts : 0.0) +
    (a3in4 ? c.three_in_four_penalty_pts : 0.0) -
    (h3in4 ? c.three_in_four_penalty_pts : 0.0);

  const expMargin = baseMargin + injMarginDelta + restDelta;
  const b2bCnt = (hB2b ? 1 : 0) + (aB2b ? 1 : 0);
  const expTotal = clamp(
    baseTotal - 0.3 * (hMissPts + aMissPts) - 0.15 * (hDudaPts + aDudaPts) - 0.85 * b2bCnt,
    196.0,
    258.0,
  );

  const sigmaBase = NBA_V61_PHYSICS.sigmaMarginBase;
  const injVarExtra =
    0.25 * c.injury_out_var_unit * (hMissPts * hMissPts + aMissPts * aMissPts) +
    0.5 * c.injury_duda_var_unit * (hDudaPts * hDudaPts + aDudaPts * aDudaPts);
  const sigmaEff = Math.sqrt(sigmaBase * sigmaBase + injVarExtra);
  const sigmaTot = NBA_V61_PHYSICS.sigmaTotalBase;

  const pHome = clamp(normalCdf(expMargin / sigmaEff), 1e-6, 1.0 - 1e-6);
  const pAway = 1.0 - pHome;

  const sigmaReg = 0.945 * sigmaEff;
  const pOt = clamp(
    c.ot_scale *
      (normalCdf((0.5 - expMargin) / sigmaReg) - normalCdf((-0.5 - expMargin) / sigmaReg)),
    0.015,
    0.11,
  );

  const spreadLine = isFiniteNum(inp.spread_line_home)
    ? inp.spread_line_home
    : -roundHalfEvenV61(expMargin) - 0.5;
  const totalLine = isFiniteNum(inp.total_line)
    ? inp.total_line
    : roundHalfEvenV61(expTotal) + 0.5;

  let pSpOver: number;
  let pSpUnder: number;
  let pSpPush: number;
  let pCoverNoPush: number;

  if (Math.abs(spreadLine - Math.round(spreadLine)) < 1e-9) {
    const spInt = Math.round(spreadLine);
    pSpOver = clamp(normalCdf((expMargin + spInt - 0.5) / sigmaEff), 1e-6, 1.0 - 1e-6);
    pSpUnder = clamp(normalCdf((-expMargin - spInt - 0.5) / sigmaEff), 1e-6, 1.0 - 1e-6);
    pSpPush = Math.max(0.0, 1.0 - pSpOver - pSpUnder);
    pCoverNoPush = clamp(pSpOver / Math.max(pSpOver + pSpUnder, 1e-12), 1e-6, 1.0 - 1e-6);
  } else {
    pSpOver = clamp(normalCdf((expMargin + spreadLine) / sigmaEff), 1e-6, 1.0 - 1e-6);
    pSpUnder = 1.0 - pSpOver;
    pSpPush = 0.0;
    pCoverNoPush = pSpOver;
  }

  const evalNbaTot = (ln: number): TotalLineProjectionV60 => {
    let po: number;
    let pu: number;
    let pp: number;
    let poNp: number;
    if (Math.abs(ln - Math.round(ln)) < 1e-9) {
      const kLn = Math.round(ln);
      po = clamp(1.0 - normalCdf((kLn + 0.5 - expTotal) / sigmaTot), 1e-6, 1.0 - 1e-6);
      pu = clamp(normalCdf((kLn - 0.5 - expTotal) / sigmaTot), 1e-6, 1.0 - 1e-6);
      pp = Math.max(0.0, 1.0 - po - pu);
      poNp = clamp(po / Math.max(po + pu, 1e-12), 1e-6, 1.0 - 1e-6);
    } else {
      po = clamp(normalCdf((expTotal - ln) / sigmaTot), 1e-6, 1.0 - 1e-6);
      pu = 1.0 - po;
      pp = 0.0;
      poNp = po;
    }
    const puNp = 1.0 - poNp;
    return Object.freeze({
      line: ln,
      p_over: po,
      p_under: pu,
      p_push: pp,
      p_over_no_push: poNp,
      p_under_no_push: puNp,
      fair_odds_over: probabilityToFairOdds(clamp(poNp, 0.001, 0.999)),
      fair_odds_under: probabilityToFairOdds(clamp(puNp, 0.001, 0.999)),
    });
  };

  const totPrimary = evalNbaTot(totalLine);
  const totalsByLine: Record<string, TotalLineProjectionV60> = {};
  for (const ln of wf.canonical_total_lines) {
    totalsByLine[ln.toFixed(1)] = evalNbaTot(ln);
  }

  const ep = evaluateBrownianEarlyPayoutV60({
    sport: "nba",
    pHomeWin: pHome,
    pAwayWin: pAway,
    triggerLead: epCfg.trigger_lead,
    sigmaMargin: sigmaEff,
    effectiveBarrier: epCfg.effective_barrier,
    intraGameStatus: epCfg.intra_game_validation_status,
  });

  return Object.freeze({
    sport: "nba",
    expected_margin: expMargin,
    expected_total: expTotal,
    sigma_margin_base: sigmaBase,
    sigma_margin_effective: sigmaEff,
    injury_margin_delta: injMarginDelta,
    rest_margin_delta: restDelta,
    home_missing_impact_pts: hMissPts,
    away_missing_impact_pts: aMissPts,
    home_questionable_impact_pts: hDudaPts,
    away_questionable_impact_pts: aDudaPts,
    p_home: pHome,
    p_away: pAway,
    fair_odds_home: probabilityToFairOdds(clamp(pHome, 0.001, 0.999)),
    fair_odds_away: probabilityToFairOdds(clamp(pAway, 0.001, 0.999)),
    p_overtime: pOt,
    spread_line_home: spreadLine,
    p_spread_home_cover: pSpOver,
    p_spread_away_cover: pSpUnder,
    p_spread_push: pSpPush,
    p_spread_home_cover_no_push: pCoverNoPush,
    total_line: totalLine,
    p_over: totPrimary.p_over,
    p_under: totPrimary.p_under,
    p_push: totPrimary.p_push,
    p_over_no_push: totPrimary.p_over_no_push,
    totals_by_line: Object.freeze(totalsByLine),
    early_payout: ep,
  });
}

export function projectNflWalkforwardV61(
  inp: NflWalkforwardInputV60 & {
    readonly home_net_epa_per_play?: number | null;
    readonly away_net_epa_per_play?: number | null;
    readonly market_spread_home_anchor?: number | null;
    readonly market_total_line_anchor?: number | null;
  },
  artifact: Pick<MultiSportModelArtifactV60, "physics_config" | "early_payout_config">,
): NflWalkforwardOutlookV60 {
  const c = artifact.physics_config.nfl;
  const wf = c.walkforward;
  const epCfg = artifact.early_payout_config.nfl;

  const kappaG = wf.prior_games;
  const priorLgPts = wf.prior_team_pts;
  const envPts = Math.max(15.0, inp.league_team_scoring_env ?? priorLgPts);
  const envRatio = envPts / priorLgPts;

  const hElo = inp.home_elo ?? 1500.0;
  const aElo = inp.away_elo ?? 1500.0;
  const hGames = Math.trunc(inp.home_games ?? 0);
  const aGames = Math.trunc(inp.away_games ?? 0);
  const hFor = inp.home_cum_for ?? 0.0;
  const hAg = inp.home_cum_against ?? 0.0;
  const aFor = inp.away_cum_for ?? 0.0;
  const aAg = inp.away_cum_against ?? 0.0;

  const hPriorOff = inp.home_prior_off_pts ?? priorLgPts;
  const hPriorDef = inp.home_prior_def_pts ?? priorLgPts;
  const aPriorOff = inp.away_prior_off_pts ?? priorLgPts;
  const aPriorDef = inp.away_prior_def_pts ?? priorLgPts;

  const hOff = (hFor + kappaG * (hPriorOff * envRatio)) / (hGames + kappaG);
  const hDef = (hAg + kappaG * (hPriorDef * envRatio)) / (hGames + kappaG);
  const aOff = (aFor + kappaG * (aPriorOff * envRatio)) / (aGames + kappaG);
  const aDef = (aAg + kappaG * (aPriorDef * envRatio)) / (aGames + kappaG);

  const neutral = Boolean(inp.neutral_site ?? false);
  const hRest = inp.home_rest_days;
  const aRest = inp.away_rest_days;
  const hRestAdj =
    isFiniteNum(hRest) && hRest <= 16
      ? Math.trunc(hRest) <= 4
        ? -wf.short_week_penalty_pts
        : Math.trunc(hRest) >= 10
          ? wf.bye_week_bonus_pts
          : 0.0
      : 0.0;
  const aRestAdj =
    isFiniteNum(aRest) && aRest <= 16
      ? Math.trunc(aRest) <= 4
        ? -wf.short_week_penalty_pts
        : Math.trunc(aRest) >= 10
          ? wf.bye_week_bonus_pts
          : 0.0
      : 0.0;

  let expMarginTarget: number;
  if (isFiniteNum(inp.expected_margin_override)) {
    expMarginTarget = clamp(inp.expected_margin_override, -28.0, 28.0);
  } else {
    const hcaPts = neutral ? 0.0 : NFL_V61_PHYSICS.hcaBasePts;
    const eloDiff = hElo - aElo + (neutral ? 0.0 : NFL_V61_PHYSICS.eloHomeAdv);
    const eloMargin = eloDiff * wf.elo_to_margin_scale;
    const rateExpH = (hOff * aDef) / envPts;
    const rateExpA = (aOff * hDef) / envPts;
    const rateMargin = rateExpH - rateExpA + hcaPts;
    let baseModelMargin = 0.55 * eloMargin + 0.45 * rateMargin + (hRestAdj - aRestAdj);
    if (isFiniteNum(inp.home_net_epa_per_play) && isFiniteNum(inp.away_net_epa_per_play)) {
      const epaMargin =
        (inp.home_net_epa_per_play - inp.away_net_epa_per_play) * NFL_V61_PHYSICS.epaPtsPerPlayScale +
        hcaPts;
      baseModelMargin =
        (1.0 - NFL_V61_PHYSICS.epaMarginBlendWeight) * baseModelMargin +
        NFL_V61_PHYSICS.epaMarginBlendWeight * epaMargin;
    }
    if (isFiniteNum(inp.market_spread_home_anchor)) {
      const wModel = c.spread_market_posterior_w_model;
      baseModelMargin = wModel * baseModelMargin + (1.0 - wModel) * -inp.market_spread_home_anchor;
    }
    expMarginTarget = clamp(baseModelMargin, -28.0, 28.0);
  }

  let expTotalTarget = isFiniteNum(inp.expected_total_override)
    ? clamp(inp.expected_total_override, 28.0, 66.0)
    : clamp((hOff * aDef) / envPts + (aOff * hDef) / envPts, 28.0, 66.0);
  if (isFiniteNum(inp.market_total_line_anchor)) {
    const wTot = c.discrete_totals.market_posterior_w_model;
    expTotalTarget = clamp(
      wTot * expTotalTarget + (1.0 - wTot) * inp.market_total_line_anchor,
      28.0,
      66.0,
    );
  }

  const pTie = isFiniteNum(inp.p_tie_override)
    ? clamp(inp.p_tie_override, 1e-6, 0.05)
    : clamp(wf.base_tie_prob * Math.exp(-Math.abs(expMarginTarget) / 10.0), 0.0005, 0.012);

  const solM = solveNflKeyMarginPmfV60(expMarginTarget, pTie, c);
  const nonTieMass = Math.max(solM.p_home_3way + solM.p_away_3way, 1e-12);
  const pHome2w = clamp(solM.p_home_3way / nonTieMass, 1e-6, 1.0 - 1e-6);
  const pAway2w = 1.0 - pHome2w;

  const spreadLine = isFiniteNum(inp.spread_line_home) ? inp.spread_line_home : -3.0;
  const spPrimary = evalNflSpreadFromPmfV60(solM.pmf, solM.max_abs_margin, spreadLine);
  const spreadsByLine: Record<string, SpreadLineProjectionV60> = {};
  for (const ln of wf.canonical_spread_lines) {
    spreadsByLine[ln.toFixed(1)] = evalNflSpreadFromPmfV60(solM.pmf, solM.max_abs_margin, ln);
  }

  const solT = solveNflDiscreteKeyTotalPmfV60(expTotalTarget, c);
  const totalLine = isFiniteNum(inp.total_line) ? inp.total_line : 45.5;
  const totPrimary = evalNflTotalFromPmfV60(solT.pmf, totalLine);
  const totalsByLine: Record<string, TotalLineProjectionV60> = {};
  for (const ln of wf.canonical_total_lines) {
    totalsByLine[ln.toFixed(1)] = evalNflTotalFromPmfV60(solT.pmf, ln);
  }

  const otCal = c.overtime_calibration;
  const xOt = [
    Math.exp(-Math.abs(solM.expected_margin) / 7.0),
    (solT.expected_total_implied - 44.0) / 10.0,
    inp.is_indoor ? 1.0 : 0.0,
    inp.is_turf ? 1.0 : 0.0,
  ];
  let etaOt = otCal.intercept;
  for (let i = 0; i < otCal.coef.length; i += 1) {
    etaOt += (otCal.coef[i] ?? 0.0) * (xOt[i] ?? 0.0);
  }
  const pOt = clamp(sigmoid(etaOt), 0.005, 0.25);

  const center = solM.max_abs_margin;
  const keyMasses = Object.freeze({
    m_3: (solM.pmf[center + 3] ?? 0.0) + (solM.pmf[center - 3] ?? 0.0),
    m_6: (solM.pmf[center + 6] ?? 0.0) + (solM.pmf[center - 6] ?? 0.0),
    m_7: (solM.pmf[center + 7] ?? 0.0) + (solM.pmf[center - 7] ?? 0.0),
    m_10: (solM.pmf[center + 10] ?? 0.0) + (solM.pmf[center - 10] ?? 0.0),
    m_14: (solM.pmf[center + 14] ?? 0.0) + (solM.pmf[center - 14] ?? 0.0),
  });

  const ep = evaluateBrownianEarlyPayoutV60({
    sport: "nfl",
    pHomeWin: pHome2w,
    pAwayWin: pAway2w,
    triggerLead: epCfg.trigger_lead,
    sigmaMargin: epCfg.sigma_margin,
    effectiveBarrier: epCfg.effective_barrier,
    intraGameStatus: epCfg.intra_game_validation_status,
  });

  return Object.freeze({
    sport: "nfl",
    expected_margin: solM.expected_margin,
    std_margin: solM.std_margin,
    expected_total: solT.expected_total_implied,
    p_home: pHome2w,
    p_away: pAway2w,
    fair_odds_home: probabilityToFairOdds(clamp(pHome2w, 0.001, 0.999)),
    fair_odds_away: probabilityToFairOdds(clamp(pAway2w, 0.001, 0.999)),
    nfl_3way: Object.freeze({
      p_home: solM.p_home_3way,
      p_tie: solM.p_tie_3way,
      p_away: solM.p_away_3way,
    }),
    p_overtime: pOt,
    key_number_masses: keyMasses,
    spread_line_home: spreadLine,
    p_spread_home_cover: spPrimary.p_home_cover,
    p_spread_away_cover: spPrimary.p_away_cover,
    p_spread_push: spPrimary.p_push,
    p_spread_home_cover_no_push: spPrimary.p_home_cover_no_push,
    spreads_by_line: Object.freeze(spreadsByLine),
    total_line: totalLine,
    p_over: totPrimary.p_over,
    p_under: totPrimary.p_under,
    p_push: totPrimary.p_push,
    p_over_no_push: totPrimary.p_over_no_push,
    totals_by_line: Object.freeze(totalsByLine),
    early_payout: ep,
  });
}

function isFreshWeightedInjuryV61(
  entry: LiveNbaWeightedInjuryV61 | undefined,
  gameDate: string,
): entry is LiveNbaWeightedInjuryV61 {
  if (!entry || !entry.verified_by_minutes) return false;
  const obsDay = entry.observed_at_utc.slice(0, 10);
  const diffDays = daysBetweenIsoDatesV61(obsDay, gameDate);
  return diffDays >= 0 && diffDays <= NBA_V61_PHYSICS.maxInjuryFreshnessDays;
}

export function projectMultiSportMatchupV61(
  params: ProjectMultiSportV61Params,
): MultiSportV61ProjectionResult {
  const { sport, artifact, liveState } = params;
  const hCode = resolveMultiSportFranchiseCodeV60(sport, params.homeTeam, artifact);
  const aCode = resolveMultiSportFranchiseCodeV60(sport, params.awayTeam, artifact);

  const liveTeams = liveState?.multisport.teams;
  const liveEnvs = liveState?.multisport.league_environments;
  const useLive = Boolean(
    liveTeams &&
      liveEnvs &&
      liveTeams[`${sport}::${hCode}`] &&
      liveTeams[`${sport}::${aCode}`],
  );

  const stMap: Readonly<Record<string, LiveMultisportTeamStateV61>> | undefined = useLive
    ? liveTeams
    : artifact.teams_post_walkforward_state_2026;
  const lgEnvMap = useLive ? liveEnvs! : artifact.league_environments_2026;
  if (!stMap || !lgEnvMap) {
    throw new Error("Missing multisport walk-forward state for v6.1 projection");
  }

  const hSt = stMap[`${sport}::${hCode}`];
  const aSt = stMap[`${sport}::${aCode}`];
  if (!hSt || !aSt) {
    throw new Error(`Missing team state for ${sport}: ${hCode} vs ${aCode}`);
  }

  const lgEnv = lgEnvMap[sport].shrunk_team_scoring_env;
  const gDate = params.gameDate.slice(0, 10);

  const hRest =
    hSt.last_game_date !== null && hSt.last_game_date < gDate
      ? daysBetweenIsoDatesV61(hSt.last_game_date, gDate)
      : null;
  const aRest =
    aSt.last_game_date !== null && aSt.last_game_date < gDate
      ? daysBetweenIsoDatesV61(aSt.last_game_date, gDate)
      : null;
  const hB2b = hRest === 1;
  const aB2b = aRest === 1;
  const h3in4 =
    hSt.prev_game_date !== null &&
    hSt.prev_game_date < gDate &&
    daysBetweenIsoDatesV61(hSt.prev_game_date, gDate) <= 3;
  const a3in4 =
    aSt.prev_game_date !== null &&
    aSt.prev_game_date < gDate &&
    daysBetweenIsoDatesV61(aSt.prev_game_date, gDate) <= 3;

  const ewmBlend =
    sport === "nba"
      ? NBA_V61_PHYSICS.ewmBlend
      : sport === "nhl"
        ? NHL_V61_PHYSICS.ewmBlend
        : 0.0;
  const blendRecencyCum = (
    cum: number,
    games: number,
    ewm: number | undefined,
  ): number => {
    if (ewmBlend <= 0.0 || games <= 0 || !isFinitePos(ewm)) return cum;
    return ((1.0 - ewmBlend) * (cum / games) + ewmBlend * ewm) * games;
  };

  const common = {
    home_elo: hSt.elo,
    away_elo: aSt.elo,
    home_cum_for: blendRecencyCum(hSt.cum_for, hSt.games_played, hSt.ewm_for),
    home_cum_against: blendRecencyCum(hSt.cum_against, hSt.games_played, hSt.ewm_against),
    home_games: hSt.games_played,
    away_cum_for: blendRecencyCum(aSt.cum_for, aSt.games_played, aSt.ewm_for),
    away_cum_against: blendRecencyCum(aSt.cum_against, aSt.games_played, aSt.ewm_against),
    away_games: aSt.games_played,
    league_team_scoring_env: lgEnv,
    home_b2b: hB2b,
    away_b2b: aB2b,
    home_3in4: h3in4,
    away_3in4: a3in4,
    neutral_site: params.neutralSite ?? false,
    home_elevation_m: hSt.elevation_m,
    home_is_dome: hSt.is_dome,
  };

  const hPr = hSt.structural_priors;
  const aPr = aSt.structural_priors;
  let outlook: MultiSportWalkforwardOutlookV60;
  let nflEpaApplied = false;

  if (sport === "mlb") {
    outlook = projectMlbWalkforwardOutlookV60(
      {
        ...common,
        home_prior_woba: hPr["woba"],
        away_prior_woba: aPr["woba"],
        home_prior_fip: hPr["fip"],
        away_prior_fip: aPr["fip"],
        home_prior_era: hPr["era"],
        away_prior_era: aPr["era"],
        total_line: params.totalLine ?? undefined,
      },
      artifact,
    );
  } else if (sport === "nhl") {
    const g = params.nhlGoalies;
    outlook = projectNhlWalkforwardV61(
      {
        ...common,
        home_prior_xgf_5v5: hPr["xgf_5v5"],
        home_prior_xga_5v5: hPr["xga_5v5"],
        away_prior_xgf_5v5: aPr["xgf_5v5"],
        away_prior_xga_5v5: aPr["xga_5v5"],
        home_goalie_sv_pct: isFinitePos(g?.homeSvPct) ? g.homeSvPct : hPr["sv_pct"],
        away_goalie_sv_pct: isFinitePos(g?.awaySvPct) ? g.awaySvPct : aPr["sv_pct"],
        home_goalie_confirmed: Boolean(g?.homeConfirmed ?? false),
        away_goalie_confirmed: Boolean(g?.awayConfirmed ?? false),
        total_line: params.totalLine ?? undefined,
      },
      artifact,
    );
  } else if (sport === "nba") {
    const hInj = liveState?.multisport.nba_weighted_injuries[hCode];
    const aInj = liveState?.multisport.nba_weighted_injuries[aCode];
    const hValid = isFreshWeightedInjuryV61(hInj, gDate);
    const aValid = isFreshWeightedInjuryV61(aInj, gDate);
    outlook = projectNbaWalkforwardV61(
      {
        ...common,
        home_prior_ortg: hPr["ortg"],
        home_prior_drtg: hPr["drtg"],
        home_prior_pace: hPr["pace"],
        away_prior_ortg: aPr["ortg"],
        away_prior_drtg: aPr["drtg"],
        away_prior_pace: aPr["pace"],
        home_missing_impact_pts: hValid ? hInj.missing_impact_pts : 0.0,
        away_missing_impact_pts: aValid ? aInj.missing_impact_pts : 0.0,
        home_questionable_impact_pts: hValid ? hInj.questionable_impact_pts : 0.0,
        away_questionable_impact_pts: aValid ? aInj.questionable_impact_pts : 0.0,
        spread_line_home: params.spreadLineHome ?? null,
        total_line: params.totalLine ?? null,
      },
      artifact,
    );
  } else {
    const hEpa = liveState?.multisport.nfl_epa_priors[hCode];
    const aEpa = liveState?.multisport.nfl_epa_priors[aCode];
    const hasEpa = Boolean(
      hEpa &&
        aEpa &&
        hEpa.games_sampled > 0 &&
        aEpa.games_sampled > 0 &&
        hEpa.updated_as_of <= gDate &&
        aEpa.updated_as_of <= gDate,
    );
    nflEpaApplied = hasEpa;
    outlook = projectNflWalkforwardV61(
      {
        ...common,
        home_prior_off_pts: hPr["prior_off_pts"],
        home_prior_def_pts: hPr["prior_def_pts"],
        away_prior_off_pts: aPr["prior_off_pts"],
        away_prior_def_pts: aPr["prior_def_pts"],
        home_rest_days: hRest,
        away_rest_days: aRest,
        is_indoor: hSt.is_dome,
        is_turf: hSt.is_dome,
        home_net_epa_per_play: hasEpa ? hEpa!.net_epa_per_play : null,
        away_net_epa_per_play: hasEpa ? aEpa!.net_epa_per_play : null,
        market_spread_home_anchor: null,
        market_total_line_anchor: null,
        spread_line_home: params.spreadLineHome ?? null,
        total_line: params.totalLine ?? null,
      },
      artifact,
    );
  }

  const modelOutlook = outlook;
  const pHomeModel = modelOutlook.p_home;
  let pHomePublished = pHomeModel;
  let marketAnchorSource: MarketAnchorSourceV61 | null = null;
  const ma = params.marketAnchor;

  if (ma) {
    const w = clamp(
      isFiniteNum(ma.weightOverride)
        ? ma.weightOverride
        : MARKET_ANCHOR_WEIGHTS_V61[ma.source],
      0.0,
      0.9,
    );
    const hasMlMarket =
      isFiniteNum(ma.pHomeMarket) && ma.pHomeMarket > 0.01 && ma.pHomeMarket < 0.99;
    const hasSpreadMarket = isFiniteNum(ma.marketSpreadHome);
    const hasTotalMarket = isFiniteNum(ma.marketTotalLine) && ma.marketTotalLine > 0;

    if (hasMlMarket || hasSpreadMarket || hasTotalMarket) {
      marketAnchorSource = ma.source;
    }

    if (hasMlMarket && ma.pHomeMarket) {
      const pooled = anchorProbabilitiesLogLinearV61(
        [pHomeModel, 1.0 - pHomeModel],
        [ma.pHomeMarket, 1.0 - ma.pHomeMarket],
        w,
      );
      pHomePublished = pooled[0] ?? pHomeModel;
    }

    if (modelOutlook.sport === "nba" && (hasMlMarket || hasSpreadMarket || hasTotalMarket)) {
      const sigmaEff = modelOutlook.sigma_margin_effective;
      const marginFromMl = hasMlMarket
        ? invNormalCdfV61(pHomePublished) * sigmaEff
        : modelOutlook.expected_margin;
      const targetMargin =
        !hasMlMarket && hasSpreadMarket && isFiniteNum(ma.marketSpreadHome)
          ? (1.0 - w) * modelOutlook.expected_margin + w * -ma.marketSpreadHome
          : marginFromMl;
      const targetTotal =
        hasTotalMarket && isFiniteNum(ma.marketTotalLine)
          ? (1.0 - w) * modelOutlook.expected_total + w * ma.marketTotalLine
          : modelOutlook.expected_total;
      const hInj = liveState?.multisport.nba_weighted_injuries[hCode];
      const aInj = liveState?.multisport.nba_weighted_injuries[aCode];
      const hValid = isFreshWeightedInjuryV61(hInj, gDate);
      const aValid = isFreshWeightedInjuryV61(aInj, gDate);
      const pubNba = projectNbaWalkforwardV61(
        {
          ...common,
          structural_margin_override:
            targetMargin - modelOutlook.injury_margin_delta - modelOutlook.rest_margin_delta,
          structural_total_override: targetTotal,
          home_missing_impact_pts: hValid ? hInj.missing_impact_pts : 0.0,
          away_missing_impact_pts: aValid ? aInj.missing_impact_pts : 0.0,
          home_questionable_impact_pts: hValid ? hInj.questionable_impact_pts : 0.0,
          away_questionable_impact_pts: aValid ? aInj.questionable_impact_pts : 0.0,
          spread_line_home: params.spreadLineHome ?? ma.marketSpreadHome ?? null,
          total_line: params.totalLine ?? ma.marketTotalLine ?? null,
        },
        artifact,
      );
      outlook = pubNba;
      pHomePublished = pubNba.p_home;
    } else if (modelOutlook.sport === "nfl" && (hasMlMarket || hasSpreadMarket || hasTotalMarket)) {
      const nflCfg = artifact.physics_config.nfl;
      let targetMargin = modelOutlook.expected_margin;
      if (hasMlMarket) {
        let lo = -28.0;
        let hi = 28.0;
        for (let iter = 0; iter < 24; iter += 1) {
          const mid = 0.5 * (lo + hi);
          const pTieMid = clamp(
            nflCfg.walkforward.base_tie_prob * Math.exp(-Math.abs(mid) / 10.0),
            0.0005,
            0.012,
          );
          const solMid = solveNflKeyMarginPmfV60(mid, pTieMid, nflCfg);
          const p2w =
            solMid.p_home_3way / Math.max(solMid.p_home_3way + solMid.p_away_3way, 1e-12);
          if (p2w < pHomePublished) lo = mid;
          else hi = mid;
        }
        targetMargin = 0.5 * (lo + hi);
      } else if (hasSpreadMarket && isFiniteNum(ma.marketSpreadHome)) {
        const wModel = nflCfg.spread_market_posterior_w_model;
        targetMargin = clamp(
          wModel * modelOutlook.expected_margin + (1.0 - wModel) * -ma.marketSpreadHome,
          -28.0,
          28.0,
        );
      }
      const targetTotal =
        hasTotalMarket && isFiniteNum(ma.marketTotalLine)
          ? clamp(
              nflCfg.discrete_totals.market_posterior_w_model * modelOutlook.expected_total +
                (1.0 - nflCfg.discrete_totals.market_posterior_w_model) * ma.marketTotalLine,
              28.0,
              66.0,
            )
          : modelOutlook.expected_total;
      const pubNfl = projectNflWalkforwardV61(
        {
          ...common,
          home_rest_days: hRest,
          away_rest_days: aRest,
          is_indoor: hSt.is_dome,
          is_turf: hSt.is_dome,
          expected_margin_override: targetMargin,
          expected_total_override: targetTotal,
          spread_line_home: params.spreadLineHome ?? ma.marketSpreadHome ?? null,
          total_line: params.totalLine ?? ma.marketTotalLine ?? null,
        },
        artifact,
      );
      outlook = pubNfl;
      pHomePublished = pubNfl.p_home;
    } else if (modelOutlook.sport === "nhl" && (hasMlMarket || hasTotalMarket)) {
      const g = params.nhlGoalies;
      const baseTot60 = modelOutlook.lambda60_home + modelOutlook.lambda60_away;
      const targetTot60 =
        hasTotalMarket && isFiniteNum(ma.marketTotalLine)
          ? clamp((1.0 - w) * baseTot60 + w * Math.max(4.4, ma.marketTotalLine - modelOutlook.p_ot_reg), 3.6, 8.8)
          : baseTot60;
      const shareModel = modelOutlook.lambda60_home / Math.max(baseTot60, 1e-6);
      let loShare = 0.25;
      let hiShare = 0.75;
      if (hasMlMarket) {
        for (let iter = 0; iter < 16; iter += 1) {
          const midShare = 0.5 * (loShare + hiShare);
          const probe = projectNhlWalkforwardV61(
            {
              ...common,
              base_goals_60_home_override: clamp(targetTot60 * midShare, 1.5, 5.0),
              base_goals_60_away_override: clamp(targetTot60 * (1.0 - midShare), 1.5, 5.0),
              home_goalie_sv_pct: artifact.physics_config.nhl.league_sv_pct,
              away_goalie_sv_pct: artifact.physics_config.nhl.league_sv_pct,
              home_goalie_confirmed: Boolean(g?.homeConfirmed ?? false),
              away_goalie_confirmed: Boolean(g?.awayConfirmed ?? false),
              total_line: params.totalLine ?? ma.marketTotalLine ?? undefined,
            },
            artifact,
          );
          if (probe.p_home < pHomePublished) loShare = midShare;
          else hiShare = midShare;
        }
      }
      const chosenShare = hasMlMarket ? 0.5 * (loShare + hiShare) : shareModel;
      const pubNhl = projectNhlWalkforwardV61(
        {
          ...common,
          base_goals_60_home_override: clamp(targetTot60 * chosenShare, 1.5, 5.0),
          base_goals_60_away_override: clamp(targetTot60 * (1.0 - chosenShare), 1.5, 5.0),
          home_goalie_sv_pct: artifact.physics_config.nhl.league_sv_pct,
          away_goalie_sv_pct: artifact.physics_config.nhl.league_sv_pct,
          home_goalie_confirmed: Boolean(g?.homeConfirmed ?? false),
          away_goalie_confirmed: Boolean(g?.awayConfirmed ?? false),
          total_line: params.totalLine ?? ma.marketTotalLine ?? undefined,
        },
        artifact,
      );
      outlook = pubNhl;
      pHomePublished = pubNhl.p_home;
    } else if (
      modelOutlook.sport === "mlb" &&
      Math.abs(pHomePublished - modelOutlook.p_home) > 1e-6
    ) {
      const pAwayPub = 1.0 - pHomePublished;
      const epCfg = artifact.early_payout_config.mlb;
      const epReanchored: EarlyPayoutOutlookV60 = evaluateBrownianEarlyPayoutV60({
        sport: "mlb",
        pHomeWin: pHomePublished,
        pAwayWin: pAwayPub,
        triggerLead: epCfg.trigger_lead,
        sigmaMargin: epCfg.sigma_margin,
        effectiveBarrier: epCfg.effective_barrier,
        intraGameStatus: epCfg.intra_game_validation_status,
      });
      outlook = Object.freeze({
        ...modelOutlook,
        p_home: pHomePublished,
        p_away: pAwayPub,
        fair_odds_home: probabilityToFairOdds(clamp(pHomePublished, 0.001, 0.999)),
        fair_odds_away: probabilityToFairOdds(clamp(pAwayPub, 0.001, 0.999)),
        early_payout: epReanchored,
      });
    }
  }

  return Object.freeze({
    schemaVersion: SPACETIME_V61_SCHEMA_VERSION,
    sport,
    usedLiveState: useLive,
    homeCode: hCode,
    awayCode: aCode,
    pHomeModel,
    pHomePublished,
    marketAnchorSource,
    nflEpaApplied,
    modelOutlook,
    outlook,
  });
}

export function evaluateProspectiveClvGateV61(params: {
  readonly observations: readonly ProspectiveClvObservationV61[];
  readonly minPicks?: number;
  readonly maxMedianClosingLeadMinutes?: number;
  readonly minClusters?: number;
}): ProspectiveClvGateResultV61 {
  const minPicks = params.minPicks ?? 150;
  const maxLead = params.maxMedianClosingLeadMinutes ?? 15;
  const minClusters = params.minClusters ?? 15;
  const reasons: string[] = [];

  const valid = params.observations.filter(
    (o) =>
      o.clusterId.trim().length > 0 &&
      isFiniteNum(o.clvPct) &&
      isFiniteNum(o.closingLeadMinutes) &&
      o.closingLeadMinutes >= 0,
  );

  const nPicks = valid.length;
  const clusters = new Set(valid.map((o) => o.clusterId));
  const nClusters = clusters.size;

  if (nPicks === 0) {
    return Object.freeze({
      passed: false,
      nPicks: 0,
      nClusters: 0,
      medianClosingLeadMinutes: null,
      meanClvPct: null,
      ci95LoPct: null,
      ci95HiPct: null,
      reasons: Object.freeze([`Insuficientes picks prospectivos: 0 < ${minPicks}`]),
    });
  }

  const leads = valid.map((o) => o.closingLeadMinutes).sort((a, b) => a - b);
  const mid = Math.floor(leads.length / 2);
  const medianLead =
    leads.length % 2 === 1
      ? (leads[mid] ?? 999)
      : 0.5 * ((leads[mid - 1] ?? 999) + (leads[mid] ?? 999));

  const boot = clusterBootstrapDiffV60({
    clusterIds: valid.map((o) => o.clusterId),
    lossCand: valid.map((o) => -o.clvPct),
    lossBench: valid.map(() => 0.0),
  });

  const meanClvPct = boot.cand_mean !== null ? -boot.cand_mean : null;
  const ci95LoPct = boot.ci95_hi !== null ? -boot.ci95_hi : null;
  const ci95HiPct = boot.ci95_lo !== null ? -boot.ci95_lo : null;

  if (nPicks < minPicks) {
    reasons.push(`Muestra insuficiente: ${nPicks} < ${minPicks}`);
  }
  if (nClusters < minClusters) {
    reasons.push(`Clústeres insuficientes: ${nClusters} < ${minClusters}`);
  }
  if (medianLead > maxLead) {
    reasons.push(`Cierre tardío: mediana ${medianLead.toFixed(1)} min > ${maxLead} min`);
  }
  if (ci95LoPct === null || ci95LoPct <= 0.0) {
    reasons.push(
      `IC 95 % de CLV no estrictamente positivo (${ci95LoPct !== null ? ci95LoPct.toFixed(2) : "n/a"} %)`,
    );
  }

  return Object.freeze({
    passed: reasons.length === 0,
    nPicks,
    nClusters,
    medianClosingLeadMinutes: medianLead,
    meanClvPct,
    ci95LoPct,
    ci95HiPct,
    reasons: Object.freeze(reasons),
  });
}

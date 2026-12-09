import {
  isKnockoutCupCompetition,
  isPermittedMarketQuoteBook,
  isSafePublicLabel,
  parseStrictFiniteNumber,
  type PlatformSport,
  type SquadPlayerStats,
} from "@pitchlab/contracts";
import type { NbaPropStatCode } from "@pitchlab/ui/parlays";
import {
  CANONICAL_GK_SAVES_LINES_V6,
  CANONICAL_SHOT_LINES_V6,
  evaluateGoalkeeperSavesLinkedSgpV6,
  isDoubtfulAvailabilityV6,
  isHardBlockedAvailabilityV6,
  projectCoupledPlayerShotsMultiLineV6,
  projectGoalkeeperSavesMultiLineV6,
  type CoupledShotMetricV6,
  type GoalkeeperLinkedMatchOutcomeV6,
  type GoalkeeperSgpBookQuoteAuditV6,
} from "@pitchlab/spacetime/v6";
import {
  checkStrictPlayerMinutesAndAvailabilityGuardV6,
  getPropsV6ModelArtifact,
} from "./player-live-stats";
import {
  LEAGUE_TO_V5_DIV,
  projectSoccerPlayerPropV5,
  resolveRefereePriorV5,
  type KnockoutLegTypeV5,
  type LineupStatusV36,
  type SoccerPositionCluster,
  type SoccerPropFamilyV4,
} from "./spacetime-v5";

export const FOOTBALL_MIN_MINUTES = 45;
export const NBA_MIN_MINUTES_PER_GAME = 18;
export const PROPS_V6_SHARP_EV_CAP_PCT = 18;
export const PROPS_V6_SOFT_EV_CAP_PCT = 22;
const SHARP_BOOK_TOKENS = ["pinnacle", "betcris", "betonline"] as const;

export const METRIC_PRIORITY: Record<PlatformSport, readonly string[]> = {
  football: ["Tiros a puerta", "Tiros", "Goles", "Asistencias", "Faltas", "Amarillas"],
  basketball: ["PTS", "REB", "AST", "3PM", "Puntos", "Rebotes", "Asistencias", "Triples"],
  "american-football": ["YDS", "CMP", "ATT", "TD", "CAR", "REC", "TGTS", "Yds", "Rec", "Car", "Cmp"],
  "ice-hockey": ["SOG", "G", "A", "PTS", "Tiros", "Puntos", "Goles"],
  baseball: ["SO", "IP", "H", "HR", "TB", "RBI", "BB", "ER", "K", "Hits", "Ponches"],
};

export const NON_PROP_STAT_LABELS = new Set([
  "MIN",
  "MINS",
  "MINUTOS",
  "%TC",
  "%3P",
  "%TL",
  "%CMP",
  "FG%",
  "3P%",
  "FT%",
  "AVG",
  "OBP",
  "SLG",
  "OPS",
  "ERA",
  "WHIP",
]);

export const NBA_STAT_LABEL_MAP: Readonly<Record<NbaPropStatCode, string>> = {
  PTS: "Puntos (PTS)",
  REB: "Rebotes (REB)",
  AST: "Asistencias (AST)",
  "3PM": "Triples (3PM)",
};

export function normKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function clampRange(val: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, val));
}

export function teamSlugFromId(teamId: string): string {
  const clean = teamId.trim().toLowerCase();
  return clean.includes(".") ? clean.split(".").slice(1).join(".") : clean;
}

export function parseNumericStat(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed === "--") return null;
  if (trimmed.includes(":")) {
    const parts = trimmed.split(":");
    const mins = parseStrictFiniteNumber(parts[0]);
    const secs = parseStrictFiniteNumber(parts[1] ?? "0");
    if (mins !== null && mins >= 0) {
      return mins + (secs !== null && secs >= 0 ? secs / 60 : 0);
    }
    return null;
  }
  if (trimmed.includes("/")) {
    const first = parseStrictFiniteNumber(trimmed.split("/")[0]);
    return first !== null && first >= 0 ? first : null;
  }
  const n = parseStrictFiniteNumber(trimmed.replace(/%$/, ""));
  return n !== null && n >= 0 ? n : null;
}

export function clampProb(p: number): number {
  return Math.round(Math.min(0.92, Math.max(0.08, p)) * 1000) / 1000;
}

export function evaluateContinuousOverProb(mean: number, sd: number, line: number): {
  readonly pOver: number;
  readonly pUnder: number;
  readonly fairOverDecimal: number;
  readonly fairUnderDecimal: number;
} {
  const z = (line - mean) / Math.max(0.45, sd);
  const cdf = 1 / (1 + Math.exp(-1.702 * z));
  const pOver = clampProb(1 - cdf);
  const pUnder = clampProb(1 - pOver);
  return {
    pOver,
    pUnder,
    fairOverDecimal: Math.max(1.05, Math.round((1 / pOver) * 100) / 100),
    fairUnderDecimal: Math.max(1.05, Math.round((1 / pUnder) * 100) / 100),
  };
}

export function isSharpPropQuoteBookV6(bookLabel?: string | null): boolean {
  if (!bookLabel) return false;
  const norm = normKey(bookLabel);
  if (!norm) return false;
  return SHARP_BOOK_TOKENS.some((token) => norm.includes(token));
}

export interface GuardedPropMarketQuoteResultV6 {
  readonly marketDecimal: number | null;
  readonly marketBookLabel: string | null;
  readonly evPct: number | null;
  readonly hasVerifiedMarketQuote: boolean;
}

export function evaluateGuardedPropMarketQuoteV6(params: {
  readonly pOver: number;
  readonly marketOverDecimal?: number | null;
  readonly marketBookLabel?: string | null;
  readonly allowFull: boolean;
}): GuardedPropMarketQuoteResultV6 {
  if (!params.allowFull) {
    return {
      marketDecimal: null,
      marketBookLabel: null,
      evPct: null,
      hasVerifiedMarketQuote: false,
    };
  }
  const rawBook = params.marketBookLabel?.trim() ?? "";
  const bookPermitted =
    rawBook.length > 0 && isSafePublicLabel(rawBook) && isPermittedMarketQuoteBook(rawBook);
  const dec = params.marketOverDecimal;
  const hasValidDec = typeof dec === "number" && Number.isFinite(dec) && dec > 1.01;
  if (!bookPermitted || !hasValidDec) {
    return {
      marketDecimal: null,
      marketBookLabel: null,
      evPct: null,
      hasVerifiedMarketQuote: false,
    };
  }
  const cap = isSharpPropQuoteBookV6(rawBook)
    ? PROPS_V6_SHARP_EV_CAP_PCT
    : PROPS_V6_SOFT_EV_CAP_PCT;
  const rawEvPct = round2((params.pOver * dec - 1) * 100);
  const safeEvPct = Number.isFinite(rawEvPct) && rawEvPct <= cap ? rawEvPct : null;
  return {
    marketDecimal: round2(dec),
    marketBookLabel: rawBook,
    evPct: safeEvPct,
    hasVerifiedMarketQuote: true,
  };
}

export function isGoalkeeperSavesLabel(statLabel: string, propId?: string): boolean {
  const combined = normKey(`${statLabel} ${propId ?? ""}`);
  return (
    combined.includes("atajada") ||
    combined.includes("player saves") ||
    /\bsaves?\b/.test(combined)
  );
}

export function resolveFootballTeamExpectedVolumeV6(params: {
  readonly teamProjectedGoals?: number | null;
  readonly teamExpectedShots?: number | null;
  readonly teamExpectedSoT?: number | null;
  readonly oppProjectedGoals?: number | null;
  readonly oppExpectedSoT?: number | null;
}): {
  readonly teamExpectedShots: number;
  readonly teamExpectedSoT: number;
  readonly oppExpectedSoT: number;
} {
  const cfg = getPropsV6ModelArtifact().coupled_shots_v6;
  const shotsAnchor = cfg.league_team_shots_anchor;
  const sotAnchor = cfg.league_team_sot_anchor;

  const teamGoals =
    typeof params.teamProjectedGoals === "number" &&
    Number.isFinite(params.teamProjectedGoals) &&
    params.teamProjectedGoals > 0
      ? params.teamProjectedGoals
      : 1.35;
  const teamGoalRatio = clampRange(teamGoals / 1.35, 0.55, 1.85);

  const teamExpectedShots =
    typeof params.teamExpectedShots === "number" &&
    Number.isFinite(params.teamExpectedShots) &&
    params.teamExpectedShots > 0
      ? clampRange(params.teamExpectedShots, 4.0, 26.0)
      : clampRange(shotsAnchor * Math.pow(teamGoalRatio, 0.68), 5.0, 24.0);

  const teamExpectedSoT =
    typeof params.teamExpectedSoT === "number" &&
    Number.isFinite(params.teamExpectedSoT) &&
    params.teamExpectedSoT > 0
      ? clampRange(params.teamExpectedSoT, 1.0, 12.5)
      : clampRange(sotAnchor * Math.pow(teamGoalRatio, 0.78), 1.5, 11.0);

  const oppGoals =
    typeof params.oppProjectedGoals === "number" &&
    Number.isFinite(params.oppProjectedGoals) &&
    params.oppProjectedGoals > 0
      ? params.oppProjectedGoals
      : 1.35;
  const oppGoalRatio = clampRange(oppGoals / 1.35, 0.55, 1.85);

  const oppExpectedSoT =
    typeof params.oppExpectedSoT === "number" &&
    Number.isFinite(params.oppExpectedSoT) &&
    params.oppExpectedSoT > 0
      ? clampRange(params.oppExpectedSoT, 1.0, 12.0)
      : clampRange(sotAnchor * Math.pow(oppGoalRatio, 0.78), 1.5, 11.0);

  return {
    teamExpectedShots,
    teamExpectedSoT,
    oppExpectedSoT,
  };
}

export function resolveSoccerPropFamilyV5(
  statLabel: string,
  propId?: string,
): SoccerPropFamilyV4 | null {
  const combined = normKey(`${statLabel} ${propId ?? ""}`);
  if (isGoalkeeperSavesLabel(statLabel, propId)) {
    return null;
  }
  if (
    combined.includes("anota o asiste") ||
    combined.includes("gol o asistencia") ||
    combined.includes("goal or assist") ||
    combined.includes("goals assists") ||
    combined.includes("g a")
  ) {
    return "goals_assists";
  }
  if (
    combined.includes("a puerta") ||
    combined.includes("al arco") ||
    combined.includes("shots on target") ||
    combined.includes("player sot") ||
    /\bsot\b/.test(combined)
  ) {
    return "shots_on_target";
  }
  if (
    combined.includes("tiros") ||
    combined.includes("remates") ||
    combined.includes("player shots") ||
    /\bshots?\b/.test(combined)
  ) {
    return "shots";
  }
  if (combined.includes("asistenc") || combined.includes("assist")) {
    return "assists";
  }
  if (
    combined.includes("amarill") ||
    combined.includes("tarjeta") ||
    combined.includes("yellow") ||
    combined.includes("booking")
  ) {
    return "yellow_cards";
  }
  if (
    combined.includes("anotador") ||
    combined.includes("goles") ||
    /\bgol\b/.test(combined) ||
    combined.includes("player goal") ||
    /\bgoals?\b/.test(combined)
  ) {
    return "goals";
  }
  return null;
}

export function resolveSoccerPositionClusterV5(
  positionGroup?: string | null,
  positionLabel?: string | null,
): SoccerPositionCluster {
  const group = normKey(positionGroup ?? "");
  const label = normKey(positionLabel ?? "");
  const text = `${group} ${label}`.trim();

  if (group === "gk" || /\b(?:gk|portero|arquero|goalkeeper)\b/.test(text)) {
    return "GK";
  }
  if (
    group === "def" ||
    /\b(?:def|defensa|defender|back|central|lateral|carrilero|cb|lb|rb|lwb|rwb|fb)\b/.test(text)
  ) {
    if (/\b(?:lateral|carrilero|fullback|wingback|lb|rb|lwb|rwb|fb)\b/.test(text)) {
      return "DF_FB";
    }
    return "DF_CB";
  }
  if (
    group === "fwd" ||
    /\b(?:fwd|delantero|atacante|forward|striker|extremo|winger|cf|st|lw|rw)\b/.test(text)
  ) {
    if (/\b(?:extremo|winger|wing|lw|rw|volante ofensivo)\b/.test(text)) {
      return "FW_W";
    }
    return "FW_CF";
  }
  if (/\b(?:pivote|contencion|defensivo|cdm|dm)\b/.test(text)) {
    return "MF_DM";
  }
  if (/\b(?:ofensivo|mediapunta|enganche|cam|am)\b/.test(text)) {
    return "MF_AM";
  }
  return "MF_CM";
}

export function resolveSoccerKnockoutLegTypeV5(params: {
  readonly league: string;
  readonly round?: string | null;
  readonly stageName?: string | null;
  readonly previousLegGameId?: string | null;
}): KnockoutLegTypeV5 {
  const stageText = normKey([params.stageName ?? "", params.round ?? ""].filter(Boolean).join(" "));
  const hasLegMarker =
    stageText.includes("ida") ||
    stageText.includes("vuelta") ||
    stageText.includes("first leg") ||
    stageText.includes("second leg") ||
    stageText.includes("leg 1") ||
    stageText.includes("leg 2");

  if (
    params.league === "uefa-super-cup" ||
    (stageText.includes("final") &&
      !stageText.includes("semifinal") &&
      !stageText.includes("semi final") &&
      !stageText.includes("cuartos") &&
      !stageText.includes("octavos") &&
      !stageText.includes("quarter") &&
      !hasLegMarker)
  ) {
    return "single_final";
  }

  if (
    Boolean(params.previousLegGameId) ||
    stageText.includes("vuelta") ||
    stageText.includes("second leg") ||
    stageText.includes("2nd leg") ||
    stageText.includes("leg 2")
  ) {
    return "second_leg";
  }

  if (
    stageText.includes("ida") ||
    stageText.includes("first leg") ||
    stageText.includes("1st leg") ||
    stageText.includes("leg 1")
  ) {
    return "first_leg";
  }

  if (
    isKnockoutCupCompetition(params.league) ||
    /\b(?:liguilla|cuartos|semifinal|semi final|octavos|quarter|round of 16|eliminatoria|playoff|knockout|repechaje)\b/.test(
      stageText,
    )
  ) {
    return "first_leg";
  }

  return "none";
}

function seasonCountForSoccerFamily(
  stats: SquadPlayerStats,
  family: SoccerPropFamilyV4,
): number {
  if (family === "goals") return stats.goals;
  if (family === "assists") return stats.assists;
  if (family === "goals_assists") return stats.goals + stats.assists;
  if (family === "yellow_cards") return stats.yellowCards;
  if (family === "shots") return stats.shots;
  return stats.shotsOnTarget;
}

export interface FootballPropEvaluationInputV5 {
  readonly statLabel: string;
  readonly propId?: string;
  readonly line: number;
  readonly projectionMean: number;
  readonly projectionSd: number;
  readonly league: string;
  readonly positionGroup?: string | null;
  readonly positionLabel?: string | null;
  readonly avgMinutes?: number | null;
  readonly sampleGames?: number | null;
  readonly playerStats?: SquadPlayerStats | null;
  readonly lineupStatus?: "confirmed" | "probable" | null;
  readonly availabilityStatus?: "available" | "doubtful";
  readonly refereeName?: string | null;
  readonly refereeAvgYellow?: number | null;
  readonly round?: string | null;
  readonly stageName?: string | null;
  readonly previousLegGameId?: string | null;
  readonly teamProjectedGoals?: number | null;
}

export interface FootballPropEvaluationResultV5 {
  readonly source: "spacetime_hierarchical_v5" | "continuous_fallback";
  readonly propFamily: SoccerPropFamilyV4 | null;
  readonly posCluster: SoccerPositionCluster;
  readonly lineupStatus: LineupStatusV36;
  readonly knockoutLegType: KnockoutLegTypeV5;
  readonly expectedMinutes: number;
  readonly pOver: number;
  readonly pUnder: number;
  readonly pOverSubCover: number | null;
  readonly subCoverLift: number;
  readonly fairOverDecimal: number;
  readonly fairUnderDecimal: number;
}

export function evaluateFootballPropV5(
  input: FootballPropEvaluationInputV5,
): FootballPropEvaluationResultV5 {
  const rawAvgMinutes = input.avgMinutes;
  if (
    typeof rawAvgMinutes !== "number" ||
    !Number.isFinite(rawAvgMinutes) ||
    rawAvgMinutes < FOOTBALL_MIN_MINUTES
  ) {
    throw new RangeError(
      `evaluateFootballPropV5 requires explicit avgMinutes >= ${FOOTBALL_MIN_MINUTES}`,
    );
  }
  const minsPerGame = Math.min(92, rawAvgMinutes);
  const propFamily = resolveSoccerPropFamilyV5(input.statLabel, input.propId);
  const posCluster = resolveSoccerPositionClusterV5(input.positionGroup, input.positionLabel);
  const knockoutLegType = resolveSoccerKnockoutLegTypeV5({
    league: input.league,
    round: input.round,
    stageName: input.stageName,
    previousLegGameId: input.previousLegGameId,
  });

  const resolvedLineupStatus: LineupStatusV36 =
    input.availabilityStatus === "doubtful"
      ? "doubt"
      : input.lineupStatus === "confirmed"
        ? "confirmed_starter"
        : input.lineupStatus === "probable"
          ? "projected_starter"
          : minsPerGame < 55
            ? "bench"
            : "projected_starter";

  if (propFamily === null) {
    const fallback = evaluateContinuousOverProb(
      input.projectionMean,
      input.projectionSd,
      input.line,
    );
    return {
      source: "continuous_fallback",
      propFamily: null,
      posCluster,
      lineupStatus: resolvedLineupStatus,
      knockoutLegType,
      expectedMinutes: minsPerGame,
      pOver: fallback.pOver,
      pUnder: fallback.pUnder,
      pOverSubCover: null,
      subCoverLift: 0,
      fairOverDecimal: fallback.fairOverDecimal,
      fairUnderDecimal: fallback.fairUnderDecimal,
    };
  }

  let weightedSumY: number;
  let weightedExposure90: number;

  if (input.playerStats && input.playerStats.appearances > 0) {
    weightedExposure90 = Math.max(0.5, (input.playerStats.appearances * minsPerGame) / 90);
    weightedSumY = seasonCountForSoccerFamily(input.playerStats, propFamily);
  } else {
    const games = Math.max(1, input.sampleGames ?? 6);
    weightedExposure90 = Math.max(0.5, (games * minsPerGame) / 90);
    const ratePer90 = Math.max(0, input.projectionMean) * (90 / minsPerGame);
    weightedSumY = ratePer90 * weightedExposure90;
  }

  const teamGoalFactor =
    typeof input.teamProjectedGoals === "number" &&
    Number.isFinite(input.teamProjectedGoals) &&
    input.teamProjectedGoals > 0
      ? input.teamProjectedGoals / 1.35
      : 1.0;

  let refereeFactor = 1.0;
  if (propFamily === "yellow_cards") {
    const div = LEAGUE_TO_V5_DIV[input.league] ?? null;
    const refPrior = resolveRefereePriorV5(input.refereeName, div);
    if (refPrior) {
      refereeFactor = refPrior.cardsMultiplier;
    } else if (
      typeof input.refereeAvgYellow === "number" &&
      Number.isFinite(input.refereeAvgYellow) &&
      input.refereeAvgYellow > 0
    ) {
      refereeFactor = input.refereeAvgYellow / 4.1;
    }
  }

  const projected = projectSoccerPlayerPropV5({
    propFamily,
    posCluster,
    weightedSumY,
    weightedExposure90,
    expectedMinutesStarter:
      input.avgMinutes !== null && input.avgMinutes !== undefined ? minsPerGame : null,
    lineupStatus: resolvedLineupStatus,
    teamGoalFactor,
    oppDefFactor: 1.0,
    refereeFactor,
    line: input.line,
    knockoutLegType,
  });

  return {
    source: "spacetime_hierarchical_v5",
    propFamily,
    posCluster,
    lineupStatus: projected.lineupStatus,
    knockoutLegType,
    expectedMinutes: projected.expectedMinutes,
    pOver: projected.pOverCalibrated,
    pUnder: projected.pUnderCalibrated,
    pOverSubCover: projected.pOverSubCover,
    subCoverLift: projected.subCoverLift,
    fairOverDecimal: projected.fairOverDecimal,
    fairUnderDecimal: projected.fairUnderDecimal,
  };
}

export interface CoupledFootballShotsEvalInputV6 {
  readonly metric: CoupledShotMetricV6;
  readonly playerName: string;
  readonly positionGroup?: string | null;
  readonly positionLabel?: string | null;
  readonly seasonCount: number;
  readonly seasonShotsTotal?: number | null;
  readonly appearances: number;
  readonly subIns: number;
  readonly avgMinutes: number | null | undefined;
  readonly explicitTotalMinutes?: number | null;
  readonly teamExpectedShots?: number | null;
  readonly teamExpectedSoT?: number | null;
  readonly teamProjectedGoals?: number | null;
  readonly oppDefenseFactor?: number;
  readonly lineupStatus?: "confirmed" | "probable" | "bench" | null;
  readonly availability?: string | null;
  readonly injuryStatus?: string | null;
  readonly contextWeight?: number;
  readonly allowFull: boolean;
  readonly marketQuotesByLine?: Readonly<
    Record<number, { readonly overDecimal?: number | null; readonly bookLabel?: string | null }>
  >;
}

export interface GuardedCoupledShotLineV6 {
  readonly line: number;
  readonly marketKey: "player_shots" | "player_sot";
  readonly marketLabel: string;
  readonly unitEs: "tiros" | "tiros a puerta";
  readonly selectionLabel: string;
  readonly isRedacted: boolean;
  readonly pOver: number | null;
  readonly pUnder: number | null;
  readonly pOverSubCover: number | null;
  readonly subCoverLift: number | null;
  readonly fairOverDecimal: number | null;
  readonly fairUnderDecimal: number | null;
  readonly marketOverDecimal: number | null;
  readonly marketBookLabel: string | null;
  readonly evPct: number | null;
  readonly hasVerifiedMarketQuote: boolean;
}

export interface CoupledFootballShotsEvalResultV6 {
  readonly source: "spacetime_coupled_shots_v6";
  readonly metric: CoupledShotMetricV6;
  readonly eligible: boolean;
  readonly blockedByInjury: boolean;
  readonly blockedByMinutesGuard: boolean;
  readonly isRedacted: boolean;
  readonly posCluster: SoccerPositionCluster;
  readonly lineupStatus: LineupStatusV36;
  readonly expectedMinutes: number;
  readonly muProjected: number | null;
  readonly matchCouplingMultiplier: number | null;
  readonly lines: readonly GuardedCoupledShotLineV6[];
}

export function evaluateCoupledFootballShotsV6(
  input: CoupledFootballShotsEvalInputV6,
): CoupledFootballShotsEvalResultV6 {
  const posCluster = resolveSoccerPositionClusterV5(input.positionGroup, input.positionLabel);
  if (!isSafePublicLabel(input.playerName)) {
    return {
      source: "spacetime_coupled_shots_v6",
      metric: input.metric,
      eligible: false,
      blockedByInjury: false,
      blockedByMinutesGuard: false,
      isRedacted: !input.allowFull,
      posCluster,
      lineupStatus: "projected_starter",
      expectedMinutes: 0,
      muProjected: null,
      matchCouplingMultiplier: null,
      lines: [],
    };
  }

  const strictGuard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
    sport: "football",
    avgMinutes: input.avgMinutes,
    availability: input.availability,
    injuryStatus: input.injuryStatus,
  });
  if (!strictGuard.eligible || typeof input.avgMinutes !== "number") {
    return {
      source: "spacetime_coupled_shots_v6",
      metric: input.metric,
      eligible: false,
      blockedByInjury: strictGuard.blockedByInjury,
      blockedByMinutesGuard: strictGuard.blockedByMinutesGuard,
      isRedacted: !input.allowFull,
      posCluster,
      lineupStatus: "projected_starter",
      expectedMinutes: 0,
      muProjected: null,
      matchCouplingMultiplier: null,
      lines: [],
    };
  }

  const minsPerGame = Math.min(92, input.avgMinutes);
  const resolvedLineupStatus: LineupStatusV36 = isDoubtfulAvailabilityV6(
    input.availability,
    input.injuryStatus,
  )
    ? "doubt"
    : input.lineupStatus === "confirmed"
      ? "confirmed_starter"
      : input.lineupStatus === "probable"
        ? "projected_starter"
        : input.lineupStatus === "bench"
          ? "bench"
          : minsPerGame < 55
            ? "bench"
            : "projected_starter";

  const volume = resolveFootballTeamExpectedVolumeV6({
    teamProjectedGoals: input.teamProjectedGoals,
    teamExpectedShots: input.teamExpectedShots,
    teamExpectedSoT: input.teamExpectedSoT,
  });

  const projected = projectCoupledPlayerShotsMultiLineV6({
    metric: input.metric,
    positionGroup: posCluster,
    seasonCount: Math.max(0, input.seasonCount),
    seasonShotsTotal: input.seasonShotsTotal ?? null,
    appearances: Math.max(1, Math.trunc(input.appearances)),
    subIns: Math.max(0, Math.trunc(input.subIns)),
    teamExpectedShots: volume.teamExpectedShots,
    teamExpectedSoT: volume.teamExpectedSoT,
    oppDefenseFactor: input.oppDefenseFactor ?? 1.0,
    explicitMinutes: input.explicitTotalMinutes ?? null,
    expectedMinutesStarter: minsPerGame,
    lineupStatus: resolvedLineupStatus,
    availability: input.availability,
    injuryStatus: input.injuryStatus,
    contextWeight: input.contextWeight ?? 1.0,
    artifact: getPropsV6ModelArtifact(),
  });

  if (!projected.eligible || projected.lines.length === 0) {
    return {
      source: "spacetime_coupled_shots_v6",
      metric: input.metric,
      eligible: false,
      blockedByInjury: projected.blockedByInjury,
      blockedByMinutesGuard: projected.blockedByMinutesGuard,
      isRedacted: !input.allowFull,
      posCluster,
      lineupStatus: projected.lineupStatus,
      expectedMinutes: projected.expectedMinutes,
      muProjected: null,
      matchCouplingMultiplier: null,
      lines: [],
    };
  }

  const isShots = input.metric === "shots";
  const marketKey: "player_shots" | "player_sot" = isShots ? "player_shots" : "player_sot";
  const marketLabel = isShots ? "Tiros totales" : "Tiros a puerta";
  const unitEs: "tiros" | "tiros a puerta" = isShots ? "tiros" : "tiros a puerta";

  const lines: GuardedCoupledShotLineV6[] = projected.lines.map((ln) => {
    const selectionLabel = `Más de ${ln.line.toFixed(1)} ${unitEs}`;
    if (!input.allowFull) {
      return {
        line: ln.line,
        marketKey,
        marketLabel,
        unitEs,
        selectionLabel,
        isRedacted: true,
        pOver: null,
        pUnder: null,
        pOverSubCover: null,
        subCoverLift: null,
        fairOverDecimal: null,
        fairUnderDecimal: null,
        marketOverDecimal: null,
        marketBookLabel: null,
        evPct: null,
        hasVerifiedMarketQuote: false,
      };
    }
    const rawQuote = input.marketQuotesByLine?.[ln.line];
    const quote = evaluateGuardedPropMarketQuoteV6({
      pOver: ln.pOverCalibrated,
      marketOverDecimal: rawQuote?.overDecimal ?? null,
      marketBookLabel: rawQuote?.bookLabel ?? null,
      allowFull: true,
    });
    return {
      line: ln.line,
      marketKey,
      marketLabel,
      unitEs,
      selectionLabel,
      isRedacted: false,
      pOver: ln.pOverCalibrated,
      pUnder: ln.pUnderCalibrated,
      pOverSubCover: ln.pOverSubCover,
      subCoverLift: ln.subCoverLift,
      fairOverDecimal: ln.fairOverDecimal,
      fairUnderDecimal: ln.fairUnderDecimal,
      marketOverDecimal: quote.marketDecimal,
      marketBookLabel: quote.marketBookLabel,
      evPct: quote.evPct,
      hasVerifiedMarketQuote: quote.hasVerifiedMarketQuote,
    };
  });

  return {
    source: "spacetime_coupled_shots_v6",
    metric: input.metric,
    eligible: true,
    blockedByInjury: false,
    blockedByMinutesGuard: false,
    isRedacted: !input.allowFull,
    posCluster,
    lineupStatus: projected.lineupStatus,
    expectedMinutes: projected.expectedMinutes,
    muProjected: input.allowFull ? projected.muProjected : null,
    matchCouplingMultiplier: input.allowFull ? projected.matchCouplingMultiplier : null,
    lines,
  };
}

export interface GoalkeeperSavesEvalInputV6 {
  readonly playerName: string;
  readonly saves: number;
  readonly shotsFaced: number;
  readonly goalsConceded: number;
  readonly appearances: number;
  readonly subIns: number;
  readonly avgMinutes: number | null | undefined;
  readonly oppExpectedSoT?: number | null;
  readonly oppProjectedGoals?: number | null;
  readonly availability?: string | null;
  readonly injuryStatus?: string | null;
  readonly allowFull: boolean;
  readonly marketQuotesByLine?: Readonly<
    Record<number, { readonly overDecimal?: number | null; readonly bookLabel?: string | null }>
  >;
}

export interface GuardedGoalkeeperSavesLineV6 {
  readonly line: number;
  readonly marketKey: "player_saves";
  readonly marketLabel: "Atajadas";
  readonly unitEs: "atajadas";
  readonly selectionLabel: string;
  readonly isRedacted: boolean;
  readonly pOver: number | null;
  readonly pUnder: number | null;
  readonly fairOverDecimal: number | null;
  readonly fairUnderDecimal: number | null;
  readonly marketOverDecimal: number | null;
  readonly marketBookLabel: string | null;
  readonly evPct: number | null;
  readonly hasVerifiedMarketQuote: boolean;
}

export interface GoalkeeperSavesEvalResultV6 {
  readonly source: "spacetime_goalkeeper_saves_v6";
  readonly eligible: boolean;
  readonly blockedByInjury: boolean;
  readonly blockedByMinutesGuard: boolean;
  readonly isRedacted: boolean;
  readonly expectedMinutes: number;
  readonly expectedSaves: number | null;
  readonly ebSaveRate: number | null;
  readonly oppExpectedSoT: number | null;
  readonly lines: readonly GuardedGoalkeeperSavesLineV6[];
}

export function evaluateGoalkeeperSavesV6(
  input: GoalkeeperSavesEvalInputV6,
): GoalkeeperSavesEvalResultV6 {
  if (!isSafePublicLabel(input.playerName)) {
    return {
      source: "spacetime_goalkeeper_saves_v6",
      eligible: false,
      blockedByInjury: false,
      blockedByMinutesGuard: false,
      isRedacted: !input.allowFull,
      expectedMinutes: 0,
      expectedSaves: null,
      ebSaveRate: null,
      oppExpectedSoT: null,
      lines: [],
    };
  }

  const strictGuard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
    sport: "football",
    avgMinutes: input.avgMinutes,
    availability: input.availability,
    injuryStatus: input.injuryStatus,
  });
  if (!strictGuard.eligible || typeof input.avgMinutes !== "number") {
    return {
      source: "spacetime_goalkeeper_saves_v6",
      eligible: false,
      blockedByInjury: strictGuard.blockedByInjury,
      blockedByMinutesGuard: strictGuard.blockedByMinutesGuard,
      isRedacted: !input.allowFull,
      expectedMinutes: 0,
      expectedSaves: null,
      ebSaveRate: null,
      oppExpectedSoT: null,
      lines: [],
    };
  }

  const volume = resolveFootballTeamExpectedVolumeV6({
    oppProjectedGoals: input.oppProjectedGoals,
    oppExpectedSoT: input.oppExpectedSoT,
  });

  const projected = projectGoalkeeperSavesMultiLineV6({
    saves: Math.max(0, Math.trunc(input.saves)),
    shotsFaced: Math.max(0, Math.trunc(input.shotsFaced)),
    goalsConceded: Math.max(0, Math.trunc(input.goalsConceded)),
    appearances: Math.max(1, Math.trunc(input.appearances)),
    subIns: Math.max(0, Math.trunc(input.subIns)),
    oppExpectedSoT: volume.oppExpectedSoT,
    expectedMinutes: Math.min(95, input.avgMinutes),
    availability: input.availability,
    injuryStatus: input.injuryStatus,
    artifact: getPropsV6ModelArtifact(),
  });

  if (!projected.eligible || projected.lines.length === 0) {
    return {
      source: "spacetime_goalkeeper_saves_v6",
      eligible: false,
      blockedByInjury: projected.blockedByInjury,
      blockedByMinutesGuard: projected.blockedByMinutesGuard,
      isRedacted: !input.allowFull,
      expectedMinutes: projected.expectedMinutes,
      expectedSaves: null,
      ebSaveRate: null,
      oppExpectedSoT: null,
      lines: [],
    };
  }

  const lines: GuardedGoalkeeperSavesLineV6[] = projected.lines.map((ln) => {
    const selectionLabel = `Más de ${ln.line.toFixed(1)} atajadas`;
    if (!input.allowFull) {
      return {
        line: ln.line,
        marketKey: "player_saves",
        marketLabel: "Atajadas",
        unitEs: "atajadas",
        selectionLabel,
        isRedacted: true,
        pOver: null,
        pUnder: null,
        fairOverDecimal: null,
        fairUnderDecimal: null,
        marketOverDecimal: null,
        marketBookLabel: null,
        evPct: null,
        hasVerifiedMarketQuote: false,
      };
    }
    const rawQuote = input.marketQuotesByLine?.[ln.line];
    const quote = evaluateGuardedPropMarketQuoteV6({
      pOver: ln.pOverCalibrated,
      marketOverDecimal: rawQuote?.overDecimal ?? null,
      marketBookLabel: rawQuote?.bookLabel ?? null,
      allowFull: true,
    });
    return {
      line: ln.line,
      marketKey: "player_saves",
      marketLabel: "Atajadas",
      unitEs: "atajadas",
      selectionLabel,
      isRedacted: false,
      pOver: ln.pOverCalibrated,
      pUnder: ln.pUnderCalibrated,
      fairOverDecimal: ln.fairOverDecimal,
      fairUnderDecimal: ln.fairUnderDecimal,
      marketOverDecimal: quote.marketDecimal,
      marketBookLabel: quote.marketBookLabel,
      evPct: quote.evPct,
      hasVerifiedMarketQuote: quote.hasVerifiedMarketQuote,
    };
  });

  return {
    source: "spacetime_goalkeeper_saves_v6",
    eligible: true,
    blockedByInjury: false,
    blockedByMinutesGuard: false,
    isRedacted: !input.allowFull,
    expectedMinutes: projected.expectedMinutes,
    expectedSaves: input.allowFull ? projected.expectedSaves : null,
    ebSaveRate: input.allowFull ? projected.ebSaveRate : null,
    oppExpectedSoT: input.allowFull ? projected.oppExpectedSoT : null,
    lines,
  };
}

const GK_SGP_OUTCOME_LABEL_ES: Readonly<Record<GoalkeeperLinkedMatchOutcomeV6, string>> = {
  clean_sheet: "Portería a cero",
  under_2_5: "Menos de 2.5 goles",
  team_win: "Victoria de su equipo",
  over_2_5: "Más de 2.5 goles",
  team_win_or_draw: "Gana o empata",
};

export interface GoalkeeperSavesSgpEvalInputV6 {
  readonly playerName: string;
  readonly savesLine: number;
  readonly matchOutcome: GoalkeeperLinkedMatchOutcomeV6;
  readonly saves: number;
  readonly shotsFaced: number;
  readonly goalsConceded: number;
  readonly appearances: number;
  readonly subIns: number;
  readonly avgMinutes: number | null | undefined;
  readonly oppExpectedSoT?: number | null;
  readonly teamExpectedGoals: number;
  readonly opponentExpectedGoals: number;
  readonly availability?: string | null;
  readonly injuryStatus?: string | null;
  readonly offeredCombinedDecimalOdds?: number | null;
  readonly offeredBookLabel?: string | null;
  readonly allowFull: boolean;
}

export interface GoalkeeperSavesSgpEvalResultV6 {
  readonly source: "spacetime_goalkeeper_sgp_v6";
  readonly eligible: boolean;
  readonly blockedByInjury: boolean;
  readonly blockedByMinutesGuard: boolean;
  readonly isRedacted: boolean;
  readonly savesLine: number;
  readonly matchOutcome: GoalkeeperLinkedMatchOutcomeV6;
  readonly comboLabelEs: string;
  readonly expectedSaves: number | null;
  readonly pSavesOverMarginal: number | null;
  readonly pMatchOutcomeMarginal: number | null;
  readonly independentProbability: number | null;
  readonly jointProbability: number | null;
  readonly probabilityLowerBound: number | null;
  readonly probabilityUpperBound: number | null;
  readonly structuralMultiplier: number | null;
  readonly correlationDirection:
    | "positively_correlated"
    | "negatively_correlated"
    | "near_independent"
    | null;
  readonly fairCombinedDecimal: number | null;
  readonly offeredCombinedDecimal: number | null;
  readonly offeredBookLabel: string | null;
  readonly evPct: number | null;
  readonly bookQuoteAudit: GoalkeeperSgpBookQuoteAuditV6 | null;
}

export function evaluateGoalkeeperSavesSgpComboV6(
  input: GoalkeeperSavesSgpEvalInputV6,
): GoalkeeperSavesSgpEvalResultV6 {
  const safePlayer = isSafePublicLabel(input.playerName) ? input.playerName.trim() : "";
  const outcomeLabel = GK_SGP_OUTCOME_LABEL_ES[input.matchOutcome];
  const comboLabelEs = safePlayer
    ? `${safePlayer} · Más de ${input.savesLine.toFixed(1)} atajadas + ${outcomeLabel}`
    : `Más de ${input.savesLine.toFixed(1)} atajadas + ${outcomeLabel}`;

  const emptyResult = (blockedByInjury: boolean, blockedByMinutesGuard: boolean): GoalkeeperSavesSgpEvalResultV6 => ({
    source: "spacetime_goalkeeper_sgp_v6",
    eligible: false,
    blockedByInjury,
    blockedByMinutesGuard,
    isRedacted: !input.allowFull,
    savesLine: input.savesLine,
    matchOutcome: input.matchOutcome,
    comboLabelEs,
    expectedSaves: null,
    pSavesOverMarginal: null,
    pMatchOutcomeMarginal: null,
    independentProbability: null,
    jointProbability: null,
    probabilityLowerBound: null,
    probabilityUpperBound: null,
    structuralMultiplier: null,
    correlationDirection: null,
    fairCombinedDecimal: null,
    offeredCombinedDecimal: null,
    offeredBookLabel: null,
    evPct: null,
    bookQuoteAudit: null,
  });

  if (!safePlayer) {
    return emptyResult(false, false);
  }

  const strictGuard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
    sport: "football",
    avgMinutes: input.avgMinutes,
    availability: input.availability,
    injuryStatus: input.injuryStatus,
  });
  if (!strictGuard.eligible || typeof input.avgMinutes !== "number") {
    return emptyResult(strictGuard.blockedByInjury, strictGuard.blockedByMinutesGuard);
  }

  const artifact = getPropsV6ModelArtifact();
  const volume = resolveFootballTeamExpectedVolumeV6({
    oppProjectedGoals: input.opponentExpectedGoals,
    oppExpectedSoT: input.oppExpectedSoT,
  });

  const baseSaves = projectGoalkeeperSavesMultiLineV6({
    saves: Math.max(0, Math.trunc(input.saves)),
    shotsFaced: Math.max(0, Math.trunc(input.shotsFaced)),
    goalsConceded: Math.max(0, Math.trunc(input.goalsConceded)),
    appearances: Math.max(1, Math.trunc(input.appearances)),
    subIns: Math.max(0, Math.trunc(input.subIns)),
    oppExpectedSoT: volume.oppExpectedSoT,
    expectedMinutes: Math.min(95, input.avgMinutes),
    availability: input.availability,
    injuryStatus: input.injuryStatus,
    artifact,
  });

  if (!baseSaves.eligible) {
    return emptyResult(baseSaves.blockedByInjury, baseSaves.blockedByMinutesGuard);
  }

  if (!input.allowFull) {
    return {
      source: "spacetime_goalkeeper_sgp_v6",
      eligible: true,
      blockedByInjury: false,
      blockedByMinutesGuard: false,
      isRedacted: true,
      savesLine: input.savesLine,
      matchOutcome: input.matchOutcome,
      comboLabelEs,
      expectedSaves: null,
      pSavesOverMarginal: null,
      pMatchOutcomeMarginal: null,
      independentProbability: null,
      jointProbability: null,
      probabilityLowerBound: null,
      probabilityUpperBound: null,
      structuralMultiplier: null,
      correlationDirection: null,
      fairCombinedDecimal: null,
      offeredCombinedDecimal: null,
      offeredBookLabel: null,
      evPct: null,
      bookQuoteAudit: null,
    };
  }

  const rawBook = input.offeredBookLabel?.trim() ?? "";
  const hasBookLabel = rawBook.length > 0;
  const bookPermitted =
    hasBookLabel && isSafePublicLabel(rawBook) && isPermittedMarketQuoteBook(rawBook);
  const rawOfferedDec = input.offeredCombinedDecimalOdds;
  const hasValidOfferedDec =
    bookPermitted &&
    typeof rawOfferedDec === "number" &&
    Number.isFinite(rawOfferedDec) &&
    rawOfferedDec > 1.01;

  const sgp = evaluateGoalkeeperSavesLinkedSgpV6({
    savesLine: input.savesLine,
    ebSaveRate: baseSaves.ebSaveRate,
    oppExpectedSoT: baseSaves.oppExpectedSoT,
    teamExpectedGoals: input.teamExpectedGoals,
    opponentExpectedGoals: input.opponentExpectedGoals,
    matchOutcome: input.matchOutcome,
    expectedMinutes: baseSaves.expectedMinutes,
    rDispersionSoT: artifact.goalkeeper_saves_v6.r_dispersion_sot,
    dixonColesRho: artifact.goalkeeper_saves_v6.dixon_coles_rho,
    siegeOwnGoalDampening: artifact.goalkeeper_saves_v6.siege_own_goal_dampening ?? 0.0,
    offeredCombinedDecimalOdds: hasValidOfferedDec ? rawOfferedDec : null,
  });

  const cap = isSharpPropQuoteBookV6(hasBookLabel ? rawBook : null)
    ? PROPS_V6_SHARP_EV_CAP_PCT
    : PROPS_V6_SOFT_EV_CAP_PCT;
  const rawEvPct = hasValidOfferedDec
    ? round2((sgp.jointProbability * rawOfferedDec - 1) * 100)
    : null;
  const safeEvPct =
    rawEvPct !== null && Number.isFinite(rawEvPct) && rawEvPct <= cap ? rawEvPct : null;

  return {
    source: "spacetime_goalkeeper_sgp_v6",
    eligible: true,
    blockedByInjury: false,
    blockedByMinutesGuard: false,
    isRedacted: false,
    savesLine: sgp.savesLine,
    matchOutcome: sgp.matchOutcome,
    comboLabelEs,
    expectedSaves: sgp.expectedSaves,
    pSavesOverMarginal: sgp.pSavesOverMarginal,
    pMatchOutcomeMarginal: sgp.pMatchOutcomeMarginal,
    independentProbability: sgp.independentProbability,
    jointProbability: sgp.jointProbability,
    probabilityLowerBound: sgp.frechetLowerBound,
    probabilityUpperBound: sgp.frechetUpperBound,
    structuralMultiplier: sgp.structuralMultiplier,
    correlationDirection: sgp.correlationDirection,
    fairCombinedDecimal: sgp.fairCombinedDecimal,
    offeredCombinedDecimal: hasValidOfferedDec ? round2(rawOfferedDec) : null,
    offeredBookLabel: hasValidOfferedDec && hasBookLabel ? rawBook : null,
    evPct: safeEvPct,
    bookQuoteAudit: sgp.bookQuoteAudit,
  };
}

export interface FootballPropEvaluationInputV6 extends FootballPropEvaluationInputV5 {
  readonly playerName?: string;
  readonly availability?: string | null;
  readonly injuryStatus?: string | null;
  readonly teamExpectedShots?: number | null;
  readonly teamExpectedSoT?: number | null;
  readonly oppProjectedGoals?: number | null;
  readonly oppExpectedSoT?: number | null;
  readonly oppDefenseFactor?: number;
  readonly allowFull?: boolean;
}

export interface FootballPropEvaluationResultV6 {
  readonly source:
    | "spacetime_coupled_shots_v6"
    | "spacetime_goalkeeper_saves_v6"
    | "spacetime_hierarchical_v5"
    | "continuous_fallback";
  readonly eligible: boolean;
  readonly blockedByInjury: boolean;
  readonly blockedByMinutesGuard: boolean;
  readonly isRedacted: boolean;
  readonly propFamily: SoccerPropFamilyV4 | "player_saves" | null;
  readonly posCluster: SoccerPositionCluster;
  readonly expectedMinutes: number;
  readonly pOver: number | null;
  readonly pUnder: number | null;
  readonly pOverSubCover: number | null;
  readonly fairOverDecimal: number | null;
  readonly fairUnderDecimal: number | null;
  readonly coupledShots?: CoupledFootballShotsEvalResultV6 | null;
  readonly goalkeeperSaves?: GoalkeeperSavesEvalResultV6 | null;
}

export function selectNearestLineEntry<T extends { readonly line: number }>(
  lines: readonly T[],
  targetLine: number,
): T | null {
  if (lines.length === 0) return null;
  let best = lines[0]!;
  let bestDist = Math.abs(best.line - targetLine);
  for (let i = 1; i < lines.length; i += 1) {
    const cand = lines[i]!;
    const dist = Math.abs(cand.line - targetLine);
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }
  return best;
}

export function evaluateFootballPropV6(
  input: FootballPropEvaluationInputV6,
): FootballPropEvaluationResultV6 {
  const allowFull = input.allowFull ?? false;
  const posCluster = resolveSoccerPositionClusterV5(input.positionGroup, input.positionLabel);
  const effectiveAvailability = input.availability ?? input.availabilityStatus ?? null;
  const strictGuard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
    sport: "football",
    avgMinutes: input.avgMinutes,
    availability: effectiveAvailability,
    injuryStatus: input.injuryStatus,
  });

  if (!strictGuard.eligible || typeof input.avgMinutes !== "number") {
    return {
      source: "spacetime_hierarchical_v5",
      eligible: false,
      blockedByInjury: strictGuard.blockedByInjury,
      blockedByMinutesGuard: strictGuard.blockedByMinutesGuard,
      isRedacted: !allowFull,
      propFamily: null,
      posCluster,
      expectedMinutes: 0,
      pOver: null,
      pUnder: null,
      pOverSubCover: null,
      fairOverDecimal: null,
      fairUnderDecimal: null,
    };
  }

  const playerName =
    input.playerName && isSafePublicLabel(input.playerName) ? input.playerName : "Jugador";

  if (isGoalkeeperSavesLabel(input.statLabel, input.propId)) {
    const apps = Math.max(1, input.playerStats?.appearances ?? input.sampleGames ?? 6);
    const saves =
      input.playerStats && input.playerStats.appearances > 0
        ? input.playerStats.saves
        : Math.max(0, Math.round(input.projectionMean * apps));
    const gkRes = evaluateGoalkeeperSavesV6({
      playerName,
      saves,
      shotsFaced: input.playerStats?.shotsFaced ?? 0,
      goalsConceded: input.playerStats?.goalsConceded ?? Math.max(1, Math.round(apps * 1.1)),
      appearances: apps,
      subIns: input.playerStats?.subIns ?? 0,
      avgMinutes: input.avgMinutes,
      oppExpectedSoT: input.oppExpectedSoT,
      oppProjectedGoals: input.oppProjectedGoals,
      availability: effectiveAvailability,
      injuryStatus: input.injuryStatus,
      allowFull,
    });
    const matchedLine = selectNearestLineEntry(gkRes.lines, input.line);
    return {
      source: "spacetime_goalkeeper_saves_v6",
      eligible: gkRes.eligible && matchedLine !== null,
      blockedByInjury: gkRes.blockedByInjury,
      blockedByMinutesGuard: gkRes.blockedByMinutesGuard,
      isRedacted: !allowFull,
      propFamily: "player_saves",
      posCluster,
      expectedMinutes: gkRes.expectedMinutes,
      pOver: matchedLine?.pOver ?? null,
      pUnder: matchedLine?.pUnder ?? null,
      pOverSubCover: null,
      fairOverDecimal: matchedLine?.fairOverDecimal ?? null,
      fairUnderDecimal: matchedLine?.fairUnderDecimal ?? null,
      goalkeeperSaves: gkRes,
    };
  }

  const family = resolveSoccerPropFamilyV5(input.statLabel, input.propId);
  if (family === "shots" || family === "shots_on_target") {
    const apps = Math.max(1, input.playerStats?.appearances ?? input.sampleGames ?? 6);
    const seasonCount =
      input.playerStats && input.playerStats.appearances > 0
        ? family === "shots"
          ? input.playerStats.shots
          : input.playerStats.shotsOnTarget
        : Math.max(0, input.projectionMean * apps);
    const coupledRes = evaluateCoupledFootballShotsV6({
      metric: family,
      playerName,
      positionGroup: input.positionGroup,
      positionLabel: input.positionLabel,
      seasonCount,
      seasonShotsTotal: input.playerStats?.shots ?? null,
      appearances: apps,
      subIns: input.playerStats?.subIns ?? 0,
      avgMinutes: input.avgMinutes,
      teamExpectedShots: input.teamExpectedShots,
      teamExpectedSoT: input.teamExpectedSoT,
      teamProjectedGoals: input.teamProjectedGoals,
      oppDefenseFactor: input.oppDefenseFactor,
      lineupStatus: input.lineupStatus,
      availability: effectiveAvailability,
      injuryStatus: input.injuryStatus,
      allowFull,
    });
    const matchedLine = selectNearestLineEntry(coupledRes.lines, input.line);
    return {
      source: "spacetime_coupled_shots_v6",
      eligible: coupledRes.eligible && matchedLine !== null,
      blockedByInjury: coupledRes.blockedByInjury,
      blockedByMinutesGuard: coupledRes.blockedByMinutesGuard,
      isRedacted: !allowFull,
      propFamily: family,
      posCluster,
      expectedMinutes: coupledRes.expectedMinutes,
      pOver: matchedLine?.pOver ?? null,
      pUnder: matchedLine?.pUnder ?? null,
      pOverSubCover: matchedLine?.pOverSubCover ?? null,
      fairOverDecimal: matchedLine?.fairOverDecimal ?? null,
      fairUnderDecimal: matchedLine?.fairUnderDecimal ?? null,
      coupledShots: coupledRes,
    };
  }

  const v5 = evaluateFootballPropV5({
    ...input,
    availabilityStatus: isDoubtfulAvailabilityV6(effectiveAvailability, input.injuryStatus)
      ? "doubtful"
      : "available",
  });
  return {
    source: v5.source,
    eligible: true,
    blockedByInjury: false,
    blockedByMinutesGuard: false,
    isRedacted: !allowFull,
    propFamily: v5.propFamily,
    posCluster: v5.posCluster,
    expectedMinutes: v5.expectedMinutes,
    pOver: allowFull ? v5.pOver : null,
    pUnder: allowFull ? v5.pUnder : null,
    pOverSubCover: allowFull ? v5.pOverSubCover : null,
    fairOverDecimal: allowFull ? v5.fairOverDecimal : null,
    fairUnderDecimal: allowFull ? v5.fairUnderDecimal : null,
  };
}

export function selectPlayableCanonicalLine<
  T extends { readonly line: number; readonly pOver: number | null; readonly fairOverDecimal: number | null },
>(lines: readonly T[]): T | null {
  const valid = lines.filter(
    (l): l is T & { readonly pOver: number; readonly fairOverDecimal: number } =>
      typeof l.pOver === "number" &&
      Number.isFinite(l.pOver) &&
      typeof l.fairOverDecimal === "number" &&
      Number.isFinite(l.fairOverDecimal),
  );
  if (valid.length === 0) return null;
  const inPlayable = valid.filter(
    (l) => l.fairOverDecimal >= 1.55 && l.fairOverDecimal <= 2.6,
  );
  const pool = inPlayable.length > 0 ? inPlayable : valid;
  let best = pool[0]!;
  let bestScore = Math.abs(best.pOver - 0.56);
  for (let i = 1; i < pool.length; i += 1) {
    const cand = pool[i]!;
    const dist = Math.abs(cand.pOver - 0.56);
    if (dist < bestScore) {
      bestScore = dist;
      best = cand;
    }
  }
  return best;
}

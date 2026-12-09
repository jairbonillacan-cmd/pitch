import {
  MAX_POSITIVE_DECIMAL_ODDS,
  isPermittedMarketQuoteBook,
  isSafePublicLabel,
  probabilityToFairOdds,
  slugifyPlayerName,
} from "@pitchlab/contracts";
import {
  CANONICAL_GK_SAVES_LINES_V6,
  type GoalkeeperLinkedMatchOutcomeV6,
  type SgpLegInput,
} from "@pitchlab/spacetime/v6";
import {
  catalogPickToBetBuilderLeg,
  checkBetBuilderCompatibility,
  evaluateBetBuilder,
  type BetBuilderEvaluation,
  type BetBuilderLegInput,
  type CatalogPickItem,
  type MarketFamilyId,
  type MatchPicksCatalog,
} from "@pitchlab/ui/picks-catalog";
import type { PlatformGame, SgpCopulaAuditView } from "@pitchlab/ui/types";
import { buildInjuryLookupForGame, lookupPlayerInjuryStatus } from "./catalog-injury-lookup";
import type { GoalkeeperCatalogCandidateInputV6 } from "./picks-catalog";
import {
  MAX_PARLAY_LEGS_V6,
  MAX_SHARP_EV_PCT,
  MAX_SOFT_EV_PCT,
  clamp,
  clampProb,
  decimalToAmericanOdds,
  isPermittedBookLabelV6,
  isSharpCatalogBook,
  round1,
  round2,
  round4,
} from "./picks-catalog-calibration";
import { checkStrictPlayerMinutesAndAvailabilityGuardV6 } from "./player-live-stats";
import {
  evaluateGoalkeeperSavesSgpComboV6,
  evaluateGoalkeeperSavesV6,
  resolveFootballTeamExpectedVolumeV6,
} from "./props-quant-v6";
import {
  evaluateGoalkeeperSavesSgpServerV6,
  evaluatePlayerLinkedSgpV6,
  evaluateSgpCopulaV6,
} from "./spacetime-v6";

export interface ServerBetBuilderSgpResultV6 {
  readonly ok: boolean;
  readonly mode: "copula" | "goalkeeper_saves" | "player_linked";
  readonly sport: PlatformGame["sport"];
  readonly isRedacted: boolean;
  readonly blockedReason: string | null;
  readonly legsCount: number;
  readonly independentProbability: number | null;
  readonly jointProbability: number | null;
  readonly probabilityLowerBound: number | null;
  readonly probabilityUpperBound: number | null;
  readonly correlationMultiplier: number | null;
  readonly correlationDirection:
    | "positively_correlated"
    | "negatively_correlated"
    | "near_independent"
    | null;
  readonly fairCombinedDecimal: number | null;
  readonly fairCombinedAmerican: number | null;
  readonly offeredBookDecimal: number | null;
  readonly offeredBookLabel: string | null;
  readonly evPct: number | null;
  readonly summaryEs: string;
  readonly bookQuoteAudit: SgpCopulaAuditView["bookQuoteAudit"];
  readonly warnings: readonly BetBuilderEvaluation["warnings"][number][];
}

function mapCatalogLegToCopulaInput(
  leg: BetBuilderLegInput,
): SgpLegInput | null {
  const p = clampProb(leg.p);
  if (leg.sport === "football") {
    if (leg.family === "1x2" || leg.family === "dnb" || leg.family === "asian_handicap") {
      if (leg.direction === "home") return { legId: leg.id, factor: "goal_diff", direction: 1, marginalProbability: p };
      if (leg.direction === "away") return { legId: leg.id, factor: "goal_diff", direction: -1, marginalProbability: p };
    }
    if (leg.family === "totals" || leg.family === "btts") {
      const dir: 1 | -1 = leg.direction === "under" || leg.direction === "no" ? -1 : 1;
      return { legId: leg.id, factor: "total_goals", direction: dir, marginalProbability: p };
    }
    if (leg.family === "half_time_result") {
      const dir: 1 | -1 = leg.direction === "draw" ? -1 : 1;
      return { legId: leg.id, factor: "ht_total_goals", direction: dir, marginalProbability: p };
    }
    if (leg.family === "corners_total") {
      const dir: 1 | -1 = leg.direction === "under" ? -1 : 1;
      return { legId: leg.id, factor: "total_corners", direction: dir, marginalProbability: p };
    }
    if (leg.family === "corners_team") {
      const factor = leg.axis === "corners_away" ? "away_corners" : "home_corners";
      const dir: 1 | -1 = leg.direction === "under" ? -1 : 1;
      return { legId: leg.id, factor, direction: dir, marginalProbability: p };
    }
    if (leg.family === "cards_total") {
      const dir: 1 | -1 = leg.direction === "under" ? -1 : 1;
      return { legId: leg.id, factor: "total_yellow_cards", direction: dir, marginalProbability: p };
    }
    if (leg.family === "shots_on_target") {
      const dir: 1 | -1 = leg.direction === "under" ? -1 : 1;
      return { legId: leg.id, factor: "total_shots_on_target", direction: dir, marginalProbability: p };
    }
    return null;
  }

  if (leg.sport === "american-football") {
    if (leg.family === "nfl_spread" || leg.family === "nfl_moneyline") {
      const dir: 1 | -1 = leg.direction === "away" ? -1 : 1;
      return { legId: leg.id, factor: "home_margin", direction: dir, marginalProbability: p };
    }
    if (leg.family === "nfl_totals") {
      const dir: 1 | -1 = leg.direction === "under" ? -1 : 1;
      return { legId: leg.id, factor: "total_points", direction: dir, marginalProbability: p };
    }
  }
  return null;
}

function formatCorrelationSummaryEs(
  direction: "positively_correlated" | "negatively_correlated" | "near_independent",
  multiplier: number,
  fairCombinedDecimal: number,
): string {
  const relation =
    direction === "positively_correlated"
      ? "correlación positiva"
      : direction === "negatively_correlated"
        ? "correlación negativa"
        : "dependencia neutra";
  return `Combinada del mismo partido con ${relation} (factor ×${multiplier.toFixed(2)} · momio justo ${fairCombinedDecimal.toFixed(2)}).`;
}

function evaluatePermittedSgpOffer(params: {
  readonly jointProbability: number;
  readonly offeredCombinedDecimalOdds?: number | null;
  readonly offeredBookLabel?: string | null;
}): {
  readonly offeredDecimal: number | null;
  readonly offeredBookLabel: string | null;
  readonly evPct: number | null;
} {
  const rawBook = params.offeredBookLabel?.trim() ?? "";
  const hasBook = rawBook.length > 0;
  const bookPermitted = hasBook && isPermittedBookLabelV6(rawBook);
  const rawDec = params.offeredCombinedDecimalOdds;
  const validDec =
    bookPermitted &&
    typeof rawDec === "number" &&
    Number.isFinite(rawDec) &&
    rawDec >= 1.01 &&
    rawDec <= MAX_POSITIVE_DECIMAL_ODDS;
  if (!validDec) {
    return { offeredDecimal: null, offeredBookLabel: null, evPct: null };
  }
  const evLimit = isSharpCatalogBook(hasBook ? rawBook : null)
    ? MAX_SHARP_EV_PCT
    : MAX_SOFT_EV_PCT;
  const rawEv = round1((params.jointProbability * rawDec - 1) * 100);
  const safeEv = Number.isFinite(rawEv) && rawEv <= evLimit ? rawEv : null;
  return {
    offeredDecimal: round2(rawDec),
    offeredBookLabel: hasBook ? rawBook : null,
    evPct: safeEv,
  };
}

export type ServerBetBuilderSgpRequestV6 =
  | {
      readonly mode?: "copula";
      readonly fullAccess: boolean;
      readonly legs: readonly (CatalogPickItem | BetBuilderLegInput)[];
      readonly offeredCombinedDecimalOdds?: number | null;
      readonly offeredBookLabel?: string | null;
    }
  | {
      readonly mode: "goalkeeper_saves";
      readonly fullAccess: boolean;
      readonly playerName: string;
      readonly savesLine: number;
      readonly ebSaveRate: number;
      readonly oppExpectedSoT: number;
      readonly teamExpectedGoals: number;
      readonly opponentExpectedGoals: number;
      readonly matchOutcome: GoalkeeperLinkedMatchOutcomeV6;
      readonly expectedMinutes: number | null | undefined;
      readonly availability?: string | null;
      readonly injuryStatus?: string | null;
      readonly offeredCombinedDecimalOdds?: number | null;
      readonly offeredBookLabel?: string | null;
    }
  | {
      readonly mode: "player_linked";
      readonly fullAccess: boolean;
      readonly playerName: string;
      readonly pPlayerAnytimeGoal: number;
      readonly teamExpectedGoals: number;
      readonly opponentExpectedGoals: number;
      readonly teamOutcome: "team_win" | "team_win_or_draw" | "any";
      readonly matchTotalOverLine?: number | null;
      readonly expectedMinutes: number | null | undefined;
      readonly availability?: string | null;
      readonly injuryStatus?: string | null;
      readonly offeredCombinedDecimalOdds?: number | null;
      readonly offeredBookLabel?: string | null;
    };

function isCatalogPickItem(
  leg: CatalogPickItem | BetBuilderLegInput,
): leg is CatalogPickItem {
  return "pricing" in leg;
}

export function evaluateServerBetBuilderSgpV6(
  req: ServerBetBuilderSgpRequestV6,
): ServerBetBuilderSgpResultV6 {
  const mode = req.mode ?? "copula";
  const blockedResponse = (
    sport: PlatformGame["sport"],
    reason: string,
    isRedacted: boolean,
  ): ServerBetBuilderSgpResultV6 =>
    Object.freeze({
      ok: false,
      mode,
      sport,
      isRedacted,
      blockedReason: reason,
      legsCount: 0,
      independentProbability: null,
      jointProbability: null,
      probabilityLowerBound: null,
      probabilityUpperBound: null,
      correlationMultiplier: null,
      correlationDirection: null,
      fairCombinedDecimal: null,
      fairCombinedAmerican: null,
      offeredBookDecimal: null,
      offeredBookLabel: null,
      evPct: null,
      summaryEs: isRedacted
        ? "Combinada reservada para socios con Pase PitchLab Ultra."
        : reason,
      bookQuoteAudit: null,
      warnings: Object.freeze([]),
    });

  if (!req.fullAccess) {
    const sport: PlatformGame["sport"] =
      req.mode === "goalkeeper_saves" || req.mode === "player_linked"
        ? "football"
        : (req.legs[0]?.sport ?? "football");
    return blockedResponse(sport, "pase_requerido", true);
  }

  if (req.mode === "goalkeeper_saves") {
    if (!isSafePublicLabel(req.playerName)) {
      return blockedResponse("football", "etiqueta_invalida", false);
    }
    const guard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
      sport: "football",
      avgMinutes: req.expectedMinutes,
      availability: req.availability,
      injuryStatus: req.injuryStatus,
    });
    if (!guard.eligible || typeof req.expectedMinutes !== "number") {
      return blockedResponse(
        "football",
        guard.blockedByInjury ? "jugador_baja" : "guardia_minutos_insuficientes",
        false,
      );
    }

    const rawOffer =
      typeof req.offeredCombinedDecimalOdds === "number" &&
      Number.isFinite(req.offeredCombinedDecimalOdds) &&
      req.offeredCombinedDecimalOdds > 1.01 &&
      isPermittedBookLabelV6(req.offeredBookLabel)
        ? req.offeredCombinedDecimalOdds
        : null;

    const evaluated = evaluateGoalkeeperSavesSgpServerV6({
      savesLine: req.savesLine,
      ebSaveRate: req.ebSaveRate,
      oppExpectedSoT: req.oppExpectedSoT,
      teamExpectedGoals: req.teamExpectedGoals,
      opponentExpectedGoals: req.opponentExpectedGoals,
      matchOutcome: req.matchOutcome,
      expectedMinutes: req.expectedMinutes,
      offeredCombinedDecimalOdds: rawOffer,
    });

    const offer = evaluatePermittedSgpOffer({
      jointProbability: evaluated.jointProbability,
      offeredCombinedDecimalOdds: rawOffer,
      offeredBookLabel: req.offeredBookLabel,
    });

    return Object.freeze({
      ok: true,
      mode: "goalkeeper_saves",
      sport: "football",
      isRedacted: false,
      blockedReason: null,
      legsCount: 2,
      independentProbability: evaluated.independentProbability,
      jointProbability: evaluated.jointProbability,
      probabilityLowerBound: evaluated.probabilityLowerBound,
      probabilityUpperBound: evaluated.probabilityUpperBound,
      correlationMultiplier: evaluated.structuralMultiplier,
      correlationDirection: evaluated.correlationDirection,
      fairCombinedDecimal: evaluated.fairCombinedDecimal,
      fairCombinedAmerican: evaluated.fairCombinedAmerican,
      offeredBookDecimal: offer.offeredDecimal,
      offeredBookLabel: offer.offeredBookLabel,
      evPct: offer.evPct,
      summaryEs: formatCorrelationSummaryEs(
        evaluated.correlationDirection,
        evaluated.structuralMultiplier,
        evaluated.fairCombinedDecimal,
      ),
      bookQuoteAudit: evaluated.bookQuoteAudit,
      warnings: Object.freeze([]),
    });
  }

  if (req.mode === "player_linked") {
    if (!isSafePublicLabel(req.playerName)) {
      return blockedResponse("football", "etiqueta_invalida", false);
    }
    const guard = checkStrictPlayerMinutesAndAvailabilityGuardV6({
      sport: "football",
      avgMinutes: req.expectedMinutes,
      availability: req.availability,
      injuryStatus: req.injuryStatus,
    });
    if (!guard.eligible) {
      return blockedResponse(
        "football",
        guard.blockedByInjury ? "jugador_baja" : "guardia_minutos_insuficientes",
        false,
      );
    }

    const hasMatchTotalLeg =
      typeof req.matchTotalOverLine === "number" &&
      Number.isFinite(req.matchTotalOverLine) &&
      req.matchTotalOverLine > 0;
    const requestedLegsCount =
      1 + (req.teamOutcome !== "any" ? 1 : 0) + (hasMatchTotalLeg ? 1 : 0);
    if (requestedLegsCount < 2) {
      return blockedResponse("football", "minimo_dos_piernas", false);
    }

    const rawOffer =
      typeof req.offeredCombinedDecimalOdds === "number" &&
      Number.isFinite(req.offeredCombinedDecimalOdds) &&
      req.offeredCombinedDecimalOdds > 1.01 &&
      isPermittedBookLabelV6(req.offeredBookLabel)
        ? req.offeredCombinedDecimalOdds
        : null;

    const evaluated = evaluatePlayerLinkedSgpV6({
      pPlayerAnytimeGoal: req.pPlayerAnytimeGoal,
      teamExpectedGoals: req.teamExpectedGoals,
      opponentExpectedGoals: req.opponentExpectedGoals,
      teamOutcome: req.teamOutcome,
      matchTotalOverLine: req.matchTotalOverLine ?? null,
      offeredCombinedDecimalOdds: rawOffer,
    });

    const legsCount =
      1 +
      (req.teamOutcome !== "any" ? 1 : 0) +
      (evaluated.pTotalOutcomeMarginal !== null ? 1 : 0);
    if (legsCount < 2) {
      return blockedResponse("football", "minimo_dos_piernas", false);
    }

    const offer = evaluatePermittedSgpOffer({
      jointProbability: evaluated.jointProbability,
      offeredCombinedDecimalOdds: rawOffer,
      offeredBookLabel: req.offeredBookLabel,
    });

    return Object.freeze({
      ok: true,
      mode: "player_linked",
      sport: "football",
      isRedacted: false,
      blockedReason: null,
      legsCount,
      independentProbability: evaluated.independentProbability,
      jointProbability: evaluated.jointProbability,
      probabilityLowerBound: evaluated.probabilityLowerBound,
      probabilityUpperBound: evaluated.probabilityUpperBound,
      correlationMultiplier: evaluated.structuralLiftMultiplier,
      correlationDirection: evaluated.correlationDirection,
      fairCombinedDecimal: evaluated.fairCombinedDecimal,
      fairCombinedAmerican: evaluated.fairCombinedAmerican,
      offeredBookDecimal: offer.offeredDecimal,
      offeredBookLabel: offer.offeredBookLabel,
      evPct: offer.evPct,
      summaryEs: formatCorrelationSummaryEs(
        evaluated.correlationDirection,
        evaluated.structuralLiftMultiplier,
        evaluated.fairCombinedDecimal,
      ),
      bookQuoteAudit: evaluated.bookQuoteAudit,
      warnings: Object.freeze([]),
    });
  }

  const normalizedLegs: BetBuilderLegInput[] = req.legs.map((l) =>
    isCatalogPickItem(l) ? catalogPickToBetBuilderLeg(l) : l,
  );
  const sport = normalizedLegs[0]?.sport ?? "football";
  if (normalizedLegs.length < 2) {
    return blockedResponse(sport, "minimo_dos_piernas", false);
  }
  if (normalizedLegs.length > MAX_PARLAY_LEGS_V6) {
    return blockedResponse(sport, "limite_piernas_excedido", false);
  }

  const accepted: BetBuilderLegInput[] = [];
  for (const leg of normalizedLegs) {
    const compat = checkBetBuilderCompatibility(accepted, leg, {
      maxLegsPerGame: MAX_PARLAY_LEGS_V6,
      allowSameGame: true,
      allowLive: false,
    });
    if (!compat.allowed) {
      return blockedResponse(sport, compat.reason ?? compat.code ?? "conflicto_sgp", false);
    }
    accepted.push(leg);
  }

  const uniqueGames = new Set(accepted.map((l) => l.gameId));
  const isSingleGame = uniqueGames.size === 1;
  const marginals = accepted.map((l) => clampProb(l.p));
  const upperBound = round4(Math.min(...marginals));
  const lowerBound = round4(
    Math.min(
      upperBound,
      Math.max(0, marginals.reduce((acc, p) => acc + p, 0) - (marginals.length - 1)),
    ),
  );

  const rawOffer =
    typeof req.offeredCombinedDecimalOdds === "number" &&
    Number.isFinite(req.offeredCombinedDecimalOdds) &&
    req.offeredCombinedDecimalOdds > 1.01 &&
    isPermittedBookLabelV6(req.offeredBookLabel)
      ? req.offeredCombinedDecimalOdds
      : null;

  if (isSingleGame && (sport === "football" || sport === "american-football")) {
    const mapped = accepted.map(mapCatalogLegToCopulaInput);
    if (mapped.every((m): m is SgpLegInput => m !== null)) {
      const copulaRes = evaluateSgpCopulaV6({
        sport: sport === "american-football" ? "nfl" : "soccer",
        legs: mapped,
        offeredCombinedDecimalOdds: rawOffer,
      });
      const boundedJoint = round4(clamp(copulaRes.jointProbability, lowerBound, upperBound));
      const safeFair = Math.max(1.01, round2(1 / Math.max(0.0005, boundedJoint)));
      const offer = evaluatePermittedSgpOffer({
        jointProbability: boundedJoint,
        offeredCombinedDecimalOdds: rawOffer,
        offeredBookLabel: req.offeredBookLabel,
      });
      return Object.freeze({
        ok: true,
        mode: "copula",
        sport,
        isRedacted: false,
        blockedReason: null,
        legsCount: accepted.length,
        independentProbability: copulaRes.independentProbability,
        jointProbability: boundedJoint,
        probabilityLowerBound: lowerBound,
        probabilityUpperBound: upperBound,
        correlationMultiplier: copulaRes.correlationMultiplier,
        correlationDirection: copulaRes.correlationDirection,
        fairCombinedDecimal: safeFair,
        fairCombinedAmerican: decimalToAmericanOdds(safeFair),
        offeredBookDecimal: offer.offeredDecimal,
        offeredBookLabel: offer.offeredBookLabel,
        evPct: offer.evPct,
        summaryEs: formatCorrelationSummaryEs(
          copulaRes.correlationDirection,
          copulaRes.correlationMultiplier,
          safeFair,
        ),
        bookQuoteAudit: copulaRes.bookQuoteAudit ?? null,
        warnings: Object.freeze([]),
      });
    }
  }

  const bbEval = evaluateBetBuilder(accepted, { offeredBookDecimal: rawOffer });
  const boundedJoint = round4(clamp(bbEval.jointProbability, lowerBound, upperBound));
  const safeFair = Math.max(1.01, round2(1 / Math.max(0.0005, boundedJoint)));
  const offer = evaluatePermittedSgpOffer({
    jointProbability: boundedJoint,
    offeredCombinedDecimalOdds: rawOffer,
    offeredBookLabel: req.offeredBookLabel,
  });

  return Object.freeze({
    ok: true,
    mode: "copula",
    sport,
    isRedacted: false,
    blockedReason: null,
    legsCount: bbEval.legsCount,
    independentProbability: bbEval.independentProbability,
    jointProbability: boundedJoint,
    probabilityLowerBound: lowerBound,
    probabilityUpperBound: upperBound,
    correlationMultiplier: bbEval.correlationMultiplier,
    correlationDirection: bbEval.correlationDirection,
    fairCombinedDecimal: safeFair,
    fairCombinedAmerican: decimalToAmericanOdds(safeFair),
    offeredBookDecimal: offer.offeredDecimal,
    offeredBookLabel: offer.offeredBookLabel,
    evPct: offer.evPct,
    summaryEs: formatCorrelationSummaryEs(
      bbEval.correlationDirection,
      bbEval.correlationMultiplier,
      safeFair,
    ),
    bookQuoteAudit: null,
    warnings: bbEval.warnings,
  });
}

export interface SuggestedMatchSgpComboV6 {
  readonly id: string;
  readonly gameId: string;
  readonly titleEs: string;
  readonly evaluation: ServerBetBuilderSgpResultV6;
}

export function buildSuggestedMatchSgpCombosV6(
  game: PlatformGame,
  catalog: MatchPicksCatalog,
  options: {
    readonly fullAccess: boolean;
    readonly footballGoalkeepers?: readonly GoalkeeperCatalogCandidateInputV6[];
    readonly injuryStatusByTeamPlayer?: ReadonlyMap<string, string>;
  },
): readonly SuggestedMatchSgpComboV6[] {
  if (!options.fullAccess && game.status !== "FT") {
    return Object.freeze([]);
  }
  if (game.status !== "NS" || catalog.isRedactedForVisitor) {
    return Object.freeze([]);
  }

  const combos: SuggestedMatchSgpComboV6[] = [];
  const injuryLookup = buildInjuryLookupForGame(game, options.injuryStatusByTeamPlayer);

  if (game.sport === "american-football") {
    const bestSpread = catalog.picks.find(
      (p) => p.family === "nfl_spread" && !p.isRedacted && p.pricing.p >= 0.35 && p.pricing.p <= 0.72,
    );
    const bestTotal = catalog.picks.find(
      (p) =>
        p.family === "nfl_totals" &&
        p.direction === "over" &&
        !p.isRedacted &&
        p.pricing.p >= 0.35 &&
        p.pricing.p <= 0.75,
    );
    if (bestSpread && bestTotal) {
      const evaluation = evaluateServerBetBuilderSgpV6({
        mode: "copula",
        fullAccess: true,
        legs: [bestSpread, bestTotal],
      });
      if (evaluation.ok) {
        combos.push({
          id: `${game.id}__sgp__spread_over`,
          gameId: game.id,
          titleEs: `${bestSpread.label} + ${bestTotal.label}`,
          evaluation,
        });
      }
    }
  } else if (game.sport === "football") {
    const best1x2 = catalog.picks.find(
      (p) =>
        p.family === "1x2" &&
        (p.direction === "home" || p.direction === "away") &&
        !p.isRedacted &&
        p.pricing.p >= 0.35,
    );
    const bestOver = catalog.picks.find(
      (p) =>
        p.family === "totals" &&
        p.direction === "over" &&
        p.line === 2.5 &&
        !p.isRedacted,
    );
    if (best1x2 && bestOver) {
      const evaluation = evaluateServerBetBuilderSgpV6({
        mode: "copula",
        fullAccess: true,
        legs: [best1x2, bestOver],
      });
      if (evaluation.ok) {
        combos.push({
          id: `${game.id}__sgp__result_over25`,
          gameId: game.id,
          titleEs: `${best1x2.label} + ${bestOver.label}`,
          evaluation,
        });
      }
    }

    const homeGoals = game.projection?.home ?? 1.45;
    const awayGoals = game.projection?.away ?? 1.2;
    const volHome = resolveFootballTeamExpectedVolumeV6({
      teamProjectedGoals: homeGoals,
      oppProjectedGoals: awayGoals,
    });
    const volAway = resolveFootballTeamExpectedVolumeV6({
      teamProjectedGoals: awayGoals,
      oppProjectedGoals: homeGoals,
    });

    for (const gk of options.footballGoalkeepers ?? []) {
      const reportedInjury = lookupPlayerInjuryStatus(injuryLookup, gk.teamSide, gk.playerName);
      const effectiveInjury = gk.injuryStatus ?? reportedInjury;
      const gkEval = evaluateGoalkeeperSavesV6({
        playerName: gk.playerName,
        saves: gk.saves,
        shotsFaced: gk.shotsFaced,
        goalsConceded: gk.goalsConceded,
        appearances: gk.appearances,
        subIns: gk.subIns ?? 0,
        avgMinutes: gk.avgMinutes,
        oppExpectedSoT: gk.teamSide === "home" ? volHome.oppExpectedSoT : volAway.oppExpectedSoT,
        oppProjectedGoals: gk.teamSide === "home" ? awayGoals : homeGoals,
        availability: gk.availability,
        injuryStatus: effectiveInjury,
        allowFull: true,
      });
      if (!gkEval.eligible || gkEval.ebSaveRate === null || gkEval.oppExpectedSoT === null) continue;

      const sgpEval = evaluateServerBetBuilderSgpV6({
        mode: "goalkeeper_saves",
        fullAccess: true,
        playerName: gk.playerName,
        savesLine: CANONICAL_GK_SAVES_LINES_V6[1],
        ebSaveRate: gkEval.ebSaveRate,
        oppExpectedSoT: gkEval.oppExpectedSoT,
        teamExpectedGoals: gk.teamSide === "home" ? homeGoals : awayGoals,
        opponentExpectedGoals: gk.teamSide === "home" ? awayGoals : homeGoals,
        matchOutcome: "clean_sheet",
        expectedMinutes: gkEval.expectedMinutes,
        availability: gk.availability,
        injuryStatus: effectiveInjury,
      });
      if (sgpEval.ok) {
        combos.push({
          id: `${game.id}__sgp__gk_${slugifyPlayerName(gk.playerName)}_clean_sheet`,
          gameId: game.id,
          titleEs: `${gk.playerName} · Más de ${CANONICAL_GK_SAVES_LINES_V6[1].toFixed(1)} atajadas + Portería a cero`,
          evaluation: sgpEval,
        });
      }
    }
  } else {
    const spreadFamily: MarketFamilyId =
      game.sport === "basketball"
        ? "nba_spread"
        : game.sport === "baseball"
          ? "mlb_run_line"
          : "nhl_puck_line";
    const totalFamily: MarketFamilyId =
      game.sport === "basketball"
        ? "nba_totals"
        : game.sport === "baseball"
          ? "mlb_totals"
          : "nhl_totals";
    const bestSpread = catalog.picks.find((p) => p.family === spreadFamily && !p.isRedacted);
    const bestTotal = catalog.picks.find(
      (p) => p.family === totalFamily && p.direction === "over" && !p.isRedacted,
    );
    if (bestSpread && bestTotal) {
      const evaluation = evaluateServerBetBuilderSgpV6({
        mode: "copula",
        fullAccess: true,
        legs: [bestSpread, bestTotal],
      });
      if (evaluation.ok) {
        combos.push({
          id: `${game.id}__sgp__spread_over`,
          gameId: game.id,
          titleEs: `${bestSpread.label} + ${bestTotal.label}`,
          evaluation,
        });
      }
    }
  }

  return Object.freeze(combos);
}

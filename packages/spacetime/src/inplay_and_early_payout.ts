import { clamp, normalCdf } from "./math";
import { probabilityToFairOdds, type FairOdds } from "./outlook";
import { acklamNormalQuantile } from "./sgp_copula";

export const INPLAY_EARLY_PAYOUT_SCHEMA_VERSION = "inplay_early_payout_v5.0.0" as const;
export const SOCCER_DP_MAX_GOALS = 10;

export interface InPlayEarlyPayoutArtifactV5 {
  readonly schema_version: string;
  readonly codename: string;
  readonly version: string;
  readonly status: "candidate" | "production";
  readonly production_activated: boolean;
  readonly created_at: string;
  readonly holdout_cut_utc: string;
  readonly holdout_sealed_untouched: boolean;
  readonly soccer: {
    readonly minute_bucket_weights_6: readonly [number, number, number, number, number, number];
    readonly own_red_card_rate_mult: number;
    readonly opp_red_card_rate_mult: number;
    readonly second_half_trailing_push: number;

    readonly second_half_tied_damping?: number;

    readonly second_half_lead_openness?: number;

    readonly tempo_gamma_prior_weight?: number;
    readonly max_goals_dp: number;
  };
  readonly points_sports_early_payout: {
    readonly nfl: { readonly trigger_lead: 17; readonly sigma_margin: number; readonly effective_barrier: number; readonly validation_status?: string };
    readonly nba: { readonly trigger_lead: 20; readonly sigma_margin: number; readonly effective_barrier: number; readonly validation_status?: string };
    readonly mlb: { readonly trigger_lead: 5; readonly sigma_margin: number; readonly effective_barrier: number; readonly validation_status?: string };
  };
  readonly nfl_inplay: {
    readonly sigma_full_game: number;
    readonly sigma_total_full_game: number;
    readonly possession_value_points: number;
    readonly validation_status?: string;
  };
}

export interface SoccerEarlyPayoutAndInPlayInput {
  readonly pregameMuHome: number;
  readonly pregameMuAway: number;
  readonly currentMinute?: number;
  readonly currentHomeGoals?: number;
  readonly currentAwayGoals?: number;
  readonly redCardsHome?: number;
  readonly redCardsAway?: number;
  readonly homeAlreadyHit2GoalLead?: boolean;
  readonly awayAlreadyHit2GoalLead?: boolean;

  readonly corePHome?: number;
  readonly corePDraw?: number;
  readonly corePAway?: number;
  readonly artifact: InPlayEarlyPayoutArtifactV5;
}

export interface SoccerEarlyPayoutAndInPlayResult {
  readonly currentMinute: number;
  readonly remainingLambdaHome: number;
  readonly remainingLambdaAway: number;
  readonly regularFullTime: {
    readonly pHome: number;
    readonly pDraw: number;
    readonly pAway: number;
    readonly fairOddsHome: FairOdds;
    readonly fairOddsDraw: FairOdds;
    readonly fairOddsAway: FairOdds;
  };
  readonly earlyPayout2Goals: {
    readonly pHomeEarlyPayoutWin: number;
    readonly pAwayEarlyPayoutWin: number;
    readonly homeEarlyPayoutLift: number;
    readonly awayEarlyPayoutLift: number;
    readonly pBothSidesTriggerEarlyPayout: number;
    readonly fairOddsHomeEarlyPayout: FairOdds;
    readonly fairOddsAwayEarlyPayout: FairOdds;
  };
  readonly liveTotalsAndNextGoal: {
    readonly expectedFinalTotalGoals: number;
    readonly pOver25FullTime: number;
    readonly pOver35FullTime: number;
    readonly pBttsFullTime: number;
    readonly pNextGoalHome: number;
    readonly pNextGoalAway: number;
    readonly pNoMoreGoals: number;
  };
}

export function evaluateSoccerEarlyPayoutAndInPlay(
  input: SoccerEarlyPayoutAndInPlayInput,
): SoccerEarlyPayoutAndInPlayResult {
  const cfg = input.artifact.soccer;
  const maxG = cfg.max_goals_dp;
  const gSize = maxG + 1;
  const nStates = gSize * gSize * 4;

  const curMin = Math.floor(clamp(input.currentMinute ?? 0, 0, 90));
  const h0 = Math.floor(clamp(input.currentHomeGoals ?? 0, 0, maxG));
  const a0 = Math.floor(clamp(input.currentAwayGoals ?? 0, 0, maxG));
  const redsH = Math.floor(clamp(input.redCardsHome ?? 0, 0, 4));
  const redsA = Math.floor(clamp(input.redCardsAway ?? 0, 0, 4));

  const muH0 = clamp(input.pregameMuHome, 0.05, 7.5);
  const muA0 = clamp(input.pregameMuAway, 0.05, 7.5);

  const redMultH =
    Math.pow(cfg.own_red_card_rate_mult, redsH) * Math.pow(cfg.opp_red_card_rate_mult, redsA);
  const redMultA =
    Math.pow(cfg.own_red_card_rate_mult, redsA) * Math.pow(cfg.opp_red_card_rate_mult, redsH);

  let initMask = 0;
  if (input.homeAlreadyHit2GoalLead || h0 - a0 >= 2) initMask |= 1;
  if (input.awayAlreadyHit2GoalLead || a0 - h0 >= 2) initMask |= 2;

  let dp = new Float64Array(nStates);
  let dpNext = new Float64Array(nStates);
  dp[(h0 * gSize + a0) * 4 + initMask] = 1.0;

  let remLamH = 0.0;
  let remLamA = 0.0;
  const wBuckets = cfg.minute_bucket_weights_6;
  const trailPush = cfg.second_half_trailing_push;
  const useV51Physics =
    cfg.second_half_tied_damping !== undefined || cfg.second_half_lead_openness !== undefined;
  const tiedDamp = cfg.second_half_tied_damping ?? 0.0;
  const leadOpen = cfg.second_half_lead_openness ?? 0.0;
  const tempoPriorW = cfg.tempo_gamma_prior_weight ?? 0.0;

  let liveTempoMult = 1.0;
  if (curMin > 0 && tempoPriorW > 0.0) {
    let elapsedShare = 0.0;
    for (let mm = 0; mm < curMin; mm += 1) {
      elapsedShare += wBuckets[Math.min(5, Math.floor(mm / 15))]! / 15.0;
    }
    const expElapsed = (muH0 + muA0) * elapsedShare;
    liveTempoMult = clamp((tempoPriorW + (h0 + a0)) / Math.max(tempoPriorW + expElapsed, 1e-6), 0.78, 1.28);
  }

  const stepProbs = new Float64Array(30);
  const tiedDm = Math.max(0.65, 1.0 + tiedDamp);
  const trailMult = 1.0 + trailPush;
  const legacyLeadMult = Math.max(0.5, 1.0 - 0.5 * trailPush);
  const writeRegime = (slot: number, dhVal: number, daVal: number): void => {
    const off = slot * 6;
    const p0H = Math.exp(-dhVal);
    const p1H = dhVal * p0H;
    const p0A = Math.exp(-daVal);
    const p1A = daVal * p0A;
    stepProbs[off] = p0H;
    stepProbs[off + 1] = p1H;
    stepProbs[off + 2] = Math.max(0.0, 1.0 - p0H - p1H);
    stepProbs[off + 3] = p0A;
    stepProbs[off + 4] = p1A;
    stepProbs[off + 5] = Math.max(0.0, 1.0 - p0A - p1A);
  };

  for (let m = curMin; m < 90; m += 1) {
    const bIdx = Math.min(5, Math.floor(m / 15));
    const uMin = wBuckets[bIdx]! / 15.0;
    const baseDh = muH0 * uMin * redMultH * liveTempoMult;
    const baseDa = muA0 * uMin * redMultA * liveTempoMult;
    remLamH += baseDh;
    remLamA += baseDa;

    dpNext.fill(0.0);
    const isSecondHalf = m >= 45;
    if (!isSecondHalf) {
      writeRegime(2, baseDh, baseDa);
    } else if (useV51Physics) {
      writeRegime(2, baseDh * tiedDm, baseDa * tiedDm);
      const open1 = 1.0 + leadOpen;
      const open2 = 1.0 + leadOpen * 2;
      writeRegime(1, baseDh * (open1 * trailMult), baseDa * open1);
      writeRegime(3, baseDh * open1, baseDa * (open1 * trailMult));
      writeRegime(0, baseDh * (open2 * trailMult), baseDa * open2);
      writeRegime(4, baseDh * open2, baseDa * (open2 * trailMult));
    } else {
      writeRegime(2, baseDh, baseDa);
      writeRegime(1, baseDh * trailMult, baseDa * legacyLeadMult);
      writeRegime(3, baseDh * legacyLeadMult, baseDa * trailMult);
    }

    for (let h = 0; h < gSize; h += 1) {
      const nh0 = h;
      const nh1 = h + 1 < maxG ? h + 1 : maxG;
      const nh2 = h + 2 < maxG ? h + 2 : maxG;
      const rowBase = h * gSize;
      for (let a = 0; a < gSize; a += 1) {
        const baseCell = (rowBase + a) * 4;
        const p0 = dp[baseCell]!;
        const p1 = dp[baseCell + 1]!;
        const p2 = dp[baseCell + 2]!;
        const p3 = dp[baseCell + 3]!;
        if (p0 + p1 + p2 + p3 <= 1e-18) continue;

        let slot = 2;
        if (isSecondHalf) {
          const diff = h - a;
          if (diff < 0) slot = useV51Physics && diff <= -2 ? 0 : 1;
          else if (diff > 0) slot = useV51Physics && diff >= 2 ? 4 : 3;
        }
        const off = slot * 6;
        const p0H = stepProbs[off]!;
        const p1H = stepProbs[off + 1]!;
        const p2H = stepProbs[off + 2]!;
        const p0A = stepProbs[off + 3]!;
        const p1A = stepProbs[off + 4]!;
        const p2A = stepProbs[off + 5]!;

        const na0 = a;
        const na1 = a + 1 < maxG ? a + 1 : maxG;
        const na2 = a + 2 < maxG ? a + 2 : maxG;

        for (let mask = 0; mask < 4; mask += 1) {
          const pState = mask === 0 ? p0 : mask === 1 ? p1 : mask === 2 ? p2 : p3;
          if (pState <= 1e-18) continue;

          for (let gh = 0; gh <= 2; gh += 1) {
            const phg = gh === 0 ? p0H : gh === 1 ? p1H : p2H;
            if (phg <= 0.0) continue;
            const nh = gh === 0 ? nh0 : gh === 1 ? nh1 : nh2;
            const nhRow = nh * gSize;
            for (let ga = 0; ga <= 2; ga += 1) {
              const pag = ga === 0 ? p0A : ga === 1 ? p1A : p2A;
              if (pag <= 0.0) continue;
              const na = ga === 0 ? na0 : ga === 1 ? na1 : na2;
              let nMask = mask;
              if (nh - na >= 2) nMask |= 1;
              if (na - nh >= 2) nMask |= 2;
              const dst = (nhRow + na) * 4 + nMask;
              dpNext[dst] = dpNext[dst]! + pState * phg * pag;
            }
          }
        }
      }
    }
    const tmp = dp;
    dp = dpNext;
    dpNext = tmp;
  }

  let pHome = 0.0;
  let pDraw = 0.0;
  let pAway = 0.0;
  let pHomeEp = 0.0;
  let pAwayEp = 0.0;
  let pHomeLiftOnly = 0.0;
  let pAwayLiftOnly = 0.0;
  let pBothEp = 0.0;
  let expTot = 0.0;
  let pOver25 = 0.0;
  let pOver35 = 0.0;
  let pBtts = 0.0;

  for (let h = 0; h < gSize; h += 1) {
    for (let a = 0; a < gSize; a += 1) {
      const baseCell = (h * gSize + a) * 4;
      for (let mask = 0; mask < 4; mask += 1) {
        const p = dp[baseCell + mask]!;
        if (p <= 0.0) continue;
        if (h > a) pHome += p;
        else if (h === a) pDraw += p;
        else pAway += p;

        if ((mask & 1) !== 0 || h > a) pHomeEp += p;
        if ((mask & 2) !== 0 || a > h) pAwayEp += p;
        if ((mask & 1) !== 0 && h <= a) pHomeLiftOnly += p;
        if ((mask & 2) !== 0 && a <= h) pAwayLiftOnly += p;
        if ((mask & 3) === 3) pBothEp += p;

        const tot = h + a;
        expTot += tot * p;
        if (tot >= 3) pOver25 += p;
        if (tot >= 4) pOver35 += p;
        if (h >= 1 && a >= 1) pBtts += p;
      }
    }
  }

  let outPHome = pHome;
  let outPDraw = pDraw;
  let outPAway = pAway;
  let outPHomeEp = Math.max(pHome, pHomeEp);
  let outPAwayEp = Math.max(pAway, pAwayEp);
  if (
    curMin === 0 &&
    typeof input.corePHome === "number" &&
    Number.isFinite(input.corePHome) &&
    typeof input.corePAway === "number" &&
    Number.isFinite(input.corePAway)
  ) {
    outPHome = clamp(input.corePHome, 0.001, 0.999);
    outPAway = clamp(input.corePAway, 0.001, 0.999);
    outPDraw =
      typeof input.corePDraw === "number" && Number.isFinite(input.corePDraw)
        ? clamp(input.corePDraw, 0.001, 0.999)
        : Math.max(0.0, 1.0 - outPHome - outPAway);
    outPHomeEp = clamp(outPHome + Math.max(0.0, pHomeLiftOnly), outPHome, 0.999);
    outPAwayEp = clamp(outPAway + Math.max(0.0, pAwayLiftOnly), outPAway, 0.999);
  }

  const remSum = remLamH + remLamA;
  const pNoMore = Math.exp(-remSum);
  const pNextH = remSum > 1e-12 ? (1.0 - pNoMore) * (remLamH / remSum) : 0.0;
  const pNextA = remSum > 1e-12 ? (1.0 - pNoMore) * (remLamA / remSum) : 0.0;

  const phC = clamp(outPHome, 0.001, 0.999);
  const pdC = clamp(outPDraw, 0.001, 0.999);
  const paC = clamp(outPAway, 0.001, 0.999);
  const phEpC = clamp(Math.max(outPHome, outPHomeEp), 0.001, 0.999);
  const paEpC = clamp(Math.max(outPAway, outPAwayEp), 0.001, 0.999);

  return Object.freeze({
    currentMinute: curMin,
    remainingLambdaHome: remLamH,
    remainingLambdaAway: remLamA,
    regularFullTime: Object.freeze({
      pHome: outPHome,
      pDraw: outPDraw,
      pAway: outPAway,
      fairOddsHome: probabilityToFairOdds(phC),
      fairOddsDraw: probabilityToFairOdds(pdC),
      fairOddsAway: probabilityToFairOdds(paC),
    }),
    earlyPayout2Goals: Object.freeze({
      pHomeEarlyPayoutWin: phEpC,
      pAwayEarlyPayoutWin: paEpC,
      homeEarlyPayoutLift: Math.max(0.0, phEpC - outPHome),
      awayEarlyPayoutLift: Math.max(0.0, paEpC - outPAway),
      pBothSidesTriggerEarlyPayout: pBothEp,
      fairOddsHomeEarlyPayout: probabilityToFairOdds(phEpC),
      fairOddsAwayEarlyPayout: probabilityToFairOdds(paEpC),
    }),
    liveTotalsAndNextGoal: Object.freeze({
      expectedFinalTotalGoals: expTot,
      pOver25FullTime: pOver25,
      pOver35FullTime: pOver35,
      pBttsFullTime: pBtts,
      pNextGoalHome: pNextH,
      pNextGoalAway: pNextA,
      pNoMoreGoals: pNoMore,
    }),
  });
}

export interface PointsSportEarlyPayoutResult {
  readonly sport: "nfl" | "nba" | "mlb";
  readonly triggerLead: number;
  readonly pHomeRegularWin: number;
  readonly pAwayRegularWin: number;
  readonly pHomeEarlyPayoutWin: number;
  readonly pAwayEarlyPayoutWin: number;
  readonly homeEarlyPayoutLift: number;
  readonly awayEarlyPayoutLift: number;
  readonly fairOddsHomeEarlyPayout: FairOdds;
  readonly fairOddsAwayEarlyPayout: FairOdds;
}

export function evaluatePointsSportEarlyPayout(params: {
  readonly sport: "nfl" | "nba" | "mlb";
  readonly pHomeWin: number;
  readonly artifact: InPlayEarlyPayoutArtifactV5;
}): PointsSportEarlyPayoutResult {
  const spCfg = params.artifact.points_sports_early_payout[params.sport];
  const pH = clamp(params.pHomeWin, 0.002, 0.998);
  const pA = 1.0 - pH;
  const sigma = spCfg.sigma_margin;
  const bEff = spCfg.effective_barrier;

  const muH = sigma * acklamNormalQuantile(pH);
  const muA = -muH;

  const logTermH = clamp((2.0 * muH * bEff) / (sigma * sigma), -40.0, 40.0);
  const liftH = Math.exp(logTermH) * normalCdf((-2.0 * bEff - muH) / sigma);

  const logTermA = clamp((2.0 * muA * bEff) / (sigma * sigma), -40.0, 40.0);
  const liftA = Math.exp(logTermA) * normalCdf((-2.0 * bEff - muA) / sigma);

  const pHEp = clamp(pH + Math.max(0.0, liftH), pH, 0.999);
  const pAEp = clamp(pA + Math.max(0.0, liftA), pA, 0.999);

  return Object.freeze({
    sport: params.sport,
    triggerLead: spCfg.trigger_lead,
    pHomeRegularWin: pH,
    pAwayRegularWin: pA,
    pHomeEarlyPayoutWin: pHEp,
    pAwayEarlyPayoutWin: pAEp,
    homeEarlyPayoutLift: pHEp - pH,
    awayEarlyPayoutLift: pAEp - pA,
    fairOddsHomeEarlyPayout: probabilityToFairOdds(pHEp),
    fairOddsAwayEarlyPayout: probabilityToFairOdds(pAEp),
  });
}

export interface NflInPlayStateResult {
  readonly secondsRemaining: number;
  readonly currentScoreDiffHome: number;
  readonly liveExpectedFinalMargin: number;
  readonly liveExpectedFinalTotal: number;
  readonly pHomeWinLive: number;
  readonly pAwayWinLive: number;
  readonly earlyPayout17AlreadyTriggeredHome: boolean;
  readonly earlyPayout17AlreadyTriggeredAway: boolean;
  readonly fairOddsHomeLive: FairOdds;
  readonly fairOddsAwayLive: FairOdds;
}

export function evaluateNflInPlayState(params: {
  readonly secondsRemaining: number;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly pregameExpectedMargin: number;
  readonly pregameExpectedTotal: number;
  readonly possession?: "home" | "away" | "neutral";
  readonly artifact: InPlayEarlyPayoutArtifactV5;
}): NflInPlayStateResult {
  const cfg = params.artifact.nfl_inplay;
  const secRem = clamp(params.secondsRemaining, 0.0, 3600.0);
  const tau = secRem / 3600.0;
  const curDiff = params.homeScore - params.awayScore;
  const curTot = params.homeScore + params.awayScore;

  const possAdj =
    params.possession === "home"
      ? cfg.possession_value_points
      : params.possession === "away"
        ? -cfg.possession_value_points
        : 0.0;
  const effPoss = possAdj * Math.pow(tau, 0.25);

  const liveExpMargin = curDiff + tau * params.pregameExpectedMargin + effPoss;
  const liveExpTotal = curTot + tau * params.pregameExpectedTotal + Math.abs(effPoss) * 0.35;
  const sigmaRem = Math.max(0.65, cfg.sigma_full_game * Math.sqrt(Math.max(tau, 1e-4)));

  const pHomeWin =
    secRem <= 0.0
      ? curDiff > 0
        ? 0.999
        : curDiff < 0
          ? 0.001
          : 0.5
      : clamp(normalCdf(liveExpMargin / sigmaRem), 0.001, 0.999);
  const pAwayWin = 1.0 - pHomeWin;

  return Object.freeze({
    secondsRemaining: secRem,
    currentScoreDiffHome: curDiff,
    liveExpectedFinalMargin: liveExpMargin,
    liveExpectedFinalTotal: liveExpTotal,
    pHomeWinLive: pHomeWin,
    pAwayWinLive: pAwayWin,
    earlyPayout17AlreadyTriggeredHome: curDiff >= 17,
    earlyPayout17AlreadyTriggeredAway: -curDiff >= 17,
    fairOddsHomeLive: probabilityToFairOdds(pHomeWin),
    fairOddsAwayLive: probabilityToFairOdds(pAwayWin),
  });
}

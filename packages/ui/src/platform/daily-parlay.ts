import {
  asMarketKey,
  isTier1League,
  sportScoringUnit,
  type LeagueId,
} from "@pitchlab/contracts/client";
import {
  decimalToAmericanInt,
  isPickUnlocked,
  pickReferenceDecimal,
} from "./access-guard";
import { sportOf, UPCOMING, type SportId } from "./club/home/home-model";
import {
  checkParlayCompatibility,
  clampParlayEdgePts,
  computeParlaySummary,
  isParlayPickOutlier,
  MAX_PARLAY_LEGS,
  maxSameMarketLegsFor,
  parlayMarketDiversityKey,
} from "./parlay-engine";
import type {
  MatchPick,
  ParlayLeg,
  PlatformGame,
  PlatformMarketRow,
  RiskBand,
  ViewerRole,
} from "./types";

export type DailyParlayMode = RiskBand | "objetivo";

export interface TargetOddsRange {
  min: number;
  target: number;
  max: number;
}

export type ParlayTargetPresetId = "libre" | "3x" | "5x" | "8x";

export interface ParlayTargetPresetSpec {
  id: ParlayTargetPresetId;
  label: string;
  range: TargetOddsRange | null;
  minLegDecimal: number;
}

export const PARLAY_TARGET_PRESETS: ReadonlyArray<ParlayTargetPresetSpec> = [
  { id: "libre", label: "Libre", range: null, minLegDecimal: 1.01 },
  {
    id: "3x",
    label: "~3.0×",
    range: { min: 2.2, target: 3.0, max: 4.0 },
    minLegDecimal: 1.25,
  },
  {
    id: "5x",
    label: "~5.0×",
    range: { min: 3.0, target: 5.0, max: 7.0 },
    minLegDecimal: 1.4,
  },
  {
    id: "8x",
    label: "~8.0×",
    range: { min: 5.5, target: 8.0, max: 11.0 },
    minLegDecimal: 1.5,
  },
];

export interface DailyParlayStyleSpec {
  risk: DailyParlayMode;
  label: string;
  minLegs: number;
  maxLegs: number;
  minProbability: number;
  minLegDecimal?: number;
  targetRange?: TargetOddsRange;
  ruleHint: string;
}

export const DAILY_PARLAY_STYLE_SPECS: Readonly<Record<RiskBand, DailyParlayStyleSpec>> = {
  conservador: {
    risk: "conservador",
    label: "Conservador",
    minLegs: 2,
    maxLegs: 3,
    minProbability: 0.7,
    ruleHint: "2–3 selecciones con 70 % o más de probabilidad.",
  },
  medio: {
    risk: "medio",
    label: "Medio",
    minLegs: 3,
    maxLegs: 4,
    minProbability: 0.55,
    ruleHint: "3–4 selecciones equilibradas con 55 % o más.",
  },
  arriesgado: {
    risk: "arriesgado",
    label: "Arriesgado",
    minLegs: 4,
    maxLegs: 6,
    minProbability: 0,
    ruleHint: "4–6 selecciones buscando mayor momio combinado.",
  },
};

export const DAILY_PARLAY_MODE_SPECS: Readonly<Record<DailyParlayMode, DailyParlayStyleSpec>> = {
  ...DAILY_PARLAY_STYLE_SPECS,
  objetivo: {
    risk: "objetivo",
    label: "Objetivo 5.0×",
    minLegs: 4,
    maxLegs: 4,
    minProbability: 0.52,
    minLegDecimal: 1.4,
    targetRange: { min: 3.0, target: 5.0, max: 7.0 },
    ruleHint:
      "4 selecciones, una por partido, ≥ 52 % cada una (cuota mín. 1.40); busca momio justo entre 3.0 y 7.0.",
  },
};

export const DAILY_PARLAY_STYLES: readonly RiskBand[] = [
  "conservador",
  "medio",
  "arriesgado",
];

export const DAILY_PARLAY_MODES: readonly DailyParlayMode[] = [
  "conservador",
  "medio",
  "arriesgado",
  "objetivo",
];

export interface DailyParlayResult {
  dayId: string;
  risk: DailyParlayMode;
  status: "ready" | "insufficient";
  minLegs: number;
  maxLegs: number;
  minProbability: number;
  legs: ParlayLeg[];
  combinedProbability: number;
  fairDecimal: number;
  fairAmerican: number;
  bookDecimal: number;
  hasCapturedBookOdds?: boolean;
  emptyReason?: string;
}

export type GradedParlayOutcome = "hit" | "miss" | "pending" | "insufficient";

export interface GradedDailyParlayEntry {
  dayId: string;
  risk: DailyParlayMode;
  parlay: DailyParlayResult;
  outcome: GradedParlayOutcome;
  hitLegs: number;
  missLegs: number;
  pendingLegs: number;
}

export interface GradedDailyParlayDay {
  dayId: string;
  finishedGamesCount: number;
  entries: GradedDailyParlayEntry[];
}

export type PersonalParlayScope =
  | { kind: "all" }
  | { kind: "sport"; sport: SportId }
  | { kind: "league"; league: LeagueId };

export interface PersonalQuickParlayResult {
  status: "ready" | "partial" | "insufficient";
  risk: RiskBand;
  targetPreset?: ParlayTargetPresetId;
  requestedCount: number;
  legs: ParlayLeg[];
  combinedProbability: number;
  fairDecimal: number;
  fairAmerican: number;
  bookDecimal: number;
  hasCapturedBookOdds?: boolean;
  message?: string;
}

export interface TargetOddsParlayOptions {
  games: readonly PlatformGame[];
  dayId?: string;
  legCount?: number;
  minLegProbability?: number;
  minLegDecimal?: number;
  targetRange?: TargetOddsRange;
  scope?: PersonalParlayScope;
  viewerRole?: ViewerRole;
}

export interface TargetOddsParlayResult {
  status: "ready" | "insufficient";
  legCount: number;
  minLegProbability: number;
  minLegDecimal: number;
  targetRange: TargetOddsRange;
  legs: ParlayLeg[];
  combinedProbability: number;
  fairDecimal: number;
  fairAmerican: number;
  bookDecimal: number;
  hasCapturedBookOdds: boolean;
  eligibleGamesCount: number;
  emptyReason?: string;
}

function roundDecimal(val: number): number {
  return Math.max(1.01, Math.round(val * 100) / 100);
}

function summarizeIndependentLegs(legs: readonly ParlayLeg[]): {
  combinedProbability: number;
  fairDecimal: number;
  fairAmerican: number;
  bookDecimal: number;
  hasCapturedBookOdds: boolean;
} {
  if (legs.length === 0) {
    return {
      combinedProbability: 0,
      fairDecimal: 0,
      fairAmerican: 0,
      bookDecimal: 0,
      hasCapturedBookOdds: false,
    };
  }
  let combinedProbability = 1;
  let bookDecimal = 1;
  let hasCapturedBookOdds = false;
  for (const { pick } of legs) {
    combinedProbability *= pick.p;
    bookDecimal *= pickReferenceDecimal(pick);
    if (pick.marketDecimal !== null && Number.isFinite(pick.marketDecimal) && pick.marketDecimal > 1) {
      hasCapturedBookOdds = true;
    }
  }
  const fairDecimal = combinedProbability > 0 ? roundDecimal(1 / combinedProbability) : 0;
  return {
    combinedProbability,
    fairDecimal,
    fairAmerican: fairDecimal > 0 ? decimalToAmericanInt(fairDecimal) : 0,
    bookDecimal: roundDecimal(bookDecimal),
    hasCapturedBookOdds,
  };
}
interface CandidateItem {
  game: PlatformGame;
  pick: MatchPick;
  score: number;
}
function scoreDailyPick(game: PlatformGame, pick: MatchPick, risk: RiskBand): number {
  const boundedEdge = clampParlayEdgePts(pick.edgePts);
  const tier1Bonus = isTier1League(game.league) ? 4 : 0;
  const calibratedBonus = game.spacetime?.outlookDriven ? 3 : 0;
  const primaryBonus = pick.category === "principal" ? 5 : 0;
  if (risk === "conservador") {
    return (
      pick.p * 100 +
      (pick.category === "conservador" || pick.category === "principal" ? 3 : 0) +
      boundedEdge * 0.4 +
      tier1Bonus * 0.5 +
      calibratedBonus * 0.5 +
      (pick.confidenceScore ?? 0) * 0.02
    );
  }
  if (risk === "medio") {
    const bandBonus =
      pick.risk === "medio" ? 18 : pick.risk === "conservador" ? 9 : 0;
    return (
      bandBonus +
      primaryBonus +
      tier1Bonus +
      calibratedBonus +
      pick.p * 32 +
      boundedEdge * 2.5 +
      (pick.confidenceScore ?? 0) * 0.1
    );
  }
  const bandBonus =
    pick.risk === "arriesgado" ? 24 : pick.risk === "medio" ? 10 : 0;
  return (
    bandBonus +
    primaryBonus +
    tier1Bonus +
    calibratedBonus +
    (1 - Math.abs(0.46 - pick.p)) * 24 +
    boundedEdge * 3.8 +
    (pick.confidenceScore ?? 0) * 0.12
  );
}
function compareCandidatesDeterministic(a: CandidateItem, b: CandidateItem, risk: RiskBand): number {
  if (b.score !== a.score) return b.score - a.score;
  if (risk === "arriesgado") {
    if (b.pick.fairDecimal !== a.pick.fairDecimal) {
      return b.pick.fairDecimal - a.pick.fairDecimal;
    }
  } else if (b.pick.p !== a.pick.p) {
    return b.pick.p - a.pick.p;
  }
  const koCmp = a.game.kickoffUtc.localeCompare(b.game.kickoffUtc);
  if (koCmp !== 0) return koCmp;
  const gCmp = a.game.id.localeCompare(b.game.id);
  if (gCmp !== 0) return gCmp;
  if (a.pick.slotIndex !== b.pick.slotIndex) return a.pick.slotIndex - b.pick.slotIndex;
  return a.pick.id.localeCompare(b.pick.id);
}
function canAddSinglePerGame(selected: readonly ParlayLeg[], candidate: MatchPick): boolean {
  if (candidate.isRedacted) return false;
  if (selected.length >= 6) return false;
  for (const leg of selected) {
    if (leg.pick.id === candidate.id || leg.pick.gameId === candidate.gameId) {
      return false;
    }
  }
  return true;
}
function matchesPersonalScope(game: PlatformGame, scope: PersonalParlayScope): boolean {
  if (scope.kind === "all") return true;
  if (scope.kind === "sport") return sportOf(game) === scope.sport;
  return game.league === scope.league;
}
function conflictGroupFromRow(row: PlatformMarketRow): MatchPick["conflictGroup"] {
  const m = row.market.toLowerCase();
  const s = row.selection.toLowerCase();
  const l = row.label.toLowerCase();
  if (m.includes("btts") || l.includes("ambos anotan")) {
    return s.includes("no") || l.includes("no") ? "btts_no" : "btts_yes";
  }
  if (m.includes("total") || l.includes("más de") || l.includes("menos de")) {
    return s.includes("under") || l.includes("menos de") ? "under_total" : "over_total";
  }
  if (s === "draw" || l === "empate") return "draw_side";
  if (s.includes("home") || s === "1x") return "home_side";
  if (s.includes("away") || s === "x2") return "away_side";
  return "independent";
}
const FALLBACK_TOTAL_UNIT_RE =
  /\b(goles?|puntos?|carreras?|c[oó]rners?|faltas?|tarjetas?|tiros?|remates?)\b/i;

function normalizeFallbackRowLabel(game: PlatformGame, row: PlatformMarketRow): string {
  const m = row.market.toLowerCase();
  if (
    m !== "totals" &&
    m !== "team_totals" &&
    !m.startsWith("totals_") &&
    !m.endsWith("_totals")
  ) {
    return row.label;
  }
  const trimmed = row.label.trim();
  if (FALLBACK_TOTAL_UNIT_RE.test(trimmed)) return trimmed;
  const unit = sportScoringUnit(game.sport).plural;
  if (/^(más|menos)$/i.test(trimmed) && typeof row.line === "number" && Number.isFinite(row.line)) {
    return `${trimmed} de ${row.line} ${unit}`;
  }
  return `${trimmed} ${unit}`;
}
function fallbackPickFromMarketRow(game: PlatformGame, row: PlatformMarketRow, idx: number): MatchPick {
  const fairDecimal = Math.max(1.01, roundDecimal(row.fairDecimal || 1 / Math.max(0.01, row.p)));
  const marketDecimal =
    typeof row.currentDecimal === "number" && Number.isFinite(row.currentDecimal) && row.currentDecimal > 1
      ? roundDecimal(row.currentDecimal)
      : null;
  return {
    id: `${game.id}__mkt__${encodeURIComponent(row.group)}__${encodeURIComponent(row.selection)}`,
    gameId: game.id,
    league: game.league,
    leagueLabel: game.leagueLabel,
    matchLabel: `${game.home.shortName} vs ${game.away.shortName}`,
    kickoffLocal: game.kickoffLocal,
    gameStatus: game.status,
    slotIndex: 50 + idx,
    category: "tactico",
    categoryLabel: row.group,
    risk: "medio",
    engineKey: game.sport === "american-football" || game.sport === "basketball" ? "minkowski" : "tachyon",
    engineName: "PitchLab Spacetime Suite",
    marketGroup: row.group,
    selectionKey: row.selection,
    market: asMarketKey(row.market),
    ...(row.line !== undefined ? { line: row.line } : {}),
    conflictGroup: conflictGroupFromRow(row),
    label: normalizeFallbackRowLabel(game, row),
    rationale: `Línea del partido (${row.group}): ${Math.round(row.p * 100)} % de probabilidad.`,
    p: row.p,
    fairDecimal,
    fairAmerican: decimalToAmericanInt(fairDecimal),
    marketDecimal,
    marketAmerican: marketDecimal === null ? null : decimalToAmericanInt(marketDecimal),
    marketBookLabel: row.quoteBookLabel ?? null,
    marketCapturedAtUtc: row.quoteCapturedAtUtc ?? null,
    edgePts: row.edgePts ?? null,
    confidenceScore: game.confidenceScore ?? null,
    suggestedUnits: 1,
    result: null,
    isRedacted: false,
  };
}
function selectTopGameCandidates(
  game: PlatformGame,
  minLegProbability: number,
  minLegDecimal: number,
  idealLegDecimal: number,
  viewerRole: ViewerRole,
): MatchPick[] {
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const pool: MatchPick[] = [];
  const pushIfEligible = (pick: MatchPick) => {
    if (pick.isRedacted || !isPickUnlocked(pick, game.status, viewerRole)) return;
    if (pick.market === "correct_score") return;
    if (isParlayPickOutlier(pick)) return;
    if (!Number.isFinite(pick.p) || pick.p < minLegProbability || pick.p >= 0.99) return;
    const refDec = pickReferenceDecimal(pick);
    if (!Number.isFinite(refDec) || refDec < minLegDecimal) return;
    if (seenIds.has(pick.id)) return;
    const semanticKey = `${pick.market ?? ""}:${pick.selectionKey}:${pick.line ?? ""}`;
    if (seenKeys.has(semanticKey)) return;
    seenIds.add(pick.id);
    seenKeys.add(semanticKey);
    pool.push(pick);
  };
  for (const pick of game.picks) pushIfEligible(pick);
  for (const pick of game.parlayCandidates ?? []) pushIfEligible(pick);
  if (viewerRole !== "visitor" || game.status === "FT") {
    for (let i = 0; i < game.markets.length; i += 1) {
      const row = game.markets[i]!;
      if (
        row.market === "correct_score" ||
        row.market === "corners_total" ||
        row.market === "fouls_total" ||
        row.market === "yellow_total"
      ) {
        continue;
      }
      if (!Number.isFinite(row.p) || row.p < minLegProbability || row.p >= 0.99) {
        continue;
      }
      const rowMarketDec =
        typeof row.currentDecimal === "number" &&
        Number.isFinite(row.currentDecimal) &&
        row.currentDecimal > 1
          ? roundDecimal(row.currentDecimal)
          : null;
      const rowFairDec = Math.max(
        1.01,
        roundDecimal(row.fairDecimal || 1 / Math.max(0.01, row.p)),
      );
      const rowRefDec = rowMarketDec ?? rowFairDec;
      if (!Number.isFinite(rowRefDec) || rowRefDec < minLegDecimal) {
        continue;
      }
      pushIfEligible(fallbackPickFromMarketRow(game, row, i));
    }
  }
  if (pool.length === 0) return [];
  const sortedByProb = [...pool].sort((a, b) => {
    if (Math.abs(b.p - a.p) > 1e-6) return b.p - a.p;
    const edgeDiff = clampParlayEdgePts(b.edgePts) - clampParlayEdgePts(a.edgePts);
    if (Math.abs(edgeDiff) > 1e-6) return edgeDiff;
    const distDiff =
      Math.abs(pickReferenceDecimal(a) - idealLegDecimal) -
      Math.abs(pickReferenceDecimal(b) - idealLegDecimal);
    if (Math.abs(distDiff) > 1e-6) return distDiff;
    return a.id.localeCompare(b.id);
  });
  const first = sortedByProb[0]!;
  if (sortedByProb.length === 1) return [first];

  const firstRef = pickReferenceDecimal(first);
  const diverseAlt = sortedByProb
    .slice(1)
    .sort((a, b) => {
      const aSpread = pickReferenceDecimal(a) >= firstRef + 0.12 ? 1 : 0;
      const bSpread = pickReferenceDecimal(b) >= firstRef + 0.12 ? 1 : 0;
      if (bSpread !== aSpread) return bSpread - aSpread;
      const distA = Math.abs(pickReferenceDecimal(a) - idealLegDecimal);
      const distB = Math.abs(pickReferenceDecimal(b) - idealLegDecimal);
      if (Math.abs(distA - distB) > 0.08) return distA - distB;
      if (Math.abs(b.p - a.p) > 1e-6) return b.p - a.p;
      return a.id.localeCompare(b.id);
    })[0];
  return diverseAlt && diverseAlt.id !== first.id ? [first, diverseAlt] : [first];
}

export function buildTargetOddsParlay(
  options: TargetOddsParlayOptions,
): TargetOddsParlayResult {
  const {
    games,
    dayId,
    legCount: rawLegCount = 4,
    minLegProbability = 0.52,
    minLegDecimal = 1.35,
    targetRange = { min: 3.0, target: 5.0, max: 7.0 },
    scope = { kind: "all" },
    viewerRole = "member",
  } = options;
  const legCount = Math.max(2, Math.round(rawLegCount));
  const minPct = Math.round(minLegProbability * 100);
  const idealLegDecimal = Math.pow(targetRange.target, 1 / legCount);
  const filteredGames = games
    .filter((g) => {
      if (dayId !== undefined) {
        if (g.dayId !== dayId) return false;
      } else if (g.status === "FT" || g.status === "LIVE") {
        return false;
      }
      return matchesPersonalScope(g, scope);
    })
    .slice()
    .sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc) || a.id.localeCompare(b.id));
  const perGameBuckets: Array<{ game: PlatformGame; candidates: MatchPick[]; topProb: number }> = [];
  for (const game of filteredGames) {
    const candidates = selectTopGameCandidates(
      game,
      minLegProbability,
      minLegDecimal,
      idealLegDecimal,
      viewerRole,
    );
    if (candidates.length > 0) {
      perGameBuckets.push({
        game,
        candidates,
        topProb: candidates[0]!.p,
      });
    }
  }
  const eligibleGamesCount = perGameBuckets.length;
  if (eligibleGamesCount < legCount) {
    return {
      status: "insufficient",
      legCount,
      minLegProbability,
      minLegDecimal,
      targetRange,
      legs: [],
      combinedProbability: 0,
      fairDecimal: 0,
      fairAmerican: 0,
      bookDecimal: 0,
      hasCapturedBookOdds: false,
      eligibleGamesCount,
      emptyReason: `Solo ${eligibleGamesCount} ${eligibleGamesCount === 1 ? "partido cumple" : "partidos cumplen"} ≥ ${minPct} % con momio ≥ ${minLegDecimal.toFixed(2)}; se necesitan ${legCount}.`,
    };
  }
  const insufficientRangeResult = (rangeNote: string): TargetOddsParlayResult => ({
    status: "insufficient",
    legCount,
    minLegProbability,
    minLegDecimal,
    targetRange,
    legs: [],
    combinedProbability: 0,
    fairDecimal: 0,
    fairAmerican: 0,
    bookDecimal: 0,
    hasCapturedBookOdds: false,
    eligibleGamesCount,
    emptyReason: `Ninguna combinación de ${legCount} partidos con ≥ ${minPct} % alcanza la cuota objetivo ${targetRange.min.toFixed(1)}–${targetRange.max.toFixed(1)}.${rangeNote}`,
  });
  if (legCount > MAX_PARLAY_LEGS) {
    return insufficientRangeResult("");
  }
  const maxPoolGames =
    legCount === 6 ? 9 : legCount === 5 ? 11 : 14;
  const searchPool = perGameBuckets
    .slice()
    .sort((a, b) => {
      if (Math.abs(b.topProb - a.topProb) > 1e-6) return b.topProb - a.topProb;
      return a.game.kickoffUtc.localeCompare(b.game.kickoffUtc) || a.game.id.localeCompare(b.game.id);
    })
    .slice(0, maxPoolGames);
  interface FlatTargetCandidate {
    readonly pick: MatchPick;
    readonly p: number;
    readonly refDec: number;
    readonly hasBook: boolean;
    readonly edgePts: number;
    readonly divId: number;
    readonly id: string;
    readonly gameId: string;
  }
  const divKeyMap = new Map<string, number>();
  let nextDivId = 0;
  const seenCrossGameIds = new Set<string>();
  const seenCrossPickIds = new Set<string>();
  let allDistinct = true;
  const requirePreMatchCompat = dayId === undefined;
  const flatBuckets: FlatTargetCandidate[][] = [];
  for (let i = 0; i < searchPool.length; i += 1) {
    const bucket = searchPool[i]!;
    const flatCands: FlatTargetCandidate[] = [];
    const bucketGameIds = new Set<string>();
    const bucketPickIds = new Set<string>();
    for (let j = 0; j < bucket.candidates.length; j += 1) {
      const pick = bucket.candidates[j]!;
      if (pick.isRedacted) continue;
      if (
        requirePreMatchCompat &&
        (pick.gameStatus === "FT" ||
          pick.gameStatus === "LIVE" ||
          !Number.isFinite(pick.p) ||
          pick.p <= 0.01 ||
          pick.p >= 0.99 ||
          pick.fairDecimal <= 1.01)
      ) {
        continue;
      }
      const divKey = parlayMarketDiversityKey(pick);
      let divId = divKeyMap.get(divKey);
      if (divId === undefined) {
        divId = nextDivId;
        nextDivId += 1;
        divKeyMap.set(divKey, divId);
      }
      if (seenCrossGameIds.has(pick.gameId) || seenCrossPickIds.has(pick.id)) {
        allDistinct = false;
      }
      bucketGameIds.add(pick.gameId);
      bucketPickIds.add(pick.id);
      flatCands.push({
        pick,
        p: pick.p,
        refDec: pickReferenceDecimal(pick),
        hasBook:
          pick.marketDecimal !== null &&
          Number.isFinite(pick.marketDecimal) &&
          pick.marketDecimal > 1,
        edgePts: clampParlayEdgePts(pick.edgePts),
        divId,
        id: pick.id,
        gameId: pick.gameId,
      });
    }
    if (flatCands.length > 0) {
      for (const gid of bucketGameIds) seenCrossGameIds.add(gid);
      for (const pid of bucketPickIds) seenCrossPickIds.add(pid);
      flatBuckets.push(flatCands);
    }
  }
  const poolLen = flatBuckets.length;
  if (poolLen < legCount) {
    return insufficientRangeResult("");
  }
  const stride = legCount + 1;
  const tableSize = (poolLen + 1) * stride;
  const suffixMaxProb = new Float64Array(tableSize);
  const suffixMinProb = new Float64Array(tableSize);
  const suffixMaxBook = new Float64Array(tableSize);
  const suffixMinBook = new Float64Array(tableSize);
  const suffixMaxEdge = new Float64Array(tableSize);
  suffixMinProb.fill(Number.POSITIVE_INFINITY);
  suffixMinBook.fill(Number.POSITIVE_INFINITY);
  suffixMaxEdge.fill(Number.NEGATIVE_INFINITY);
  for (let i = 0; i <= poolLen; i += 1) {
    const base = i * stride;
    suffixMaxProb[base] = 1;
    suffixMinProb[base] = 1;
    suffixMaxBook[base] = 1;
    suffixMinBook[base] = 1;
    suffixMaxEdge[base] = 0;
  }
  for (let i = poolLen - 1; i >= 0; i -= 1) {
    const cands = flatBuckets[i]!;
    let bMaxP = 0;
    let bMinP = Number.POSITIVE_INFINITY;
    let bMaxB = 0;
    let bMinB = Number.POSITIVE_INFINITY;
    let bMaxE = Number.NEGATIVE_INFINITY;
    for (let j = 0; j < cands.length; j += 1) {
      const c = cands[j]!;
      if (c.p > bMaxP) bMaxP = c.p;
      if (c.p < bMinP) bMinP = c.p;
      if (c.refDec > bMaxB) bMaxB = c.refDec;
      if (c.refDec < bMinB) bMinB = c.refDec;
      if (c.edgePts > bMaxE) bMaxE = c.edgePts;
    }
    const curBase = i * stride;
    const nextBase = (i + 1) * stride;
    for (let r = 1; r <= legCount; r += 1) {
      const takeMaxP = bMaxP * suffixMaxProb[nextBase + r - 1]!;
      const skipMaxP = suffixMaxProb[nextBase + r]!;
      suffixMaxProb[curBase + r] = takeMaxP > skipMaxP ? takeMaxP : skipMaxP;

      const takeMinP = bMinP * suffixMinProb[nextBase + r - 1]!;
      const skipMinP = suffixMinProb[nextBase + r]!;
      suffixMinProb[curBase + r] = takeMinP < skipMinP ? takeMinP : skipMinP;

      const takeMaxB = bMaxB * suffixMaxBook[nextBase + r - 1]!;
      const skipMaxB = suffixMaxBook[nextBase + r]!;
      suffixMaxBook[curBase + r] = takeMaxB > skipMaxB ? takeMaxB : skipMaxB;

      const takeMinB = bMinB * suffixMinBook[nextBase + r - 1]!;
      const skipMinB = suffixMinBook[nextBase + r]!;
      suffixMinBook[curBase + r] = takeMinB < skipMinB ? takeMinB : skipMinB;

      const takeMaxE = bMaxE + suffixMaxEdge[nextBase + r - 1]!;
      const skipMaxE = suffixMaxEdge[nextBase + r]!;
      suffixMaxEdge[curBase + r] = takeMaxE > skipMaxE ? takeMaxE : skipMaxE;
    }
  }
  const cap = maxSameMarketLegsFor(legCount);
  const invLegCountEdgeWeight = 0.4 / legCount;
  const targetMin = targetRange.min;
  const targetMax = targetRange.max;
  const targetMid = targetRange.target;
  const divCounts = new Int32Array(nextDivId);
  const chosenCands: Array<FlatTargetCandidate | undefined> = new Array(legCount);
  const bestCands: Array<FlatTargetCandidate | undefined> = new Array(legCount);
  const tieIdsScratch: string[] = new Array(legCount);
  let hasBest = false;
  let bestScore = Number.NEGATIVE_INFINITY;
  let bestProb = Number.NEGATIVE_INFINITY;
  let bestDist = Number.POSITIVE_INFINITY;
  let bestTieKey = "";
  let minObservedDecimal = Number.POSITIVE_INFINITY;
  let maxObservedDecimal = 0;
  const buildTieKey = (source: readonly (FlatTargetCandidate | undefined)[]): string => {
    for (let k = 0; k < legCount; k += 1) {
      tieIdsScratch[k] = source[k]!.id;
    }
    tieIdsScratch.sort();
    return tieIdsScratch.join("|");
  };
  const search = (
    startGameIdx: number,
    depth: number,
    curProb: number,
    curBookRaw: number,
    curHasBook: boolean,
    curEdgeSum: number,
    curExcessRepeats: number,
  ) => {
    if (depth === legCount) {
      const fairDecimal = curProb > 0 ? roundDecimal(1 / curProb) : 0;
      const refDecimal = curHasBook ? roundDecimal(curBookRaw) : fairDecimal;
      if (!hasBest) {
        if (refDecimal < minObservedDecimal) minObservedDecimal = refDecimal;
        if (refDecimal > maxObservedDecimal) maxObservedDecimal = refDecimal;
      }
      if (refDecimal < targetMin || refDecimal > targetMax) {
        return;
      }
      const distToTarget = Math.abs(refDecimal - targetMid);
      const score =
        Math.log(Math.max(1e-6, curProb)) * 100 -
        distToTarget * 2.5 +
        (curEdgeSum / legCount) * 0.4 -
        curExcessRepeats * 18;
      if (hasBest && score < bestScore - 1e-9) {
        return;
      }
      let replace = !hasBest || score > bestScore + 1e-9;
      let nextTieKey = "";
      if (!replace) {
        if (curProb > bestProb + 1e-9) {
          replace = true;
        } else if (Math.abs(curProb - bestProb) <= 1e-9) {
          if (distToTarget < bestDist - 1e-6) {
            replace = true;
          } else if (Math.abs(distToTarget - bestDist) <= 1e-6) {
            if (bestTieKey === "") bestTieKey = buildTieKey(bestCands);
            const candTieKey = buildTieKey(chosenCands);
            if (candTieKey.localeCompare(bestTieKey) < 0) {
              replace = true;
              nextTieKey = candTieKey;
            }
          }
        }
      }
      if (replace) {
        hasBest = true;
        bestScore = score;
        bestProb = curProb;
        bestDist = distToTarget;
        bestTieKey = nextTieKey;
        for (let k = 0; k < legCount; k += 1) {
          bestCands[k] = chosenCands[k];
        }
      }
      return;
    }
    const remainingNeeded = legCount - depth;
    const limit = poolLen - remainingNeeded;
    for (let gi = startGameIdx; gi <= limit; gi += 1) {
      if (hasBest) {
        const idx = gi * stride + remainingNeeded;
        const maxFinalProb = curProb * suffixMaxProb[idx]!;
        const minBook = curBookRaw * suffixMinBook[idx]!;
        const maxBook = curBookRaw * suffixMaxBook[idx]!;
        let minPossibleRef = minBook;
        let maxPossibleRef = maxBook;
        if (!curHasBook) {
          const minFair = maxFinalProb > 0 ? 1 / maxFinalProb : 0;
          const minFinalProb = curProb * suffixMinProb[idx]!;
          const maxFair = minFinalProb > 0 ? 1 / minFinalProb : Number.POSITIVE_INFINITY;
          if (minFair < minPossibleRef) minPossibleRef = minFair;
          if (maxFair > maxPossibleRef) maxPossibleRef = maxFair;
        }
        const boundedMinRef = Math.max(1.01, minPossibleRef - 0.02);
        const boundedMaxRef = Math.max(1.01, maxPossibleRef + 0.02);
        if (boundedMaxRef < targetMin || boundedMinRef > targetMax) {
          return;
        }
        let minDist = 0;
        if (boundedMaxRef < targetMid) {
          minDist = targetMid - boundedMaxRef;
        } else if (boundedMinRef > targetMid) {
          minDist = boundedMinRef - targetMid;
        }
        const maxScore =
          Math.log(Math.max(1e-6, maxFinalProb)) * 100 -
          minDist * 2.5 +
          (curEdgeSum + suffixMaxEdge[idx]!) * invLegCountEdgeWeight -
          curExcessRepeats * 18;
        if (maxScore < bestScore - 1e-6) {
          return;
        }
      }
      const cands = flatBuckets[gi]!;
      for (let ci = 0; ci < cands.length; ci += 1) {
        const cand = cands[ci]!;
        if (!allDistinct) {
          let conflict = false;
          for (let k = 0; k < depth; k += 1) {
            const existing = chosenCands[k]!;
            if (existing.id === cand.id || existing.gameId === cand.gameId) {
              conflict = true;
              break;
            }
          }
          if (conflict) continue;
        }
        const divId = cand.divId;
        const prevCount = divCounts[divId]!;
        divCounts[divId] = prevCount + 1;
        const nextExcess = prevCount >= cap ? curExcessRepeats + 1 : curExcessRepeats;
        chosenCands[depth] = cand;
        search(
          gi + 1,
          depth + 1,
          curProb * cand.p,
          curBookRaw * cand.refDec,
          curHasBook || cand.hasBook,
          curEdgeSum + cand.edgePts,
          nextExcess,
        );
        divCounts[divId] = prevCount;
      }
    }
  };
  search(0, 0, 1, 1, false, 0, 0);
  if (!hasBest) {
    const rangeNote =
      Number.isFinite(minObservedDecimal) && maxObservedDecimal > 0
        ? ` Las combinaciones con ≥ ${minPct} % quedan entre ${minObservedDecimal.toFixed(2)} y ${maxObservedDecimal.toFixed(2)} (objetivo ${targetRange.min.toFixed(1)}–${targetRange.max.toFixed(1)}).`
        : "";
    return insufficientRangeResult(rangeNote);
  }
  const bestLegs: ParlayLeg[] = new Array(legCount);
  for (let k = 0; k < legCount; k += 1) {
    bestLegs[k] = { pick: bestCands[k]!.pick };
  }
  const chosenMetrics = summarizeIndependentLegs(bestLegs);
  const orderedLegs = bestLegs.slice().sort(
    (a, b) =>
      b.pick.p - a.pick.p ||
      a.pick.kickoffLocal.localeCompare(b.pick.kickoffLocal) ||
      a.pick.id.localeCompare(b.pick.id),
  );

  return {
    status: "ready",
    legCount,
    minLegProbability,
    minLegDecimal,
    targetRange,
    legs: orderedLegs,
    combinedProbability: chosenMetrics.combinedProbability,
    fairDecimal: chosenMetrics.fairDecimal,
    fairAmerican: chosenMetrics.fairAmerican,
    bookDecimal: chosenMetrics.bookDecimal,
    hasCapturedBookOdds: chosenMetrics.hasCapturedBookOdds,
    eligibleGamesCount,
  };
}
export function pickOfficialParlayDay(
  games: readonly PlatformGame[],
  selectedDay: string,
  today: string,
  risk: DailyParlayMode,
  viewerRole: ViewerRole = "member",
  scope: PersonalParlayScope = { kind: "all" },
): string {
  const fallback = resolveOfficialParlayDay(games, selectedDay, today);
  if (selectedDay !== UPCOMING) return fallback;
  const openDays = Array.from(
    new Set(
      games
        .filter((g) => g.status === "NS" && g.dayId >= today && matchesPersonalScope(g, scope))
        .map((g) => g.dayId),
    ),
  ).sort();
  return (
    openDays.find((dayId) => buildOfficialDailyParlay({ dayId, games, risk, scope, viewerRole }).status === "ready") ??
    fallback
  );
}
export function resolveOfficialParlayDay(
  games: readonly PlatformGame[],
  selectedDay: string,
  today: string,
): string {
  if (selectedDay !== UPCOMING) {
    return selectedDay;
  }
  const hasOpenToday = games.some((g) => g.dayId === today && g.status !== "FT");
  if (hasOpenToday) return today;
  const openDaysFuture = Array.from(
    new Set(
      games
        .filter((g) => g.status !== "FT" && g.dayId >= today)
        .map((g) => g.dayId),
    ),
  ).sort();
  if (openDaysFuture.length > 0) return openDaysFuture[0]!;
  const anyOpenDays = Array.from(
    new Set(games.filter((g) => g.status !== "FT").map((g) => g.dayId)),
  ).sort();
  return anyOpenDays[0] ?? today;
}

const OFFICIAL_PARLAY_MEMO_LIMIT = 64;
const officialParlayMemo = new Map<string, DailyParlayResult>();
const gameIdentityIds = new WeakMap<PlatformGame, number>();
let nextGameIdentityId = 1;

function getGameIdentityId(game: PlatformGame): number {
  const existing = gameIdentityIds.get(game);
  if (existing !== undefined) return existing;
  const assigned = nextGameIdentityId;
  nextGameIdentityId += 1;
  gameIdentityIds.set(game, assigned);
  return assigned;
}

function mixMemoHash(hash: number, value: number): number {
  return Math.imul(hash ^ (value | 0), 16777619) >>> 0;
}

function buildOfficialParlayMemoKey(
  dayId: string,
  risk: DailyParlayMode,
  scope: PersonalParlayScope,
  viewerRole: ViewerRole,
  dayGames: readonly PlatformGame[],
): string {
  const scopeToken =
    scope.kind === "all"
      ? "all"
      : scope.kind === "sport"
        ? `s:${scope.sport}`
        : `l:${scope.league}`;
  let stateHash = 2166136261;
  const idParts: string[] = new Array(dayGames.length);
  for (let i = 0; i < dayGames.length; i += 1) {
    const g = dayGames[i]!;
    const gid = getGameIdentityId(g);
    idParts[i] = String(gid);
    stateHash = mixMemoHash(stateHash, gid);
    stateHash = mixMemoHash(stateHash, g.status.charCodeAt(0));
    stateHash = mixMemoHash(stateHash, g.picks.length);
    for (let j = 0; j < g.picks.length; j += 1) {
      const p = g.picks[j]!;
      stateHash = mixMemoHash(stateHash, Math.round(p.p * 100000));
      stateHash = mixMemoHash(
        stateHash,
        p.marketDecimal === null ? -1 : Math.round(p.marketDecimal * 100),
      );
      stateHash = mixMemoHash(stateHash, p.isRedacted ? 1 : 0);
      stateHash = mixMemoHash(
        stateHash,
        p.result === "hit" ? 1 : p.result === "miss" ? 2 : 0,
      );
    }
    stateHash = mixMemoHash(stateHash, g.parlayCandidates ? g.parlayCandidates.length : 0);
    stateHash = mixMemoHash(stateHash, g.markets.length);
  }
  return `${dayId}\0${risk}\0${scopeToken}\0${viewerRole}\0${dayGames.length}\0${stateHash}\0${idParts.join(",")}`;
}

function storeOfficialParlayMemo(key: string, result: DailyParlayResult): DailyParlayResult {
  if (officialParlayMemo.size >= OFFICIAL_PARLAY_MEMO_LIMIT) {
    const oldestKey = officialParlayMemo.keys().next().value;
    if (oldestKey !== undefined) {
      officialParlayMemo.delete(oldestKey);
    }
  }
  officialParlayMemo.set(key, result);
  return { ...result, legs: result.legs.slice() };
}

export function buildOfficialDailyParlay(options: {
  dayId: string;
  games: readonly PlatformGame[];
  risk: DailyParlayMode;
  scope?: PersonalParlayScope;
  viewerRole?: ViewerRole;
}): DailyParlayResult {
  const {
    dayId,
    games,
    risk,
    scope = { kind: "all" },
    viewerRole = "member",
  } = options;
  const spec = DAILY_PARLAY_MODE_SPECS[risk];
  const dayGames = games
    .filter((g) => g.dayId === dayId && matchesPersonalScope(g, scope))
    .slice()
    .sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc) || a.id.localeCompare(b.id));
  const memoKey = buildOfficialParlayMemoKey(dayId, risk, scope, viewerRole, dayGames);
  const cached = officialParlayMemo.get(memoKey);
  if (cached !== undefined) {
    officialParlayMemo.delete(memoKey);
    officialParlayMemo.set(memoKey, cached);
    return { ...cached, legs: cached.legs.slice() };
  }
  if (risk === "objetivo") {
    const targetRes = buildTargetOddsParlay({
      dayId,
      games: dayGames,
      legCount: spec.minLegs,
      minLegProbability: spec.minProbability,
      minLegDecimal: spec.minLegDecimal ?? 1.4,
      targetRange: spec.targetRange ?? { min: 3.0, target: 5.0, max: 7.0 },
      scope,
      viewerRole,
    });
    return storeOfficialParlayMemo(memoKey, {
      dayId,
      risk,
      status: targetRes.status,
      minLegs: spec.minLegs,
      maxLegs: spec.maxLegs,
      minProbability: spec.minProbability,
      legs: targetRes.legs,
      combinedProbability: targetRes.combinedProbability,
      fairDecimal: targetRes.fairDecimal,
      fairAmerican: targetRes.fairAmerican,
      bookDecimal: targetRes.bookDecimal,
      hasCapturedBookOdds: targetRes.hasCapturedBookOdds,
      ...(targetRes.emptyReason ? { emptyReason: targetRes.emptyReason } : {}),
    });
  }
  const candidates: CandidateItem[] = [];
  for (const game of dayGames) {
    for (const pick of game.picks) {
      if (pick.isRedacted || !isPickUnlocked(pick, game.status, viewerRole)) {
        continue;
      }
      if (isParlayPickOutlier(pick)) {
        continue;
      }
      if (!Number.isFinite(pick.p) || pick.p <= 0 || pick.p < spec.minProbability) {
        continue;
      }
      candidates.push({
        game,
        pick,
        score: scoreDailyPick(game, pick, risk),
      });
    }
  }
  candidates.sort((a, b) => compareCandidatesDeterministic(a, b, risk));

  const legs: ParlayLeg[] = [];
  const diversityCap = maxSameMarketLegsFor(spec.maxLegs);
  const diversityCounts = new Map<string, number>();
  for (const item of candidates) {
    if (legs.length >= spec.maxLegs) break;
    const key = parlayMarketDiversityKey(item.pick);
    if ((diversityCounts.get(key) ?? 0) >= 1) continue;
    if (canAddSinglePerGame(legs, item.pick)) {
      legs.push({ pick: item.pick });
      diversityCounts.set(key, (diversityCounts.get(key) ?? 0) + 1);
    }
  }
  if (legs.length < spec.maxLegs && diversityCap > 1) {
    for (const item of candidates) {
      if (legs.length >= spec.maxLegs) break;
      const key = parlayMarketDiversityKey(item.pick);
      if ((diversityCounts.get(key) ?? 0) >= diversityCap) continue;
      if (canAddSinglePerGame(legs, item.pick)) {
        legs.push({ pick: item.pick });
        diversityCounts.set(key, (diversityCounts.get(key) ?? 0) + 1);
      }
    }
  }

  if (legs.length < spec.maxLegs) {
    for (const item of candidates) {
      if (legs.length >= spec.maxLegs) break;
      if (canAddSinglePerGame(legs, item.pick)) {
        legs.push({ pick: item.pick });
      }
    }
  }
  if (legs.length < spec.minLegs) {
    const minPct = Math.round(spec.minProbability * 100);
    const reason =
      spec.minProbability > 0
        ? `Este día solo reúne ${legs.length} ${legs.length === 1 ? "selección compatible" : "selecciones compatibles"} con ${minPct} % o más; se necesitan al menos ${spec.minLegs} partidos distintos.`
        : `Este día solo reúne ${legs.length} ${legs.length === 1 ? "partido disponible" : "partidos disponibles"}; el parlay arriesgado requiere al menos ${spec.minLegs}.`;
    return storeOfficialParlayMemo(memoKey, {
      dayId,
      risk,
      status: "insufficient",
      minLegs: spec.minLegs,
      maxLegs: spec.maxLegs,
      minProbability: spec.minProbability,
      legs: [],
      combinedProbability: 0,
      fairDecimal: 0,
      fairAmerican: 0,
      bookDecimal: 0,
      hasCapturedBookOdds: false,
      emptyReason: reason,
    });
  }
  const metrics = summarizeIndependentLegs(legs);
  return storeOfficialParlayMemo(memoKey, {
    dayId,
    risk,
    status: "ready",
    minLegs: spec.minLegs,
    maxLegs: spec.maxLegs,
    minProbability: spec.minProbability,
    legs,
    ...metrics,
  });
}
export function gradeOfficialDailyParlays(
  games: readonly PlatformGame[],
  limitDays = 7,
): GradedDailyParlayDay[] {
  const byDay = new Map<string, PlatformGame[]>();
  const finishedCountByDay = new Map<string, number>();
  for (const game of games) {
    const dayKey = game.dayId || game.kickoffUtc.slice(0, 10);
    const list = byDay.get(dayKey) ?? [];
    list.push(game);
    byDay.set(dayKey, list);
    if (game.status === "FT" && game.score) {
      finishedCountByDay.set(dayKey, (finishedCountByDay.get(dayKey) ?? 0) + 1);
    }
  }
  const dayIds = Array.from(finishedCountByDay.entries())
    .filter(([, count]) => count > 0)
    .map(([dayId]) => dayId)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, limitDays);
  return dayIds.map((dayId) => {
    const dayGames = byDay.get(dayId) ?? [];
    const entries: GradedDailyParlayEntry[] = DAILY_PARLAY_MODES.map((risk) => {
      const parlay = buildOfficialDailyParlay({
        dayId,
        games: dayGames,
        risk,
        viewerRole: "member",
      });
      if (parlay.status !== "ready" || parlay.legs.length === 0) {
        return {
          dayId,
          risk,
          parlay,
          outcome: "insufficient",
          hitLegs: 0,
          missLegs: 0,
          pendingLegs: 0,
        };
      }
      let hitLegs = 0;
      let missLegs = 0;
      let pendingLegs = 0;
      for (const { pick } of parlay.legs) {
        if (pick.result === "hit") hitLegs += 1;
        else if (pick.result === "miss") missLegs += 1;
        else pendingLegs += 1;
      }
      const outcome: GradedParlayOutcome =
        missLegs > 0
          ? "miss"
          : hitLegs === parlay.legs.length
            ? "hit"
            : "pending";
      return {
        dayId,
        risk,
        parlay,
        outcome,
        hitLegs,
        missLegs,
        pendingLegs,
      };
    });
    return {
      dayId,
      finishedGamesCount: finishedCountByDay.get(dayId) ?? 0,
      entries,
    };
  });
}
export function buildPersonalQuickParlay(options: {
  games: readonly PlatformGame[];
  legCount: number;
  risk: RiskBand;
  targetPreset?: ParlayTargetPresetId;
  scope: PersonalParlayScope;
  viewerRole?: ViewerRole;
  allowSgp?: boolean;
}): PersonalQuickParlayResult {
  const {
    games,
    legCount,
    risk,
    targetPreset = "libre",
    scope,
    viewerRole = "member",
    allowSgp = false,
  } = options;
  const requestedCount = Math.max(2, Math.round(legCount));
  const preset =
    PARLAY_TARGET_PRESETS.find((p) => p.id === targetPreset) ?? PARLAY_TARGET_PRESETS[0]!;
  if (preset.range) {
    const minProb = risk === "conservador" ? 0.6 : 0.52;
    const targeted = buildTargetOddsParlay({
      games,
      legCount: requestedCount,
      minLegProbability: minProb,
      minLegDecimal: preset.minLegDecimal,
      targetRange: preset.range,
      scope,
      viewerRole,
    });
    return {
      status: targeted.status,
      risk,
      targetPreset,
      requestedCount,
      legs: targeted.legs,
      combinedProbability: targeted.combinedProbability,
      fairDecimal: targeted.fairDecimal,
      fairAmerican: targeted.fairAmerican,
      bookDecimal: targeted.bookDecimal,
      hasCapturedBookOdds: targeted.hasCapturedBookOdds,
      ...(targeted.emptyReason ? { message: targeted.emptyReason } : {}),
    };
  }
  const scopedGames = games
    .filter((g) => g.status !== "FT" && g.status !== "LIVE" && matchesPersonalScope(g, scope))
    .slice()
    .sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc) || a.id.localeCompare(b.id));
  const candidates: CandidateItem[] = [];
  for (const game of scopedGames) {
    for (const pick of game.picks) {
      if (pick.isRedacted || !isPickUnlocked(pick, game.status, viewerRole)) {
        continue;
      }
      if (isParlayPickOutlier(pick)) {
        continue;
      }
      if (!Number.isFinite(pick.p) || pick.p <= 0) continue;
      candidates.push({
        game,
        pick,
        score: scoreDailyPick(game, pick, risk),
      });
    }
  }
  candidates.sort((a, b) => compareCandidatesDeterministic(a, b, risk));
  const legs: ParlayLeg[] = [];
  const diversityCap = maxSameMarketLegsFor(requestedCount);
  const diversityCounts = new Map<string, number>();
  for (const item of candidates) {
    if (legs.length >= requestedCount) break;
    const key = parlayMarketDiversityKey(item.pick);
    if ((diversityCounts.get(key) ?? 0) >= 1) continue;
    if (checkParlayCompatibility(legs, item.pick, allowSgp).allowed) {
      legs.push({ pick: item.pick });
      diversityCounts.set(key, (diversityCounts.get(key) ?? 0) + 1);
    }
  }
  if (legs.length < requestedCount && diversityCap > 1) {
    for (const item of candidates) {
      if (legs.length >= requestedCount) break;
      const key = parlayMarketDiversityKey(item.pick);
      if ((diversityCounts.get(key) ?? 0) >= diversityCap) continue;
      if (checkParlayCompatibility(legs, item.pick, allowSgp).allowed) {
        legs.push({ pick: item.pick });
        diversityCounts.set(key, (diversityCounts.get(key) ?? 0) + 1);
      }
    }
  }

  if (legs.length < requestedCount) {
    for (const item of candidates) {
      if (legs.length >= requestedCount) break;
      if (checkParlayCompatibility(legs, item.pick, allowSgp).allowed) {
        legs.push({ pick: item.pick });
      }
    }
  }
  if (legs.length < 2) {
    return {
      status: "insufficient",
      risk,
      targetPreset,
      requestedCount,
      legs: [],
      combinedProbability: 0,
      fairDecimal: 0,
      fairAmerican: 0,
      bookDecimal: 0,
      hasCapturedBookOdds: false,
      message:
        "No hay suficientes partidos abiertos con ese filtro para armar un parlay de al menos 2 selecciones.",
    };
  }
  const metrics = allowSgp
    ? (() => {
        const s = computeParlaySummary(legs, 1);
        return {
          combinedProbability: s.combinedProbability,
          fairDecimal: s.fairDecimal,
          fairAmerican: s.fairAmerican,
          bookDecimal: s.bookDecimal,
          hasCapturedBookOdds: legs.some(
            (l) => l.pick.marketDecimal !== null && l.pick.marketDecimal > 1,
          ),
        };
      })()
    : summarizeIndependentLegs(legs);
  const partial = legs.length < requestedCount;
  return {
    status: partial ? "partial" : "ready",
    risk,
    targetPreset,
    requestedCount,
    legs,
    ...metrics,
    message: partial
      ? `Solo había ${legs.length} selecciones compatibles disponibles de las ${requestedCount} pedidas.`
      : undefined,
  };
}

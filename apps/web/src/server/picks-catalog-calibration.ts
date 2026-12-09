import {
  MAX_POSITIVE_DECIMAL_ODDS,
  isPermittedMarketQuoteBook,
  isSafePublicLabel,
  parseStrictFiniteNumber,
  probabilityToFairOdds,
} from "@pitchlab/contracts";
import type { EpistemicProbabilityBandV5 } from "@pitchlab/spacetime/v6";
import {
  isMarketBookLabelPermitted,
  isMarketQuoteFreshWithin72h,
  type CatalogEvidenceBullet,
  type CatalogPickItem,
  type MarketFamilyId,
} from "@pitchlab/ui/picks-catalog";
import type {
  BookQuoteItem,
  EpistemicBandView,
  PlatformGame,
  PlatformMarketRow,
} from "@pitchlab/ui/types";
import { PROPS_V6_SHARP_EV_CAP_PCT, PROPS_V6_SOFT_EV_CAP_PCT } from "./props-quant-v6";
import {
  PLAYABLE_ODDS_MAX_V60,
  PLAYABLE_ODDS_MIN_V60,
  calibratePlayableOddsV6,
  type VennAbersPlayableEvaluationV60,
} from "./spacetime-v6";

export const DEFAULT_MAX_PICKS_PER_FAMILY = 4;
export const DEFAULT_MAX_TOTAL_PICKS = 48;
export const DEFAULT_MAX_VISITOR_LOCKED_SLOTS = 8;
export const MAX_DEVIG_PROB_DIVERGENCE_PTS = 12;
export const MAX_SHARP_EV_PCT = PROPS_V6_SHARP_EV_CAP_PCT;
export const MAX_SOFT_EV_PCT = PROPS_V6_SOFT_EV_CAP_PCT;
export const MAX_PARLAY_LEGS_V6 = 6;
export const SHARP_BOOK_TOKENS = ["pinnacle", "betcris", "betonline"] as const;
export const SHARP_COMPANION_BOOK_PRIORITY: readonly string[] = [
  "pinnacle",
  "betcris",
  "betonline",
  "betonlineag",
];
export const SOCCER_AH_LINES_V6: readonly number[] = [
  -2.5, -2.0, -1.5, -1.0, -0.5, 0.0, 0.5, 1.0, 1.5, 2.0, 2.5,
];
export const NFL_DEFAULT_ALT_SPREAD_LINES: readonly number[] = [
  -15.5, -10.5, -7.5, -7.0, -3.5, -3.0, 3.0, 3.5, 7.0, 7.5, 10.5, 15.5,
];
export const NFL_DEFAULT_ALT_TOTAL_LINES: readonly number[] = [
  30.5, 37.5, 41.0, 44.5, 47.5, 51.5,
];
const SPANISH_UNIT_RE =
  /\b(goles?|gol|tiros?|remates?|atajadas?|c[oó]rners?|tarjetas?|faltas?|puntos?|carreras?|rebotes?|asistencias?|triples?|ponches?|hits?|bases?|jonrones?|entradas?|yardas?|pases?|recepciones?|touchdowns?|acarreos?|targets?|pts|reb|ast|3pm|sog|sot)\b/i;

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampProb(p: number): number {
  return clamp(Number.isFinite(p) ? p : 0.5, 0.01, 0.99);
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function round4(v: number): number {
  return Math.round(v * 10_000) / 10_000;
}

export function normalizeZero(v: number): number {
  return v === 0 ? 0 : v;
}

export function roundToHalf(v: number): number {
  return Math.round(v - 0.5) + 0.5;
}

export function formatSignedLine(line: number): string {
  const clean = normalizeZero(line);
  const str = Number.isInteger(clean) ? `${clean}.0` : String(clean);
  return clean > 0 ? `+${str}` : str;
}

export function decimalToAmericanOdds(decimal: number): number {
  const safe = Math.max(1.01, decimal);
  if (safe >= 2.0) return Math.round((safe - 1) * 100);
  return -Math.round(100 / (safe - 1));
}

export function normalizeBookKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function isSharpCatalogBook(bookLabel?: string | null): boolean {
  if (!bookLabel) return false;
  const norm = bookLabel
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  if (norm.length === 0) return false;
  return SHARP_BOOK_TOKENS.some((token) => norm.includes(token));
}

export function isPermittedBookLabelV6(bookLabel: string | null | undefined): boolean {
  if (typeof bookLabel !== "string") return false;
  const trimmed = bookLabel.trim();
  if (trimmed.length === 0) return false;
  const primary = trimmed.split(/[·|]/)[0]?.trim() ?? trimmed;
  return (
    isSafePublicLabel(trimmed) &&
    isMarketBookLabelPermitted(trimmed) &&
    isPermittedMarketQuoteBook(primary, trimmed)
  );
}

export function hasExplicitSpanishUnit(label: string): boolean {
  if (!/\d/.test(label)) return true;
  return SPANISH_UNIT_RE.test(label);
}

export function toBandView(band: EpistemicProbabilityBandV5): EpistemicBandView {
  return {
    pPoint: round4(band.pPoint),
    pLower90: round4(band.pLower90),
    pUpper90: round4(band.pUpper90),
    halfWidth90: round4(band.halfWidth90),
    conservativeFairDecimal: round2(band.conservativeFairOddsFromLower90.decimal),
    grade:
      band.confidenceGrade === "high_sample_stability"
        ? "high"
        : band.confidenceGrade === "moderate_uncertainty"
          ? "moderate"
          : "elevated",
  };
}

export function formatConformal90BulletEs(band: EpistemicProbabilityBandV5): string {
  const gradeLabel =
    band.confidenceGrade === "high_sample_stability"
      ? "muestra estable"
      : band.confidenceGrade === "moderate_uncertainty"
        ? "incertidumbre moderada"
        : "varianza elevada";
  return `Banda 90 %: ${(band.pLower90 * 100).toFixed(1)}–${(band.pUpper90 * 100).toFixed(1)} % (${gradeLabel})`;
}

export interface PlayableVennAbersCalibrationResultV6 {
  readonly pRaw: number;
  readonly pCalibrated: number;
  readonly fairOdds: number;
  readonly inPlayableZone: boolean;
  readonly applied: boolean;
  readonly vennAbers: VennAbersPlayableEvaluationV60;
}

export function applyVennAbersPlayableCalibrationV6(
  pRaw: number,
  league: string,
): PlayableVennAbersCalibrationResultV6 {
  const safeRaw = round4(clampProb(pRaw));
  const va = calibratePlayableOddsV6({ pRaw: safeRaw, league });
  const chosenP = va.inPlayableZone ? round4(clampProb(va.pCalibrated)) : safeRaw;
  const fair = probabilityToFairOdds(chosenP);
  const fairOdds = Math.max(1.01, fair.decimal);
  return Object.freeze({
    pRaw: safeRaw,
    pCalibrated: chosenP,
    fairOdds,
    inPlayableZone: va.inPlayableZone,
    applied: va.inPlayableZone,
    vennAbers: va,
  });
}

export function calibrateVennAbersBinaryPartitionV6(
  pFirstRaw: number,
  pSecondRaw: number,
  league: string,
  applyVa: boolean = true,
): { readonly first: number; readonly second: number } {
  const safeA = Number.isFinite(pFirstRaw) ? Math.max(0, pFirstRaw) : 0.5;
  const safeB = Number.isFinite(pSecondRaw) ? Math.max(0, pSecondRaw) : 0.5;
  const rawSum = safeA + safeB;
  const normA = rawSum > 0 ? clampProb(safeA / rawSum) : 0.5;
  const normB = clampProb(1 - normA);

  if (!applyVa) {
    const first = round4(normA);
    const second = round4(clampProb(1 - first));
    return Object.freeze({ first, second });
  }

  const high = Math.max(normA, normB);
  const low = clampProb(1 - high);
  const vaHigh = applyVennAbersPlayableCalibrationV6(high, league);
  const vaLow = applyVennAbersPlayableCalibrationV6(low, league);

  let calibratedHigh: number;
  if (vaHigh.inPlayableZone && vaLow.inPlayableZone) {
    const calSum = vaHigh.pCalibrated + vaLow.pCalibrated;
    calibratedHigh = calSum > 0 ? vaHigh.pCalibrated / calSum : high;
  } else if (vaHigh.inPlayableZone) {
    calibratedHigh = vaHigh.pCalibrated;
  } else if (vaLow.inPlayableZone) {
    calibratedHigh = 1 - vaLow.pCalibrated;
  } else {
    calibratedHigh = high;
  }

  const pHigh = round4(clampProb(calibratedHigh));
  const pLow = round4(clampProb(1 - pHigh));
  return normA >= normB
    ? Object.freeze({ first: pHigh, second: pLow })
    : Object.freeze({ first: pLow, second: pHigh });
}

export function calibrateVennAbersThreeWayPartitionV6(
  pHomeRaw: number,
  pDrawRaw: number,
  pAwayRaw: number,
  league: string,
  applyVa: boolean = true,
): {
  readonly home: number;
  readonly draw: number;
  readonly away: number;
  readonly dc1x: number;
  readonly dcx2: number;
  readonly dc12: number;
} {
  const sH = Number.isFinite(pHomeRaw) ? Math.max(0, pHomeRaw) : 0.42;
  const sD = Number.isFinite(pDrawRaw) ? Math.max(0, pDrawRaw) : 0.27;
  const sA = Number.isFinite(pAwayRaw) ? Math.max(0, pAwayRaw) : 0.31;
  const rawSum = Math.max(sH + sD + sA, 1e-9);
  const nH = clampProb(sH / rawSum);
  const nD = clampProb(sD / rawSum);
  const nA = clampProb(sA / rawSum);

  const cH = applyVa ? applyVennAbersPlayableCalibrationV6(nH, league).pCalibrated : nH;
  const cD = applyVa ? applyVennAbersPlayableCalibrationV6(nD, league).pCalibrated : nD;
  const cA = applyVa ? applyVennAbersPlayableCalibrationV6(nA, league).pCalibrated : nA;
  const calSum = Math.max(cH + cD + cA, 1e-9);

  let home = round4(clamp(cH / calSum, 0.01, 0.98));
  let draw = round4(clamp(cD / calSum, 0.01, 0.98));
  let away = round4(1 - home - draw);
  if (away < 0.01) {
    const excess = 0.01 - away;
    if (home >= draw) {
      home = round4(Math.max(0.01, home - excess));
    } else {
      draw = round4(Math.max(0.01, draw - excess));
    }
    away = round4(Math.max(0.01, 1 - home - draw));
  }

  return Object.freeze({
    home,
    draw,
    away,
    dc1x: round4(clampProb(home + draw)),
    dcx2: round4(clampProb(draw + away)),
    dc12: round4(clampProb(home + away)),
  });
}

export function redactCatalogPickForVisitor(
  item: CatalogPickItem,
  slotIdx?: number,
): CatalogPickItem {
  const opaqueId =
    typeof slotIdx === "number" && Number.isInteger(slotIdx) && slotIdx >= 0
      ? `${item.gameId}__locked__${item.family}__${slotIdx}`
      : `${item.gameId}__locked__${item.family}`;
  return {
    id: opaqueId,
    gameId: item.gameId,
    league: item.league,
    leagueLabel: item.leagueLabel,
    sport: item.sport,
    matchLabel: item.matchLabel,
    kickoffUtc: item.kickoffUtc,
    kickoffLocal: item.kickoffLocal,
    gameStatus: item.gameStatus,
    family: item.family,
    familyLabel: item.familyLabel,
    category: item.category,
    axis: item.family,
    selectionKey: "locked",
    label: "Selección reservada Pase PitchLab Ultra",
    line: null,
    direction: "combo",
    pricing: {
      p: 0,
      fairOdds: 0,
      fairAmerican: 0,
      marketDecimal: null,
      marketAmerican: null,
      marketBookLabel: null,
      marketCapturedAtUtc: null,
      deVigMarketProb: null,
      deVigMethod: "none",
      overroundPct: null,
      evPct: null,
      edgePts: null,
      noVigEdgePts: null,
      valueLabel: null,
      hasPositiveValue: false,
    },
    evidence: {
      windows: [],
      xgSignal: null,
      refereeSignal: null,
      bullets: [],
      avgObservedRatePct: null,
    },
    settlement: "pending",
    engineName: "PitchLab Spacetime v6.0",
    isPrimaryModelPick: false,
    isDerived: false,
    conflictGroup: "independent",
    playerMeta: null,
    isDailyOpenPromo: false,
    isTipsterWeeklyOpen: false,
    isRedacted: true,
    recommendationScore: 0,
    recommendationTier: "playable",
    isRecommendedByModel: false,
    convergenceCount: 0,
    pickOfTheDayReason: null,
    projectedScoreLabel: null,
  };
}

export function isHardAnomalousCatalogPick(item: CatalogPickItem): boolean {
  const { p, marketDecimal, deVigMarketProb, noVigEdgePts, evPct, edgePts, marketBookLabel } =
    item.pricing;
  const evLimit = isSharpCatalogBook(marketBookLabel) ? MAX_SHARP_EV_PCT : MAX_SOFT_EV_PCT;
  if (
    deVigMarketProb !== null &&
    Number.isFinite(deVigMarketProb) &&
    Math.abs(p - deVigMarketProb) * 100 > MAX_DEVIG_PROB_DIVERGENCE_PTS
  ) {
    return true;
  }
  if (
    noVigEdgePts !== null &&
    Number.isFinite(noVigEdgePts) &&
    Math.abs(noVigEdgePts) > MAX_DEVIG_PROB_DIVERGENCE_PTS
  ) {
    return true;
  }
  if (evPct !== null && Number.isFinite(evPct) && evPct > evLimit) {
    return true;
  }
  if (
    edgePts !== null &&
    Number.isFinite(edgePts) &&
    edgePts > MAX_DEVIG_PROB_DIVERGENCE_PTS
  ) {
    return true;
  }
  if (marketDecimal !== null && Number.isFinite(marketDecimal) && marketDecimal >= 1.01) {
    const rawEv = (p * marketDecimal - 1) * 100;
    if (rawEv > evLimit) return true;
  }
  return false;
}

export interface SameBookQuoteEntry {
  readonly decimal: number;
  readonly bookLabel: string;
  readonly capturedAtUtc: string | null;
  readonly bookQuotes: readonly BookQuoteItem[];
}

export function parseLineFromSelectionKey(key: string): number | null {
  const trimmed = key.trim().toLowerCase();
  const direct = trimmed.match(/(?:_|\s)([+-]?\d+(?:\.\d+)?)$/);
  if (direct?.[1]) {
    const parsed = parseStrictFiniteNumber(direct[1]);
    if (parsed !== null) return parsed;
  }
  const underscore = trimmed.match(/(?:_|\s)([+-]?\d+)_(\d+)$/);
  if (underscore?.[1] && underscore?.[2]) {
    const parsed = parseStrictFiniteNumber(`${underscore[1]}.${underscore[2]}`);
    if (parsed !== null) return parsed;
  }
  return null;
}

export function selectPermittedFreshBookQuotesV6(
  bookQuotes: readonly BookQuoteItem[] | undefined,
  nowIso: string | null,
): readonly BookQuoteItem[] {
  if (!bookQuotes || bookQuotes.length === 0) return [];
  const valid = bookQuotes
    .filter(
      (q) =>
        typeof q.decimal === "number" &&
        Number.isFinite(q.decimal) &&
        q.decimal >= 1.01 &&
        q.decimal <= MAX_POSITIVE_DECIMAL_ODDS &&
        isSafePublicLabel(q.bookLabel) &&
        isPermittedMarketQuoteBook(q.book, q.bookLabel) &&
        isMarketQuoteFreshWithin72h(q.capturedAtUtc, nowIso),
    )
    .slice()
    .sort((a, b) => b.decimal - a.decimal);
  return valid.map((q, idx) => (idx === 0 ? { ...q, isBest: true } : { ...q, isBest: false }));
}

export function buildSameBookQuoteIndexV6(
  markets: readonly PlatformMarketRow[],
  nowIso: string | null,
): Map<string, SameBookQuoteEntry> {
  const index = new Map<string, SameBookQuoteEntry>();
  const put = (key: string, entry: SameBookQuoteEntry) => {
    if (!index.has(key)) index.set(key, entry);
  };

  for (const row of markets) {
    const cleanQuotes = selectPermittedFreshBookQuotesV6(row.bookQuotes, nowIso);
    const bestQuote = cleanQuotes[0] ?? null;
    const rawBook = row.quoteBookLabel?.trim() ?? "";
    const fallbackValid =
      typeof row.currentDecimal === "number" &&
      Number.isFinite(row.currentDecimal) &&
      row.currentDecimal >= 1.01 &&
      row.currentDecimal <= MAX_POSITIVE_DECIMAL_ODDS &&
      isPermittedBookLabelV6(rawBook) &&
      isMarketQuoteFreshWithin72h(row.quoteCapturedAtUtc, nowIso);

    const decimal = bestQuote ? bestQuote.decimal : fallbackValid ? row.currentDecimal : null;
    const bookLabel = bestQuote ? bestQuote.bookLabel : fallbackValid ? rawBook : null;
    const capturedAtUtc = bestQuote
      ? bestQuote.capturedAtUtc
      : fallbackValid
        ? (row.quoteCapturedAtUtc ?? null)
        : null;
    if (decimal === null || !bookLabel) continue;

    const entry: SameBookQuoteEntry = {
      decimal,
      bookLabel,
      capturedAtUtc,
      bookQuotes: cleanQuotes,
    };

    const m = row.market.trim().toLowerCase();
    const s = row.selection.trim().toLowerCase();
    const explicitLine =
      typeof row.line === "number" && Number.isFinite(row.line) ? row.line : null;
    const resolvedLine = explicitLine ?? parseLineFromSelectionKey(s) ?? parseLineFromSelectionKey(m);

    if (resolvedLine !== null) {
      const lStr = String(resolvedLine);
      put(`${m}|${s}|${lStr}`, entry);
      const baseSel = s.replace(/_[+-]?\d+(?:[._]\d+)?$/, "");
      if (baseSel && baseSel !== s) {
        put(`${m}|${baseSel}|${lStr}`, entry);
      }
    } else {
      put(`${m}|${s}`, entry);
    }
  }

  return index;
}

export function lookupQuoteV6(
  index: ReadonlyMap<string, SameBookQuoteEntry>,
  keys: readonly string[],
): SameBookQuoteEntry | null {
  for (const key of keys) {
    const hit = index.get(key);
    if (hit && hit.decimal >= 1.01) return hit;
  }
  return null;
}

export function resolveSameBookCompanionDecimalsV6(
  legs: ReadonlyArray<SameBookQuoteEntry | null>,
): readonly number[] | null {
  if (legs.length < 2) return null;
  const present: SameBookQuoteEntry[] = [];
  for (const leg of legs) {
    if (!leg || !Number.isFinite(leg.decimal) || leg.decimal < 1.01) return null;
    present.push(leg);
  }

  const legBookMaps = present.map((leg) => {
    const map = new Map<string, number>();
    for (const q of leg.bookQuotes) {
      if (!Number.isFinite(q.decimal) || q.decimal < 1.01) continue;
      if (!isPermittedMarketQuoteBook(q.book, q.bookLabel)) continue;
      const key = normalizeBookKey(q.book || q.bookLabel);
      if (key && !map.has(key)) map.set(key, q.decimal);
    }
    if (map.size === 0 && isPermittedBookLabelV6(leg.bookLabel)) {
      const primary = normalizeBookKey(leg.bookLabel.split(/[·|]/)[0] ?? leg.bookLabel);
      if (primary) map.set(primary, leg.decimal);
    }
    return map;
  });

  const first = legBookMaps[0];
  if (!first) return null;
  const commonBooks: string[] = [];
  for (const bookKey of first.keys()) {
    if (legBookMaps.every((m) => m.has(bookKey))) {
      commonBooks.push(bookKey);
    }
  }
  if (commonBooks.length === 0) return null;

  commonBooks.sort((a, b) => {
    const pa = SHARP_COMPANION_BOOK_PRIORITY.findIndex((t) => a.includes(t));
    const pb = SHARP_COMPANION_BOOK_PRIORITY.findIndex((t) => b.includes(t));
    const ra = pa >= 0 ? pa : 99;
    const rb = pb >= 0 ? pb : 99;
    if (ra !== rb) return ra - rb;
    return a.localeCompare(b);
  });

  const chosen = commonBooks[0]!;
  return legBookMaps.map((m) => m.get(chosen)!);
}

export function mergeUniqueBullets(
  existing: readonly CatalogEvidenceBullet[],
  extra: readonly string[],
): readonly CatalogEvidenceBullet[] {
  if (extra.length === 0) return existing;
  const seen = new Set(existing.map((b) => b.label.trim().toLowerCase()));
  const out: CatalogEvidenceBullet[] = [...existing];
  for (const raw of extra) {
    const clean = raw.trim();
    if (!clean || !isSafePublicLabel(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label: clean, ratePct: null, tone: "neutral" });
  }
  return out.slice(0, 5);
}

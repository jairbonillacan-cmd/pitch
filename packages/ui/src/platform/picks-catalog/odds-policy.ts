import {
  isBlockedMarketQuoteBook,
  isPermittedMarketQuoteBook,
  isSafePublicLabel,
} from "@pitchlab/contracts/client";
import { ALLOWED_BOOKMAKER_IDS, normalizeBookKey } from "../bookmakers";

export const MAX_SHARP_EV_PCT = 18;
export const MAX_SOFT_EV_PCT = 22;
export const MAX_DEVIG_PROB_DIVERGENCE = 0.12;
export const MAX_QUOTE_AGE_MS = 72 * 60 * 60 * 1000;
export const MAX_FUTURE_SKEW_MS = 6 * 60 * 60 * 1000;
export const MAX_AUDITABLE_EDGE_PTS = 15;

export const SHARP_BOOK_PRIORITY: readonly string[] = Object.freeze([
  "pinnacle",
  "betcris",
  "betonline",
  "betonlineag",
  "matchbook",
  "smarkets",
  "circa",
  "circasports",
  "bookmaker",
  "lowvig",
  "betfair",
  "betfairexchange",
]);

export const SHARP_BOOK_TOKENS: ReadonlySet<string> = new Set(SHARP_BOOK_PRIORITY);

export const HAS_UNIT_RE =
  /\b(goles|gol|puntos|punto|pts|carreras|carrera|córners|corners|esquinas|faltas|tarjetas|amarillas|tiros|remates|rebotes|asistencias|triples)\b/i;

export const BARE_TOTAL_RE = /^(?:más|menos)\s+de\s+\d+(?:[.,]\d+)?$/i;

function normalizeSharpText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isSharpBookLabel(bookKeyOrLabel: string | null | undefined): boolean {
  if (!bookKeyOrLabel) return false;
  const cleaned = normalizeSharpText(bookKeyOrLabel);
  if (!cleaned) return false;
  const collapsed = cleaned.replace(/\s+/g, "");
  if (SHARP_BOOK_TOKENS.has(collapsed)) return true;
  for (const token of cleaned.split(/\s+/)) {
    if (SHARP_BOOK_TOKENS.has(token)) return true;
  }
  const normalizedKey = normalizeBookKey(bookKeyOrLabel);
  if (SHARP_BOOK_TOKENS.has(normalizedKey)) return true;
  return false;
}

export function sharpBookPriorityRank(bookKeyOrLabel: string | null | undefined): number {
  if (!bookKeyOrLabel) return 99;
  const cleaned = normalizeSharpText(bookKeyOrLabel);
  if (!cleaned) return 99;
  const collapsed = cleaned.replace(/\s+/g, "");
  const tokens = cleaned.split(/\s+/);
  for (let idx = 0; idx < SHARP_BOOK_PRIORITY.length; idx += 1) {
    const candidate = SHARP_BOOK_PRIORITY[idx]!;
    if (collapsed === candidate || tokens.includes(candidate)) {
      return idx;
    }
  }
  return 99;
}

export function resolveEvCapPct(bookKeyOrLabel?: string | null): number {
  return isSharpBookLabel(bookKeyOrLabel) ? MAX_SHARP_EV_PCT : MAX_SOFT_EV_PCT;
}

export function isPermittedBookKey(raw: string | null | undefined): boolean {
  if (typeof raw !== "string") return false;
  const key = normalizeBookKey(raw);
  return key.length > 0 && isPermittedMarketQuoteBook(key) && ALLOWED_BOOKMAKER_IDS.has(key);
}

export function isSafePermittedBookLabel(
  label: string | null | undefined,
  opts?: {
    readonly allowEmpty?: boolean;
    readonly allowManualAlias?: boolean;
  },
): boolean {
  if (label == null || label.trim().length === 0) {
    return opts?.allowEmpty === true;
  }
  const trimmed = label.trim();
  if (opts?.allowManualAlias && trimmed.toLowerCase() === "tu momio") {
    return true;
  }
  if (!isSafePublicLabel(trimmed)) return false;
  const primary = trimmed.split(/[·|]/)[0]?.trim() ?? trimmed;
  return (
    !isBlockedMarketQuoteBook(primary, trimmed) &&
    isPermittedMarketQuoteBook(primary, trimmed)
  );
}

export function isQuoteTimestampFresh(
  capturedAtUtc: string | null | undefined,
  anchorMs: number | null,
  opts?: { readonly allowUnanchored?: boolean },
): boolean {
  if (anchorMs !== null && Number.isFinite(anchorMs)) {
    if (!capturedAtUtc) return false;
    const ms = Date.parse(capturedAtUtc);
    if (!Number.isFinite(ms)) return false;
    const ageMs = anchorMs - ms;
    return ageMs >= -MAX_FUTURE_SKEW_MS && ageMs <= MAX_QUOTE_AGE_MS;
  }
  if (opts?.allowUnanchored) {
    if (!capturedAtUtc) return true;
    return Number.isFinite(Date.parse(capturedAtUtc));
  }
  return false;
}

export function computePolicyExpectedValuePct(
  probability: number,
  houseDecimal: number | null | undefined,
): number | null {
  if (
    !Number.isFinite(probability) ||
    probability <= 0.005 ||
    probability >= 0.995 ||
    houseDecimal == null ||
    !Number.isFinite(houseDecimal) ||
    houseDecimal <= 1.01
  ) {
    return null;
  }
  return Math.round((probability * houseDecimal - 1) * 1000) / 10;
}

export interface PolicyEvEvaluation {
  readonly rawEvPct: number | null;
  readonly evPct: number | null;
  readonly edgePts: number | null;
  readonly evCapPct: number;
  readonly isOutlierEv: boolean;
  readonly isDeVigDivergent: boolean;
}

export function evaluatePolicyAuditableEv(params: {
  readonly probability: number;
  readonly houseDecimal: number | null | undefined;
  readonly bookKeyOrLabel?: string | null;
  readonly deVigProb?: number | null;
}): PolicyEvEvaluation {
  const { probability, houseDecimal, bookKeyOrLabel, deVigProb } = params;
  const evCapPct = resolveEvCapPct(bookKeyOrLabel);
  if (
    houseDecimal == null ||
    !Number.isFinite(houseDecimal) ||
    houseDecimal <= 1.01 ||
    !Number.isFinite(probability) ||
    probability <= 0.005 ||
    probability >= 0.995
  ) {
    return {
      rawEvPct: null,
      evPct: null,
      edgePts: null,
      evCapPct,
      isOutlierEv: false,
      isDeVigDivergent: false,
    };
  }
  const rawEvPct = computePolicyExpectedValuePct(probability, houseDecimal);
  const isDeVigDivergent =
    deVigProb != null &&
    Number.isFinite(deVigProb) &&
    Math.abs(probability - deVigProb) > MAX_DEVIG_PROB_DIVERGENCE;
  const isOutlierEv = (rawEvPct !== null && rawEvPct > evCapPct) || isDeVigDivergent;
  const evPct = rawEvPct !== null && !isOutlierEv ? rawEvPct : null;
  const edgePts = !isOutlierEv
    ? Math.round((probability - 1 / houseDecimal) * 1000) / 10
    : null;
  return {
    rawEvPct,
    evPct,
    edgePts,
    evCapPct,
    isOutlierEv,
    isDeVigDivergent,
  };
}

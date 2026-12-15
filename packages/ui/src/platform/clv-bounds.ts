export const PARLAY_ORIGIN_LABEL = "Parlay Combinado";

export const MAX_CREDIBLE_SINGLE_CLV_PCT = 25;
export const MAX_CREDIBLE_PARLAY_CLV_PCT = 50;
export const MIN_CREDIBLE_CLV_PCT = -60;

export interface ParlayClassifiableEntry {
  readonly isParlay?: boolean;
  readonly pickKind?: "single" | "parlay" | string;
  readonly origin?: string | null;
  readonly parlayLegs?: ReadonlyArray<unknown> | null;
  readonly pickId?: string | null;
}

export function isParlayClvEntry(entry: ParlayClassifiableEntry): boolean {
  return Boolean(
    entry.isParlay ||
      entry.pickKind === "parlay" ||
      entry.origin === PARLAY_ORIGIN_LABEL ||
      (Array.isArray(entry.parlayLegs) && entry.parlayLegs.length > 1) ||
      (typeof entry.pickId === "string" && entry.pickId.startsWith("parlay:")),
  );
}

export function isCredibleClvPct(
  clvPct: number | null | undefined,
  isParlay: boolean = false,
): clvPct is number {
  if (typeof clvPct !== "number" || !Number.isFinite(clvPct)) {
    return false;
  }
  const maxCredible = isParlay ? MAX_CREDIBLE_PARLAY_CLV_PCT : MAX_CREDIBLE_SINGLE_CLV_PCT;
  return clvPct <= maxCredible && clvPct >= MIN_CREDIBLE_CLV_PCT;
}

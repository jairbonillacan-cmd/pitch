export const MAX_PARLAY_LEGS = 6;

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function clampProb(value: number, min = 1e-4, max = 1 - min): number {
  return clamp(Number.isFinite(value) ? value : 0.5, min, max);
}

export function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

export function roundToHalf(value: number): number {
  return Math.round(value - 0.5) + 0.5;
}

export function decimalToAmericanSafe(decimalOdds: number): number | null {
  if (!Number.isFinite(decimalOdds) || decimalOdds <= 1) return null;
  const raw = decimalOdds >= 2 ? (decimalOdds - 1) * 100 : -100 / (decimalOdds - 1);
  return Number.isFinite(raw) ? Math.round(raw) : null;
}

export function createLengthPrefixedCacheKey(...parts: readonly string[]): string {
  return parts.map((part) => `${part.length}:${part}`).join("|");
}

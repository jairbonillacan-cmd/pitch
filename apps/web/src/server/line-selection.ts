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
  let bestDist = Math.abs(best.pOver - 0.56);
  for (let i = 1; i < pool.length; i += 1) {
    const cand = pool[i]!;
    const dist = Math.abs(cand.pOver - 0.56);
    if (dist < bestDist) {
      bestDist = dist;
      best = cand;
    }
  }
  return best;
}

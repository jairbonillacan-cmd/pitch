export function computeSlipProbBounds(
  legs: readonly { readonly pick: { readonly gameId: string; readonly p: number } }[],
): { readonly lower: number; readonly upper: number } {
  if (legs.length === 0) return { lower: 0, upper: 0 };
  const byGame = new Map<string, number[]>();
  for (const leg of legs) {
    const p = Math.min(0.99, Math.max(0.01, leg.pick.p));
    const list = byGame.get(leg.pick.gameId) ?? [];
    list.push(p);
    byGame.set(leg.pick.gameId, list);
  }
  let lower = 1;
  let upper = 1;
  for (const probs of byGame.values()) {
    if (probs.length === 1) {
      lower *= probs[0] ?? 0.5;
      upper *= probs[0] ?? 0.5;
    } else {
      const sumP = probs.reduce((acc, v) => acc + v, 0);
      const minP = probs.reduce((acc, v) => Math.min(acc, v), 1);
      const lo = Math.max(0.0001, sumP - (probs.length - 1));
      lower *= lo;
      upper *= Math.max(lo, minP);
    }
  }
  return {
    lower: Math.max(0.0001, Math.min(0.99, lower)),
    upper: Math.max(0.0001, Math.min(0.99, upper)),
  };
}

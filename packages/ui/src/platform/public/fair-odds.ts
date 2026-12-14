function clampProbability(probability: number): number {
  return Math.min(0.99, Math.max(0.01, probability));
}

export function formatFairDecimalFromProb(probability: number): string {
  return (1 / clampProbability(probability)).toFixed(2);
}

export function formatFairAmericanFromProb(probability: number): string {
  const clamped = clampProbability(probability);
  if (clamped >= 0.5) {
    return `−${Math.max(100, Math.round((clamped / (1 - clamped)) * 100))}`;
  }
  return `+${Math.max(100, Math.round(((1 - clamped) / clamped) * 100))}`;
}

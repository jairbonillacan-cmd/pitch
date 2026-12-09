export type MarketPulseSide = "home" | "draw" | "away";

export const MARKET_PULSE_MIN_VOLUME = { usd: 5_000, contracts: 10_000 } as const;

export const MARKET_PULSE_LEAN_GAP = 0.12;

export interface MarketPulseView {
  unit: "usd" | "contracts";
  observedAt: string;
  totalVolume: number;
  thin: boolean;
  sides: Array<{
    side: MarketPulseSide;
    volume: number;
    share: number;
    price: number | null;
  }>;
}

export function marketPulseLean(
  view: MarketPulseView,
  model: Partial<Record<MarketPulseSide, number>>,
): { side: MarketPulseSide; share: number; model: number; gap: number } | null {
  if (view.thin) return null;
  let best: { side: MarketPulseSide; share: number; model: number; gap: number } | null = null;
  for (const s of view.sides) {
    const p = model[s.side];
    if (p === undefined) continue;
    const gap = s.share - p;
    if (gap >= MARKET_PULSE_LEAN_GAP && (!best || gap > best.gap)) {
      best = { side: s.side, share: s.share, model: p, gap };
    }
  }
  return best;
}

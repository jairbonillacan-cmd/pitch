import { z } from "zod";
import {
  MARKET_PULSE_LEAN_GAP,
  MARKET_PULSE_MIN_VOLUME,
  marketPulseLean,
  type MarketPulseSide,
  type MarketPulseView,
} from "./market-pulse-pure";

export {
  MARKET_PULSE_LEAN_GAP,
  MARKET_PULSE_MIN_VOLUME,
  marketPulseLean,
  type MarketPulseSide,
  type MarketPulseView,
};

export const MarketPulseSideSchema = z.enum(["home", "draw", "away"]);

export const MarketPulseEntrySchema = z.object({
  gameId: z.string().min(1),
  source: z.enum(["polymarket", "kalshi"]),
  unit: z.enum(["usd", "contracts"]),
  observedAt: z.string().min(10),
  outcomes: z
    .array(
      z.object({
        side: MarketPulseSideSchema,
        volume: z.number().nonnegative(),
        price: z.number().min(0).max(1).nullable(),
      }),
    )
    .min(2)
    .max(3),
});
export type MarketPulseEntry = z.infer<typeof MarketPulseEntrySchema>;

export const MarketPulseFileSchema = z.object({
  schemaVersion: z.literal(1),
  league: z.string().min(1),
  observedAt: z.string().min(10),
  entries: z.array(MarketPulseEntrySchema),
});
export type MarketPulseFile = z.infer<typeof MarketPulseFileSchema>;

export function toMarketPulseView(entry: MarketPulseEntry): MarketPulseView {
  const totalVolume = entry.outcomes.reduce((sum, o) => sum + o.volume, 0);
  const order: Record<MarketPulseSide, number> = { home: 0, draw: 1, away: 2 };
  return {
    unit: entry.unit,
    observedAt: entry.observedAt,
    totalVolume,
    thin: totalVolume < MARKET_PULSE_MIN_VOLUME[entry.unit],
    sides: [...entry.outcomes]
      .sort((a, b) => order[a.side] - order[b.side])
      .map((o) => ({
        side: o.side,
        volume: o.volume,
        share: totalVolume > 0 ? o.volume / totalVolume : 0,
        price: o.price,
      })),
  };
}

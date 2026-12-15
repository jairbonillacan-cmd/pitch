import { getLeagueCapability } from "@pitchlab/contracts";
import type { MarketAlertRow, MarketAlertTrigger } from "@pitchlab/db/market-alerts";

export function serializeAlert(row: MarketAlertRow) {
  return {
    id: row.id,
    name: row.name,
    trigger: row.trigger,
    league: row.league,
    marketFamily: row.marketFamily,
    selection: row.selection,
    thresholdEvPct: row.thresholdEvPct,
    minDecimal: row.minDecimal,
    maxDecimal: row.maxDecimal,
    direction: row.direction,
    bookmaker: row.bookmaker,
    cooldownMinutes: row.cooldownMinutes,
    channel: row.channel,
    active: row.active,
    lastFiredAtIso: row.lastFiredAt ? row.lastFiredAt.toISOString() : null,
    lastFiredHash: row.lastFiredHash,
    firedCount: row.firedCount,
    createdAtIso: row.createdAt.toISOString(),
    updatedAtIso: row.updatedAt.toISOString(),
  };
}

export function isValidMergedLeagueMarketPair(merged: {
  readonly trigger: MarketAlertTrigger;
  readonly league: string | null;
  readonly marketFamily: string | null;
}): boolean {
  if (!merged.league || !merged.marketFamily) return true;
  const cap = getLeagueCapability(merged.league);
  if (!cap) return false;
  return cap.supportedMarketFamilies.some((fam) => fam === merged.marketFamily);
}

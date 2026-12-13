import { parseLiveTeamStats, type BzLiveStats } from "@pitchlab/ingest/providers/bzzoiro-live";

export function matchesStatsEvent(raw: BzLiveStats | null | undefined, eventId?: string): boolean {
  return raw?.event_id == null ||
    (Number.isSafeInteger(raw.event_id) && raw.event_id > 0 && String(raw.event_id) === eventId);
}

export function hasBothTeamStats(raw: BzLiveStats | null | undefined): boolean {
  return (["home", "away"] as const).every((side) =>
    Object.values(parseLiveTeamStats(raw?.stats?.[side])).some((value) => value != null),
  );
}

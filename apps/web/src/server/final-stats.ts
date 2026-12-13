import { LiveScoreboardEntrySchema } from "@pitchlab/contracts";
import { getProviderLinks, inArray, liveFeedCache, type Db } from "@pitchlab/db";
import { parseLiveTeamStats, type BzLiveStats } from "@pitchlab/ingest/providers/bzzoiro-live";
import type { FinalMatchScore, MatchFinalStatsV6 } from "./settlement";
import { matchesStatsEvent } from "./live-stats-policy";

export function verifiedStats(
  payload: { finalEntry?: unknown; raw?: BzLiveStats | null },
  score: FinalMatchScore,
  providerEventId?: string,
): MatchFinalStatsV6 | null {
  if (!matchesStatsEvent(payload.raw, providerEventId)) return null;
  const event = LiveScoreboardEntrySchema.safeParse(payload.finalEntry);
  if (!event.success || event.data.phase !== "final" || event.data.gameId !== score.gameId ||
    event.data.score?.home !== score.home || event.data.score.away !== score.away) return null;
  if (score.fixture && (score.fixture.league !== event.data.league ||
      score.fixture.kickoff !== Date.parse(event.data.kickoffUtc))) return null;
  const half = event.data.htScore;
  if (half && (!Number.isSafeInteger(half.home) || !Number.isSafeInteger(half.away) ||
    half.home < 0 || half.away < 0 || half.home > score.home || half.away > score.away)) return null;
  const stats = { home: parseLiveTeamStats(payload.raw?.stats?.home), away: parseLiveTeamStats(payload.raw?.stats?.away) };
  const counts: Record<string, number> = {};
  for (const stat of ["corners", "shots", "shotsOnTarget", "yellowCards", "redCards", "fouls"] as const) {
    for (const side of ["home", "away"] as const) {
      const value = stats[side][stat];
      if (value != null && Number.isSafeInteger(value) && value >= 0) counts[stat + (side === "home" ? "Home" : "Away")] = value;
    }
  }
  if (!event.data.htScore && !Object.keys(counts).length) return null;
  return { htScore: event.data.htScore, ...counts };
}

function containsStats(candidate: MatchFinalStatsV6, required: MatchFinalStatsV6) {
  return Object.entries(required).every(([key, value]) =>
    value == null || JSON.stringify(candidate[key as keyof MatchFinalStatsV6]) === JSON.stringify(value),
  );
}

export async function readFinalStats(
  db: Db,
  ids: Set<string>,
  scores: Map<string, FinalMatchScore>,
  rejected = new Set<string>(),
) {
  const result = new Map<string, MatchFinalStatsV6>();
  const lookups = new Set<string>();
  for (const id of ids) {
    const score = scores.get(id);
    if (score) for (const alias of score.fixture?.ids ?? [id]) lookups.add(alias);
  }
  const verified = new Set<string>();
  for (const prefix of ["live:stats-final:", "live:stats-raw:", "live:stats-recovered:"]) {
    const keys = [...lookups].filter((id) => (prefix !== "live:stats-raw:" || !verified.has(id)) && !rejected.has(id)).map((id) => prefix + id);
    for (let i = 0; i < keys.length; i += 40) {
      const rows = await db.select().from(liveFeedCache).where(inArray(liveFeedCache.cacheKey, keys.slice(i, i + 40))).limit(40);
      const links = await getProviderLinks(db, "bzzoiro", rows.map((row) => row.cacheKey.slice(prefix.length)));
      for (const row of rows) {
        const id = row.cacheKey.slice(prefix.length);
        const score = scores.get(id);
        if (!score || !row.payload || typeof row.payload !== "object") continue;
        const stats = verifiedStats(row.payload, score, links.get(id));
        if (!stats) continue;
        verified.add(id);
        for (const alias of score.fixture?.ids ?? [id]) {
          if (!ids.has(alias) || rejected.has(alias)) continue;
          const previous = result.get(alias);
          if (previous && containsStats(previous, stats)) continue;
          if (previous && !containsStats(stats, previous)) {
            rejected.add(alias);
            result.delete(alias);
          } else {
            result.set(alias, stats);
          }
        }
      }
    }
  }
  return result;
}

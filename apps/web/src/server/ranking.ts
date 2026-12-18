import {
  loadMatchResults,
  loadRankingParticipants,
  loadWinnerVotes,
  recordMatchResults,
  type Db,
} from "@pitchlab/db";
import {
  pollHitsByUser,
  rankingWindows,
  topTenHistory,
  type RankingRowPayload,
} from "@pitchlab/ui/ranking";
import type { PlatformGame } from "@pitchlab/ui/types";
import { loadFinishedPlatformGames } from "./platform-data";

const DAY_MS = 86_400_000;
const RANKING_TTL_MS = 2 * 60_000;
const EXTRAS_TTL_MS = 15 * 60_000;

interface RankingMemoEntry {
  readonly at: number;
  readonly value: RankingRowPayload[];
}

interface ExtrasMemoEntry {
  readonly at: number;
  readonly gamesRef: readonly PlatformGame[] | undefined;
  readonly gamesLength: number;
  readonly gamesStamp: number;
  readonly value: CommunityBadgeExtras;
}

let rankingMemoByDb = new WeakMap<Db, RankingMemoEntry>();
let extrasMemoByDb = new WeakMap<Db, ExtrasMemoEntry>();

function hashGamesOverride(games: readonly PlatformGame[]): number {
  let h = 2166136261;
  for (let i = 0; i < games.length; i += 1) {
    const g = games[i]!;
    if (g.status !== "FT" || !g.score) continue;
    for (let j = 0; j < g.id.length; j += 1) {
      h = Math.imul(h ^ g.id.charCodeAt(j), 16777619);
    }
    h = Math.imul(h ^ (g.score.home + 1009), 16777619);
    h = Math.imul(h ^ (g.score.away + 65537), 16777619);
  }
  return h >>> 0;
}

export function resetRankingCacheForTests(): void {
  rankingMemoByDb = new WeakMap<Db, RankingMemoEntry>();
  extrasMemoByDb = new WeakMap<Db, ExtrasMemoEntry>();
}

export async function loadRankingRows(db: Db, now: Date = new Date()): Promise<RankingRowPayload[]> {
  const nowMs = now.getTime();
  const cached = rankingMemoByDb.get(db);
  if (cached && nowMs >= cached.at && nowMs - cached.at < RANKING_TTL_MS) return cached.value;
  const people = await loadRankingParticipants(db, new Date(nowMs - 30 * DAY_MS));
  const value = people
    .map((p) => ({
      handle: p.handle,
      name: p.name,
      avatarUrl: p.avatarUrl,
      isTipster: p.isTipster,
      windows: rankingWindows(p.picks, now),
    }))
    .filter((r) => r.windows["30d"].settled > 0);
  rankingMemoByDb.set(db, { at: nowMs, value });
  return value;
}

export interface CommunityBadgeExtras {
  topTen: Map<string, { weeks: number; monthly: boolean }>;
  pollHits: Map<string, number>;
}

async function persistFinishedResults(db: Db, games: readonly PlatformGame[]): Promise<void> {
  const finished = games
    .filter((g) => g.status === "FT" && g.score)
    .map((g) => ({ gameId: g.id, home: g.score!.home, away: g.score!.away }));
  await recordMatchResults(db, finished);
}

export async function loadCommunityBadgeExtras(
  db: Db,
  now: Date = new Date(),
  games?: readonly PlatformGame[],
): Promise<CommunityBadgeExtras> {
  const nowMs = now.getTime();
  const gamesLength = games ? games.length : -1;
  const gamesStamp = games ? hashGamesOverride(games) : 0;
  const cached = extrasMemoByDb.get(db);
  if (
    cached &&
    nowMs >= cached.at &&
    nowMs - cached.at < EXTRAS_TTL_MS &&
    cached.gamesRef === games &&
    cached.gamesLength === gamesLength &&
    cached.gamesStamp === gamesStamp
  ) {
    return cached.value;
  }
  const resolvedGames = games ?? loadFinishedPlatformGames();
  await persistFinishedResults(db, resolvedGames);
  const [people, results] = await Promise.all([loadRankingParticipants(db), loadMatchResults(db)]);
  const votes = await loadWinnerVotes(db, [...results.keys()]);
  const value: CommunityBadgeExtras = {
    topTen: topTenHistory(people.map((p) => ({ id: p.userId, entries: p.picks })), now),
    pollHits: pollHitsByUser(votes, results),
  };
  extrasMemoByDb.set(db, { at: nowMs, gamesRef: games, gamesLength, gamesStamp, value });
  return value;
}

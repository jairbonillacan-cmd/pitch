import { loadAllActiveLeagueSnapshots, PRODUCT_LEAGUES } from "./snapshots";

export function findGameKickoff(gameId: string): Date | null {
  const envelopes = loadAllActiveLeagueSnapshots();
  for (const league of PRODUCT_LEAGUES) {
    const game = envelopes[league]?.data?.games.find((g) => g.id === gameId);
    if (game?.kickoffUtc) {
      const t = Date.parse(game.kickoffUtc);
      return Number.isFinite(t) ? new Date(t) : null;
    }
  }
  return null;
}

export function indexGameKickoffs(): ReadonlyMap<string, Date | null> {
  const envelopes = loadAllActiveLeagueSnapshots();
  const index = new Map<string, Date | null>();
  for (const league of PRODUCT_LEAGUES) {
    for (const game of envelopes[league]?.data?.games ?? []) {
      if (!game.kickoffUtc || index.has(game.id)) continue;
      const instant = Date.parse(game.kickoffUtc);
      index.set(game.id, Number.isFinite(instant) ? new Date(instant) : null);
    }
  }
  return index;
}

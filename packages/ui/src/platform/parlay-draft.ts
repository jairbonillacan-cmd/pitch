import { checkParlayCompatibility } from "./parlay-engine";
import { MAX_PARLAY_LEGS } from "./platform-storage";
import type { ParlayLeg, PlatformGame } from "./types";

export const draftKey = "pl-parlay-draft-v1";
const lifetime = 30 * 60_000;

export function encodeDraft(scope: string, legs: ParlayLeg[], allowSgp: boolean, now: number): string {
  return JSON.stringify({
    scope, allowSgp, savedAt: now,
    items: legs.map(({ pick }) => ({
      id: pick.id, gameId: pick.gameId, market: pick.marketDecimal, fair: pick.fairDecimal,
      line: pick.line ?? null, selection: pick.selectionKey,
    })),
  });
}

export function restoreDraft(raw: string, scope: string, games: readonly PlatformGame[], now: number) {
  const result = resolveDraft(raw, scope, games, now);
  return typeof result === "string" ? null : result;
}

export function resolveDraft(raw: string, scope: string, games: readonly PlatformGame[] | null, now: number) {
  try {
    const draft = JSON.parse(raw);
    if (!scope || draft?.scope !== scope) return null;
    if (typeof draft.allowSgp !== "boolean" ||
      !Number.isSafeInteger(draft.savedAt) || draft.savedAt > now || now - draft.savedAt >= lifetime ||
      !Array.isArray(draft.items) || !draft.items.length || draft.items.length > MAX_PARLAY_LEGS) return "discard" as const;
    if (!games) return "pending" as const;
    const legs: ParlayLeg[] = [];
    const allowSgp: boolean = draft.allowSgp;
    for (const item of draft.items) {
      const game = games.find((g) => g.id === item.gameId);
      if (!game || game.status !== "NS" || !(Date.parse(game.kickoffUtc) > now)) return "discard" as const;
      const pick = [...game.picks, ...game.parlayCandidates ?? []].find((p) => p.id === item.id);
      if (!pick || pick.isRedacted || pick.gameStatus !== "NS" || pick.gameId !== game.id ||
          pick.marketDecimal !== item.market || pick.fairDecimal !== item.fair || (pick.line ?? null) !== item.line ||
          pick.selectionKey !== item.selection || legs.some((leg) => leg.pick.id === pick.id) ||
          !checkParlayCompatibility(legs, pick, allowSgp).allowed) return "discard" as const;
      legs.push({ pick });
    }
    return { legs, allowSgp };
  } catch {
    return null;
  }
}

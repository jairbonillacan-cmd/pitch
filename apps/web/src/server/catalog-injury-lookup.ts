import { cleanTeamRouteSlug, type TeamSquadEntry } from "@pitchlab/contracts";
import { isDoubtfulAvailabilityV6, isHardBlockedAvailabilityV6 } from "@pitchlab/spacetime/v6";
import type { PlatformGame } from "@pitchlab/ui/types";
import { readLeagueInjuriesMap } from "./props-explorer";
import { resolveSnapshotsRoot } from "./snapshots";

export function normalizeCatalogPlayerToken(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface GameInjuryLookupV6 {
  readonly bySidePlayer: ReadonlyMap<string, string>;
  readonly byPlayer: ReadonlyMap<string, string>;
  readonly resolvedMap: ReadonlyMap<string, string>;
}

function injurySeverityRank(status: string): number {
  if (isHardBlockedAvailabilityV6(null, status)) return 3;
  if (isDoubtfulAvailabilityV6(null, status)) return 2;
  return 1;
}

function setInjuryWithPrecedence(
  target: Map<string, string>,
  key: string,
  status: string,
): void {
  const cleanStatus = status.trim();
  if (!cleanStatus) return;
  const existing = target.get(key);
  if (existing !== undefined && injurySeverityRank(existing) >= injurySeverityRank(cleanStatus)) {
    return;
  }
  target.set(key, cleanStatus);
}

function collectTeamSlugTokens(rawValues: readonly (string | null | undefined)[]): Set<string> {
  const tokens = new Set<string>();
  for (const raw of rawValues) {
    if (!raw) continue;
    const lower = raw.trim().toLowerCase();
    if (lower) tokens.add(lower);
    const cleaned = cleanTeamRouteSlug(raw);
    if (cleaned) tokens.add(cleaned);
    if (lower.includes(".")) {
      const afterDot = lower.split(".").slice(1).join(".");
      if (afterDot) tokens.add(afterDot);
    }
  }
  return tokens;
}

export function buildInjuryLookupForGame(
  game: PlatformGame,
  externalMap?: ReadonlyMap<string, string>,
  squads?: {
    readonly homeSquad?: TeamSquadEntry | null;
    readonly awaySquad?: TeamSquadEntry | null;
  },
): GameInjuryLookupV6 {
  const bySidePlayer = new Map<string, string>();
  const byPlayer = new Map<string, string>();
  const unprefixedByPlayer = new Map<string, string>();

  const homeConcreteSlugs = collectTeamSlugTokens([
    game.home.slug,
    squads?.homeSquad?.teamSlug,
    squads?.homeSquad?.teamId,
  ]);
  const awayConcreteSlugs = collectTeamSlugTokens([
    game.away.slug,
    squads?.awaySquad?.teamSlug,
    squads?.awaySquad?.teamId,
  ]);
  const homeMatchTokens = new Set<string>(["home", ...homeConcreteSlugs]);
  const awayMatchTokens = new Set<string>(["away", ...awayConcreteSlugs]);

  for (const abs of game.preGame?.absences ?? []) {
    const pKey = normalizeCatalogPlayerToken(abs.player);
    if (!pKey) continue;
    setInjuryWithPrecedence(bySidePlayer, `${abs.teamSide}|${pKey}`, abs.status);
    setInjuryWithPrecedence(byPlayer, pKey, abs.status);
  }

  const ingestKeyStatus = (rawKey: string, status: string) => {
    const cleanStatus = status.trim();
    if (!cleanStatus) return;
    const pipeIdx = rawKey.indexOf("|");
    if (pipeIdx >= 0) {
      const prefix = rawKey.slice(0, pipeIdx).trim().toLowerCase();
      const prefixClean = cleanTeamRouteSlug(prefix);
      const prefixAfterDot = prefix.includes(".") ? prefix.split(".").slice(1).join(".") : "";
      const pKey = normalizeCatalogPlayerToken(rawKey.slice(pipeIdx + 1));
      if (!pKey) return;

      const matchesHome =
        homeMatchTokens.has(prefix) ||
        (prefixClean.length > 0 && homeMatchTokens.has(prefixClean)) ||
        (prefixAfterDot.length > 0 && homeMatchTokens.has(prefixAfterDot));
      const matchesAway =
        awayMatchTokens.has(prefix) ||
        (prefixClean.length > 0 && awayMatchTokens.has(prefixClean)) ||
        (prefixAfterDot.length > 0 && awayMatchTokens.has(prefixAfterDot));

      if (matchesHome) {
        setInjuryWithPrecedence(bySidePlayer, `home|${pKey}`, cleanStatus);
        setInjuryWithPrecedence(byPlayer, pKey, cleanStatus);
      }
      if (matchesAway) {
        setInjuryWithPrecedence(bySidePlayer, `away|${pKey}`, cleanStatus);
        setInjuryWithPrecedence(byPlayer, pKey, cleanStatus);
      }
    } else {
      const pKey = normalizeCatalogPlayerToken(rawKey);
      if (!pKey) return;
      setInjuryWithPrecedence(byPlayer, pKey, cleanStatus);
      setInjuryWithPrecedence(unprefixedByPlayer, pKey, cleanStatus);
    }
  };

  if (externalMap !== undefined) {
    for (const [rawKey, status] of externalMap.entries()) {
      ingestKeyStatus(rawKey, status);
    }
  } else {
    const diskInjuries = readLeagueInjuriesMap(resolveSnapshotsRoot(), String(game.league));
    for (const [rawKey, entry] of diskInjuries.entries()) {
      ingestKeyStatus(rawKey, entry.status);
    }
  }

  const resolvedMap = new Map<string, string>();
  for (const [sidePlayerKey, status] of bySidePlayer.entries()) {
    const sep = sidePlayerKey.indexOf("|");
    if (sep <= 0) continue;
    const side = sidePlayerKey.slice(0, sep);
    const pKey = sidePlayerKey.slice(sep + 1);
    const slugs = side === "home" ? homeConcreteSlugs : awayConcreteSlugs;
    for (const slug of slugs) {
      setInjuryWithPrecedence(resolvedMap, `${slug}|${pKey}`, status);
    }
  }
  for (const [pKey, status] of unprefixedByPlayer.entries()) {
    for (const slug of homeConcreteSlugs) {
      setInjuryWithPrecedence(resolvedMap, `${slug}|${pKey}`, status);
    }
    for (const slug of awayConcreteSlugs) {
      setInjuryWithPrecedence(resolvedMap, `${slug}|${pKey}`, status);
    }
  }

  return { bySidePlayer, byPlayer, resolvedMap };
}

export function lookupPlayerInjuryStatus(
  injuryLookup: {
    readonly bySidePlayer: ReadonlyMap<string, string>;
    readonly byPlayer: ReadonlyMap<string, string>;
  },
  teamSide: "home" | "away",
  playerName: string,
): string | null {
  const pKey = normalizeCatalogPlayerToken(playerName);
  if (!pKey) return null;
  return injuryLookup.bySidePlayer.get(`${teamSide}|${pKey}`) ?? injuryLookup.byPlayer.get(pKey) ?? null;
}

import {
  LEAGUE_ASSETS,
  MASCOT_EDITIONS,
  TEAM_ASSETS,
  type MascotEdition,
  type RegisteredLeagueAsset,
  type RegisteredTeamAsset,
} from "./registry.generated";
import {
  getLocalLeagueEmblemPath,
  getLocalTeamEmblemPath,
  hasLocalLeagueAsset,
  hasLocalTeamAsset,
} from "./bzzoiro";

export {
  LEAGUE_ASSETS,
  TEAM_ASSETS,
  MASCOT_EDITIONS,
  type RegisteredLeagueAsset,
  type RegisteredTeamAsset,
  type MascotEdition,
};


export function getLeagueAsset(leagueId: string): RegisteredLeagueAsset | null {
  return LEAGUE_ASSETS[leagueId] ?? null;
}

export function hasLeagueAsset(leagueId: string): boolean {
  return hasLocalLeagueAsset(leagueId);
}

export function hasTeamAsset(league: string, slug?: string): boolean {
  return hasLocalTeamAsset(league, slug);
}

export function getTeamAsset(
  leagueOrCanonicalId: string,
  maybeSlug?: string,
): RegisteredTeamAsset | null {
  const key = maybeSlug
    ? `${leagueOrCanonicalId}.${maybeSlug}`
    : leagueOrCanonicalId;
  return TEAM_ASSETS[key] ?? null;
}

export function getTeamColors(
  league: string,
  slug: string,
): readonly [string, string] | null {
  const cleanSlug = slug.includes(".") ? slug.split(".")[1]! : slug;
  return getTeamAsset(league, cleanSlug)?.colors ?? null;
}

export function getEmblemPath(league: string, slug: string): string {
  return getLocalTeamEmblemPath(league, slug);
}

export {
  BZZOIRO_IMAGE_BASE_URL,
  BZZOIRO_LEAGUE_IDS,
  BZZOIRO_TEAM_IDS,
  ESPN_IMAGE_BASE_URL,
  buildBzzoiroTeamEmblemUrlById,
  getBzzoiroLeagueEmblemUrl,
  getBzzoiroLeagueId,
  getBzzoiroTeamEmblemUrl,
  getBzzoiroTeamId,
  getOfficialEspnLeagueLogoUrl,
  getOfficialEspnTeamLogoUrl,
  getResolvedTeamEmblem,
  isValidBzzoiroImageUrl,
  resolvePersonPhotoUrl,
  type ResolvedTeamEmblem,
} from "./bzzoiro";

export function getLeagueEmblemPath(league: string): string {
  return getLocalLeagueEmblemPath(league);
}

export { getCachedTeamColors, loadTeamColors } from "./client";

export { getFaviconPath, getLogoPath, getMascotPath } from "./brand";

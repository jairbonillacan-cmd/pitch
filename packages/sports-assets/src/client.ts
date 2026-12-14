import {
  getLocalLeagueEmblemPath,
  getLocalTeamEmblemPath,
  hasLocalLeagueAsset,
  hasLocalTeamAsset,
} from "./bzzoiro";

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

export { getFaviconPath, getLogoPath, getMascotPath } from "./brand";

export function hasLeagueAsset(leagueId: string): boolean {
  return hasLocalLeagueAsset(leagueId);
}

export function hasTeamAsset(league: string, slug?: string): boolean {
  return hasLocalTeamAsset(league, slug);
}

export function getEmblemPath(league: string, slug: string): string {
  return getLocalTeamEmblemPath(league, slug);
}

export function getLeagueEmblemPath(league: string): string {
  return getLocalLeagueEmblemPath(league);
}

type TeamColorsMap = Readonly<Record<string, { readonly colors: readonly [string, string] }>>;

let cachedTeamColorsMap: TeamColorsMap | null = null;
let teamColorsLoadPromise: Promise<TeamColorsMap> | null = null;

function lookupTeamColors(
  map: TeamColorsMap,
  league: string,
  slug: string,
): readonly [string, string] | null {
  const cleanSlug = slug.includes(".") ? slug.split(".")[1]! : slug;
  return map[`${league}.${cleanSlug}`]?.colors ?? null;
}

export function getCachedTeamColors(
  league: string,
  slug: string,
): readonly [string, string] | null {
  if (!cachedTeamColorsMap) return null;
  return lookupTeamColors(cachedTeamColorsMap, league, slug);
}

export async function loadTeamColors(
  league: string,
  slug: string,
): Promise<readonly [string, string] | null> {
  if (cachedTeamColorsMap) {
    return lookupTeamColors(cachedTeamColorsMap, league, slug);
  }
  if (!teamColorsLoadPromise) {
    teamColorsLoadPromise = import("./registry.generated").then((mod) => {
      cachedTeamColorsMap = mod.TEAM_ASSETS;
      return mod.TEAM_ASSETS;
    });
  }
  const map = await teamColorsLoadPromise;
  return lookupTeamColors(map, league, slug);
}

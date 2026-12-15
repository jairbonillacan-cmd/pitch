import { getLocalTeamEmblemPath, hasLocalTeamAsset } from "./bzzoiro";
import { getLocalLeagueEmblemPath, hasLocalLeagueAsset } from "./league-emblems";

export {
  BZZOIRO_TEAM_IDS,
  buildBzzoiroTeamEmblemUrlById,
  getBzzoiroTeamEmblemUrl,
  getBzzoiroTeamId,
  getOfficialEspnTeamLogoUrl,
  getResolvedTeamEmblem,
  isValidBzzoiroImageUrl,
  type ResolvedTeamEmblem,
} from "./bzzoiro";

export {
  BZZOIRO_IMAGE_BASE_URL,
  BZZOIRO_LEAGUE_IDS,
  ESPN_IMAGE_BASE_URL,
  getBzzoiroLeagueEmblemUrl,
  getBzzoiroLeagueId,
  getOfficialEspnLeagueLogoUrl,
} from "./league-emblems";

export { resolvePersonPhotoUrl } from "./person-photo";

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

type TeamColorsMap = Readonly<Record<string, readonly [string, string]>>;

let cachedTeamColorsMap: TeamColorsMap | null = null;
let teamColorsLoadPromise: Promise<TeamColorsMap> | null = null;

function hydrateTeamColors(raw: TeamColorsMap): TeamColorsMap {
  const out: Record<string, readonly [string, string]> = {};
  for (const [key, pair] of Object.entries(raw)) {
    out[key] = [
      pair[0].startsWith("#") ? pair[0] : `#${pair[0]}`,
      pair[1].startsWith("#") ? pair[1] : `#${pair[1]}`,
    ];
  }
  return out;
}

function lookupTeamColors(
  map: TeamColorsMap,
  league: string,
  slug: string,
): readonly [string, string] | null {
  const cleanSlug = slug.includes(".") ? slug.split(".")[1]! : slug;
  return map[`${league}.${cleanSlug}`] ?? null;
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
    teamColorsLoadPromise = import("./team-colors.generated").then((mod) => {
      const hydrated = hydrateTeamColors(mod.TEAM_COLORS);
      cachedTeamColorsMap = hydrated;
      return hydrated;
    });
  }
  const map = await teamColorsLoadPromise;
  return lookupTeamColors(map, league, slug);
}

import { NATIONAL_COMPETITION_ASSETS } from "./national-competitions.generated";
import { BZZOIRO_IMAGE_BASE_URL } from "./person-photo";

export { BZZOIRO_IMAGE_BASE_URL };
export const ESPN_IMAGE_BASE_URL = "/brand/official";

const LOCAL_LEAGUE_REVS: Readonly<Record<string, number>> = {
  "liga-mx": 1,
  "premier-league": 2,
  laliga: 1,
  bundesliga: 1,
  "serie-a": 1,
  "ligue-1": 1,
  nfl: 1,
  mlb: 1,
  nhl: 1,
};

const LOCAL_CLUB_COMPETITION_ASSETS: ReadonlySet<string> = new Set([
  "concacaf-champions",
  "leagues-cup",
]);

export const BZZOIRO_LEAGUE_IDS: Readonly<Record<string, number>> = {
  "liga-mx": 19,
  "premier-league": 1,
  laliga: 3,
  "la-liga": 3,
  bundesliga: 5,
  "serie-a": 4,
  "ligue-1": 6,
  mls: 18,
  "champions-league": 7,
  "europa-league": 8,
  "conference-league": 83,
  "uefa-super-cup": 90,
  libertadores: 32,
  sudamericana: 33,
  "caf-champions": 29,
  "liga-argentina": 85,
  brasileirao: 9,
  "brasileirao-b": 34,
  "copa-do-brasil": 35,
  "primera-a-colombia": 80,
  "copa-colombia": 81,
  "primera-chile": 111,
  "ligapro-ecuador": 112,
  "liga-1-peru": 113,
  championship: 12,
  "fa-cup": 39,
  "carabao-cup": 40,
  "segunda-espana": 38,
  "copa-del-rey": 41,
  "liga-f": 36,
  "bundesliga-2": 94,
  "dfb-pokal": 43,
  "serie-b": 100,
  "coppa-italia": 42,
  "ligue-2": 89,
  "coupe-de-france": 44,
  eredivisie: 10,
  "liga-portugal": 2,
  "pro-league-belgica": 14,
  "super-lig": 11,
  "saudi-pro-league": 17,
  "j1-league": 49,
  nba: 1,
};

const BZZOIRO_LEAGUE_IMAGE_SEGMENT: Readonly<Record<string, string>> = {
  nba: "basketball/league",
};

export function hasLocalLeagueAsset(leagueId: string): boolean {
  return Object.prototype.hasOwnProperty.call(LOCAL_LEAGUE_REVS, leagueId);
}

export function getLocalLeagueEmblemPath(league: string): string {
  const revNum = LOCAL_LEAGUE_REVS[league];
  const rev = revNum !== undefined ? `r${revNum}` : league === "premier-league" ? "r2" : "r1";
  return `/brand/sports/${league}/${rev}/svg/${league}.svg`;
}

export function getOfficialEspnLeagueLogoUrl(league: string): string | null {
  if (league === "nfl" || league === "nhl" || league === "mlb") {
    return `${ESPN_IMAGE_BASE_URL}/${league}/${league}.png`;
  }
  if (NATIONAL_COMPETITION_ASSETS.has(league) || LOCAL_CLUB_COMPETITION_ASSETS.has(league)) {
    return `${ESPN_IMAGE_BASE_URL}/competitions/${league}.png`;
  }
  return null;
}

export function getBzzoiroLeagueId(league: string): number | null {
  const id = BZZOIRO_LEAGUE_IDS[league];
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}

export function getBzzoiroLeagueEmblemUrl(league: string): string | null {
  const id = getBzzoiroLeagueId(league);
  if (id === null) return null;
  const canonicalLeague = league === "la-liga" ? "laliga" : league;
  const segment = BZZOIRO_LEAGUE_IMAGE_SEGMENT[canonicalLeague] ?? "league";
  return `${BZZOIRO_IMAGE_BASE_URL}/${segment}/${id}/?bg=transparent`;
}

export function getLeagueEmblemPath(league: string): string {
  return getLocalLeagueEmblemPath(league);
}

export function hasLeagueAsset(leagueId: string): boolean {
  return hasLocalLeagueAsset(leagueId);
}

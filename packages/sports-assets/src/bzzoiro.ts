import { findNationalTeamDef, isNationalCompetition } from "@pitchlab/contracts/client";
import { BZZOIRO_TEAM_IDS } from "./bzzoiro-teams.generated";
import {
  NATIONAL_COMPETITION_ASSETS,
  NATIONAL_COUNTRY_SLUGS,
} from "./national-assets.generated";

export { BZZOIRO_TEAM_IDS };

const LOCAL_LEAGUE_SPEC: Readonly<
  Record<string, { readonly rev: number; readonly slugs: ReadonlySet<string> }>
> = {
  "liga-mx": {
    rev: 1,
    slugs: new Set([
      "america", "atlante", "atlas", "atletico-san-luis", "chivas", "cruz-azul",
      "fc-juarez", "leon", "monterrey", "necaxa", "pachuca", "puebla",
      "pumas-unam", "queretaro", "santos-laguna", "tigres-uanl", "tijuana", "toluca",
    ]),
  },
  "premier-league": {
    rev: 2,
    slugs: new Set([
      "afc-bournemouth", "arsenal", "aston-villa", "brentford", "brighton-hove-albion",
      "chelsea", "coventry-city", "crystal-palace", "everton", "fulham",
      "hull-city", "ipswich-town", "leeds-united", "liverpool", "manchester-city",
      "manchester-united", "newcastle-united", "nottingham-forest", "sunderland", "tottenham-hotspur",
    ]),
  },
  laliga: {
    rev: 1,
    slugs: new Set([
      "athletic-club", "atletico-madrid", "osasuna", "celta-vigo", "alaves", "elche",
      "barcelona", "getafe", "levante", "malaga", "racing-santander", "rayo-vallecano",
      "deportivo-la-coruna", "espanyol", "real-betis", "real-madrid", "real-sociedad",
      "sevilla", "valencia", "villarreal",
    ]),
  },
  bundesliga: {
    rev: 1,
    slugs: new Set([
      "augsburg", "bayer-leverkusen", "bayern-munchen", "borussia-dortmund",
      "borussia-monchengladbach", "eintracht-frankfurt", "elversberg", "freiburg",
      "hamburger", "hoffenheim", "koln", "mainz", "paderborn", "rb-leipzig",
      "schalke", "stuttgart", "union-berlin", "werder-bremen",
    ]),
  },
  "serie-a": {
    rev: 1,
    slugs: new Set([
      "milan", "monza", "fiorentina", "roma", "atalanta-bc", "bologna", "cagliari",
      "como", "internazionale-milano", "frosinone", "genoa-cfc", "juventus", "lazio",
      "lecce", "napoli", "parma", "sassuolo", "torino", "udinese", "venezia",
    ]),
  },
  "ligue-1": {
    rev: 1,
    slugs: new Set([
      "angers-sco", "aj-auxerre", "stade-brestois", "le-havre", "le-mans", "racing-lens",
      "lorient", "lille-osc", "olympique-lyonnais", "olympique-marseille", "monaco",
      "ogc-nice", "paris", "paris-saint-germain", "stade-rennais", "strasbourg-alsace",
      "toulouse", "es-troyes",
    ]),
  },
  nfl: {
    rev: 1,
    slugs: new Set([
      "arizona-cardinals", "atlanta-falcons", "baltimore-ravens", "buffalo-bills",
      "carolina-panthers", "chicago-bears", "cincinnati-bengals", "cleveland-browns",
      "dallas-cowboys", "denver-broncos", "detroit-lions", "green-bay-packers",
      "houston-texans", "indianapolis-colts", "jacksonville-jaguars", "kansas-city-chiefs",
      "las-vegas-raiders", "los-angeles-chargers", "los-angeles-rams", "miami-dolphins",
      "minnesota-vikings", "new-england-patriots", "new-orleans-saints", "new-york-giants",
      "new-york-jets", "philadelphia-eagles", "pittsburgh-steelers", "san-francisco-49ers",
      "seattle-seahawks", "tampa-bay-buccaneers", "tennessee-titans", "washington-commanders",
    ]),
  },
  mlb: {
    rev: 1,
    slugs: new Set([
      "arizona-diamondbacks", "athletics", "atlanta-braves", "baltimore-orioles",
      "boston-red-sox", "chicago-cubs", "chicago-white-sox", "cincinnati-reds",
      "cleveland-guardians", "colorado-rockies", "detroit-tigers", "houston-astros",
      "kansas-city-royals", "los-angeles-angels", "los-angeles-dodgers", "miami-marlins",
      "milwaukee-brewers", "minnesota-twins", "new-york-mets", "new-york-yankees",
      "philadelphia-phillies", "pittsburgh-pirates", "san-diego-padres", "san-francisco-giants",
      "seattle-mariners", "st-louis-cardinals", "tampa-bay-rays", "texas-rangers",
      "toronto-blue-jays", "washington-nationals",
    ]),
  },
  nhl: {
    rev: 1,
    slugs: new Set([
      "anaheim-ducks", "boston-bruins", "buffalo-sabres", "calgary-flames",
      "carolina-hurricanes", "chicago-blackhawks", "colorado-avalanche", "columbus-blue-jackets",
      "dallas-stars", "detroit-red-wings", "edmonton-oilers", "florida-panthers",
      "los-angeles-kings", "minnesota-wild", "montreal-canadiens", "nashville-predators",
      "new-jersey-devils", "new-york-islanders", "new-york-rangers", "ottawa-senators",
      "philadelphia-flyers", "pittsburgh-penguins", "san-jose-sharks", "seattle-kraken",
      "st-louis-blues", "tampa-bay-lightning", "toronto-maple-leafs", "utah-mammoth",
      "vancouver-canucks", "vegas-golden-knights", "washington-capitals", "winnipeg-jets",
    ]),
  },
};

function lookupLocalTeamSpec(key: string): { readonly league: string; readonly slug: string; readonly rev: number } | null {
  const dot = key.indexOf(".");
  if (dot <= 0) return null;
  const league = key.slice(0, dot);
  const slug = key.slice(dot + 1);
  const spec = LOCAL_LEAGUE_SPEC[league];
  if (!spec || !spec.slugs.has(slug)) return null;
  return { league, slug, rev: spec.rev };
}

export function hasLocalLeagueAsset(leagueId: string): boolean {
  return Object.prototype.hasOwnProperty.call(LOCAL_LEAGUE_SPEC, leagueId);
}

export function hasLocalTeamAsset(league: string, slug?: string): boolean {
  const cleanSlug = slug ? slug : league.split(".")[1] ?? "";
  const leagueId = slug ? league : league.split(".")[0] ?? league;
  const spec = LOCAL_LEAGUE_SPEC[leagueId];
  return Boolean(spec && spec.slugs.has(cleanSlug));
}

export function getLocalLeagueEmblemPath(league: string): string {
  const spec = LOCAL_LEAGUE_SPEC[league];
  const rev = spec ? `r${spec.rev}` : league === "premier-league" ? "r2" : "r1";
  return `/brand/sports/${league}/${rev}/svg/${league}.svg`;
}

export function getLocalTeamEmblemPath(league: string, slug: string): string {
  const cleanSlug = slug.includes(".") ? slug.split(".")[1]! : slug;
  const spec = LOCAL_LEAGUE_SPEC[league];
  const rev = spec ? `r${spec.rev}` : league === "premier-league" ? "r2" : "r1";
  return `/brand/sports/${league}/${rev}/svg/${cleanSlug}.svg`;
}

export const BZZOIRO_IMAGE_BASE_URL = "https://sports.bzzoiro.com/img";
export const ESPN_IMAGE_BASE_URL = "/brand/official";

export function getOfficialEspnTeamLogoUrl(league: string, slug?: string): string | null {
  const target = resolveEmblemTarget(league, slug);
  if (target.resolvedLeague && isNationalCompetition(target.resolvedLeague)) {
    const rawSlug = slug?.includes(".")
      ? slug.split(".")[1]!
      : slug || (league.includes(".") ? league.split(".")[1]! : "");
    if (!rawSlug) return null;
    if (NATIONAL_COUNTRY_SLUGS.has(rawSlug)) {
      return `${ESPN_IMAGE_BASE_URL}/countries/${rawSlug}.png`;
    }
    const resolved = findNationalTeamDef(rawSlug);
    if (resolved && NATIONAL_COUNTRY_SLUGS.has(resolved.slug)) {
      return `${ESPN_IMAGE_BASE_URL}/countries/${resolved.slug}.png`;
    }
    return null;
  }
  for (const key of target.keys) {
    const asset = lookupLocalTeamSpec(key);
    if (!asset) continue;
    if (asset.league !== "nfl" && asset.league !== "nhl" && asset.league !== "mlb") return null;
    return `${ESPN_IMAGE_BASE_URL}/${asset.league}/${asset.slug}.png`;
  }
  return null;
}
const LOCAL_CLUB_COMPETITION_ASSETS: ReadonlySet<string> = new Set([
  "concacaf-champions",
  "leagues-cup",
]);
export function getOfficialEspnLeagueLogoUrl(league: string): string | null {
  if (league === "nfl" || league === "nhl" || league === "mlb") {
    return `${ESPN_IMAGE_BASE_URL}/${league}/${league}.png`;
  }
  if (NATIONAL_COMPETITION_ASSETS.has(league) || LOCAL_CLUB_COMPETITION_ASSETS.has(league)) {
    return `${ESPN_IMAGE_BASE_URL}/competitions/${league}.png`;
  }
  return null;
}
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
const BZZOIRO_TEAM_IMAGE_SEGMENT: Readonly<Record<string, string>> = {
  nba: "basketball/team",
};
const BZZOIRO_LEAGUE_IMAGE_SEGMENT: Readonly<Record<string, string>> = {
  nba: "basketball/league",
};
const LEAGUE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  "la-liga": ["la-liga", "laliga"],
  laliga: ["laliga", "la-liga"],
};

function resolveEmblemTarget(
  league: string,
  slug?: string,
): { resolvedLeague: string; keys: string[] } {
  const rawSlug = slug ?? "";
  const cleanSlug = rawSlug.includes(".") ? rawSlug.split(".")[1]! : rawSlug;
  const resolvedLeague = rawSlug.includes(".")
    ? rawSlug.split(".")[0]!
    : !slug && league.includes(".")
      ? league.split(".")[0]!
      : league;
  const resolvedSlug = slug
    ? cleanSlug
    : league.includes(".")
      ? (league.split(".")[1] ?? "")
      : "";
  if (!resolvedLeague || !resolvedSlug) {
    return { resolvedLeague: "", keys: [] };
  }
  const leagues = LEAGUE_ALIASES[resolvedLeague] ?? [resolvedLeague];
  return {
    resolvedLeague,
    keys: leagues.map((lg) => `${lg}.${resolvedSlug}`),
  };
}
function resolveLocalSvgPath(league: string, slug: string): string | null {
  for (const key of resolveEmblemTarget(league, slug).keys) {
    const asset = lookupLocalTeamSpec(key);
    if (asset) return `/brand/sports/${asset.league}/r${asset.rev}/svg/${asset.slug}.svg`;
  }
  return null;
}
export function getBzzoiroTeamId(league: string, slug?: string): number | null {
  for (const key of resolveEmblemTarget(league, slug).keys) {
    const id = BZZOIRO_TEAM_IDS[key];
    if (typeof id === "number" && Number.isInteger(id) && id > 0) {
      return id;
    }
  }
  return null;
}
export function getBzzoiroTeamEmblemUrl(league: string, slug?: string): string | null {
  const id = getBzzoiroTeamId(league, slug);
  if (id === null) return null;
  const { resolvedLeague } = resolveEmblemTarget(league, slug);
  return buildBzzoiroTeamEmblemUrlById(resolvedLeague, id);
}

export function buildBzzoiroTeamEmblemUrlById(
  league: string,
  bzzoiroTeamId: number,
): string | null {
  if (!Number.isInteger(bzzoiroTeamId) || bzzoiroTeamId <= 0) return null;
  const canonicalLeague = league === "la-liga" ? "laliga" : league;
  const segment = BZZOIRO_TEAM_IMAGE_SEGMENT[canonicalLeague] ?? "team";
  return `${BZZOIRO_IMAGE_BASE_URL}/${segment}/${bzzoiroTeamId}/?bg=transparent`;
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
export function isValidBzzoiroImageUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "sports.bzzoiro.com" &&
      parsed.pathname.startsWith("/img/")
    );
  } catch {
    return false;
  }
}
export interface ResolvedTeamEmblem {
  src: string | null;

  fallbackSrc: string | null;
  isExternal: boolean;
}
export function getResolvedTeamEmblem(
  league: string,
  slug: string,
  options?: { editorialOnly?: boolean },
): ResolvedTeamEmblem {
  const localSvg = resolveLocalSvgPath(league, slug);
  if (!options?.editorialOnly) {
    const externalUrl = getBzzoiroTeamEmblemUrl(league, slug);
    if (externalUrl) {
      return {
        src: externalUrl,
        fallbackSrc: localSvg,
        isExternal: true,
      };
    }
  }
  if (localSvg) {
    return {
      src: localSvg,
      fallbackSrc: null,
      isExternal: false,
    };
  }
  return {
    src: null,
    fallbackSrc: null,
    isExternal: false,
  };
}
export function resolvePersonPhotoUrl(photoKey?: string | null): string | null {
  const raw = photoKey?.trim();
  if (!raw) return null;
  const playerMatch = /^pl-p:(\d{1,12})$/.exec(raw);
  if (playerMatch) {
    return `${BZZOIRO_IMAGE_BASE_URL}/player/${playerMatch[1]}/`;
  }
  const managerMatch = /^pl-m:(\d{1,12})$/.exec(raw);
  if (managerMatch) {
    return `${BZZOIRO_IMAGE_BASE_URL}/manager/${managerMatch[1]}/`;
  }
  if (/^\/brand\/official\/coaches\/[a-z0-9-]+\/[a-z0-9-]+\.(webp|png|jpg)$/.test(raw)) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol === "https:" &&
      parsed.hostname === "sports.bzzoiro.com" &&
      parsed.pathname.startsWith("/img/")
    ) {
      return raw;
    }
  } catch (err) {
    void err;
    return null;
  }
  return null;
}

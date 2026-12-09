export type Brand<T, B extends string> = T & { readonly __brand: B };

export const VALID_SPORTS = ["american-football", "soccer", "hockey", "baseball", "basketball"] as const;
export const VALID_LEAGUES = [
  "nfl",
  "liga-mx",
  "premier-league",
  "laliga",
  "bundesliga",
  "serie-a",
  "ligue-1",
  "ncaaf",
  "nhl",
  "mlb",
  "nba",
  "uefa-nations",
  "concacaf-nations",
  "amistosos",
  "copa-del-mundo",
  "eliminatorias",
  "copa-america",
  "eurocopa",
  "copa-oro",
  "copa-africana",
  "copa-asiatica",
  "mls",
  "concacaf-champions",
  "leagues-cup",
  "champions-league",
  "europa-league",
  "conference-league",
  "uefa-super-cup",
  "libertadores",
  "sudamericana",
  "caf-champions",
  "liga-argentina",
  "brasileirao",
  "brasileirao-b",
  "copa-do-brasil",
  "primera-a-colombia",
  "copa-colombia",
  "primera-chile",
  "ligapro-ecuador",
  "liga-1-peru",
  "championship",
  "fa-cup",
  "carabao-cup",
  "segunda-espana",
  "copa-del-rey",
  "liga-f",
  "bundesliga-2",
  "dfb-pokal",
  "serie-b",
  "coppa-italia",
  "ligue-2",
  "coupe-de-france",
  "eredivisie",
  "liga-portugal",
  "pro-league-belgica",
  "super-lig",
  "saudi-pro-league",
  "j1-league",
] as const;

export type SportId = Brand<(typeof VALID_SPORTS)[number], "SportId">;
export type LeagueId = Brand<(typeof VALID_LEAGUES)[number], "LeagueId">;
export type SeasonId = Brand<string, "SeasonId">;
export type TeamId = Brand<string, "TeamId">;
export type PlayerId = Brand<string, "PlayerId">;
export type GameId = Brand<string, "GameId">;
export type BookmakerId = Brand<string, "BookmakerId">;
export type MarketKey = Brand<string, "MarketKey">;
export type ModelVersionId = Brand<string, "ModelVersionId">;
export type PickId = Brand<string, "PickId">;

export const asSportId = (v: (typeof VALID_SPORTS)[number]): SportId => v as SportId;
export const asLeagueId = (v: (typeof VALID_LEAGUES)[number]): LeagueId => v as LeagueId;
const VALID_LEAGUE_SET: ReadonlySet<string> = new Set<string>(VALID_LEAGUES);
export function parseLeagueId(v: string): LeagueId | null {
  return VALID_LEAGUE_SET.has(v) ? (v as LeagueId) : null;
}
export const asMarketKey = (v: string): MarketKey => {
  if (typeof v !== "string" || v.length < 2) {
    throw new Error("MarketKey inválido");
  }
  return v as MarketKey;
};

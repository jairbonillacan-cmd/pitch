import { NFL_TEAM_MAP, UnmappedTeamError } from "../mappings.js";
import type { HistoryLeagueConfig } from "./leagues.js";
import { slugifyTeamName } from "../team-slug.js";
export { slugifyTeamName };
export function soccerTeamKey(league: HistoryLeagueConfig, rawName: string): string {
  const trimmed = rawName.trim();
  const alias = league.teamAliases?.[trimmed];
  const slug = alias ?? slugifyTeamName(trimmed);
  return `${league.id}.${slug}`;
}

const NFL_RELOCATIONS: Readonly<Record<string, string>> = {
  STL: "LA",
  OAK: "LV",
  SD: "LAC",
};
export function nflTeamKey(code: string): string {
  const trimmed = code.trim().toUpperCase();
  const currentSeasonCode = NFL_RELOCATIONS[trimmed] ?? trimmed;
  const slug = NFL_TEAM_MAP[currentSeasonCode];
  if (!slug) {
    throw new UnmappedTeamError("nfl", code);
  }
  return `nfl.${slug}`;
}
export function teamKeyTokens(teamKey: string): string[] {
  const parts = teamKey.split(".");
  const slug = parts.length > 1 ? parts.slice(1).join(".") : teamKey;
  return slug.split("-").filter((token) => token.length > 1);
}

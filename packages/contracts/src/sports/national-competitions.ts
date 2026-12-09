export const NATIONAL_COMPETITION_IDS = [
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
] as const;

export type NationalCompetitionId = (typeof NATIONAL_COMPETITION_IDS)[number];

const NATIONAL_COMPETITION_SET = new Set<string>(NATIONAL_COMPETITION_IDS);

export function isNationalCompetition(leagueId: string): boolean {
  return NATIONAL_COMPETITION_SET.has(leagueId);
}

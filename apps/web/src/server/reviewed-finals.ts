import { extraTimeExplainsScore, fixtureIdentity } from "@pitchlab/contracts";

export interface SeasonEvidence {
  key: string;
  updatedAt: string;
  homeScore: number;
  awayScore: number;
  extraTimeScore?: { home: number; away: number };
}

const reviews = [
  {
    key: fixtureIdentity("nhl", "nhl-2026-27", "nhl.montreal-canadiens", "nhl.florida-panthers", "2026-12-05T18:00:00Z"),
    id: "nhl-2026-12-05-fla-mtl", observedAt: "2026-12-05T22:45:31.885Z",
    home: 3, away: 2, homeScore: 4, awayScore: 2,
  },
  {
    key: fixtureIdentity("coupe-de-france", "2026/27", "coupe-de-france.reipertswiller", "coupe-de-france.sundhoffen", "2026-11-28T16:00:00Z"),
    id: "coupe-de-france-2026-11-28-reipertswiller-sundhoffen-vgnh3w", observedAt: "2026-11-28T18:41:58.164Z",
    home: 5, away: 1, homeScore: 6, awayScore: 1,
  },
];

export function supersededObservation(
  season: SeasonEvidence,
  prior: { key: string; id: string; home: number; away: number; observedAt: string | null },
): boolean {
  if (prior.key !== season.key || !prior.observedAt || !(Date.parse(prior.observedAt) < Date.parse(season.updatedAt))) return false;
  if (extraTimeExplainsScore(season, prior.home, prior.away)) return true;
  return reviews.some((r) => r.key === prior.key && r.id === prior.id && r.observedAt === prior.observedAt &&
    r.home === prior.home && r.away === prior.away && r.homeScore === season.homeScore && r.awayScore === season.awayScore);
}

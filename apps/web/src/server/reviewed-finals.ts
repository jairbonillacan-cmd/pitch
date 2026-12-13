import { extraTimeExplainsScore, fixtureIdentity } from "@pitchlab/contracts";
import { z } from "zod";

const africaId = "copa-africana-2026-01-18-senegal-marruecos-bz8995";
const africaKey = fixtureIdentity("copa-africana", "copa-africana-2025", "copa-africana.senegal", "copa-africana.marruecos", "2026-01-18T19:00:00Z");
const administrativeHistory = z.object({
  id: z.literal(africaId), season: z.literal("2025–26"), date: z.literal("2026-01-18"),
  homeTeam: z.literal("senegal"), awayTeam: z.literal("marruecos"), homeScore: z.literal(0), awayScore: z.literal(3),
  stage: z.literal("Copa Africana de Naciones · Final"), availableAt: z.null().optional(),
});

export function reviewAfricaFinal() {
  let verified = false;
  let deferred = 0;
  const previous = "2026-11-17T12:00:00.000Z";
  return {
    defer(id: string, key: string, result: { home: number; away: number; observedAt: string; source: string }) {
      if (id !== africaId || key !== africaKey || result.source !== "bzzoiro" || result.home !== 0) return false;
      if (result.away === 0 && result.observedAt === "2026-12-13T12:00:00.000Z") verified = true;
      if (result.away !== 3 || result.observedAt !== previous) return false;
      deferred++;
      return true;
    },
    resolve(register: (id: string, home: number, away: number, observedAt: string, key: string) => void) {
      if (verified) return deferred;
      if (deferred) register(africaId, 0, 3, previous, africaKey);
      return 0;
    },
    supersedesHistory(name: string, id: string, raw: unknown) {
      return verified && id === africaId && name === "international.jsonl" && administrativeHistory.safeParse(raw).success;
    },
  };
}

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

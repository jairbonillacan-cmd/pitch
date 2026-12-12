import { z } from "zod";

const team = z.string().trim().min(1);
const count = z.number().int().nonnegative();

export const SeasonFinalSchema = z.object({
  id: team,
  homeTeam: team,
  awayTeam: team,
  date: z.iso.date(),
  startTime: z.iso.datetime({ offset: true, precision: null }).or(z.iso.datetime({ offset: true, precision: -1 })),
  homeScore: count,
  awayScore: count,
  status: z.literal("final").optional(),
  round: z.string().nullish(),
  aliases: z.array(team).optional(),
  extraTimeScore: z.object({ home: count, away: count }).optional(),
}).refine((row) => row.homeTeam !== row.awayTeam && row.startTime.startsWith(row.date));

export function fixtureIdentity(league: string, season: string, home: string, away: string, kickoff: string): string {
  const edition = /^\d{4}\/\d{2}$/.test(season) ? league + "-" + season.replace("/", "-") : season;
  return JSON.stringify([league, edition, home, away, Date.parse(kickoff)]);
}

export function extraTimeExplainsScore(
  row: { homeScore: number; awayScore: number; extraTimeScore?: { home: number; away: number } },
  home: number,
  away: number,
): boolean {
  const extra = row.extraTimeScore;
  return Boolean(extra && row.homeScore === row.awayScore && extra.home + extra.away > 0 &&
    row.homeScore + extra.home === home && row.awayScore + extra.away === away);
}

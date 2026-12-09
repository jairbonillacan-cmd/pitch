import { z } from "zod";
import {
  GameIdSchema,
  LeagueIdSchema,
  SeasonIdSchema,
  SportIdSchema,
  TeamIdSchema,
  type GameId,
  type LeagueId,
  type MarketKey,
  type SeasonId,
  type SportId,
  type TeamId,
} from "../ids";

export { LEAGUE_CATALOG, type League } from "./league-catalog-pure";

export {
  NATIONAL_COMPETITION_IDS,
  isNationalCompetition,
  type NationalCompetitionId,
} from "./national-competitions";

export interface Season {
  id: SeasonId;
  league: LeagueId;
  label: string;
  start: string;
  end: string;
  structure: "round" | "week";
}

export interface Team {
  id: TeamId;
  league: LeagueId;
  name: string;
  shortName: string;
  code: string;
  logoUrl?: string;
}

export interface GameResult {
  home: number;
  away: number;
  periods?: number[];
  observedAt: string;
  source: string;
}

export interface GameDTO {
  id: GameId;
  league: LeagueId;
  season: SeasonId;
  week?: number;
  round?: string;
  phase?: string;
  startTime: string;
  status: "scheduled" | "in_progress" | "final" | "postponed" | "canceled";
  home: Team;
  away: Team;
  venue?: string;
  referee?: string;
  neutralSite: boolean;
  result?: GameResult;
}

export interface SportConfig {
  sport: SportId;
  periodLabel: "week" | "round";
  hubTabs: Array<"games" | "standings" | "teams" | "players" | "markets">;
  gameMarkets: MarketKey[];
  propMarkets: MarketKey[];
  allowsDraw: boolean;
}

export const LogoUrlSchema = z
  .string()
  .refine(
    (v) => v.startsWith("/brand/") || z.string().url().safeParse(v).success,
    "logoUrl debe ser una URL absoluta o ruta /brand/...",
  );

export const TeamSchema = z.object({
  id: TeamIdSchema,
  league: LeagueIdSchema,
  name: z.string().min(1),
  shortName: z.string().min(1),
  code: z.string().min(2).max(5),
  logoUrl: LogoUrlSchema.optional(),
});

export const GameResultSchema = z.object({
  home: z.number().int().nonnegative(),
  away: z.number().int().nonnegative(),
  periods: z.array(z.number()).optional(),
  observedAt: z.string().min(10),
  source: z.string().min(1),
});

export const GameDTOSchema = z.object({
  id: GameIdSchema,
  league: LeagueIdSchema,
  season: SeasonIdSchema,
  week: z.number().int().positive().optional(),
  round: z.string().optional(),
  phase: z.string().optional(),
  startTime: z.string().min(10),
  status: z.enum(["scheduled", "in_progress", "final", "postponed", "canceled"]),
  home: TeamSchema,
  away: TeamSchema,
  venue: z.string().optional(),
  referee: z.string().optional(),
  neutralSite: z.boolean(),
  result: GameResultSchema.optional(),
});


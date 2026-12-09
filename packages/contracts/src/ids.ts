import { z } from "zod";
import {
  VALID_LEAGUES,
  VALID_SPORTS,
  asLeagueId,
  asMarketKey,
  asSportId,
  type BookmakerId,
  type Brand,
  type GameId,
  type LeagueId,
  type MarketKey,
  type ModelVersionId,
  type PickId,
  type PlayerId,
  type SeasonId,
  type SportId,
  type TeamId,
} from "./ids-pure";

export {
  VALID_LEAGUES,
  VALID_SPORTS,
  asLeagueId,
  asMarketKey,
  asSportId,
  type BookmakerId,
  type Brand,
  type GameId,
  type LeagueId,
  type MarketKey,
  type ModelVersionId,
  type PickId,
  type PlayerId,
  type SeasonId,
  type SportId,
  type TeamId,
};

export const SportIdSchema = z
  .enum(VALID_SPORTS)
  .transform((v) => v as SportId);

export const LeagueIdSchema = z
  .enum(VALID_LEAGUES)
  .transform((v) => v as LeagueId);

export const SeasonIdSchema = z
  .string()
  .min(3)
  .regex(/^[a-z0-9-]+$/, "SeasonId debe ser kebab-case alfanumérico")
  .transform((v) => v as SeasonId);

const TEAM_ID_PATTERN = new RegExp(`^(${VALID_LEAGUES.join("|")})\\.[a-z0-9-]+$`);

export const TeamIdSchema = z
  .string()
  .regex(
    TEAM_ID_PATTERN,
    "TeamId debe seguir el formato canónico <league>.<slug>",
  )
  .transform((v) => v as TeamId);

export const GameIdSchema = z
  .string()
  .min(3)
  .regex(/^[a-zA-Z0-9._-]+$/, "GameId inválido")
  .transform((v) => v as GameId);

export const MarketKeySchema = z
  .string()
  .min(2)
  .transform((v) => v as MarketKey);

export const asSeasonId = (v: string): SeasonId => SeasonIdSchema.parse(v);
export const asTeamId = (v: string): TeamId => TeamIdSchema.parse(v);
export const asGameId = (v: string): GameId => GameIdSchema.parse(v);

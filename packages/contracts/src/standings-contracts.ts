import type { StandingFormToken } from "./analysis.js";
import type { StandingsSplit } from "./league-capabilities.js";
import type { PlatformSport } from "./view-models.js";

export type StandingsSplitKey = StandingsSplit;
export type StandingsFormTokenEs = "G" | "E" | "P";
export type StandingsZoneTone = "ucl" | "uel" | "uecl" | "warn" | "rel";
export type StandingsZoneScope = "league" | "conference";
export type BracketMode = "active_knockout" | "projected_seeding";
export type BracketFormat =
  | "liga_mx_liguilla"
  | "uefa_knockout"
  | "conmebol_knockout"
  | "nba_playoffs"
  | "generic_knockout";

export interface LeagueStandingsSplitMeta {
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  points: number;
  form: ReadonlyArray<StandingsFormTokenEs>;
}

export interface LeagueStandingsMeta {
  formBySlug: Readonly<Record<string, ReadonlyArray<StandingsFormTokenEs>>>;
  homeBySlug?: Readonly<Record<string, LeagueStandingsSplitMeta>>;
  awayBySlug?: Readonly<Record<string, LeagueStandingsSplitMeta>>;
}

export interface LeagueStandingsZoneDef {
  id: string;
  label: string;
  tone: StandingsZoneTone;
  startRank: number;
  endRank: number;
}

export interface StandingsZoneDef {
  readonly id: string;
  readonly label: string;
  readonly tone: StandingsZoneTone;
  readonly startRank: number;
  readonly endRank: number;
  readonly scope: StandingsZoneScope;
}

export interface StandingsSplitRow {
  readonly rank: number;
  readonly teamId: string;
  readonly teamSlug: string;
  readonly name: string;
  readonly shortName: string;
  readonly code: string;
  readonly teamHref: string;
  readonly conference: string | null;
  readonly division: string | null;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly overtimeLosses?: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly goalDiff: number;
  readonly points: number;
  readonly winPct: number | null;
  readonly gamesBehind: string | null;
  readonly seed: number | null;
  readonly form: readonly StandingFormToken[];
  readonly zoneId: string | null;
  readonly zoneLabel: string | null;
  readonly zoneTone: StandingsZoneTone | null;
}

export interface LeagueStandingsSplitsPayload<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly sport: PlatformSport;
  readonly season: string;
  readonly roundLabel: string;
  readonly updatedAt: string;
  readonly hasRelegationZones: boolean;
  readonly hasConferences: boolean;
  readonly conferences: readonly string[];
  readonly total: readonly StandingsSplitRow[];
  readonly home: readonly StandingsSplitRow[];
  readonly away: readonly StandingsSplitRow[];
  readonly zones: readonly StandingsZoneDef[];
}

export interface AttackDefenseMetricScore {
  readonly value: number | null;
  readonly rank: number | null;
  readonly leagueSize: number;
  readonly lowerIsBetter: boolean;
}

export interface LeagueAttackDefenseTeamRow {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly name: string;
  readonly shortName: string;
  readonly code: string;
  readonly teamHref: string;
  readonly played: number;
  readonly attackRank: number;
  readonly defenseRank: number;
  readonly overallRank: number;
  readonly goalsForPerGame: AttackDefenseMetricScore;
  readonly expectedGoalsFor: AttackDefenseMetricScore;
  readonly shotsPerGame: AttackDefenseMetricScore;
  readonly shotsOnTargetPerGame: AttackDefenseMetricScore;
  readonly goalsAgainstPerGame: AttackDefenseMetricScore;
  readonly expectedGoalsAgainst: AttackDefenseMetricScore;
  readonly cleanSheets: AttackDefenseMetricScore;
  readonly cleanSheetPct: AttackDefenseMetricScore;
}

export interface LeagueAttackDefensePayload<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly sport: PlatformSport;
  readonly season: string;
  readonly updatedAt: string;
  readonly leagueSize: number;
  readonly teams: readonly LeagueAttackDefenseTeamRow[];
}

export interface TeamAttackDefenseMetricRow {
  readonly key: string;
  readonly category: "attack" | "defense";
  readonly label: string;
  readonly valueA: number | null;
  readonly valueB: number | null;
  readonly leagueAverage: number | null;
  readonly rankA: number | null;
  readonly rankB: number | null;
  readonly leagueSize: number;
  readonly lowerIsBetter: boolean;
  readonly digits: number;
  readonly pct: boolean;
}

export interface TeamAttackDefenseBlock<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly sport: PlatformSport;
  readonly leagueSize: number;
  readonly teamA: LeagueAttackDefenseTeamRow;
  readonly teamB: LeagueAttackDefenseTeamRow | null;
  readonly attackMetrics: readonly TeamAttackDefenseMetricRow[];
  readonly defenseMetrics: readonly TeamAttackDefenseMetricRow[];
  readonly metrics: readonly TeamAttackDefenseMetricRow[];
}

export interface CompareAttackDefensePayload<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly leagueSize: number;
  readonly teamASlug: string;
  readonly teamBSlug: string;
  readonly teamAAttackRank: number;
  readonly teamADefenseRank: number;
  readonly teamAOverallRank: number;
  readonly teamBAttackRank: number;
  readonly teamBDefenseRank: number;
  readonly teamBOverallRank: number;
  readonly attackMetrics: readonly TeamAttackDefenseMetricRow[];
  readonly defenseMetrics: readonly TeamAttackDefenseMetricRow[];
}

export interface BracketTeamSlot {
  readonly teamId: string | null;
  readonly teamSlug: string | null;
  readonly name: string;
  readonly shortName: string;
  readonly code: string;
  readonly seed: number | null;
  readonly conference: string | null;
  readonly gamesBehind: string | null;
  readonly teamHref: string | null;
  readonly placeholder: string | null;
}

export interface BracketLegDetail {
  readonly legNumber: number;
  readonly matchSlug: string;
  readonly dateIso: string;
  readonly status: "NS" | "LIVE" | "FT";
  readonly homeTeamSlug: string;
  readonly awayTeamSlug: string;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly extraTimeScore: { readonly home: number; readonly away: number } | null;
  readonly penaltyShootout: { readonly home: number; readonly away: number } | null;
  readonly href: string;
}

export interface BracketTie {
  readonly id: string;
  readonly roundKey: string;
  readonly conference: string | null;
  readonly slotIndex: number;
  readonly teamA: BracketTeamSlot;
  readonly teamB: BracketTeamSlot;
  readonly aggregateA: number | null;
  readonly aggregateB: number | null;
  readonly penaltiesA: number | null;
  readonly penaltiesB: number | null;
  readonly seriesWinsA: number | null;
  readonly seriesWinsB: number | null;
  readonly bestOf: number | null;
  readonly legs: readonly BracketLegDetail[];
  readonly status: "projected" | "scheduled" | "in_progress" | "decided";
  readonly winnerSide: "A" | "B" | null;
  readonly winnerTeamSlug: string | null;
  readonly note: string | null;
}

export interface BracketRound {
  readonly key: string;
  readonly label: string;
  readonly order: number;
  readonly twoLegged: boolean;
  readonly bestOf: number | null;
  readonly ties: readonly BracketTie[];
}

export interface BracketConferenceSection {
  readonly conference: string;
  readonly label: string;
  readonly playIn: readonly BracketTie[];
  readonly rounds: readonly BracketRound[];
}

export interface LeagueKnockoutBracketPayload<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly sport: PlatformSport;
  readonly season: string;
  readonly updatedAt: string;
  readonly mode: BracketMode;
  readonly format: BracketFormat;
  readonly hasRelegationZones: boolean;
  readonly rounds: readonly BracketRound[];
  readonly conferences: readonly BracketConferenceSection[];
  readonly finalsTie: BracketTie | null;
  readonly championSlug: string | null;
  readonly championName: string | null;
}

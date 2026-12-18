export type RefereeProfileTier = "estricto" | "promedio" | "permisivo";

export interface RefereeOfficialPriorSummary {
  readonly source: "historial_verificado" | "base_competicion";
  readonly historicalGames: number;
  readonly yellowMultiplier: number;
  readonly redMultiplier: number;
  readonly foulsMultiplier: number;
  readonly bookingPointsExpected: number | null;
  readonly pRedCardOver05: number | null;
  readonly pBookingPointsOver355: number | null;
  readonly pBookingPointsOver455: number | null;
  readonly pBookingPointsOver555: number | null;
}

export interface RefereeLastMatchSummary<TLeague extends string = string> {
  readonly matchSlug: string;
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly dateIso: string;
  readonly dateLabel: string;
  readonly round: string | null;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeSlug: string;
  readonly awaySlug: string;
  readonly score: { readonly home: number; readonly away: number } | null;
  readonly status: "NS" | "LIVE" | "FT";
  readonly href: string;
}

export interface RefereeNextAssignment<TLeague extends string = string> {
  readonly matchSlug: string;
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly kickoffUtc: string;
  readonly dateLabel: string;
  readonly round: string | null;
  readonly venue: string | null;
  readonly homeTeam: string;
  readonly homeSlug: string;
  readonly awayTeam: string;
  readonly awaySlug: string;
  readonly status: "NS" | "LIVE";
  readonly href: string;
}

export interface LeagueRefereeRankingItem<TLeague extends string = string> {
  readonly slug: string;
  readonly name: string;
  readonly country: string | null;
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly href: string;
  readonly matches: number;
  readonly sampleGamesObserved: number;
  readonly avgYellow: number | null;
  readonly ebYellow: number | null;
  readonly avgRed: number | null;
  readonly ebRed: number | null;
  readonly avgPenalties: number | null;
  readonly ebPenalties: number | null;
  readonly avgFouls: number | null;
  readonly avgGoals: number | null;
  readonly leagueMeanYellow: number;
  readonly leagueMeanRed: number;
  readonly leagueMeanPenalties: number;
  readonly tier: RefereeProfileTier;
  readonly tierLabel: string;
  readonly rigorPercentile: number;
  readonly rank: number;
  readonly totalInLeague: number;
  readonly lastMatch: RefereeLastMatchSummary<TLeague> | null;
  readonly nextAssignment: RefereeNextAssignment<TLeague> | null;
  readonly officialPrior?: RefereeOfficialPriorSummary | null;
}

export interface LeagueRefereeRankingResponse<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly season: string;
  readonly updatedAt: string;
  readonly kappa: number;
  readonly leagueMeanYellow: number;
  readonly leagueMeanRed: number;
  readonly leagueMeanPenalties: number;
  readonly totalReferees: number;
  readonly referees: readonly LeagueRefereeRankingItem<TLeague>[];
}

export interface RefereeCompetitionBreakdownItem<TLeague extends string = string> {
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly matchesObserved: number;
  readonly sampleMatches: number;
  readonly avgYellow: number | null;
  readonly ebYellow: number | null;
  readonly avgRed: number | null;
  readonly ebRed: number | null;
  readonly avgPenalties: number | null;
  readonly ebPenalties: number | null;
  readonly avgFouls: number | null;
  readonly avgGoals: number | null;
  readonly tier: RefereeProfileTier;
  readonly tierLabel: string;
  readonly rankInLeague: number | null;
  readonly totalInLeague: number;
}

export interface RefereeBookablePlayer {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly shortName: string;
  readonly teamSlug: string;
  readonly teamName: string;
  readonly side: "home" | "away";
  readonly positionGroup: "GK" | "DEF" | "MID" | "FWD";
  readonly positionLabel: string;
  readonly appearances: number;
  readonly yellowCards: number;
  readonly redCards: number;
  readonly foulsCommitted: number;
  readonly yellowsPerMatch: number;
  readonly foulsPerMatch: number;
  readonly disciplineScore: number;
  readonly href: string;
}

export interface RefereeProfilePayload<TLeague extends string = string> {
  readonly slug: string;
  readonly name: string;
  readonly country: string | null;
  readonly primaryLeague: TLeague;
  readonly primaryLeagueLabel: string;
  readonly href: string;
  readonly kappa: number;
  readonly matches: number;
  readonly observedMatches: number;
  readonly avgYellow: number | null;
  readonly ebYellow: number | null;
  readonly avgRed: number | null;
  readonly ebRed: number | null;
  readonly avgPenalties: number | null;
  readonly ebPenalties: number | null;
  readonly avgFouls: number | null;
  readonly avgGoals: number | null;
  readonly leagueMeanYellow: number;
  readonly leagueMeanRed: number;
  readonly leagueMeanPenalties: number;
  readonly tier: RefereeProfileTier;
  readonly tierLabel: string;
  readonly rigorPercentile: number;
  readonly rankInPrimaryLeague: number | null;
  readonly totalInPrimaryLeague: number;
  readonly recentMatches: readonly RefereeLastMatchSummary<TLeague>[];
  readonly competitionBreakdown: readonly RefereeCompetitionBreakdownItem<TLeague>[];
  readonly nextAssignment: RefereeNextAssignment<TLeague> | null;
  readonly bookablePlayers: readonly RefereeBookablePlayer[];
  readonly officialPrior?: RefereeOfficialPriorSummary | null;
}

export interface RefereeSearchHit<TLeague extends string = string> {
  readonly slug: string;
  readonly name: string;
  readonly country: string | null;
  readonly league: TLeague;
  readonly leagueLabel: string;
  readonly competitions: readonly TLeague[];
  readonly matches: number;
  readonly avgYellow: number | null;
  readonly ebYellow: number | null;
  readonly avgRed: number | null;
  readonly ebRed: number | null;
  readonly avgPenalties: number | null;
  readonly ebPenalties: number | null;
  readonly tier: RefereeProfileTier;
  readonly tierLabel: string;
  readonly href: string;
  readonly hasNextAssignment: boolean;
}

export interface RefereeLeagueLinkOption {
  readonly id: string;
  readonly label: string;
  readonly href: string;
}

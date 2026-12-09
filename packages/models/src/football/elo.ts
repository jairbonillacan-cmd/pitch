export interface EloOptions {
  initialRating?: number;
  kFactor?: number;
  homeAdvantage?: number;
  seasonRegression?: number;
  marginOfVictory?: boolean;
  drawBase?: number;
  drawSlope?: number;
  minDraw?: number;
}
export interface EloMatch {
  date: string;
  season: string;
  home: string;
  away: string;
  homeGoals: number;
  awayGoals: number;
  neutralSite?: boolean;
}
export interface EloPrediction {
  home: number;
  draw: number;
  away: number;
  ratingHome: number;
  ratingAway: number;
  expectedHome: number;
}
export interface EloTracker {
  rating(team: string): number;
  predict(home: string, away: string, options?: { neutralSite?: boolean }): EloPrediction;
  beginSeason(season: string): void;
  update(match: EloMatch): void;
  snapshot(): Record<string, number>;
}
const DEFAULTS: Required<EloOptions> = {
  initialRating: 1500,

  kFactor: 15,
  homeAdvantage: 65,
  seasonRegression: 0.1,
  marginOfVictory: true,
  drawBase: 0.3,
  drawSlope: 0.0005,
  minDraw: 0.12,
};

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}
export function eloExpectedScore(diff: number): number {
  return 1 / (1 + 10 ** (-diff / 400));
}
export function goalDifferenceMultiplier(goalDifference: number): number {
  const diff = Math.abs(goalDifference);
  if (diff <= 1) return 1;
  if (diff === 2) return 1.5;
  return (11 + diff) / 8;
}

export function createEloTracker(options: EloOptions = {}): EloTracker {
  const config = { ...DEFAULTS, ...options };
  const ratings = new Map<string, number>();
  const appliedSeason = new Map<string, string>();

  const ratingOf = (team: string): number => ratings.get(team) ?? config.initialRating;
  return {
    rating(team: string): number {
      return ratingOf(team);
    },
    predict(home: string, away: string, options: { neutralSite?: boolean } = {}): EloPrediction {
      const ratingHome = ratingOf(home);
      const ratingAway = ratingOf(away);
      const homeAdv = options.neutralSite ? 0 : config.homeAdvantage;
      const diff = ratingHome + homeAdv - ratingAway;
      const expectedHome = eloExpectedScore(diff);
      const draw = clamp(
        config.drawBase - config.drawSlope * Math.abs(diff),
        config.minDraw,
        config.drawBase,
      );
      const homeWin = clamp(expectedHome - draw / 2, 0.001, 1 - draw - 0.001);
      const awayWin = 1 - draw - homeWin;
      return { home: homeWin, draw, away: awayWin, ratingHome, ratingAway, expectedHome };
    },
    beginSeason(season: string): void {
      for (const [team, rating] of ratings) {
        if (appliedSeason.get(team) === season) continue;
        const regressed = rating + (config.initialRating - rating) * config.seasonRegression;
        ratings.set(team, regressed);
        appliedSeason.set(team, season);
      }
    },
    update(match: EloMatch): void {
      const home = match.home;
      const away = match.away;
      appliedSeason.set(home, match.season);
      appliedSeason.set(away, match.season);
      const ratingHome = ratingOf(home);
      const ratingAway = ratingOf(away);
      const homeAdv = match.neutralSite ? 0 : config.homeAdvantage;
      const expectedHome = eloExpectedScore(
        ratingHome + homeAdv - ratingAway,
      );
      const actualHome =
        match.homeGoals > match.awayGoals ? 1 : match.homeGoals === match.awayGoals ? 0.5 : 0;
      const multiplier = config.marginOfVictory
        ? goalDifferenceMultiplier(match.homeGoals - match.awayGoals)
        : 1;
      const delta = config.kFactor * multiplier * (actualHome - expectedHome);
      ratings.set(home, ratingHome + delta);
      ratings.set(away, ratingAway - delta);
    },
    snapshot(): Record<string, number> {
      return Object.fromEntries([...ratings.entries()].sort(([a], [b]) => a.localeCompare(b)));
    },
  };
}

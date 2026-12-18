import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  asGameId,
  asLeagueId,
  asMarketKey,
  asSeasonId,
  asTeamId,
  type GameAnalysis,
  type GameDTO,
} from "@pitchlab/contracts";
import { classifyMinutesToKickoff } from "../src/odds/cadence-scheduler.js";
import { US_LEAGUE_TO_THE_ODDS_SPORT_KEY } from "../src/odds/the-odds-api.js";
import { shouldPreservePublishedAnalysis } from "../src/pipeline.js";
import {
  buildNbaPlayerPropSeedsFromEspnSquads,
  type EspnNbaSquadSeedSource,
} from "../src/providers/bzzoiro-nba-rich.js";
import { buildLiveCausalStateFromRepo } from "../src/refresh-spacetime-live-state.js";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");

describe("Mejoras de ingesta Spacetime v6.1 · causalidad, MLB, NBA props, NFL market-lines y cadencia T-15m", () => {
  it("buildLiveCausalStateFromRepo construye estado causal estricto (< asOf) sin mutar artefactos v6.0", () => {
    const res = buildLiveCausalStateFromRepo({
      repoRoot: REPO_ROOT,
      strictCutoffDate: "2026-12-01",
    });
    expect(res.soccerMatches).toBeGreaterThan(4000);
    expect(res.multisportMatches).toBeGreaterThan(2000);
    for (const lg of Object.values(res.state.soccer.leagues)) {
      if (lg.last_match_date) {
        expect(lg.last_match_date < "2026-12-01").toBe(true);
      }
    }
    for (const tm of Object.values(res.state.multisport.teams)) {
      if (tm.last_game_date && tm.games_played > 0) {
        expect(tm.last_game_date < "2026-12-01").toBe(true);
      }
    }
    for (const epa of Object.values(res.state.multisport.nfl_epa_priors)) {
      expect(epa.updated_as_of < "2026-12-01").toBe(true);
    }
    for (const inj of Object.values(res.state.multisport.nba_weighted_injuries)) {
      expect(inj.observed_at_utc.slice(0, 10) < "2026-12-01").toBe(true);
    }
  });

  it("shouldPreservePublishedAnalysis rechaza análisis contaminados con inputsAsOf > startTime", () => {
    const game: GameDTO = {
      id: asGameId("mlb-test-1"),
      league: asLeagueId("mlb"),
      season: asSeasonId("mlb-2026"),
      startTime: "2026-10-25T23:00:00.000Z",
      status: "final",
      home: { id: asTeamId("mlb.dodgers"), league: asLeagueId("mlb"), name: "Dodgers", shortName: "LAD", code: "LAD" },
      away: { id: asTeamId("mlb.yankees"), league: asLeagueId("mlb"), name: "Yankees", shortName: "NYY", code: "NYY" },
      neutralSite: false,
    };
    const contaminated: GameAnalysis = {
      game: game.id,
      model: { id: "mlb-v1", version: "1.0.0", status: "published", label: "MLB v1" },
      projection: { home: 4.5, away: 4.1, total: 8.6, margin: 0.4 },
      x12: [0.55, 0, 0.45],
      probabilities: [
        { market: asMarketKey("h2h"), selection: "home", p: 0.55, fairOdds: 1.82 },
        { market: asMarketKey("h2h"), selection: "away", p: 0.45, fairOdds: 2.22 },
      ],
      marketGroups: [
        {
          group: "Ganador",
          rows: [
            { market: asMarketKey("h2h"), selection: "home", label: "Dodgers", p: 0.55, fairOdds: 1.82 },
          ],
        },
      ],
      factors: [{ key: "elo", label: "Elo", value: "+15" }],
      steps: ["1", "2", "3", "4", "5", "6"],
      inputsAsOf: "2026-11-19T12:00:00.000Z",
      publishedAt: "2026-10-25T22:00:00.000Z",
      source: "mlb_statsapi",
    };
    const clean: GameAnalysis = {
      ...contaminated,
      inputsAsOf: "2026-10-25T22:00:00.000Z",
    };
    expect(shouldPreservePublishedAnalysis(contaminated, game)).toBe(false);
    expect(shouldPreservePublishedAnalysis(clean, game)).toBe(true);
  });

  it("buildMlbLeagueSnapshot jamás fabrica análisis post-kickoff con inputsAsOf retroactivo en partidos FT sin pre-cálculo causal", async () => {
    const { buildMlbLeagueSnapshot } = await import("../src/mlb-snapshot.js");
    const built = buildMlbLeagueSnapshot({
      seasonYear: 2026,
      now: new Date("2026-11-20T12:00:00.000Z"),
      previousSnapshot: null,
      seasonGames: [
        {
          gameType: "R",
          dto: {
            id: asGameId("mlb-2026-09-29-nyy-bos"),
            league: asLeagueId("mlb"),
            season: asSeasonId("mlb-2026"),
            startTime: "2026-09-29T23:10:00.000Z",
            status: "final",
            home: { id: asTeamId("mlb.red-sox"), league: asLeagueId("mlb"), name: "Boston Red Sox", shortName: "Red Sox", code: "BOS" },
            away: { id: asTeamId("mlb.yankees"), league: asLeagueId("mlb"), name: "New York Yankees", shortName: "Yankees", code: "NYY" },
            neutralSite: false,
            result: { home: 5, away: 3, observedAt: "2026-09-30T03:00:00.000Z", source: "mlb_statsapi" },
          },
        },
      ],
      standings: [],
      upcomingGames: [],
    });
    expect(built.snapshot.analyses["mlb-2026-09-29-nyy-bos"]).toBeUndefined();
  });

  it("buildNbaPlayerPropSeedsFromEspnSquads deriva > 100 seeds activos (>= 18 min/g) sin series last10 sintéticas planas", () => {
    const squads = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "data/snapshots/nba/squads.json"), "utf8"),
    ) as EspnNbaSquadSeedSource;
    const seeds = buildNbaPlayerPropSeedsFromEspnSquads(squads);
    expect(seeds.length).toBeGreaterThan(100);
    expect(new Set(seeds.map((s) => s.teamSlug)).size).toBeGreaterThanOrEqual(20);
    expect(seeds.every((s) => (s.avgMinutes ?? 0) >= 18)).toBe(true);
    const flatSynthetic = seeds.filter(
      (s) => s.last10.length > 1 && s.last10.every((v) => v === s.last10[0]),
    );
    expect(flatSynthetic.length).toBe(0);
  });

  it("cadencia de cierre activa prekickoff_15m (3.5 min) y NFL está registrado en US_LEAGUE_TO_THE_ODDS_SPORT_KEY", () => {
    const c15 = classifyMinutesToKickoff(12);
    expect(c15.regime).toBe("prekickoff_15m");
    expect(c15.minRefreshIntervalMinutes).toBe(3.5);

    const c45 = classifyMinutesToKickoff(45);
    expect(c45.regime).toBe("prekickoff_1h");
    expect(c45.minRefreshIntervalMinutes).toBe(10);

    expect(US_LEAGUE_TO_THE_ODDS_SPORT_KEY.nfl).toBe("americanfootball_nfl");
  });

  it("v6.2: historial multi-temporada puebla selecciones nacionales en global_club_elo y respeta cutoff causal estricto", () => {
    const res = buildLiveCausalStateFromRepo({
      repoRoot: REPO_ROOT,
      strictCutoffDate: "2026-12-01",
    });
    expect(res.soccerMatches).toBeGreaterThan(12000);
    expect(res.multisportMatches).toBeGreaterThan(3500);
    expect(res.state.soccer.global_club_elo["mexico"]).toBeDefined();
    expect(res.state.soccer.global_club_elo["estados-unidos"]).toBeDefined();
    expect(res.state.soccer.global_club_elo["argentina"]).toBeDefined();
    for (const club of Object.values(res.state.soccer.global_club_elo)) {
      if (club.last_game_date) {
        expect(club.last_game_date < "2026-12-01").toBe(true);
      }
    }
  });
});

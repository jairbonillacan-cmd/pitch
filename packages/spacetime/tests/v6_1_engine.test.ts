import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  anchorProbabilitiesLogLinearV61,
  buildLiveMultisportCausalStateV61,
  buildLiveSoccerCausalStateV61,
  calibrateGlobalBinaryPartitionV61,
  calibrateGlobalMonotoneV61,
  calibrateGlobalThreeWayPartitionV61,
  clusterBootstrapDiffV60,
  evaluateProspectiveClvGateV61,
  evaluateSoccer57V61,
  isSoccerKnockoutRoundV61,
  LIVE_CAUSAL_STATE_V61_SCHEMA_VERSION,
  NBA_V61_PHYSICS,
  normalizeSoccerTeamKeyV61,
  projectCoupledPlayerShotsMultiLineV6,
  projectMultiSportMatchupV61,
  projectNbaWalkforwardV61,
  projectNflWalkforwardV61,
  projectNhlWalkforwardV61,
  SOCCER_V61_DISPERSION_R,
  type LiveCausalStateV61,
  type MultiSportModelArtifactV60,
  type PropsV6ModelArtifact,
  type Soccer57ModelArtifactV60,
} from "../src/v6_index";

const DATA_DIR = path.resolve(import.meta.dirname, "../data");

function readDataJson<T>(filename: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), "utf8")) as T;
}

const FORBIDDEN_KEYS = new Set([
  "stake",
  "stake_u",
  "recommendedStake",
  "kelly",
  "kellyFraction",
  "expectedEdge",
  "edge",
  "ev",
  "tier",
  "valueStatus",
]);

function collectKeys(node: unknown, out: Set<string> = new Set()): Set<string> {
  if (node !== null && typeof node === "object") {
    if (Array.isArray(node)) {
      for (const item of node) collectKeys(item, out);
    } else {
      for (const [k, v] of Object.entries(node)) {
        out.add(k);
        collectKeys(v, out);
      }
    }
  }
  return out;
}

describe("PitchLab Spacetime v6.1 · Axiomas Cuantitativos, Causalidad y Calibración Global", () => {
  const soccerArt = readDataJson<Soccer57ModelArtifactV60>("model_soccer_57_v6_0_candidate.json");
  const multiArt = readDataJson<MultiSportModelArtifactV60>("model_multisport_v6_0_candidate.json");

  it("Axioma 17: estado causal vivo respeta estrictamente date' < asOfDate, limpia prefijos y puebla Elo global de clubes", () => {
    expect(normalizeSoccerTeamKeyV61("premier-league.arsenal")).toBe("arsenal");
    expect(normalizeSoccerTeamKeyV61("Arsenal FC")).toBe("arsenal");
    expect(normalizeSoccerTeamKeyV61("F.C. Copenhagen")).toBe("f-c-copenhagen");
    expect(normalizeSoccerTeamKeyV61("Bayer 04 Leverkusen")).toBe("bayer-leverkusen");
    expect(normalizeSoccerTeamKeyV61("1. FSV Mainz 05")).toBe("mainz");
    expect(normalizeSoccerTeamKeyV61("SV 07 Elversberg")).toBe("elversberg");
    expect(normalizeSoccerTeamKeyV61("Brighton & Hove Albion")).toBe("brighton-hove-albion");
    expect(normalizeSoccerTeamKeyV61("LOSC Lille")).toBe("lille");

    const soccerState = buildLiveSoccerCausalStateV61({
      soccer57Artifact: soccerArt,
      asOfDate: "2026-12-05",
      results: [
        {
          league: "premier-league",
          date: "2026-12-01",
          homeTeam: "premier-league.arsenal",
          awayTeam: "premier-league.chelsea",
          homeGoals: 3,
          awayGoals: 0,
        },
        {
          league: "premier-league",
          date: "2026-12-05",
          homeTeam: "premier-league.arsenal",
          awayTeam: "premier-league.chelsea",
          homeGoals: 0,
          awayGoals: 5,
        },
      ],
    });

    expect(soccerState.leagues["premier-league"]?.games_ingested).toBe(1);
    expect(soccerState.teams_by_league["premier-league::arsenal"]?.elo).toBeGreaterThan(1500);
    expect(soccerState.global_club_elo["arsenal"]?.elo).toBeGreaterThan(1500);
    expect(soccerState.global_club_elo["arsenal"]?.games).toBe(1);

    const multiState = buildLiveMultisportCausalStateV61({
      multisportArtifact: multiArt,
      asOfDate: "2026-12-05",
      results: [
        {
          sport: "nba",
          date: "2026-12-04",
          homeTeam: "nba.boston-celtics",
          awayTeam: "nba.miami-heat",
          homeScore: 120,
          awayScore: 105,
        },
        {
          sport: "nba",
          date: "2026-12-06",
          homeTeam: "nba.boston-celtics",
          awayTeam: "nba.miami-heat",
          homeScore: 80,
          awayScore: 130,
        },
      ],
    });

    expect(multiState.teams["nba::BOS"]?.games_played).toBe(1);
    expect(multiState.teams["nba::BOS"]?.last_game_date).toBe("2026-12-04");
    expect(multiState.teams["nba::BOS"]?.elo).toBeGreaterThan(1500);
  });

  it("Axioma 18: fútbol v6.1 usa dispersión r=20, compresión knockout 0.8878, Elo global en copas y pooling de mercado sin circularidad", () => {
    expect(isSoccerKnockoutRoundV61("Octavos de final - Ida")).toBe(true);
    expect(isSoccerKnockoutRoundV61("Jornada 14")).toBe(false);

    const liveState = readDataJson<LiveCausalStateV61>("live_causal_state_v6_1.json");
    expect(liveState.schema_version).toBe(LIVE_CAUSAL_STATE_V61_SCHEMA_VERSION);
    expect(liveState.total_results_ingested).toBeGreaterThan(9000);
    expect(Object.keys(liveState.multisport.nfl_epa_priors).length).toBeGreaterThanOrEqual(28);

    const regularEval = evaluateSoccer57V61({
      league: "champions-league",
      homeTeam: "Arsenal",
      awayTeam: "Bayern Munich",
      rawProjHome: 2.1,
      rawProjAway: 1.5,
      rawX12: [0.55, 0.24, 0.21],
      roundLabel: "Fase de liga - Jornada 5",
      soccer57Artifact: soccerArt,
      liveState,
    });
    expect(regularEval.dispersionR).toBe(SOCCER_V61_DISPERSION_R);
    expect(regularEval.usedLiveWalkforward).toBe(true);
    expect(regularEval.usedGlobalClubElo).toBe(true);
    expect(regularEval.knockoutCompressionApplied).toBe(false);
    expect(regularEval.expectedTotalImplied).toBeLessThan(3.8);

    const knockoutEval = evaluateSoccer57V61({
      league: "champions-league",
      homeTeam: "Arsenal",
      awayTeam: "Bayern Munich",
      rawProjHome: 2.1,
      rawProjAway: 1.5,
      rawX12: [0.55, 0.24, 0.21],
      roundLabel: "Cuartos de final - Vuelta",
      soccer57Artifact: soccerArt,
      liveState,
    });
    expect(knockoutEval.knockoutCompressionApplied).toBe(true);
    expect(knockoutEval.totalGoalsTarget).toBeLessThan(regularEval.totalGoalsTarget);

    const anchoredEval = evaluateSoccer57V61({
      league: "premier-league",
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      rawProjHome: 1.8,
      rawProjAway: 1.1,
      rawX12: [0.58, 0.24, 0.18],
      marketAnchor: {
        source: "pinnacle",
        x12: [0.46, 0.27, 0.27],
        over25: 0.56,
        bttsYes: 0.54,
      },
      soccer57Artifact: soccerArt,
      liveState,
    });
    expect(anchoredEval.marketAnchorSource).toBe("pinnacle");
    expect(anchoredEval.modelMarkets["1x2"].home).not.toBeCloseTo(anchoredEval.markets["1x2"].home, 3);
    expect(
      anchoredEval.markets["1x2"].home +
        anchoredEval.markets["1x2"].draw +
        anchoredEval.markets["1x2"].away,
    ).toBeCloseTo(1, 9);
    expect(anchoredEval.markets["1x2"].home).toBeLessThan(anchoredEval.modelMarkets["1x2"].home);
    expect(anchoredEval.markets["1x2"].home).toBeGreaterThan(0.46);

    const pooled = anchorProbabilitiesLogLinearV61([0.6, 0.25, 0.15], [0.45, 0.28, 0.27], 0.8);
    expect((pooled[0] ?? 0) + (pooled[1] ?? 0) + (pooled[2] ?? 0)).toBeCloseTo(1, 9);
    expect(pooled[0]!).toBeGreaterThan(0.45);
    expect(pooled[0]!).toBeLessThan(0.6);

    const outKeys = collectKeys(anchoredEval);
    for (const forbidden of FORBIDDEN_KEYS) {
      expect(outKeys.has(forbidden)).toBe(false);
    }
  });

  it("Axioma 19: calibración global monótona v6.1 no tiene saltos en [1.55, 2.60] y comprime favoritos pesados", () => {
    const vaCfg = soccerArt.venn_abers_playable_calibrator;
    for (const isExp of [false, true]) {
      let prev = 0;
      for (let i = 1; i <= 99; i += 1) {
        const p = i / 100;
        const res = calibrateGlobalMonotoneV61(p, isExp, vaCfg);
        expect(res.pCalibrated).toBeGreaterThanOrEqual(prev);
        if (i > 1) {
          expect(res.pCalibrated - prev).toBeLessThan(0.05);
        }
        prev = res.pCalibrated;
      }
      const fav75 = calibrateGlobalMonotoneV61(0.75, isExp, vaCfg);
      expect(fav75.pCalibrated).toBeLessThan(0.74);
      const fav95 = calibrateGlobalMonotoneV61(0.95, isExp, vaCfg);
      expect(fav95.pCalibrated).toBeGreaterThan(0.84);
      expect(fav95.pCalibrated).toBeLessThan(0.95);
    }

    const binA = calibrateGlobalBinaryPartitionV61(0.68, 0.32, false, vaCfg);
    const binB = calibrateGlobalBinaryPartitionV61(0.32, 0.68, false, vaCfg);
    expect(binA.first + binA.second).toBeCloseTo(1, 9);
    expect(binA.first).toBeCloseTo(binB.second, 9);

    const tri = calibrateGlobalThreeWayPartitionV61(0.72, 0.18, 0.1, false, vaCfg);
    expect(tri.home + tri.draw + tri.away).toBeCloseTo(1, 9);
    expect(tri.home).toBeLessThan(0.72);
  });

  it("Axioma 20: física US v6.1 calibra NHL (0.946, HIA 0.055, OT ~20% con conservación < 1e-12), NBA (HCA 2.15, sigma 14.3/19.0, cero conteo sin peso) y NFL EPA causal", () => {
    const nhlUnconf = projectNhlWalkforwardV61(
      {
        home_elo: 1500,
        away_elo: 1500,
        league_team_scoring_env: 3.1,
        home_goalie_sv_pct: 0.925,
        away_goalie_sv_pct: 0.895,
        home_goalie_confirmed: false,
        away_goalie_confirmed: false,
      },
      multiArt,
    );
    const nhlConf = projectNhlWalkforwardV61(
      {
        home_elo: 1500,
        away_elo: 1500,
        league_team_scoring_env: 3.1,
        home_goalie_sv_pct: 0.925,
        away_goalie_sv_pct: 0.895,
        home_goalie_confirmed: true,
        away_goalie_confirmed: true,
      },
      multiArt,
    );
    expect(nhlUnconf.ot_conservation_residual).toBeLessThan(1e-12);
    expect(nhlConf.ot_conservation_residual).toBeLessThan(1e-12);
    expect(nhlUnconf.p_ot_reg).toBeGreaterThan(0.19);
    expect(nhlUnconf.p_ot_reg).toBeLessThan(0.28);
    expect(nhlUnconf.expected_total_goals).toBeGreaterThan(5.8);
    expect(nhlUnconf.expected_total_goals).toBeLessThan(6.3);
    expect(nhlUnconf.goalie_quality_flag).toBe("unconfirmed_goalie_warning");
    expect(nhlConf.goalie_quality_flag).toBe("ok");
    expect(nhlConf.p_home).toBeGreaterThan(nhlUnconf.p_home);

    const nbaClean = projectNbaWalkforwardV61({ home_elo: 1500, away_elo: 1500 }, multiArt);
    const nbaUnweightedNoise = projectNbaWalkforwardV61(
      { home_elo: 1500, away_elo: 1500, home_injuries_out: 4, away_injuries_out: 0 },
      multiArt,
    );
    const nbaWeightedStarter = projectNbaWalkforwardV61(
      { home_elo: 1500, away_elo: 1500, home_missing_impact_pts: 3.0 },
      multiArt,
    );
    expect(nbaClean.sigma_margin_base).toBe(NBA_V61_PHYSICS.sigmaMarginBase);
    expect(nbaClean.expected_margin).toBeGreaterThan(1.85);
    expect(nbaClean.expected_margin).toBeLessThan(2.3);
    expect(nbaUnweightedNoise.expected_margin).toBeCloseTo(nbaClean.expected_margin, 9);
    expect(nbaWeightedStarter.expected_margin).toBeLessThan(nbaClean.expected_margin - 2.5);

    const nflBase = projectNflWalkforwardV61({ home_elo: 1500, away_elo: 1500 }, multiArt);
    const nflWithEpa = projectNflWalkforwardV61(
      {
        home_elo: 1500,
        away_elo: 1500,
        home_net_epa_per_play: 0.12,
        away_net_epa_per_play: -0.08,
      },
      multiArt,
    );
    expect(nflBase.key_number_masses.m_3).toBeGreaterThan(0.08);
    expect(nflWithEpa.expected_margin).toBeGreaterThan(nflBase.expected_margin + 1.2);

    const liveState = readDataJson<LiveCausalStateV61>("live_causal_state_v6_1.json");
    const nflLive = projectMultiSportMatchupV61({
      sport: "nfl",
      homeTeam: "KC",
      awayTeam: "BUF",
      gameDate: "2026-12-15",
      artifact: multiArt,
      liveState,
    });
    expect(nflLive.usedLiveState).toBe(true);
    expect(nflLive.nflEpaApplied).toBe(true);
  });

  it("Axioma 21: compuerta prospectiva de activación CLV exige n>=150, cierre <=15 min e IC 95% > 0", () => {
    const smallFail = evaluateProspectiveClvGateV61({
      observations: Array.from({ length: 40 }, (_, i) => ({
        clusterId: `2026-12-${String((i % 20) + 1).padStart(2, "0")}`,
        clvPct: 2.0,
        closingLeadMinutes: 8,
      })),
    });
    expect(smallFail.passed).toBe(false);

    const staleClosingFail = evaluateProspectiveClvGateV61({
      observations: Array.from({ length: 180 }, (_, i) => ({
        clusterId: `2026-12-${String((i % 25) + 1).padStart(2, "0")}`,
        clvPct: 2.0,
        closingLeadMinutes: 120,
      })),
    });
    expect(staleClosingFail.passed).toBe(false);

    const negClvFail = evaluateProspectiveClvGateV61({
      observations: Array.from({ length: 180 }, (_, i) => ({
        clusterId: `2026-12-${String((i % 25) + 1).padStart(2, "0")}`,
        clvPct: -1.1,
        closingLeadMinutes: 8,
      })),
    });
    expect(negClvFail.passed).toBe(false);

    const strongPass = evaluateProspectiveClvGateV61({
      observations: Array.from({ length: 180 }, (_, i) => ({
        clusterId: `2026-12-${String((i % 25) + 1).padStart(2, "0")}`,
        clvPct: 1.8 + (i % 3) * 0.2,
        closingLeadMinutes: 9,
      })),
    });
    expect(strongPass.passed).toBe(true);
    expect(strongPass.ci95LoPct!).toBeGreaterThan(0);
  });

  it("Axioma 22 (Red-Team): separación estricta pHomeModel/modelOutlook sin doble anclaje, coherencia ML-Spread/PuckLine y detección de regresión", () => {
    const liveState = readDataJson<LiveCausalStateV61>("live_causal_state_v6_1.json");
    const nflUnanchored = projectMultiSportMatchupV61({
      sport: "nfl",
      homeTeam: "KC",
      awayTeam: "BUF",
      gameDate: "2026-12-15",
      artifact: multiArt,
      liveState,
    });
    const nflAnchored = projectMultiSportMatchupV61({
      sport: "nfl",
      homeTeam: "KC",
      awayTeam: "BUF",
      gameDate: "2026-12-15",
      marketAnchor: {
        source: "pinnacle",
        pHomeMarket: 0.72,
        marketSpreadHome: -6.5,
      },
      artifact: multiArt,
      liveState,
    });
    expect(nflAnchored.pHomeModel).toBeCloseTo(nflUnanchored.pHomeModel, 9);
    expect(nflAnchored.modelOutlook.p_home).toBeCloseTo(nflUnanchored.pHomeModel, 9);
    expect(nflAnchored.pHomePublished).toBeGreaterThan(nflAnchored.pHomeModel);
    expect(nflAnchored.pHomePublished).toBeLessThan(0.72);
    if (nflAnchored.outlook.sport === "nfl" && nflUnanchored.outlook.sport === "nfl") {
      expect(nflAnchored.outlook.expected_margin).toBeGreaterThan(
        nflUnanchored.outlook.expected_margin + 1.0,
      );
    }

    const nbaAnchored = projectMultiSportMatchupV61({
      sport: "nba",
      homeTeam: "BOS",
      awayTeam: "MIA",
      gameDate: "2026-12-15",
      marketAnchor: { source: "pinnacle", pHomeMarket: 0.78 },
      artifact: multiArt,
      liveState,
    });
    if (nbaAnchored.outlook.sport === "nba") {
      expect(nbaAnchored.outlook.expected_margin).toBeGreaterThan(0);
      expect(nbaAnchored.outlook.p_home).toBeCloseTo(nbaAnchored.pHomePublished, 5);
    }

    const nhlAnchored = projectMultiSportMatchupV61({
      sport: "nhl",
      homeTeam: "TOR",
      awayTeam: "MTL",
      gameDate: "2026-12-15",
      marketAnchor: { source: "pinnacle", pHomeMarket: 0.68 },
      artifact: multiArt,
      liveState,
    });
    if (nhlAnchored.outlook.sport === "nhl" && nhlAnchored.modelOutlook.sport === "nhl") {
      expect(nhlAnchored.outlook.p_home).toBeCloseTo(nhlAnchored.pHomePublished, 3);
      expect(nhlAnchored.outlook.p_puckline_home_minus_1_5).toBeGreaterThan(
        nhlAnchored.modelOutlook.p_puckline_home_minus_1_5,
      );
    }

    const regBoot = clusterBootstrapDiffV60({
      clusterIds: ["d1", "d2", "d3", "d4", "d5", "d6"],
      lossCand: [0.85, 0.88, 0.84, 0.9, 0.86, 0.87],
      lossBench: [0.62, 0.61, 0.63, 0.6, 0.62, 0.61],
    });
    expect(regBoot.significant_regression).toBe(true);
    expect(regBoot.verdict).toBe("regresión significativa");

    const propsArt = readDataJson<PropsV6ModelArtifact>("model_props_v6_0_candidate.json");
    expect(() =>
      projectCoupledPlayerShotsMultiLineV6({
        metric: "invalid_metric" as "shots",
        positionGroup: "FWD",
        seasonCount: 10,
        appearances: 10,
        subIns: 0,
        teamExpectedShots: 14,
        teamExpectedSoT: 5,
        artifact: propsArt,
      }),
    ).toThrow(/Invalid soccer shot prop metric/);
  });

  it("Axioma 23 (v6.2): regresión inter-temporada Elo fútbol/NFL, NBA sin doble conteo de net_rtg, NHL B2B+EWM y saneo NaN", () => {
    const multiSeasonSoc = buildLiveSoccerCausalStateV61({
      results: [
        { league: "premier-league", date: "2026-05-15", homeTeam: "Arsenal", awayTeam: "Everton", homeGoals: 4, awayGoals: 0 },
        { league: "premier-league", date: "2026-05-22", homeTeam: "Arsenal", awayTeam: "Wolves", homeGoals: 3, awayGoals: 0 },
        { league: "premier-league", date: "2026-08-18", homeTeam: "Arsenal", awayTeam: "Brentford", homeGoals: 2, awayGoals: 1 },
      ],
      soccer57Artifact: soccerArt,
      asOfDate: "2026-09-01",
    });
    const ars = multiSeasonSoc.teams_by_league["premier-league::arsenal"];
    expect(ars).toBeDefined();
    expect(ars!.games).toBe(1);
    expect(ars!.elo).toBeGreaterThan(1515);

    const multiSeasonNfl = buildLiveMultisportCausalStateV61({
      results: [
        { sport: "nfl", date: "2025-11-10", homeTeam: "KC", awayTeam: "LV", homeScore: 31, awayScore: 10 },
        { sport: "nfl", date: "2025-12-01", homeTeam: "KC", awayTeam: "DEN", homeScore: 28, awayScore: 14 },
        { sport: "nfl", date: "2026-09-12", homeTeam: "KC", awayTeam: "BAL", homeScore: 24, awayScore: 20 },
      ],
      multisportArtifact: multiArt,
      asOfDate: "2026-10-01",
    });
    const kc = multiSeasonNfl.teams["nfl::KC"];
    expect(kc).toBeDefined();
    expect(kc!.games_played).toBe(1);
    expect(kc!.elo).toBeGreaterThan(1515);

    const nbaLive = buildLiveMultisportCausalStateV61({
      results: [
        { sport: "nba", date: "2026-11-10", homeTeam: "BOS", awayTeam: "MIA", homeScore: 118, awayScore: 102 },
        { sport: "nba", date: "2026-11-12", homeTeam: "BOS", awayTeam: "NYK", homeScore: 122, awayScore: 108 },
      ],
      multisportArtifact: multiArt,
      asOfDate: "2026-11-15",
    });
    const bos = nbaLive.teams["nba::BOS"];
    expect(bos).toBeDefined();
    expect(bos!.ewm_for).toBeGreaterThan(115);
    expect(bos!.ewm_against).toBeLessThan(110);

    const nhlFresh = projectNhlWalkforwardV61(
      { home_elo: 1500, away_elo: 1500, home_games: 15, away_games: 15, home_b2b: false, away_b2b: false },
      multiArt,
    );
    const nhlAwayB2b = projectNhlWalkforwardV61(
      { home_elo: 1500, away_elo: 1500, home_games: 15, away_games: 15, home_b2b: false, away_b2b: true },
      multiArt,
    );
    expect(nhlAwayB2b.p_home).toBeGreaterThan(nhlFresh.p_home + 0.015);
    expect(nhlAwayB2b.ot_conservation_residual).toBeLessThan(1e-12);

    const malformedLiveState: LiveCausalStateV61 = {
      schema_version: "pitchlab_live_causal_state_v6_1_1.0.0",
      generated_at_utc: "2026-12-18T00:00:00Z",
      as_of_date: "2026-12-18",
      total_results_ingested: 1,
      soccer: {
        leagues: {
          "premier-league": {
            league: "premier-league",
            games_ingested: 5,
            ewm_goals: Number.NaN,
            shrunk_env_goals: Number.NaN,
            last_match_date: "2026-12-15",
          },
        },
        teams_by_league: {
          "premier-league::arsenal": {
            league: "premier-league",
            team_key: "arsenal",
            team_name: "Arsenal",
            elo: Number.NaN,
            att_ewm: Number.NaN,
            def_ewm: Number.NaN,
            games: 10,
            last_game_date: "2026-12-15",
          },
        },
        global_club_elo: {},
      },
      multisport: multiSeasonNfl,
    };
    const sanitized = evaluateSoccer57V61({
      league: "premier-league",
      homeTeam: "Arsenal",
      awayTeam: "Chelsea",
      soccer57Artifact: soccerArt,
      liveState: malformedLiveState,
    });
    expect(Number.isFinite(sanitized.markets["1x2"].home)).toBe(true);
    expect(
      sanitized.markets["1x2"].home +
        sanitized.markets["1x2"].draw +
        sanitized.markets["1x2"].away,
    ).toBeCloseTo(1, 9);
  });
});

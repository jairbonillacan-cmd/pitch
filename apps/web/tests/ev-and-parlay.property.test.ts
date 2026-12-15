import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { asLeagueId } from "@pitchlab/contracts";
import { checkParlayCompatibility, MAX_PARLAY_LEGS } from "@pitchlab/ui/parlay";
import type { CatalogPickItem } from "@pitchlab/ui/picks-catalog";
import type { MatchPick, ParlayLeg, PickConflictGroup } from "@pitchlab/ui/types";
import {
  MAX_DEVIG_PROB_DIVERGENCE_PTS,
  MAX_SHARP_EV_PCT,
  MAX_SOFT_EV_PCT,
  isHardAnomalousCatalogPick,
  isSharpCatalogBook,
} from "../src/server/picks-catalog-calibration";

const NUM_RUNS = 200;

const SHARP_BOOKS: readonly string[] = ["Pinnacle", "Betcris", "BetOnline", "pinnacle"];
const SOFT_BOOKS: readonly (string | null)[] = [
  "Bet365",
  "Codere",
  "Novibet",
  "DraftKings",
  "FanDuel",
  "BetMGM",
  null,
];
const ALL_BOOKS: readonly (string | null)[] = [...SHARP_BOOKS, ...SOFT_BOOKS];

const FIVE_SPORT_LEAGUES = ["liga-mx", "nba", "nfl", "mlb", "nhl"] as const;

const CONFLICT_GROUPS: readonly PickConflictGroup[] = [
  "home_side",
  "away_side",
  "draw_side",
  "over_total",
  "under_total",
  "btts_yes",
  "btts_no",
  "independent",
];

const MARKETS: readonly string[] = [
  "1x2",
  "h2h",
  "double_chance",
  "draw_no_bet",
  "spreads",
  "totals",
  "team_totals",
  "btts",
  "correct_score",
  "corners_total",
  "player_props",
];

const SELECTION_KEYS: readonly string[] = [
  "home",
  "away",
  "draw",
  "1x",
  "x2",
  "12",
  "over_2.5",
  "under_1.5",
  "under_0.5",
  "over_4.5",
  "home_under_0.5",
  "away_under_0.5",
  "yes",
  "no",
  "1-0",
];

const LABELS: readonly string[] = [
  "Gana Local",
  "Gana Visita",
  "Empate",
  "Local o empate",
  "Más de 2.5 goles",
  "Menos de 1.5 goles",
  "Menos de 0.5 goles",
  "Más de 4.5 goles",
  "Más de 215.5 puntos",
  "Ambos anotan: Sí",
  "Ambos anotan: No",
  "Marcador exacto 1-0",
  "Más de 8.5 córners",
  "Prop jugador",
];

function makeCatalogPick(pricingOverrides: Partial<CatalogPickItem["pricing"]>): CatalogPickItem {
  return {
    id: "cat-prop-1",
    gameId: "game-prop-1",
    league: asLeagueId("liga-mx"),
    leagueLabel: "Liga MX",
    sport: "football",
    matchLabel: "Local vs Visita",
    kickoffUtc: "2026-12-20T20:00:00Z",
    kickoffLocal: "14:00",
    gameStatus: "NS",
    family: "1x2",
    familyLabel: "Resultado final",
    category: "resultado",
    axis: "1x2",
    selectionKey: "home",
    label: "Gana Local",
    line: null,
    direction: "home",
    pricing: {
      p: 0.5,
      fairOdds: 2,
      fairAmerican: 100,
      marketDecimal: 2,
      marketAmerican: 100,
      marketBookLabel: "Bet365",
      marketCapturedAtUtc: "2026-12-20T19:00:00Z",
      deVigMarketProb: null,
      deVigMethod: "none",
      overroundPct: null,
      evPct: null,
      edgePts: null,
      noVigEdgePts: null,
      valueLabel: null,
      hasPositiveValue: false,
      ...pricingOverrides,
    },
    evidence: {
      windows: [],
      xgSignal: null,
      refereeSignal: null,
      bullets: [],
      avgObservedRatePct: null,
    },
    settlement: "pending",
    engineName: "PitchLab Spacetime v6.0",
    isPrimaryModelPick: false,
    isDerived: false,
    conflictGroup: "home_side",
  };
}

function makeMatchPick(overrides: Partial<MatchPick> & Pick<MatchPick, "id" | "gameId">): MatchPick {
  return {
    league: asLeagueId("liga-mx"),
    leagueLabel: "Liga MX",
    matchLabel: "Local vs Visita",
    kickoffLocal: "14:00",
    gameStatus: "NS",
    slotIndex: 0,
    category: "principal",
    categoryLabel: "Principal",
    risk: "medio",
    engineKey: "tachyon",
    engineName: "PitchLab Spacetime",
    marketGroup: "Resultado",
    selectionKey: "home",
    market: "1x2",
    line: null,
    conflictGroup: "home_side",
    label: "Gana Local",
    rationale: "Lectura base",
    p: 0.5,
    fairDecimal: 2,
    fairAmerican: 100,
    marketDecimal: 2.05,
    marketAmerican: 105,
    edgePts: 1.2,
    confidenceScore: null,
    suggestedUnits: 1,
    isRedacted: false,
    ...overrides,
  };
}

const arbEligiblePickShape = fc.record({
  league: fc.constantFrom(...FIVE_SPORT_LEAGUES),
  market: fc.constantFrom(...MARKETS),
  selectionKey: fc.constantFrom(...SELECTION_KEYS),
  label: fc.constantFrom(...LABELS),
  conflictGroup: fc.constantFrom(...CONFLICT_GROUPS),
  line: fc.constantFrom<number | null>(null, 0.5, 1.5, 2.5, 4.5, 6.5, 215.5, -3.5, 3.5),
  p: fc.double({ min: 0.05, max: 0.95, noNaN: true, noDefaultInfinity: true }),
  fairDecimal: fc.double({ min: 1.05, max: 12, noNaN: true, noDefaultInfinity: true }),
});

describe("@pitchlab/web · EV anomaly guard & parlay engine fast-check properties", () => {
  describe("isHardAnomalousCatalogPick", () => {
    it("enforces <= 18% sharp, <= 22% soft, and |p - deVig| <= 12 pts across arbitrary (p, decimal, deVig, book)", () => {
      expect(MAX_SHARP_EV_PCT).toBe(18);
      expect(MAX_SOFT_EV_PCT).toBe(22);
      expect(MAX_DEVIG_PROB_DIVERGENCE_PTS).toBe(12);

      fc.assert(
        fc.property(
          fc.double({ min: 0.02, max: 0.98, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 1.01, max: 20, noNaN: true, noDefaultInfinity: true }),
          fc.oneof(
            fc.constant(null),
            fc.double({ min: 0.02, max: 0.98, noNaN: true, noDefaultInfinity: true }),
          ),
          fc.constantFrom(...ALL_BOOKS),
          (p, marketDecimal, deVigMarketProb, bookLabel) => {
            const item = makeCatalogPick({
              p,
              marketDecimal,
              deVigMarketProb,
              deVigMethod: deVigMarketProb === null ? "none" : "proportional",
              marketBookLabel: bookLabel,
              evPct: null,
              edgePts: null,
              noVigEdgePts: null,
            });
            const evLimit = isSharpCatalogBook(bookLabel) ? 18 : 22;
            const rawEv = (p * marketDecimal - 1) * 100;
            const diverges =
              deVigMarketProb !== null && Math.abs(p - deVigMarketProb) * 100 > 12;
            const expectedAnomalous = diverges || rawEv > evLimit;
            expect(isHardAnomalousCatalogPick(item)).toBe(expectedAnomalous);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it("flags the (18%, 22%] EV band as anomalous on sharp books and accepts it on soft books when de-vig aligns", () => {
      fc.assert(
        fc.property(
          fc.double({ min: 0.1, max: 0.85, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: 18.05, max: 21.95, noNaN: true, noDefaultInfinity: true }),
          fc.constantFrom(...SHARP_BOOKS),
          fc.constantFrom(...SOFT_BOOKS),
          (p, targetEvPct, sharpBook, softBook) => {
            const decimal = (1 + targetEvPct / 100) / p;
            fc.pre(decimal >= 1.01);
            const realizedEv = (p * decimal - 1) * 100;
            fc.pre(realizedEv > 18 && realizedEv <= 22);

            const sharpItem = makeCatalogPick({
              p,
              marketDecimal: decimal,
              deVigMarketProb: p,
              deVigMethod: "proportional",
              marketBookLabel: sharpBook,
            });
            const softItem = makeCatalogPick({
              p,
              marketDecimal: decimal,
              deVigMarketProb: p,
              deVigMethod: "proportional",
              marketBookLabel: softBook,
            });

            expect(isHardAnomalousCatalogPick(sharpItem)).toBe(true);
            expect(isHardAnomalousCatalogPick(softItem)).toBe(false);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });

    it("rejects excessive evPct, edgePts, and |noVigEdgePts| regardless of raw marketDecimal", () => {
      fc.assert(
        fc.property(
          fc.double({ min: -40, max: 40, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: -40, max: 40, noNaN: true, noDefaultInfinity: true }),
          fc.double({ min: -40, max: 40, noNaN: true, noDefaultInfinity: true }),
          fc.constantFrom(...ALL_BOOKS),
          (evPct, edgePts, noVigEdgePts, bookLabel) => {
            const item = makeCatalogPick({
              p: 0.5,
              marketDecimal: 2,
              deVigMarketProb: 0.5,
              marketBookLabel: bookLabel,
              evPct,
              edgePts,
              noVigEdgePts,
            });
            const evLimit = isSharpCatalogBook(bookLabel) ? 18 : 22;
            const expected =
              Math.abs(noVigEdgePts) > 12 || evPct > evLimit || edgePts > 12;
            expect(isHardAnomalousCatalogPick(item)).toBe(expected);
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe("checkParlayCompatibility & MAX_PARLAY_LEGS", () => {
    it("enforces MAX_PARLAY_LEGS = 6 across distinct games and rejects duplicates and 3-leg SGPs", () => {
      expect(MAX_PARLAY_LEGS).toBe(6);

      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 10 }),
          fc.constantFrom(...FIVE_SPORT_LEAGUES),
          fc.boolean(),
          (legCount, league, allowSgp) => {
            const existing: ParlayLeg[] = Array.from({ length: legCount }, (_, idx) => ({
              pick: makeMatchPick({
                id: `p-${idx}`,
                gameId: `g-${idx}`,
                league: asLeagueId(league),
              }),
            }));
            const candidate = makeMatchPick({
              id: "p-new",
              gameId: "g-new",
              league: asLeagueId(league),
            });
            const res = checkParlayCompatibility(existing, candidate, allowSgp);
            if (legCount < 6) {
              expect(res).toEqual({ allowed: true });
            } else {
              expect(res.allowed).toBe(false);
              expect(res.code).toBe("max_legs");
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );

      const legA = makeMatchPick({ id: "a", gameId: "g1", market: "1x2", conflictGroup: "home_side", label: "Gana Local" });
      const legB = makeMatchPick({ id: "b", gameId: "g1", market: "totals", conflictGroup: "over_total", label: "Más de 2.5 goles" });
      const legC = makeMatchPick({ id: "c", gameId: "g1", market: "corners_total", conflictGroup: "independent", label: "Más de 8.5 córners" });

      expect(checkParlayCompatibility([{ pick: legA }], legA, true).code).toBe("duplicate");
      expect(checkParlayCompatibility([{ pick: legA }], legA, false).code).toBe("duplicate");
      expect(checkParlayCompatibility([{ pick: legA }, { pick: legB }], legC, true).code).toBe(
        "sgp_limit",
      );
      expect(checkParlayCompatibility([{ pick: legA }, { pick: legB }], legC, false).code).toBe(
        "same_game_disabled",
      );
    });

    it("is symmetric on all individually eligible distinct pairs across the 5 sports for both SGP modes", () => {
      fc.assert(
        fc.property(
          arbEligiblePickShape,
          arbEligiblePickShape,
          fc.boolean(),
          fc.boolean(),
          (shapeA, shapeB, sameGame, allowSgp) => {
            const gameIdA = "g-sym-1";
            const gameIdB = sameGame ? gameIdA : "g-sym-2";
            const pickA = makeMatchPick({
              ...shapeA,
              id: "pick-sym-a",
              gameId: gameIdA,
              league: asLeagueId(shapeA.league),
            });
            const pickB = makeMatchPick({
              ...shapeB,
              id: "pick-sym-b",
              gameId: gameIdB,
              league: asLeagueId(shapeB.league),
            });

            const ab = checkParlayCompatibility([{ pick: pickA }], pickB, allowSgp);
            const ba = checkParlayCompatibility([{ pick: pickB }], pickA, allowSgp);
            expect(ab.allowed).toBe(ba.allowed);
            expect(ab.code).toBe(ba.code);

            if (!sameGame) {
              expect(ab.allowed).toBe(true);
            } else if (!allowSgp) {
              expect(ab.allowed).toBe(false);
              expect(ab.code).toBe("same_game_disabled");
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );

      const bttsYes = makeMatchPick({
        id: "btts-y",
        gameId: "g-c",
        market: "btts",
        selectionKey: "yes",
        conflictGroup: "btts_yes",
        label: "Ambos anotan: Sí",
      });
      const under15 = makeMatchPick({
        id: "u15",
        gameId: "g-c",
        market: "totals",
        selectionKey: "under_1.5",
        line: 1.5,
        conflictGroup: "under_total",
        label: "Menos de 1.5 goles",
      });
      expect(checkParlayCompatibility([{ pick: bttsYes }], under15, true).code).toBe(
        "logical_contradiction",
      );
      expect(checkParlayCompatibility([{ pick: under15 }], bttsYes, true).code).toBe(
        "logical_contradiction",
      );

      const exact = makeMatchPick({
        id: "cs",
        gameId: "g-c",
        market: "correct_score",
        selectionKey: "1-0",
        conflictGroup: "independent",
        label: "Marcador exacto 1-0",
      });
      expect(checkParlayCompatibility([{ pick: exact }], bttsYes, true).code).toBe(
        "exact_score_sgp",
      );
      expect(checkParlayCompatibility([{ pick: bttsYes }], exact, true).code).toBe(
        "exact_score_sgp",
      );

      expect(checkParlayCompatibility([], makeMatchPick({ id: "r", gameId: "g", isRedacted: true }), true).code).toBe("redacted");
      expect(checkParlayCompatibility([], makeMatchPick({ id: "f", gameId: "g", gameStatus: "FT" }), true).code).toBe("finished");
      expect(checkParlayCompatibility([], makeMatchPick({ id: "l", gameId: "g", gameStatus: "LIVE" }), true).code).toBe("live");
      expect(checkParlayCompatibility([], makeMatchPick({ id: "i", gameId: "g", p: 0.01 }), true).code).toBe("invalid_odds");
      expect(checkParlayCompatibility([], makeMatchPick({ id: "i2", gameId: "g", fairDecimal: 1.01 }), true).code).toBe("invalid_odds");
    });
  });
});

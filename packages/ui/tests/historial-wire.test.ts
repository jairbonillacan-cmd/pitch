import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { asLeagueId, canonicalGameHref, type VALID_LEAGUES } from "@pitchlab/contracts/client";
import { DailyParlaysResultsSection } from "../src/platform/club/DailyParlaysResultsSection";
import {
  HistorialClubView,
  groupRates,
  type HistorialClubViewProps,
} from "../src/platform/club/HistorialClubView";
import {
  HISTORIAL_WIRE_VERSION,
  decodeHistorialWire,
  encodeHistorialWire,
  toHistorialAuditMatchPick,
  type HistorialWirePayload,
} from "../src/platform/club/record/historial-wire";
import {
  classifyMarketFamily,
  computePickEvPct,
  resolveCapturedBookLabel,
  resolveFinishedPickAuditStatus,
} from "../src/platform/club/record/record-audit-helpers";
import { gradeOfficialDailyParlays } from "../src/platform/daily-parlay";
import { PlatformProvider } from "../src/platform/platform-provider";
import type {
  MatchPick,
  PickConflictGroup,
  PlatformDataset,
  PlatformGame,
  PreGameIntel,
  SpacetimeSignal,
} from "../src/platform/types";

const EMPTY_PREGAME: PreGameIntel = {
  cortexSynthesis: "",
  tacticalKeys: [],
  lineupStatusLabel: "",
  lineupsConfirmed60m: false,
  absences: [],
  moneyFlow: null,
};

const OUTLOOK_DRIVEN_SIGNAL: SpacetimeSignal = {
  engineName: "minkowski",
  sportsEngineName: "minkowski",
  probs: { home: 0.52, draw: 0.25, away: 0.23 },
  market: null,
  value: [],
  expectedTotal: 2.5,
  expectedMargin: 0.4,
  drivers: [],
  availability: {
    homeInjured: null,
    awayInjured: null,
    homeMissingValuePct: null,
    awayMissingValuePct: null,
  },
  stadium: { name: null, elevationM: null },
  outlookDriven: true,
};

const ALL_CONFLICT_GROUPS: readonly PickConflictGroup[] = [
  "home_side",
  "away_side",
  "draw_side",
  "over_total",
  "under_total",
  "btts_yes",
  "btts_no",
  "independent",
];

type ValidLeague = (typeof VALID_LEAGUES)[number];

function makePick(
  gameId: string,
  leagueRaw: ValidLeague,
  leagueLabel: string,
  overrides: Partial<MatchPick> = {},
): MatchPick {
  return {
    id: `${gameId}:p0`,
    gameId,
    league: asLeagueId(leagueRaw),
    leagueLabel,
    matchLabel: "Local vs Visita",
    kickoffLocal: "18:00",
    gameStatus: "FT",
    slotIndex: 0,
    category: "principal",
    categoryLabel: "Principal",
    risk: "medio",
    engineKey: "minkowski",
    engineName: "Minkowski",
    marketGroup: "Resultado",
    selectionKey: "home",
    market: "1x2",
    conflictGroup: "home_side",
    label: "Gana Local",
    rationale: "Razonamiento largo no transmitido",
    p: 0.62,
    fairDecimal: 1.61,
    fairAmerican: -164,
    marketDecimal: 1.75,
    marketAmerican: -133,
    marketBookLabel: "Bet365",
    edgePts: 4.5,
    confidenceScore: 78,
    suggestedUnits: 1.5,
    result: "hit",
    ...overrides,
  };
}

function makeGame(
  id: string,
  leagueRaw: ValidLeague,
  leagueLabel: string,
  overrides: Partial<PlatformGame> = {},
): PlatformGame {
  return {
    id,
    league: asLeagueId(leagueRaw),
    leagueLabel,
    sport: "football",
    round: "J12",
    dayId: "2026-12-14",
    dayLabel: "14 dic",
    kickoffUtc: "2026-12-15T00:00:00.000Z",
    kickoffLocal: "18:00",
    venue: "Estadio",
    status: "FT",
    score: { home: 2, away: 1 },
    home: {
      slug: `${leagueRaw}.local-${id}`,
      name: `Club Local ${id}`,
      shortName: `Local ${id}`,
      code: "LOC",
      record: "8-2-1",
    },
    away: {
      slug: `${leagueRaw}.visita-${id}`,
      name: `Club Visita ${id}`,
      shortName: `Club Visita ${id}`,
      code: "VIS",
      record: "5-3-3",
    },
    x12: [0.55, 0.25, 0.2],
    projection: { home: 1.6, away: 0.9, total: 2.5 },
    confidenceScore: 72,
    confidenceLevel: "alta",
    picks: [makePick(id, leagueRaw, leagueLabel)],
    preGame: EMPTY_PREGAME,
    markets: [],
    factors: [],
    headToHead: [],
    updatedAtLabel: "hace 1h",
    spacetime: null,
    ...overrides,
  };
}

function makeDataset(games: PlatformGame[]): PlatformDataset {
  return {
    generatedAt: "2026-12-15T12:00:00.000Z",
    serverNowUtc: "2026-12-15T12:00:00.000Z",
    leagues: [
      {
        league: asLeagueId("liga-mx"),
        label: "Liga MX",
        sport: "football",
        season: "2026",
        roundLabel: "J12",
        generatedAt: "2026-12-15T12:00:00.000Z",
        totalGames: games.length,
        upcomingCount: 0,
        finishedCount: games.length,
        activeInWindow: true,
        standings: [],
      },
      {
        league: asLeagueId("premier-league"),
        label: "Premier League",
        sport: "football",
        season: "2026",
        roundLabel: "MW16",
        generatedAt: "2026-12-15T12:00:00.000Z",
        totalGames: games.length,
        upcomingCount: 0,
        finishedCount: games.length,
        activeInWindow: true,
        standings: [],
      },
    ],
    games,
    teams: [],
    playerProps: [],
    dailyPromoPickId: "",
    tipsterWeeklyPickId: "",
    tipsterWeeklySlug: "",
    isServerRedactedForVisitor: true,
  };
}

describe("historial-wire compact lossless DTO", () => {
  it("preserves game/pick fields, audit helpers, canonical hrefs, all 8 conflictGroups, and filters non-FT games", () => {
    const games: PlatformGame[] = [
      makeGame("g-zero-score", "liga-mx", "Liga MX", {
        score: { home: 0, away: 0 },
        kickoffUtc: "2026-12-14T22:30:00.000Z",
        picks: [
          makePick("g-zero-score", "liga-mx", "Liga MX", {
            id: "g-zero-score:p0",
            market: "dnb",
            marketGroup: "Empate no acción",
            selectionKey: "home",
            label: "Local sin empate",
            line: undefined,
            result: null,
            conflictGroup: "home_side",
            marketBookLabel: undefined,
            bookQuotes: [
              {
                book: "caliente",
                bookLabel: "Caliente",
                decimal: 1.72,
                capturedAtUtc: "2026-12-14T20:00:00.000Z",
              },
              {
                book: "pinnacle",
                bookLabel: "Pinnacle",
                decimal: 1.8,
                capturedAtUtc: "2026-12-14T20:05:00.000Z",
                isBest: true,
              },
            ],
          }),
          makePick("g-zero-score", "liga-mx", "Liga MX", {
            id: "g-zero-score:p1",
            slotIndex: 1,
            market: "totals",
            marketGroup: "Goles",
            selectionKey: "over",
            label: "Más de 2.0 goles",
            line: 2,
            result: undefined,
            conflictGroup: "over_total",
            marketBookLabel: undefined,
            bookQuotes: [
              {
                book: "codere",
                bookLabel: "Codere",
                decimal: 1.95,
                capturedAtUtc: "2026-12-14T20:00:00.000Z",
              },
            ],
          }),
        ],
      }),
      makeGame("g-push-total", "premier-league", "Premier League", {
        score: { home: 1, away: 1 },
        picks: ALL_CONFLICT_GROUPS.map((group, idx) =>
          makePick("g-push-total", "premier-league", "Premier League", {
            id: `g-push-total:p${idx}`,
            slotIndex: idx,
            market: idx === 0 ? "totals" : idx === 1 ? "handicap" : undefined,
            marketGroup: idx === 0 ? "Totales" : idx === 1 ? "Hándicap" : "Otro",
            selectionKey: idx === 1 ? "away" : "over",
            label:
              idx === 0
                ? "Más de 2 goles"
                : idx === 1
                  ? "Visita hándicap 0"
                  : `Pick ${group}`,
            line: idx === 0 ? 2 : idx === 1 ? 0 : idx === 2 ? null : 2.5,
            result: idx % 3 === 0 ? undefined : idx % 3 === 1 ? "hit" : "miss",
            conflictGroup: group,
            marketDecimal: idx === 4 ? null : 1.91,
            marketBookLabel: idx === 4 ? null : "Bet365",
          }),
        ),
      }),
      makeGame("g-no-score", "liga-mx", "Liga MX", {
        score: undefined,
        picks: [],
      }),
      makeGame("g-upcoming", "liga-mx", "Liga MX", {
        status: "NS",
      }),
      makeGame("g-live", "liga-mx", "Liga MX", {
        status: "LIVE",
      }),
    ];

    const wire = encodeHistorialWire(games);
    expect(wire.v).toBe(HISTORIAL_WIRE_VERSION);

    const roundTripped: HistorialWirePayload = JSON.parse(JSON.stringify(wire));
    const decoded = decodeHistorialWire(roundTripped);
    const expectedFt = games.filter((g) => g.status === "FT");
    expect(decoded).toHaveLength(expectedFt.length);

    for (let gi = 0; gi < expectedFt.length; gi += 1) {
      const orig = expectedFt[gi]!;
      const dec = decoded[gi]!;
      expect(dec.id).toBe(orig.id);
      expect(dec.league).toBe(orig.league);
      expect(dec.leagueLabel).toBe(orig.leagueLabel);
      expect(dec.status).toBe("FT");
      expect(dec.kickoffUtc).toBe(orig.kickoffUtc);
      expect(dec.score).toEqual(orig.score);
      expect(dec.home).toEqual({
        slug: orig.home.slug,
        name: orig.home.name,
        shortName: orig.home.shortName,
      });
      expect(dec.away).toEqual({
        slug: orig.away.slug,
        name: orig.away.name,
        shortName: orig.away.shortName,
      });
      expect(canonicalGameHref(dec.league, dec)).toBe(canonicalGameHref(orig.league, orig));
      expect(dec.picks).toHaveLength(orig.picks.length);

      for (let pi = 0; pi < orig.picks.length; pi += 1) {
        const op = orig.picks[pi]!;
        const dp = dec.picks[pi]!;
        expect(dp.label).toBe(op.label);
        expect(dp.market).toBe(op.market);
        expect(dp.marketGroup).toBe(op.marketGroup);
        expect(dp.selectionKey).toBe(op.selectionKey);
        expect(dp.conflictGroup).toBe(op.conflictGroup);
        expect(dp.result).toBe(op.result);
        expect(dp.p).toBe(op.p);
        expect(dp.fairDecimal).toBe(op.fairDecimal);
        expect(dp.marketDecimal).toBe(op.marketDecimal);
        expect(resolveCapturedBookLabel(dp)).toBe(resolveCapturedBookLabel(op));
        expect(computePickEvPct(dp.p, dp.marketDecimal)).toBe(
          computePickEvPct(op.p, op.marketDecimal),
        );
        expect(
          classifyMarketFamily({
            market: dp.market,
            marketGroup: dp.marketGroup,
            pickLabel: dp.label,
          }),
        ).toEqual(
          classifyMarketFamily({
            market: op.market,
            marketGroup: op.marketGroup,
            pickLabel: op.label,
          }),
        );
        expect(resolveFinishedPickAuditStatus(toHistorialAuditMatchPick(dec, dp, pi), dec.score)).toBe(
          resolveFinishedPickAuditStatus(op, orig.score),
        );
      }
    }

    expect(decoded[0]!.picks[0]!.marketBookLabel).toBe("Pinnacle");
    expect(decoded[0]!.picks[1]!.marketBookLabel).toBe("Codere");
    expect(decoded[1]!.picks[1]!.line).toBe(0);
    expect(
      resolveFinishedPickAuditStatus(
        toHistorialAuditMatchPick(decoded[0]!, decoded[0]!.picks[0]!, 0),
        decoded[0]!.score,
      ),
    ).toBe("push");
    expect(
      resolveFinishedPickAuditStatus(
        toHistorialAuditMatchPick(decoded[1]!, decoded[1]!.picks[0]!, 0),
        decoded[1]!.score,
      ),
    ).toBe("push");

    const invalidLeaguePayload: HistorialWirePayload = {
      ...wire,
      d: ["not-a-real-league"],
      v: HISTORIAL_WIRE_VERSION,
      g: [
        [
          "g-bad-league-idx",
          999,
          -5,
          1700000000,
          1,
          0,
          "h",
          "",
          "Home",
          "a",
          "",
          "Away",
          [],
        ],
        [
          "g-unknown-league",
          0,
          0,
          1700000000,
          1,
          0,
          "h",
          "",
          "Home",
          "a",
          "",
          "Away",
          [],
        ],
      ],
    };
    expect(decodeHistorialWire(invalidLeaguePayload)).toEqual([]);

    const outOfRangePickPayload: HistorialWirePayload = {
      v: HISTORIAL_WIRE_VERSION,
      d: ["liga-mx", "Liga MX"],
      g: [
        [
          "g-bad-pick-idx",
          0,
          1,
          1700000000,
          1,
          0,
          "h",
          "",
          "Home",
          "a",
          "",
          "Away",
          [["Label", 999, -1, 999, null, 0, 0.5, 2, null, 999, 99]],
        ],
      ],
      p: [],
    };
    const safeDecoded = decodeHistorialWire(outOfRangePickPayload);
    expect(safeDecoded).toHaveLength(1);
    expect(safeDecoded[0]!.league).toBe(asLeagueId("liga-mx"));
    expect(safeDecoded[0]!.picks[0]!.conflictGroup).toBe("independent");
    expect(safeDecoded[0]!.picks[0]!.market).toBeUndefined();
    expect(safeDecoded[0]!.picks[0]!.marketBookLabel).toBeUndefined();
  });

  it("keeps full floating-point precision for p, fairDecimal, and marketDecimal without EV boundary flips", () => {
    const edgeCases: readonly { readonly p: number; readonly marketDecimal: number }[] = [
      { p: 0.5002499999999, marketDecimal: 2.0 },
      { p: 0.5004500001, marketDecimal: 2.0 },
      { p: 0.5263157894736842, marketDecimal: 1.9 },
      { p: 0.33334999, marketDecimal: 3.0 },
      { p: 0.61494999, marketDecimal: 1.63 },
    ];
    const game = makeGame("g-prec", "liga-mx", "Liga MX", {
      picks: edgeCases.map((tc, idx) =>
        makePick("g-prec", "liga-mx", "Liga MX", {
          id: `g-prec:p${idx}`,
          slotIndex: idx,
          p: tc.p,
          fairDecimal: 1 / tc.p,
          marketDecimal: tc.marketDecimal,
        }),
      ),
    });
    const decoded = decodeHistorialWire(JSON.parse(JSON.stringify(encodeHistorialWire([game]))))[0]!;
    for (let i = 0; i < edgeCases.length; i += 1) {
      const tc = edgeCases[i]!;
      const dp = decoded.picks[i]!;
      expect(dp.p).toBe(tc.p);
      expect(dp.fairDecimal).toBe(1 / tc.p);
      expect(dp.marketDecimal).toBe(tc.marketDecimal);
      expect(computePickEvPct(dp.p, dp.marketDecimal)).toBe(
        computePickEvPct(tc.p, tc.marketDecimal),
      );
      expect((dp.p * 100).toFixed(1)).toBe((tc.p * 100).toFixed(1));
    }
  });

  it("pre-grades 7-day official parlays with spacetime: null parity and renders identically in DailyParlaysResultsSection and HistorialClubView", () => {
    const gamesWithSignal: PlatformGame[] = [0, 1, 2, 3, 4].map((idx) =>
      makeGame(`g-day-${idx}`, idx % 2 === 0 ? "liga-mx" : "premier-league", idx % 2 === 0 ? "Liga MX" : "Premier League", {
        dayId: "2026-12-14",
        kickoffUtc: `2026-12-15T0${idx}:00:00.000Z`,
        spacetime: OUTLOOK_DRIVEN_SIGNAL,
        picks: [
          makePick(`g-day-${idx}`, idx % 2 === 0 ? "liga-mx" : "premier-league", idx % 2 === 0 ? "Liga MX" : "Premier League", {
            id: `g-day-${idx}:p0`,
            p: 0.72 - idx * 0.05,
            fairDecimal: 1.45 + idx * 0.15,
            marketDecimal: 1.55 + idx * 0.15,
            result: idx % 2 === 0 ? "hit" : "miss",
          }),
        ],
      }),
    );
    const gamesWithoutSignal = gamesWithSignal.map((g) => ({ ...g, spacetime: null }));
    const wire = encodeHistorialWire(gamesWithSignal);
    const expectedGraded = gradeOfficialDailyParlays(gamesWithoutSignal, 7);

    expect(wire.p).toHaveLength(expectedGraded.length);
    expect(wire.p[0]!.entries.map((e) => e.parlay.legs.map((l) => l.pick.id))).toEqual(
      expectedGraded[0]!.entries.map((e) => e.parlay.legs.map((l) => l.pick.id)),
    );

    const htmlFromGames = renderToStaticMarkup(
      React.createElement(DailyParlaysResultsSection, {
        games: gamesWithoutSignal,
        oddsFormat: "decimal",
        compact: true,
      }),
    );
    const htmlFromInitial = renderToStaticMarkup(
      React.createElement(DailyParlaysResultsSection, {
        games: [],
        initialGradedDays: wire.p,
        oddsFormat: "decimal",
        compact: true,
      }),
    );
    expect(htmlFromInitial).toBe(htmlFromGames);

    const viewFromDataset = renderToStaticMarkup(
      React.createElement(PlatformProvider, {
        dataset: makeDataset(gamesWithoutSignal),
        initialRole: "member",
        children: React.createElement(HistorialClubView),
      }),
    );
    const viewFromWire = renderToStaticMarkup(
      React.createElement(PlatformProvider, {
        dataset: makeDataset([]),
        initialRole: "member",
        children: React.createElement<HistorialClubViewProps>(HistorialClubView, {
          initialWire: wire,
        }),
      }),
    );
    expect(viewFromWire).toBe(viewFromDataset);
    expect(typeof groupRates).toBe("function");
  });

  it("keeps a scaled 892-game / 3,388-pick payload strictly under 600 KB raw with zero dropped picks", () => {
    const leagues = [
      ["liga-mx", "Liga MX"],
      ["premier-league", "Premier League"],
      ["laliga", "LaLiga"],
      ["serie-a", "Serie A"],
      ["bundesliga", "Bundesliga"],
      ["nba", "NBA"],
      ["nhl", "NHL"],
      ["nfl", "NFL"],
    ] as const;
    const markets = [
      ["1x2", "Resultado", "home", "Gana Local", "home_side"],
      ["totals", "Goles", "over", "Más de 2.5 goles", "over_total"],
      ["btts", "Ambos anotan", "yes", "Ambos anotan · Sí", "btts_yes"],
      ["double_chance", "Doble oportunidad", "1x", "Local o empate (1X)", "home_side"],
      ["corners", "Córners", "over", "Más de 8.5 córners", "independent"],
    ] as const;
    const books = ["Bet365", "Pinnacle", "Caliente", "Codere", "Betsson"] as const;

    const totalGames = 892;
    const targetPicks = 3388;
    const basePerGame = Math.floor(targetPicks / totalGames);
    const extraGames = targetPicks - basePerGame * totalGames;
    const baseEpochMs = Date.parse("2026-12-01T18:00:00.000Z");

    const scaled: PlatformGame[] = [];
    for (let i = 0; i < totalGames; i += 1) {
      const [lg, lgLabel] = leagues[i % leagues.length]!;
      const pickCount = basePerGame + (i < extraGames ? 1 : 0);
      const id = `espn-${lg}-${401800000 + i}`;
      const dayOffset = i % 15;
      const dayStr = String(1 + dayOffset).padStart(2, "0");
      const picks: MatchPick[] = [];
      for (let j = 0; j < pickCount; j += 1) {
        const [mkt, grp, sel, lbl, cg] = markets[j % markets.length]!;
        const p = 0.52 + ((i * 7 + j * 13) % 30) * 0.01;
        picks.push(
          makePick(id, lg, lgLabel, {
            id: `${id}:p${j}`,
            slotIndex: j,
            market: mkt,
            marketGroup: grp,
            selectionKey: sel,
            label: lbl,
            conflictGroup: cg,
            line: j === 1 ? 2.5 : j === 4 ? 8.5 : undefined,
            p,
            fairDecimal: Math.round((1 / p) * 100) / 100,
            marketDecimal: j % 3 === 0 ? null : 1.91,
            marketBookLabel: j % 3 === 0 ? null : books[(i + j) % books.length]!,
            result: (i + j) % 2 === 0 ? "hit" : "miss",
          }),
        );
      }
      scaled.push(
        makeGame(id, lg, lgLabel, {
          dayId: `2026-12-${dayStr}`,
          kickoffUtc: new Date(baseEpochMs + i * 3_600_000).toISOString(),
          score: { home: i % 4, away: (i + 1) % 3 },
          picks,
        }),
      );
    }

    const wire = encodeHistorialWire(scaled);
    const json = JSON.stringify(wire);
    const rawBytes = Buffer.byteLength(json, "utf8");
    expect(rawBytes).toBeLessThan(600_000);

    const decoded = decodeHistorialWire(JSON.parse(json));
    expect(decoded).toHaveLength(totalGames);
    const decodedPickCount = decoded.reduce((acc, g) => acc + g.picks.length, 0);
    expect(decodedPickCount).toBe(targetPicks);
  });
});

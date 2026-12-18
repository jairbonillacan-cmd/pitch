import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  asLeagueId,
  isBlockedMarketQuoteBook,
  isPermittedMarketQuoteBook,
} from "@pitchlab/contracts";
import type { MatchPick, PlatformGame } from "@pitchlab/ui/types";
import {
  clearPlatformDataCachesForTests,
  loadFinishedGames,
  loadFinishedPlatformGames,
} from "../src/server/platform-data";
import { projectShellGame } from "../src/server/platform-shell-projection";
import {
  clearSnapshotCausalityCachesForTests,
  readShellCalendarIndexFast,
  readShellIndexEntryFast,
  setSnapshotsStampTtlMsForTests,
} from "../src/server/snapshots";

function makePick(index: number, overrides: Partial<MatchPick> = {}): MatchPick {
  const league = asLeagueId("liga-mx");
  return {
    id: `mx-ft-test__p${index}`,
    gameId: "mx-ft-test",
    league,
    leagueLabel: "Liga MX",
    matchLabel: "America vs Chivas",
    kickoffLocal: "20:00",
    gameStatus: "FT",
    slotIndex: index,
    category: index === 1 ? "principal" : "totales",
    categoryLabel: index === 1 ? "Pick principal" : "Totales",
    risk: "medio",
    engineKey: "tachyon",
    engineName: "Tachyon",
    marketGroup: index === 1 ? "Resultado" : "Goles",
    selectionKey: index === 1 ? "home" : `over_${index}.5`,
    market: index === 1 ? "h2h" : "totals",
    line: index === 1 ? null : index + 0.5,
    conflictGroup: "independent",
    label: `Pick ${index}`,
    rationale: "Razon de prueba",
    p: 0.58,
    fairDecimal: 1.72,
    fairAmerican: -139,
    marketDecimal: 1.95,
    marketAmerican: -105,
    marketBookLabel: "Bet365",
    marketCapturedAtUtc: "2026-09-01T12:00:00.000Z",
    edgePts: 6.72,
    confidenceScore: 72,
    suggestedUnits: 1.5,
    result: index % 2 === 1 ? "hit" : "miss",
    ...overrides,
  };
}

function makeFinishedGame(picks: MatchPick[]): PlatformGame {
  return {
    id: "mx-ft-test",
    league: asLeagueId("liga-mx"),
    leagueLabel: "Liga MX",
    sport: "football",
    round: "Jornada 8",
    dayId: "2026-09-01",
    dayLabel: "martes, 1 de septiembre",
    kickoffUtc: "2026-09-02T02:00:00.000Z",
    kickoffLocal: "20:00",
    venue: "Estadio Azteca",
    status: "FT",
    score: { home: 2, away: 1 },
    home: {
      slug: "america",
      name: "Club America",
      shortName: "America",
      code: "AME",
      record: "5-2-1",
    },
    away: {
      slug: "chivas",
      name: "Chivas Guadalajara",
      shortName: "Chivas",
      code: "GDL",
      record: "4-2-2",
    },
    hasForecast: true,
    x12: [0.52, 0.26, 0.22],
    projection: { home: 1.7, away: 1.0, total: 2.7 },
    confidenceScore: 74,
    confidenceLevel: "media",
    picks,
    preGame: {
      cortexSynthesis: "",
      tacticalKeys: [],
      lineupStatusLabel: "",
      lineupsConfirmed60m: false,
      absences: [],
      moneyFlow: null,
    },
    markets: [],
    factors: [],
    headToHead: [],
    updatedAtLabel: "01 sep",
    spacetime: null,
  };
}

describe("FT history preservation and compact shell calendar index (W1-3a)", () => {
  beforeEach(() => {
    clearPlatformDataCachesForTests();
    clearSnapshotCausalityCachesForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setSnapshotsStampTtlMsForTests(null);
  });

  it("caps FT picks at 2 and enforces isMarketFresh by default and when preserveAllFinishedPicks is false", () => {
    expect(isPermittedMarketQuoteBook("Bet365", "Bet365")).toBe(true);
    const nowMs = Date.parse("2026-12-15T18:00:00.000Z");
    const game = makeFinishedGame([makePick(1), makePick(2), makePick(3), makePick(4), makePick(5)]);

    const defaultProjected = projectShellGame(game, {
      keepParlayCandidates: false,
      isVisitorRedacted: true,
      nowMs,
    });
    const explicitFalseProjected = projectShellGame(game, {
      keepParlayCandidates: false,
      isVisitorRedacted: true,
      nowMs,
      preserveAllFinishedPicks: false,
    });

    for (const projected of [defaultProjected, explicitFalseProjected]) {
      expect(projected.picks).toHaveLength(2);
      expect(projected.picks.map((p) => p.id)).toEqual(["mx-ft-test__p1", "mx-ft-test__p2"]);
      expect(projected.picks[0]?.marketDecimal).toBeNull();
      expect(projected.picks[0]?.marketAmerican).toBeNull();
      expect(projected.picks[0]?.marketBookLabel).toBeUndefined();
      expect(projected.picks[0]?.edgePts).toBeNull();
    }
  });

  it("preserves all FT picks and historical closing odds when preserveAllFinishedPicks is true", () => {
    expect(isBlockedMarketQuoteBook("Betfair", "Betfair")).toBe(true);
    expect(isPermittedMarketQuoteBook("Betfair", "Betfair")).toBe(false);
    const nowMs = Date.parse("2026-12-15T18:00:00.000Z");
    const game = makeFinishedGame([
      makePick(1),
      makePick(2),
      makePick(3),
      makePick(4, { marketBookLabel: "Betfair" }),
      makePick(5, { isRedacted: true }),
    ]);

    const projected = projectShellGame(game, {
      keepParlayCandidates: false,
      isVisitorRedacted: true,
      nowMs,
      preserveAllFinishedPicks: true,
    });

    expect(projected.picks).toHaveLength(5);
    expect(projected.picks.map((p) => p.id)).toEqual([
      "mx-ft-test__p1",
      "mx-ft-test__p2",
      "mx-ft-test__p3",
      "mx-ft-test__p4",
      "mx-ft-test__p5",
    ]);
    expect(projected.picks[2]?.marketDecimal).toBe(1.95);
    expect(projected.picks[2]?.marketAmerican).toBe(-105);
    expect(projected.picks[2]?.marketBookLabel).toBe("Bet365");
    expect(projected.picks[2]?.marketCapturedAtUtc).toBe("2026-09-01T12:00:00.000Z");
    expect(projected.picks[2]?.edgePts).toBe(6.72);
    expect(projected.picks[3]?.marketDecimal).toBeNull();
    expect(projected.picks[4]?.marketDecimal).toBeNull();
  });

  it("loadFinishedGames preserves every FT pick and returns the memoized array on repeat call", async () => {
    setSnapshotsStampTtlMsForTests(60_000);
    const raw = loadFinishedPlatformGames();
    const first = await loadFinishedGames();
    const second = await loadFinishedGames();

    expect(second).toBe(first);
    expect(first).toHaveLength(raw.length);
    const rawTotalPicks = raw.reduce((acc, g) => acc + g.picks.length, 0);
    const projectedTotalPicks = first.reduce((acc, g) => acc + g.picks.length, 0);
    expect(projectedTotalPicks).toBe(rawTotalPicks);
    const hasMoreThanTwo = first.some((g) => g.picks.length > 2);
    expect(hasMoreThanTwo).toBe(raw.some((g) => g.picks.length > 2));
  });

  it("readShellCalendarIndexFast matches readShellIndexEntryFast metadata including on warm os.tmpdir cache hit", () => {
    const full = readShellIndexEntryFast();
    expect(full).not.toBeNull();
    if (!full) return;

    const built = readShellCalendarIndexFast();
    expect(built).not.toBeNull();
    if (!built) return;

    clearSnapshotCausalityCachesForTests();
    const readSpy = vi.spyOn(fs, "readFileSync");
    const fromDisk = readShellCalendarIndexFast();
    const readFullShellIndex = readSpy.mock.calls.some(
      (call) => typeof call[0] === "string" && call[0].replace(/\\/g, "/").endsWith("/shell-index.json"),
    );
    expect(readFullShellIndex).toBe(false);
    expect(fromDisk).not.toBeNull();
    if (!fromDisk) return;

    for (const cal of [built, fromDisk]) {
      expect(cal.root).toBe(full.root);
      expect(cal.mtime).toBe(full.mtime);
      for (const [leagueKey, env] of Object.entries(full.leagues)) {
        const calEnv = cal.leagues[leagueKey];
        expect(calEnv?.state).toBe(env.state);
        if (!env.data) {
          expect(calEnv?.data).toBeUndefined();
          continue;
        }
        const calData = calEnv?.data;
        expect(calData).toBeDefined();
        if (!calData) continue;
        expect(calData.league).toBe(env.data.league);
        expect(calData.leagueLabel).toBe(env.data.leagueLabel);
        expect(calData.sport).toBe(env.data.sport);
        expect(calData.season).toBe(env.data.season);
        expect(calData.roundLabel).toBe(env.data.roundLabel);
        expect(calData.generatedAt).toBe(env.data.generatedAt);
        expect(calData.logoUrl).toBe(env.data.logoUrl || undefined);
        expect(calData.leaderName).toBe(env.data.standings?.[0]?.name || undefined);
        expect(calData.leaderPoints).toBe(env.data.standings?.[0]?.points);
        expect(calData.games).toHaveLength(env.data.games.length);
        for (let i = 0; i < env.data.games.length; i += 1) {
          const fg = env.data.games[i]!;
          const cg = calData.games[i]!;
          expect(cg.id).toBe(fg.id);
          expect(cg.league).toBe(fg.league);
          expect(cg.sport).toBe(fg.sport);
          expect(cg.status).toBe(fg.status);
          expect(cg.day).toBe(fg.day);
          expect(cg.kickoffUtc).toBe(fg.kickoffUtc);
          expect(cg.hasForecast).toBe(fg.hasForecast);
          expect(Boolean(cg.hasSignalOrPicks)).toBe(
            Boolean(fg.x12 || fg.projection || (fg.picks?.length ?? 0) > 0),
          );
          expect(cg.home).toEqual({
            slug: fg.home.slug,
            name: fg.home.name,
            shortName: fg.home.shortName,
          });
          expect(cg.away).toEqual({
            slug: fg.away.slug,
            name: fg.away.name,
            shortName: fg.away.shortName,
          });
        }
      }
    }
  });
});

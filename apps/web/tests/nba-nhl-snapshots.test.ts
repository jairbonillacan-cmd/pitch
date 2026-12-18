import { isOverdueEvent } from "@pitchlab/contracts";
import { afterEach, assert, describe, expect, it, vi } from "vitest";
import { buildServerRawPlatformDataset, clearPlatformDataCachesForTests, loadGameSummary } from "../src/server/platform-data";
import { loadLeagueSnapshotEnvelope } from "../src/server/snapshots";

describe("Snapshots reales de NBA y NHL en servidor Next.js", () => {
  afterEach(() => {
    vi.useRealTimers();
    clearPlatformDataCachesForTests();
  });

  it("carga sobres reales para nba y nhl conservando factores de prórroga y estados vacíos", () => {
    const nba = loadLeagueSnapshotEnvelope("nba");
    const nhl = loadLeagueSnapshotEnvelope("nhl");

    expect(nba.state).toBe("ready");
    expect(nhl.state).toBe("ready");
    expect(nba.data?.sport).toBe("basketball");
    expect(nhl.data?.sport).toBe("ice-hockey");

    const nbaScheduled = nba.data!.games.filter((g) => g.status !== "FT" && g.hasForecast !== false);
    const nhlScheduled = nhl.data!.games.filter((g) => g.status !== "FT" && g.hasForecast !== false);
    expect(nbaScheduled.length).toBeGreaterThan(0);
    expect(nhlScheduled.length).toBeGreaterThan(0);

    expect(
      nhlScheduled.some((g) =>
        g.factors.some(
          (f) => /tiempo extra/i.test(f.label) && /penales/i.test(f.sub ?? ""),
        ),
      ),
    ).toBe(true);

    for (const empty of [...nba.data!.games, ...nhl.data!.games].filter((g) => g.hasForecast === false)) {
      expect(empty.x12).toBeUndefined();
      expect(empty.projection).toBeUndefined();
      expect(empty.confidence).toBeUndefined();
      expect(empty.marketGroups).toEqual([]);
    }
  });

  it("expone NBA y NHL en buildServerRawPlatformDataset y carga resumen individual de partido finalizado", async () => {
    const nba = loadLeagueSnapshotEnvelope("nba").data!;
    const nhl = loadLeagueSnapshotEnvelope("nhl").data!;
    const now = Math.max(Date.parse(nba.generatedAt), Date.parse(nhl.generatedAt));
    vi.useFakeTimers({ toFake: ["Date"], now });
    const dataset = buildServerRawPlatformDataset();
    const ids = dataset.leagues.map((l) => l.league);
    expect(ids).toContain("nba");
    expect(ids).toContain("nhl");

    const nbaGames = dataset.games.filter((g) => g.league === "nba");
    const nhlGames = dataset.games.filter((g) => g.league === "nhl");
    expect(nbaGames.length).toBeGreaterThan(0);
    expect(nhlGames.length).toBeGreaterThan(0);
    expect(nbaGames.every((g) => g.sport === "basketball")).toBe(true);
    expect(nhlGames.every((g) => g.sport === "ice-hockey")).toBe(true);

    for (const snapshot of [nba, nhl]) {
      const forecasts = snapshot.games.filter((g) => g.status !== "FT" && g.hasForecast !== false &&
        !isOverdueEvent(snapshot.league, g.status, g.kickoffUtc, now));
      expect(forecasts.length, snapshot.league).toBeGreaterThan(0);
      for (const source of forecasts) {
        const game = dataset.games.find((g) => g.id === source.id);
        assert(game, source.id);
        expect(game.x12?.[1]).toBe(0);
        expect((game.x12?.[0] ?? 0) + (game.x12?.[2] ?? 0)).toBeCloseTo(1, 3);
        expect(game.projection?.home).toBeGreaterThan(0);
        expect(game.projection?.away).toBeGreaterThan(0);
        expect((game.projection?.home ?? 0) + (game.projection?.away ?? 0)).toBeCloseTo(
          game.projection?.total ?? 0,
          2,
        );
        const mlHomeRow = game.markets.find(
          (r) => r.market === "moneyline" && r.selection === "home",
        );
        if (mlHomeRow) {
          expect(mlHomeRow.p).toBeCloseTo(game.x12?.[0] ?? 0, 3);
        }
        expect(game.picks.every((p) => p.engineName === "Motor " + snapshot.league.toUpperCase())).toBe(true);
      }
    }

    for (const final of [...nba.games, ...nhl.games].filter((g) => g.status === "FT" && g.hasForecast === false)) {
      const summary = await loadGameSummary(final.id);
      expect(summary).not.toBeNull();
      expect(summary!.hasForecast).toBe(false);
      expect(summary!.x12).toBeNull();
      expect(summary!.projection).toBeNull();
      expect(summary!.confidenceScore).toBeNull();
      expect(summary!.picks).toEqual([]);
    }
  });

  it("retira encuentros vencidos sin borrar resultados al avanzar el reloj más de cuatro horas", () => {
    const leagues = ["nba", "nhl"] as const;
    const source = leagues.flatMap((league) => loadLeagueSnapshotEnvelope(league).data!.games);
    const last = Math.max(...source.map((g) => Date.parse(g.kickoffUtc)));
    vi.useFakeTimers({ toFake: ["Date"], now: last + 4 * 3_600_000 + 1 });
    const ids = new Set(buildServerRawPlatformDataset().games.map((g) => g.id));
    expect(source.some((g) => g.status === "NS" || g.status === "LIVE")).toBe(true);
    for (const game of source) {
      if (game.status === "NS" || game.status === "LIVE" || game.status === "FT") {
        expect(ids.has(game.id), game.id).toBe(game.status === "FT");
      }
    }
  });
});

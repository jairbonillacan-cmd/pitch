import { isLeagueActiveInWindow } from "@pitchlab/contracts";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveClubRoute } from "../src/server/club-route-guard";
import {
  buildCompareLeagueCatalog,
  listComparePlayersForLeague,
  loadPlayerComparison,
  loadTeamComparison,
} from "../src/server/compare";
import { searchPlayersDirectory } from "../src/server/player-search";
import { resolveSnapshotsRoot } from "../src/server/snapshots";

describe("Búsqueda de jugadores, comparador H2H y paridad US/MLB en disco", () => {
  it("searchPlayersDirectory encuentra jugadores reales de MLB, NBA y fútbol", () => {
    const ohtani = searchPlayersDirectory("Ohtani", { limit: 6 });
    expect(ohtani.length).toBeGreaterThan(0);
    expect(ohtani[0]!.league).toBe("mlb");
    expect(ohtani[0]!.href).toMatch(/^\/app\/mlb\/t\/[^/]+\/p\/.+$/);

    const henry = searchPlayersDirectory("Henry Martin", { limit: 6 });
    expect(henry.length).toBeGreaterThan(0);
  });

  it("conserva orden, unicidad y filtros al recortar resultados de búsquedas amplias", () => {
    for (const league of [null, "liga-mx", "nba"]) {
      const full = searchPlayersDirectory("an", { league, limit: 40 });
      expect(full.length).toBeLessThanOrEqual(24);
      expect(new Set(full.map((p) => p.id)).size).toBe(full.length);
      if (league) expect(full.every((p) => p.league === league)).toBe(true);
      for (const limit of [1, 6, 8]) {
        expect(searchPlayersDirectory(" ÁN ", { league, limit })).toEqual(full.slice(0, limit));
      }
    }
  });

  it("filtra finales y respeta la ventana de 30 días de Champions", () => {
    const league = "champions-league";
    const active = (status: string, kickoffUtc: string) =>
      isLeagueActiveInWindow([{ league, status, kickoffUtc }], league, "2026-12-11", 30);
    expect(active("final", "2026-12-09T20:00:00Z")).toBe(false);
    expect(active("FT", "2026-12-11T20:00:00Z")).toBe(false);
    expect(active("LIVE", "2026-12-10T23:59:00Z")).toBe(true);
    expect(active("scheduled", "2027-01-10T23:59:00Z")).toBe(true);
    expect(active("scheduled", "2027-01-11T00:00:00Z")).toBe(false);
  });

  it("selecciona las ligas según su propio calendario", () => {
    for (const league of ["liga-mx", "champions-league", "mls", "nba", "nhl"]) {
      const snap: { updatedAt: string; games: { status: string; startTime: string }[] } =
        JSON.parse(fs.readFileSync(path.join(resolveSnapshotsRoot(), league, "latest.json"), "utf8"));
      const next = snap.games.find((game) => game.status === "scheduled" || game.status === "in_progress");
      const todayIso = (next?.startTime ?? snap.updatedAt).slice(0, 10);
      const visible = buildCompareLeagueCatalog({ todayIso }).some((row) => row.league === league);
      expect(visible, league).toBe(Boolean(next));
    }
  });

  it("compara equipos H2H de Liga MX", () => {
    const cmp = loadTeamComparison("liga-mx", "america", "chivas", { fullAccess: true });
    expect(cmp).not.toBeNull();
    expect(cmp?.teamA.slug).toBe("america");
    expect(cmp?.teamB.slug).toBe("chivas");
    expect(cmp?.metrics.length).toBeGreaterThanOrEqual(4);
  });

  it("loadPlayerComparison compara jugadores MLB reales con métricas de temporada", async () => {
    const prevOffline = process.env.PITCHLAB_OFFLINE;
    process.env.PITCHLAB_OFFLINE = "1";
    try {
      const players = listComparePlayersForLeague("mlb");
      expect(players.length).toBeGreaterThan(20);
      const cmp = await loadPlayerComparison("mlb", players[0]!.ref, players[1]!.ref, {
        fullAccess: true,
      });
      expect(cmp).not.toBeNull();
      expect(cmp?.metrics.length).toBeGreaterThan(0);
    } finally {
      process.env.PITCHLAB_OFFLINE = prevOffline;
    }
  });

  it("verifica paridad de season-results.json, Últimas 5 y bajas en NBA, NHL y MLB + retratos entrenadores", () => {
    const root = resolveSnapshotsRoot();
    for (const lg of ["nba", "nhl", "mlb"] as const) {
      expect(fs.existsSync(path.join(root, lg, "season-results.json"))).toBe(true);
      expect(fs.existsSync(path.join(root, lg, "injuries.json"))).toBe(true);

      const latest = JSON.parse(fs.readFileSync(path.join(root, lg, "latest.json"), "utf8")) as {
        standings?: Array<{ form?: string[] }>;
      };
      expect(latest.standings?.length ?? 0).toBeGreaterThanOrEqual(30);
      const withForm = (latest.standings ?? []).filter((r) => (r.form?.length ?? 0) === 5);
      expect(withForm.length).toBe(latest.standings?.length);

      const injuries = JSON.parse(
        fs.readFileSync(path.join(root, lg, "injuries.json"), "utf8"),
      ) as { entries?: unknown[] };
      expect(injuries.entries?.length ?? 0).toBeGreaterThan(20);

      const squads = JSON.parse(fs.readFileSync(path.join(root, lg, "squads.json"), "utf8")) as {
        teams: Array<{ coach?: { photoKey?: string | null } | null }>;
      };
      const coachesWithPhoto = squads.teams.filter((t) => Boolean(t.coach?.photoKey)).length;
      expect(coachesWithPhoto).toBeGreaterThanOrEqual(25);
    }
  });

  it("club-route-guard autoriza /app/comparar y redirige /app/h2h", () => {
    const ok = resolveClubRoute("/app/comparar", {
      isLeague: () => false,
      gameExists: () => false,
    });
    expect(ok).toEqual({ kind: "ok", pathname: "/app/comparar" });

    const redir = resolveClubRoute("/app/h2h?liga=mlb", {
      isLeague: () => false,
      gameExists: () => false,
    });
    expect(redir).toEqual({ kind: "redirect", to: "/app/comparar?liga=mlb" });
  });
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadLeagueRefereeRanking, REFEREE_WINDOW_DIR, resetRefereesCacheForTests } from "../src/server/referees";

const cwd = process.cwd();

function game(id: string, day: string, referee: string) {
  return {
    id, status: "final", startTime: `${day}T02:00:00Z`, referee, round: "Jornada 10",
    home: { id: "liga-mx.america", shortName: "América" }, away: { id: "liga-mx.toluca", shortName: "Toluca" },
    result: { home: 2, away: 1 },
  };
}

describe("ventana de árbitros", () => {
  afterEach(() => {
    process.chdir(cwd);
    resetRefereesCacheForTests();
  });

  it("lee los snapshots reducidos de referee-window junto con los completos", () => {
    const root = mkdtempSync(path.join(tmpdir(), "pl-referee-window-"));
    try {
      const league = path.join(root, "data", "snapshots", "liga-mx");
      mkdirSync(path.join(league, REFEREE_WINDOW_DIR), { recursive: true });
      const snapshot = (games: unknown[]) => JSON.stringify({ seasonLabel: "Apertura 2026", updatedAt: "2026-11-02T00:00:00Z", games, analyses: {} });
      writeFileSync(path.join(league, REFEREE_WINDOW_DIR, "2026-10-01.json"), snapshot([game("lmx-1", "2026-10-01", "César Ramos")]));
      writeFileSync(path.join(league, "2026-11-01.json"), snapshot([game("lmx-2", "2026-11-01", "Fernando Guerrero")]));
      writeFileSync(path.join(league, "latest.json"), snapshot([]));
      process.chdir(root);
      resetRefereesCacheForTests();
      const slugs = (loadLeagueRefereeRanking("liga-mx")?.referees ?? []).map((item) => item.slug).sort();
      expect(slugs).toEqual(["cesar-ramos", "fernando-guerrero"]);
    } finally {
      process.chdir(cwd);
      rmSync(root, { recursive: true, force: true });
    }
  });
});

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FINALS_ARCHIVE_FILE, readFinalScores } from "../src/server/final-scores";

function row(id: string, home: number, away: number, observedAt: string) {
  return {
    id, league: "premier-league", season: "2026-27", homeId: "premier-league.arsenal", awayId: "premier-league.chelsea",
    startTime: "2026-10-04T14:00:00Z", snapshotLeague: "premier-league",
    result: { home, away, observedAt, source: "bzzoiro" },
  };
}

describe("finals-archive.json", () => {
  it("aporta los marcadores de snapshots archivados y cede ante los snapshots vigentes", () => {
    const root = mkdtempSync(path.join(tmpdir(), "pl-finals-archive-"));
    try {
      const league = path.join(root, "snapshots", "premier-league");
      mkdirSync(league, { recursive: true });
      mkdirSync(path.join(root, "history"));
      writeFileSync(path.join(league, FINALS_ARCHIVE_FILE), JSON.stringify({
        schemaVersion: 1,
        finals: [row("epl-ars-che", 2, 1, "2026-10-04T16:00:00Z"), row("epl-ars-che", 2, 1, "2026-10-04T15:55:00Z")],
      }));
      const { scores, conflicts, issues } = readFinalScores(path.join(root, "snapshots"), path.join(root, "history"));
      expect(scores.get("epl-ars-che")).toMatchObject({ home: 2, away: 1, observedAt: "2026-10-04T16:00:00Z" });
      expect(conflicts.size).toBe(0);
      expect(issues.files).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("marca conflicto si el archivo contradice un marcador ya visto", () => {
    const root = mkdtempSync(path.join(tmpdir(), "pl-finals-archive-"));
    try {
      const league = path.join(root, "snapshots", "premier-league");
      mkdirSync(league, { recursive: true });
      mkdirSync(path.join(root, "history"));
      writeFileSync(path.join(league, FINALS_ARCHIVE_FILE), JSON.stringify({
        schemaVersion: 1,
        finals: [row("epl-ars-che", 2, 1, "2026-10-04T16:00:00Z"), row("epl-ars-che", 1, 1, "2026-10-04T15:00:00Z")],
      }));
      const { scores, conflicts } = readFinalScores(path.join(root, "snapshots"), path.join(root, "history"));
      expect(scores.has("epl-ars-che")).toBe(false);
      expect(conflicts.has("epl-ars-che")).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

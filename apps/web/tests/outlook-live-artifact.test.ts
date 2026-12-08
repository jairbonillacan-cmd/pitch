import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { findOutlook, getLiveOutlookGeneratedAt } from "../src/server/outlook";
import { readLiveOutlooksJsonIfExists, resolveLiveOutlooksFilePath } from "../src/server/spacetime";

const ORIGINAL_ENV = process.env.PITCHLAB_LIVE_OUTLOOKS_PATH;
const tempDirs: string[] = [];

afterEach(() => {
  if (ORIGINAL_ENV === undefined) {
    delete process.env.PITCHLAB_LIVE_OUTLOOKS_PATH;
  } else {
    process.env.PITCHLAB_LIVE_OUTLOOKS_PATH = ORIGINAL_ENV;
  }
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("ADR-063 · lectura prioritaria con caché mtimeMs de data/snapshots/live-outlooks.json", () => {
  it("prioriza live-outlooks.json sobre el fixture congelado y recarga automáticamente al cambiar mtimeMs", () => {
    const baseFixtureOutlook = findOutlook({
      league: "bundesliga",
      home: { name: "1. FC Union Berlin" },
      away: { name: "RB Leipzig" },
    });
    expect(baseFixtureOutlook).not.toBeNull();

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pl-web-live-outlooks-"));
    tempDirs.push(dir);
    const liveFile = path.join(dir, "live-outlooks.json");

    const v1Iso = "2026-12-10T10:00:00Z";
    const v1Payload = {
      schema_version: "live_outlooks_v1.0.0",
      generated_at: v1Iso,
      outlooks_meta: {
        schema_version: "match_outlook_v3.2.0",
        generated_at_utc: v1Iso,
        max_quote_age_hours: 72,
        n_outlooks_total: 1,
        n_football: 1,
        n_nfl: 0,
        counts_by_league: { bundesliga: 1 },
        n_with_fresh_sharp_quotes_lt_72h: 1,
        n_with_any_fresh_quotes_lt_72h: 1,
        capture_status: "active_permitted_capture",
      },
      outlooks: [
        {
          ...baseFixtureOutlook!,
          matchId: "bundesliga_union_berlin_vs_rb_leipzig_20261212",
          homeTeam: "1. FC Union Berlin",
          awayTeam: "RB Leipzig",
          kickoffUtc: "2026-12-12T14:30:00Z",
          tsDecision: v1Iso,
        },
      ],
      edge_matrix_live: [],
    };
    fs.writeFileSync(liveFile, JSON.stringify(v1Payload), "utf8");
    const t1 = new Date("2026-12-10T10:00:00Z");
    fs.utimesSync(liveFile, t1, t1);

    process.env.PITCHLAB_LIVE_OUTLOOKS_PATH = liveFile;
    expect(resolveLiveOutlooksFilePath()).toBe(liveFile);
    expect(getLiveOutlookGeneratedAt()).toBe(v1Iso);

    const hitV1 = findOutlook({
      league: "bundesliga",
      home: { name: "1. FC Union Berlin" },
      away: { name: "RB Leipzig" },
    });
    expect(hitV1?.matchId).toBe("bundesliga_union_berlin_vs_rb_leipzig_20261212");
    expect(hitV1?.tsDecision).toBe(v1Iso);

    const v2Iso = "2026-12-10T14:00:00Z";
    const v2Payload = {
      ...v1Payload,
      generated_at: v2Iso,
      outlooks_meta: { ...v1Payload.outlooks_meta, generated_at_utc: v2Iso },
      outlooks: [{ ...v1Payload.outlooks[0]!, tsDecision: v2Iso }],
    };
    fs.writeFileSync(liveFile, JSON.stringify(v2Payload), "utf8");
    const t2 = new Date("2026-12-10T14:00:00Z");
    fs.utimesSync(liveFile, t2, t2);

    const hitV2 = findOutlook({
      league: "bundesliga",
      home: { name: "1. FC Union Berlin" },
      away: { name: "RB Leipzig" },
    });
    expect(hitV2?.tsDecision).toBe(v2Iso);
    expect(getLiveOutlookGeneratedAt()).toBe(v2Iso);

    fs.rmSync(liveFile);
    expect(readLiveOutlooksJsonIfExists(liveFile)).toBeNull();
    const fallbackHit = findOutlook({
      league: "bundesliga",
      home: { name: "1. FC Union Berlin" },
      away: { name: "RB Leipzig" },
    });
    expect(fallbackHit?.matchId).toBe(baseFixtureOutlook?.matchId);
  });
});

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type {
  ModelArtifact,
  NFLLiveArtifactConfig,
  NFLModelArtifact,
  TeamMasterFeatureRecord,
} from "@pitchlab/spacetime";
import {
  buildLiveOutlooksSnapshot,
  loadFreshMarketLineTicks,
  loadLiveOutlookFixtures,
} from "../src/odds/live-outlooks-builder.js";
import {
  extractRowMatchMeta,
  teamSimilarityScore,
} from "../src/odds/regenerate-live-snapshot.js";
import {
  LIVE_OUTLOOKS_SCHEMA_VERSION,
  validateLiveOutlooksCandidate,
  type LiveMatchdaySnapshotPayload,
  type LiveOutlooksSnapshotPayload,
} from "../src/validation/snapshot-validator.js";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");
const SPACETIME_DIR = resolve(REPO_ROOT, "packages/spacetime/data");

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function createMinimalFixtureWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), "pl-live-outlooks-"));
  tempDirs.push(dir);
  mkdirSync(join(dir, "premier-league"), { recursive: true });
  mkdirSync(join(dir, "bundesliga"), { recursive: true });

  const realPl = JSON.parse(
    readFileSync(resolve(REPO_ROOT, "data/snapshots/premier-league/latest.json"), "utf8"),
  ) as Record<string, unknown>;
  const realBl = JSON.parse(
    readFileSync(resolve(REPO_ROOT, "data/snapshots/bundesliga/latest.json"), "utf8"),
  ) as Record<string, unknown>;

  writeFileSync(
    join(dir, "premier-league", "latest.json"),
    JSON.stringify({
      ...realPl,
      updatedAt: "2026-12-10T12:00:00Z",
      games: [
        {
          id: "pl-2026-12-12-arsenal-chelsea",
          league: "premier-league",
          season: "premier-league-2026-27",
          week: 16,
          startTime: "2026-12-12T15:00:00Z",
          status: "scheduled",
          home: {
            id: "premier-league.arsenal",
            league: "premier-league",
            name: "Arsenal",
            shortName: "Arsenal",
            code: "ARS",
          },
          away: {
            id: "premier-league.chelsea",
            league: "premier-league",
            name: "Chelsea",
            shortName: "Chelsea",
            code: "CHE",
          },
          neutralSite: false,
        },
        {
          id: "pl-2026-11-20-old-game",
          league: "premier-league",
          season: "premier-league-2026-27",
          week: 12,
          startTime: "2026-11-20T15:00:00Z",
          status: "scheduled",
          home: {
            id: "premier-league.liverpool",
            league: "premier-league",
            name: "Liverpool",
            shortName: "Liverpool",
            code: "LIV",
          },
          away: {
            id: "premier-league.everton",
            league: "premier-league",
            name: "Everton",
            shortName: "Everton",
            code: "EVE",
          },
          neutralSite: false,
        },
      ],
    }),
    "utf8",
  );

  writeFileSync(
    join(dir, "premier-league", "market-lines.json"),
    JSON.stringify({
      schemaVersion: 1,
      league: "premier-league",
      updatedAt: "2026-12-10T11:30:00Z",
      lines: [
        {
          gameId: "pl-2026-12-12-arsenal-chelsea",
          homeName: "Arsenal",
          awayName: "Chelsea",
          market: "1x2",
          outcome: "home",
          line: null,
          book: "pinnacle",
          decimal: 1.95,
          capturedAtUtc: "2026-12-10T11:00:00Z",
        },
        {
          gameId: "pl-2026-12-12-arsenal-chelsea",
          homeName: "Arsenal",
          awayName: "Chelsea",
          market: "1x2",
          outcome: "draw",
          line: null,
          book: "pinnacle",
          decimal: 3.6,
          capturedAtUtc: "2026-12-10T11:00:00Z",
        },
        {
          gameId: "pl-2026-12-12-arsenal-chelsea",
          homeName: "Arsenal",
          awayName: "Chelsea",
          market: "1x2",
          outcome: "away",
          line: null,
          book: "pinnacle",
          decimal: 4.1,
          capturedAtUtc: "2026-12-10T11:00:00Z",
        },
        {
          gameId: "pl-2026-12-12-arsenal-chelsea",
          homeName: "Arsenal",
          awayName: "Chelsea",
          market: "1x2",
          outcome: "home",
          line: null,
          book: "caliente",
          decimal: 1.9,
          capturedAtUtc: "2026-12-10T11:00:00Z",
        },
      ],
    }),
    "utf8",
  );

  writeFileSync(
    join(dir, "bundesliga", "latest.json"),
    JSON.stringify({
      ...realBl,
      updatedAt: "2026-12-10T12:00:00Z",
      games: [
        {
          id: "bl-2026-12-12-gladbach-frankfurt",
          league: "bundesliga",
          season: "bundesliga-2026-27",
          week: 14,
          startTime: "2026-12-12T17:30:00Z",
          status: "scheduled",
          home: {
            id: "bundesliga.monchengladbach",
            league: "bundesliga",
            name: "Borussia Mönchengladbach",
            shortName: "Gladbach",
            code: "BMG",
          },
          away: {
            id: "bundesliga.eintracht-frankfurt",
            league: "bundesliga",
            name: "Eintracht Frankfurt",
            shortName: "Frankfurt",
            code: "SGE",
          },
          neutralSite: false,
        },
      ],
    }),
    "utf8",
  );

  return dir;
}

describe("ADR-063 · live-outlooks-builder y validación anti-obsolescencia", () => {
  const fixtureLive = JSON.parse(
    readFileSync(join(SPACETIME_DIR, "live_matchday_v3_snapshot.json"), "utf8"),
  ) as LiveMatchdaySnapshotPayload;
  const footballModel = JSON.parse(
    readFileSync(join(SPACETIME_DIR, "model_motor_a.json"), "utf8"),
  ) as ModelArtifact;
  const nflModel = JSON.parse(
    readFileSync(join(SPACETIME_DIR, "model_nfl.json"), "utf8"),
  ) as NFLModelArtifact & NFLLiveArtifactConfig;

  it("filtra partidos vencidos, normaliza market-lines permitidas y empareja alias Borussia M. Gladbach", () => {
    const snapsDir = createMinimalFixtureWorkspace();
    const nowIso = "2026-12-10T12:00:00Z";
    const nowMs = Date.parse(nowIso);

    const fixtures = loadLiveOutlookFixtures(snapsDir, nowMs, ["premier-league", "bundesliga"]);
    expect(fixtures.map((f) => f.gameId)).toEqual([
      "bl-2026-12-12-gladbach-frankfurt",
      "pl-2026-12-12-arsenal-chelsea",
    ]);

    const sidecarTicks = loadFreshMarketLineTicks({
      snapshotsRoot: snapsDir,
      fixtures,
      nowMs,
      maxQuoteAgeHours: 72,
    });
    expect(sidecarTicks).toHaveLength(3);
    expect(sidecarTicks.every((t) => t.book === "pinnacle")).toBe(true);

    const built = buildLiveOutlooksSnapshot({
      snapshotsRoot: snapsDir,
      teamMasterRecords: fixtureLive.team_master_records as TeamMasterFeatureRecord[],
      footballModel,
      nflModel,
      validTicks: [
        {
          event_id: "ws:football:D1:20261212:borussia_m_gladbach:eintracht_frankfurt",
          sport: "football",
          league: "D1",
          market: "1x2",
          line: null,
          selection: "home",
          book: "pinnacle",
          price_decimal: 2.6,
          ts_captured: "2026-12-10T11:30:00Z",
          ts_event_start: "2026-12-12T17:30:00Z",
          source: "scraped_ws",
        },
        {
          event_id: "ws:football:D1:20261212:borussia_m_gladbach:eintracht_frankfurt",
          sport: "football",
          league: "D1",
          market: "1x2",
          line: null,
          selection: "draw",
          book: "pinnacle",
          price_decimal: 3.55,
          ts_captured: "2026-12-10T11:30:00Z",
          ts_event_start: "2026-12-12T17:30:00Z",
          source: "scraped_ws",
        },
        {
          event_id: "ws:football:D1:20261212:borussia_m_gladbach:eintracht_frankfurt",
          sport: "football",
          league: "D1",
          market: "1x2",
          line: null,
          selection: "away",
          book: "pinnacle",
          price_decimal: 2.68,
          ts_captured: "2026-12-10T11:30:00Z",
          ts_event_start: "2026-12-12T17:30:00Z",
          source: "scraped_ws",
        },
      ],
      activeSources: ["bzzoiro_odds"],
      nowIso,
      nowMs,
      maxQuoteAgeHours: 72,
      timeseriesFilesScanned: 1,
      startedAtMs: performance.now(),
      extractRowMatchMeta,
      teamSimilarityScore,
      leagues: ["premier-league", "bundesliga"],
    });

    expect(built.payload.schema_version).toBe(LIVE_OUTLOOKS_SCHEMA_VERSION);
    expect(built.payload.outlooks).toHaveLength(2);
    expect(built.payload.edge_matrix_live).toHaveLength(2);
    expect(built.nWithAnyFresh).toBe(2);
    expect(built.nWithFreshSharp).toBe(2);
    expect(built.payload.outlooks_meta.capture_status).toBe("active_permitted_capture");
    expect(built.payload.outlooks_meta.kickoff_min_utc).toBe("2026-12-12T15:00:00Z");
    expect(built.payload.outlooks_meta.kickoff_max_utc).toBe("2026-12-12T17:30:00Z");

    const arsenalEdge = built.payload.edge_matrix_live.find((e) => e.home_team === "Arsenal");
    expect(arsenalEdge?.odds_book).toBe("pinnacle");
    expect(arsenalEdge?.p_home_novig).toBeGreaterThan(0.45);
    expect(arsenalEdge?.p_home_novig).toBeLessThan(0.55);

    const validation = validateLiveOutlooksCandidate(built.payload, null, {
      nowMs,
      upcomingCount: built.upcomingFixturesSeen,
    });
    expect(validation.ok).toBe(true);
  });

  it("rechaza con STALE_FIXTURE_WINDOW si hay partidos vigentes pero todos los outlooks están vencidos", () => {
    const nowIso = "2026-12-10T12:00:00Z";
    const nowMs = Date.parse(nowIso);
    const stalePayload: LiveOutlooksSnapshotPayload = {
      schema_version: LIVE_OUTLOOKS_SCHEMA_VERSION,
      generated_at: nowIso,
      outlooks_meta: {
        schema_version: "match_outlook_v3.2.0",
        generated_at_utc: nowIso,
        max_quote_age_hours: 72,
        n_outlooks_total: 1,
        n_football: 1,
        n_nfl: 0,
        counts_by_league: { epl: 1 },
        n_upcoming_fixtures_seen: 10,
        n_upcoming_fixtures_covered: 1,
        n_with_fresh_sharp_quotes_lt_72h: 0,
        n_with_any_fresh_quotes_lt_72h: 0,
        capture_status: "active_no_matching_events",
      },
      outlooks: [
        {
          ...fixtureLive.outlooks[0]!,
          kickoffUtc: "2026-11-21T14:30:00Z",
        },
      ],
      edge_matrix_live: [],
    };

    const res = validateLiveOutlooksCandidate(stalePayload, null, {
      nowMs,
      upcomingCount: 10,
    });
    expect(res.ok).toBe(false);
    expect(res.issues.some((i) => i.code === "STALE_FIXTURE_WINDOW")).toBe(true);
  });

  it("A-01 (v6.2): con v6Context, recalibra outlooks de fútbol con Spacetime v6.2 y pasa validación estricta", () => {
    const dir = createMinimalFixtureWorkspace();
    const nowIso = "2026-12-10T12:00:00Z";
    const nowMs = Date.parse(nowIso);
    const soccer57Artifact = JSON.parse(
      readFileSync(resolve(SPACETIME_DIR, "model_soccer_57_v6_0_candidate.json"), "utf8"),
    );
    const multisportArtifact = JSON.parse(
      readFileSync(resolve(SPACETIME_DIR, "model_multisport_v6_0_candidate.json"), "utf8"),
    );
    const liveState = JSON.parse(
      readFileSync(resolve(SPACETIME_DIR, "live_causal_state_v6_1.json"), "utf8"),
    );

    const builtV6 = buildLiveOutlooksSnapshot({
      snapshotsRoot: dir,
      teamMasterRecords: fixtureLive.team_master_records as TeamMasterFeatureRecord[],
      footballModel,
      nflModel,
      validTicks: [],
      activeSources: ["bzzoiro"],
      nowIso,
      nowMs,
      maxQuoteAgeHours: 72,
      timeseriesFilesScanned: 0,
      startedAtMs: performance.now(),
      extractRowMatchMeta,
      teamSimilarityScore,
      leagues: ["premier-league", "bundesliga"],
      v6Context: { soccer57Artifact, multisportArtifact, liveState },
    });

    expect(builtV6.payload.outlooks.length).toBe(2);
    const arsenalV6 = builtV6.payload.outlooks.find((o) => o.homeTeam === "Arsenal");
    expect(arsenalV6?.dixonColesParams).not.toBeNull();
    expect(arsenalV6?.dataQuality.coverageRatio).toBe(1);
    const validation = validateLiveOutlooksCandidate(builtV6.payload, null, {
      nowMs,
      upcomingCount: builtV6.upcomingFixturesSeen,
    });
    expect(validation.ok).toBe(true);
  });
});

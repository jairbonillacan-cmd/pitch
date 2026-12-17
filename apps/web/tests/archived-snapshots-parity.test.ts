import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  asGameId,
  asLeagueId,
  asMarketKey,
  asSeasonId,
  asTeamId,
  LeagueSnapshotSchema,
} from "@pitchlab/contracts";
import {
  loadLeagueRefereeRanking,
  REFEREE_WINDOW_DIR,
  REFEREE_WINDOW_FILE,
  resetRefereesCacheForTests,
} from "../src/server/referees";
import {
  CAUSALITY_RESCUE_FILE,
  clearSnapshotCausalityCachesForTests,
  loadLeagueSnapshotEnvelope,
  resolveSnapshotsRoot,
} from "../src/server/snapshots";
import {
  clearTeamProfileCachesForTests,
  HISTORY_TEAMS_FILE,
  loadLeagueStandingsMeta,
  loadTeamProfile,
} from "../src/server/team-profile";

const DATED_RE = /^\d{4}-\d{2}-\d{2}\.json$/;
const tempDirs: string[] = [];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function makeMinimalSnapshot(params: {
  readonly league: Parameters<typeof asLeagueId>[0];
  readonly gameId: string;
  readonly startTime: string;
  readonly inputsAsOf: string;
  readonly updatedAt: string;
  readonly x12: [number, number, number];
  readonly status?: "scheduled" | "final";
  readonly result?: { readonly home: number; readonly away: number; readonly observedAt: string; readonly source: string };
  readonly awaySlug?: string;
  readonly awayName?: string;
}) {
  const leagueId = asLeagueId(params.league);
  const seasonId = asSeasonId("2026-27");
  const awaySlug = params.awaySlug ?? "rival-fc";
  const awayName = params.awayName ?? "Rival FC";
  return LeagueSnapshotSchema.parse({
    schemaVersion: 1,
    provenance: "provider",
    source: "test-fixture",
    isDemo: false,
    league: leagueId,
    season: seasonId,
    seasonLabel: "2026-27",
    periodLabel: "Jornada 10",
    updatedAt: params.updatedAt,
    teamRates: {},
    games: [
      {
        id: asGameId(params.gameId),
        league: leagueId,
        season: seasonId,
        startTime: params.startTime,
        status: params.status ?? "scheduled",
        neutralSite: false,
        home: {
          id: asTeamId(`${params.league}.america`),
          league: leagueId,
          name: "América",
          shortName: "América",
          code: "AME",
        },
        away: {
          id: asTeamId(`${params.league}.${awaySlug}`),
          league: leagueId,
          name: awayName,
          shortName: awayName,
          code: "RIV",
        },
        ...(params.result ? { result: params.result } : {}),
      },
    ],
    analyses: {
      [params.gameId]: {
        game: asGameId(params.gameId),
        cortex: {
          headline: "Lectura de prueba",
          headlineOrigin: "plantilla",
          sections: [
            {
              key: "lectura",
              title: "Lectura",
              text: "Contenido neutral de prueba para snapshot.",
              origin: "plantilla",
            },
          ],
          fingerprint: "fp12345678",
          generatedAt: params.inputsAsOf,
          version: "1.0",
        },
        model: {
          id: "spacetime-v6",
          version: "6.0.0",
          status: "candidate",
          label: "Spacetime v6.0",
        },
        inputsAsOf: params.inputsAsOf,
        publishedAt: params.inputsAsOf,
        source: "test-fixture",
        x12: params.x12,
        projection: { home: 1.6, away: 1.0, total: 2.6, margin: 0.6 },
        probabilities: [
          { market: asMarketKey("1x2"), selection: "home", p: params.x12[0], fairOdds: 2.0 },
        ],
        marketGroups: [
          {
            group: "Resultado 1X2",
            rows: [
              {
                market: asMarketKey("1x2"),
                selection: "home",
                label: "Local",
                p: params.x12[0],
                fairOdds: 2.0,
              },
            ],
          },
        ],
        mostLikelyScore: { home: 1, away: 0, p: 0.14 },
        factors: [{ key: "form", label: "Forma", value: "3-1-1" }],
        steps: ["a", "b", "c", "d", "e", "f"],
      },
    },
    standings: [
      {
        teamId: `${params.league}.america`,
        name: "América",
        shortName: "América",
        code: "AME",
        played: 10,
        won: 6,
        drawn: 2,
        lost: 2,
        goalsFor: 18,
        goalsAgainst: 9,
        points: 20,
      },
    ],
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  clearSnapshotCausalityCachesForTests();
  resetRefereesCacheForTests();
  clearTeamProfileCachesForTests();
});

describe("archived-snapshots-parity · P2-1b", () => {
  it("valida ausencia de 20XX-XX-XX.json y esquema/conteos de los 3 sidecars compactos en data/snapshots", () => {
    const root = resolveSnapshotsRoot();
    let datedCount = 0;
    let refWindowDirCount = 0;
    let refWindowFiles = 0;
    let refWindowGames = 0;
    let historyFiles = 0;
    let historyGames = 0;
    let rescueFiles = 0;
    let rescueEntries = 0;

    for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
      if (!ent.isDirectory()) continue;
      const leagueDir = path.join(root, ent.name);
      for (const child of fs.readdirSync(leagueDir, { withFileTypes: true })) {
        if (child.isDirectory() && child.name === REFEREE_WINDOW_DIR) {
          refWindowDirCount += 1;
          for (const nested of fs.readdirSync(path.join(leagueDir, child.name))) {
            if (DATED_RE.test(nested)) datedCount += 1;
          }
          continue;
        }
        if (child.isFile() && DATED_RE.test(child.name)) {
          datedCount += 1;
        }
      }

      const refPath = path.join(leagueDir, REFEREE_WINDOW_FILE);
      if (fs.existsSync(refPath)) {
        const text = fs.readFileSync(refPath, "utf8");
        expect(text).not.toMatch(/sofascore/i);
        const parsed: unknown = JSON.parse(text);
        expect(isRecord(parsed)).toBe(true);
        if (isRecord(parsed)) {
          expect(parsed.schemaVersion).toBe(1);
          expect(Array.isArray(parsed.games)).toBe(true);
          if (Array.isArray(parsed.games)) {
            expect(parsed.games.length).toBeGreaterThan(0);
            refWindowGames += parsed.games.length;
          }
        }
        refWindowFiles += 1;
      }

      const histPath = path.join(leagueDir, HISTORY_TEAMS_FILE);
      if (fs.existsSync(histPath)) {
        const text = fs.readFileSync(histPath, "utf8");
        expect(text).not.toMatch(/sofascore/i);
        const parsed: unknown = JSON.parse(text);
        expect(isRecord(parsed)).toBe(true);
        if (isRecord(parsed)) {
          expect(parsed.schemaVersion).toBe(1);
          expect(Array.isArray(parsed.games)).toBe(true);
          if (Array.isArray(parsed.games)) {
            expect(parsed.games.length).toBeGreaterThan(0);
            historyGames += parsed.games.length;
          }
        }
        historyFiles += 1;
      }

      const rescuePath = path.join(leagueDir, CAUSALITY_RESCUE_FILE);
      if (fs.existsSync(rescuePath)) {
        const text = fs.readFileSync(rescuePath, "utf8");
        expect(text).not.toMatch(/sofascore/i);
        const parsed: unknown = JSON.parse(text);
        expect(isRecord(parsed)).toBe(true);
        if (isRecord(parsed)) {
          expect(parsed.schemaVersion).toBe(1);
          expect(isRecord(parsed.entries)).toBe(true);
          if (isRecord(parsed.entries)) {
            const count = Object.keys(parsed.entries).length;
            expect(count).toBeGreaterThan(0);
            rescueEntries += count;
          }
        }
        rescueFiles += 1;
      }
    }

    expect(datedCount).toBe(0);
    expect(refWindowDirCount).toBe(0);
    expect(refWindowFiles).toBe(42);
    expect(refWindowGames).toBe(1323);
    expect(historyFiles).toBe(35);
    expect(historyGames).toBe(635);
    expect(rescueFiles).toBe(41);
    expect(rescueEntries).toBe(1180);
  });

  it("lee referee-window.json fusionado con refereeStatsBySlug y mantiene fallback a archivos fechados", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pl-arch-ref-"));
    tempDirs.push(tmpRoot);
    const leagueDir = path.join(tmpRoot, "data", "snapshots", "liga-mx");
    fs.mkdirSync(leagueDir, { recursive: true });
    fs.writeFileSync(
      path.join(leagueDir, "latest.json"),
      JSON.stringify({ seasonLabel: "Apertura 2026", updatedAt: "2026-12-01T00:00:00Z", games: [], analyses: {} }),
    );
    fs.writeFileSync(
      path.join(leagueDir, REFEREE_WINDOW_FILE),
      JSON.stringify({
        schemaVersion: 1,
        seasonLabel: "Apertura 2026",
        updatedAt: "2026-11-20T00:00:00Z",
        dates: ["2026-11-01.json", "2026-11-20.json"],
        games: [
          {
            id: "lmx-1",
            status: "final",
            startTime: "2026-11-01T02:00:00Z",
            referee: "César Ramos",
            round: "Jornada 10",
            home: { id: "liga-mx.america", shortName: "América" },
            away: { id: "liga-mx.toluca", shortName: "Toluca" },
            result: { home: 2, away: 1 },
          },
        ],
        refereeStatsBySlug: {
          "cesar-ramos": { matches: 14, avgYellow: 4.5, avgFouls: 23.2, country: "México" },
        },
      }),
    );

    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
    clearSnapshotCausalityCachesForTests();
    resetRefereesCacheForTests();
    const merged = loadLeagueRefereeRanking("liga-mx");
    expect(merged?.referees.map((r) => r.slug)).toEqual(["cesar-ramos"]);
    expect(merged?.referees[0]?.avgYellow).toBe(4.5);

    fs.unlinkSync(path.join(leagueDir, REFEREE_WINDOW_FILE));
    fs.mkdirSync(path.join(leagueDir, REFEREE_WINDOW_DIR), { recursive: true });
    fs.writeFileSync(
      path.join(leagueDir, REFEREE_WINDOW_DIR, "2026-11-01.json"),
      JSON.stringify({
        seasonLabel: "Apertura 2026",
        updatedAt: "2026-11-02T00:00:00Z",
        games: [
          {
            id: "lmx-2",
            status: "final",
            startTime: "2026-11-01T02:00:00Z",
            referee: "Fernando Guerrero",
            home: { id: "liga-mx.america", shortName: "América" },
            away: { id: "liga-mx.toluca", shortName: "Toluca" },
            result: { home: 1, away: 0 },
          },
        ],
        analyses: {},
      }),
    );
    clearSnapshotCausalityCachesForTests();
    resetRefereesCacheForTests();
    const fallback = loadLeagueRefereeRanking("liga-mx");
    expect(fallback?.referees.map((r) => r.slug)).toEqual(["fernando-guerrero"]);
  });

  it("lee history-teams.json y causality-rescue.json primero y hace fallback a 20XX-XX-XX.json en os.tmpdir()", () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pl-arch-hist-"));
    tempDirs.push(tmpRoot);
    const leagueDir = path.join(tmpRoot, "data", "snapshots", "liga-mx");
    fs.mkdirSync(leagueDir, { recursive: true });

    const latestSnap = makeMinimalSnapshot({
      league: "liga-mx",
      gameId: "lmx-live-1",
      startTime: "2026-12-01T20:00:00Z",
      inputsAsOf: "2026-12-01T22:00:00Z",
      updatedAt: "2026-12-01T22:00:00Z",
      x12: [0.9, 0.05, 0.05],
      status: "final",
      result: { home: 3, away: 0, observedAt: "2026-12-01T22:00:00Z", source: "test" },
    });
    fs.writeFileSync(path.join(leagueDir, "latest.json"), JSON.stringify(latestSnap));
    fs.writeFileSync(
      path.join(leagueDir, HISTORY_TEAMS_FILE),
      JSON.stringify({
        schemaVersion: 1,
        games: [
          {
            id: "lmx-old-1",
            status: "final",
            startTime: "2026-11-15T20:00:00Z",
            round: "Jornada 8",
            neutralSite: false,
            home: { id: "liga-mx.america", name: "América", shortName: "América" },
            away: { id: "liga-mx.toluca", name: "Toluca", shortName: "Toluca" },
            result: { home: 2, away: 0 },
          },
        ],
      }),
    );
    fs.writeFileSync(
      path.join(leagueDir, CAUSALITY_RESCUE_FILE),
      JSON.stringify({
        schemaVersion: 1,
        entries: {
          "lmx-live-1": {
            fileDay: "2026-11-30",
            generatedAtMs: Date.parse("2026-11-30T18:00:00Z"),
            status: "scheduled",
            payload: {
              inputsAsOfUtc: "2026-11-30T17:00:00Z",
              probabilities: { pHome: 0.52, pDraw: 0.26, pAway: 0.22 },
              projection: { home: 1.5, away: 1.0, total: 2.5, margin: 0.5 },
            },
          },
        },
      }),
    );

    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
    clearSnapshotCausalityCachesForTests();
    clearTeamProfileCachesForTests();

    const prof = loadTeamProfile("liga-mx", "america", { fullAccess: true });
    expect(prof?.recentMatches.some((m) => m.id === "lmx-old-1" && m.teamScore === 2)).toBe(true);
    const meta = loadLeagueStandingsMeta("liga-mx");
    expect(meta?.homeBySlug.america?.won).toBe(2);

    const envRescued = loadLeagueSnapshotEnvelope("liga-mx");
    expect(envRescued.data?.games[0]?.x12?.[0]).toBeCloseTo(0.52, 2);

    fs.unlinkSync(path.join(leagueDir, HISTORY_TEAMS_FILE));
    fs.unlinkSync(path.join(leagueDir, CAUSALITY_RESCUE_FILE));
    const legacyDated = makeMinimalSnapshot({
      league: "liga-mx",
      gameId: "lmx-live-1",
      startTime: "2026-12-01T20:00:00Z",
      inputsAsOf: "2026-11-29T15:00:00Z",
      updatedAt: "2026-11-29T16:00:00Z",
      x12: [0.44, 0.3, 0.26],
      status: "scheduled",
    });
    fs.writeFileSync(path.join(leagueDir, "2026-11-29.json"), JSON.stringify(legacyDated));
    const legacyHist = makeMinimalSnapshot({
      league: "liga-mx",
      gameId: "lmx-legacy-final",
      startTime: "2026-11-10T20:00:00Z",
      inputsAsOf: "2026-11-10T22:00:00Z",
      updatedAt: "2026-11-10T22:00:00Z",
      x12: [0.5, 0.25, 0.25],
      status: "final",
      result: { home: 1, away: 1, observedAt: "2026-11-10T22:00:00Z", source: "test" },
      awaySlug: "atlas",
      awayName: "Atlas",
    });
    fs.writeFileSync(path.join(leagueDir, "2026-11-11.json"), JSON.stringify(legacyHist));

    clearSnapshotCausalityCachesForTests();
    clearTeamProfileCachesForTests();
    const profLegacy = loadTeamProfile("liga-mx", "america", { fullAccess: true });
    expect(profLegacy?.recentMatches.some((m) => m.id === "lmx-legacy-final")).toBe(true);
    const envLegacy = loadLeagueSnapshotEnvelope("liga-mx");
    expect(envLegacy.data?.games[0]?.x12?.[0]).toBeCloseTo(0.44, 2);
  });

  it("g/[gameSlug]/page.tsx no importa readShellIndexEntryFast y usa peekWarmShellIndexEntry", () => {
    const repoRoot = path.resolve(resolveSnapshotsRoot(), "..", "..");
    const pageSource = fs.readFileSync(
      path.join(repoRoot, "apps", "web", "app", "app", "[league]", "g", "[gameSlug]", "page.tsx"),
      "utf8",
    );
    expect(pageSource).not.toContain("readShellIndexEntryFast");
    expect(pageSource).toContain("peekWarmShellIndexEntry");
  });
});

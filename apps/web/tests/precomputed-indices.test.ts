import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asLeagueId } from "@pitchlab/contracts";
import type { PlatformMarketRow } from "@pitchlab/ui/types";
import {
  enrichMarketRowsWithBookQuotes,
  parseQuotesLedgerTicks,
  resetBookQuotesCachesForTests,
} from "../src/server/book-quotes";
import {
  listAvailableRefereeLeaguesCached,
  resetRefereesCacheForTests,
} from "../src/server/referees";
import {
  clearSnapshotCausalityCachesForTests,
  findLeagueForGameIdInSnapshots,
  PRODUCT_LEAGUES,
  readShellCalendarIndexFast,
  readShellIndexEntryFast,
  readShellLeagueIndexMetaFast,
  resolveSnapshotsRoot,
} from "../src/server/snapshots";

type LedgerTicksInput = Parameters<typeof parseQuotesLedgerTicks>[0];

interface RawQuotesManifestFile {
  readonly schemaVersion: number;
  readonly sourceSize: number;
  readonly sourceUpdatedAt: string;
  readonly totalTicks: number;
  readonly leagues: Readonly<
    Record<string, { readonly file: string; readonly ticks: number; readonly bytes: number }>
  >;
}

interface RawQuotesTicksFile {
  readonly ticks: LedgerTicksInput;
}

const EXPECTED_QUOTE_LEAGUES = [
  "bundesliga",
  "laliga",
  "liga-mx",
  "ligue-1",
  "premier-league",
  "serie-a",
] as const;

const SAMPLE_ROW: PlatformMarketRow = {
  group: "Resultado 1X2",
  market: "1x2",
  selection: "home",
  label: "Gana Local",
  p: 0.5,
  fairDecimal: 2,
  fairAmerican: 100,
  openDecimal: null,
  currentDecimal: null,
  edgePts: null,
};

const tempDirs: string[] = [];

function toNormalizedPath(target: fs.PathOrFileDescriptor): string {
  if (typeof target === "number") return "";
  if (Buffer.isBuffer(target)) return target.toString("utf8").replace(/\\/g, "/");
  if (typeof target === "string") return target.replace(/\\/g, "/");
  return target.toString().replace(/\\/g, "/");
}

function makeTeam(name: string) {
  return {
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    name,
    shortName: name,
    code: name.slice(0, 3).toUpperCase(),
    record: "0G",
  };
}

function unlinkIfExists(filePath: string): void {
  try {
    fs.unlinkSync(filePath);
  } catch (err) {
    void err;
  }
}

function clearTmpIndexCaches(root: string): void {
  const hash = crypto.createHash("sha256").update(root).digest("hex").slice(0, 16);
  unlinkIfExists(path.join(os.tmpdir(), `pitchlab-shell-calendar-index-v1-${hash}.json`));
  unlinkIfExists(path.join(os.tmpdir(), "pitchlab-shell-league-meta-v1.json"));
  unlinkIfExists(path.join(os.tmpdir(), `pitchlab-referee-leagues-v1-${hash}.json`));
}

function sumReadSyncBytes(
  results: ReadonlyArray<{ readonly type: string; readonly value: unknown }>,
): number {
  let total = 0;
  for (const res of results) {
    if (res.type === "return" && typeof res.value === "number" && res.value > 0) {
      total += res.value;
    }
  }
  return total;
}

afterEach(() => {
  vi.restoreAllMocks();
  const snapRoot = resolveSnapshotsRoot();
  clearTmpIndexCaches(snapRoot);
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (!dir) continue;
    clearTmpIndexCaches(path.join(dir, "data", "snapshots"));
    fs.rmSync(dir, { recursive: true, force: true });
  }
  clearSnapshotCausalityCachesForTests();
  resetRefereesCacheForTests();
  resetBookQuotesCachesForTests();
});

describe("precomputed-indices · P2-1a", () => {
  it("lee shell-calendar-index.json en frío sin leer shell-index.json y mantiene 0 diffs contra el índice completo", () => {
    const snapRoot = resolveSnapshotsRoot();
    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(snapRoot);

    const readFileSpy = vi.spyOn(fs, "readFileSync");
    const readSyncSpy = vi.spyOn(fs, "readSync");
    const coldCal = readShellCalendarIndexFast();
    const readPaths = readFileSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    const peekBytes = sumReadSyncBytes(readSyncSpy.mock.results);
    readFileSpy.mockRestore();
    readSyncSpy.mockRestore();

    expect(coldCal).not.toBeNull();
    expect(readPaths.some((p) => p.endsWith("/shell-calendar-index.json"))).toBe(true);
    expect(readPaths.some((p) => p.endsWith("/shell-index.json"))).toBe(false);
    expect(peekBytes).toBeLessThanOrEqual(256);

    clearSnapshotCausalityCachesForTests();
    expect(readShellIndexEntryFast()).not.toBeNull();
    const warmCal = readShellCalendarIndexFast();
    expect(warmCal).not.toBeNull();
    expect(Object.keys(coldCal!.leagues).length).toBe(PRODUCT_LEAGUES.length);
    expect(coldCal!.leagues).toEqual(warmCal!.leagues);
  });

  it("lee shell-league-meta.json en frío con paridad exacta en 57 ligas y hasReferee sin leer shell-index.json", () => {
    const snapRoot = resolveSnapshotsRoot();
    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(snapRoot);

    const readFileSpy = vi.spyOn(fs, "readFileSync");
    const readSyncSpy = vi.spyOn(fs, "readSync");
    const coldMeta = readShellLeagueIndexMetaFast();
    const readPaths = readFileSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    const peekBytes = sumReadSyncBytes(readSyncSpy.mock.results);
    readFileSpy.mockRestore();
    readSyncSpy.mockRestore();

    expect(coldMeta).not.toBeNull();
    expect(readPaths.some((p) => p.endsWith("/shell-league-meta.json"))).toBe(true);
    expect(readPaths.some((p) => p.endsWith("/shell-index.json"))).toBe(false);
    expect(peekBytes).toBeLessThanOrEqual(256);

    clearSnapshotCausalityCachesForTests();
    expect(readShellIndexEntryFast()).not.toBeNull();
    const warmMeta = readShellLeagueIndexMetaFast();
    expect(warmMeta).not.toBeNull();
    expect(Object.keys(coldMeta!.leagues).length).toBe(57);
    expect(coldMeta!.leagues).toEqual(warmMeta!.leagues);
    for (const league of Object.keys(coldMeta!.leagues)) {
      expect(typeof coldMeta!.leagues[league]?.hasReferee).toBe("boolean");
    }
  });

  it("tolera inversión de mtime (git clone / Docker COPY) e invalida al cambiar indexBuiltAt o indexSize", () => {
    const snapRoot = resolveSnapshotsRoot();
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pl-prebuilt-mtime-"));
    tempDirs.push(tmpRoot);
    const tmpSnap = path.join(tmpRoot, "data", "snapshots");
    fs.mkdirSync(tmpSnap, { recursive: true });
    fs.copyFileSync(path.join(snapRoot, "shell-index.json"), path.join(tmpSnap, "shell-index.json"));
    fs.copyFileSync(
      path.join(snapRoot, "shell-calendar-index.json"),
      path.join(tmpSnap, "shell-calendar-index.json"),
    );
    fs.copyFileSync(
      path.join(snapRoot, "shell-league-meta.json"),
      path.join(tmpSnap, "shell-league-meta.json"),
    );

    const older = new Date(Date.now() - 60_000);
    const newer = new Date(Date.now() - 1_000);
    fs.utimesSync(path.join(tmpSnap, "shell-calendar-index.json"), older, older);
    fs.utimesSync(path.join(tmpSnap, "shell-league-meta.json"), older, older);
    fs.utimesSync(path.join(tmpSnap, "shell-index.json"), newer, newer);

    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(tmpSnap);

    const readFileSpy = vi.spyOn(fs, "readFileSync");
    const invCal = readShellCalendarIndexFast();
    const invMeta = readShellLeagueIndexMetaFast();
    const invPaths = readFileSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    expect(invCal).not.toBeNull();
    expect(invMeta).not.toBeNull();
    expect(invPaths.some((p) => p.endsWith("/shell-index.json"))).toBe(false);

    const staleMeta = JSON.stringify({
      schemaVersion: 1,
      indexSize: fs.statSync(path.join(tmpSnap, "shell-index.json")).size,
      indexBuiltAt: "1999-01-01T00:00:00.000Z",
      leagues: {},
    });
    fs.writeFileSync(path.join(tmpSnap, "shell-league-meta.json"), staleMeta, "utf8");
    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(tmpSnap);
    readFileSpy.mockClear();

    const rebuiltMeta = readShellLeagueIndexMetaFast();
    const fallbackPaths = readFileSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    expect(rebuiltMeta).not.toBeNull();
    expect(Object.keys(rebuiltMeta!.leagues).length).toBe(57);
    expect(fallbackPaths.some((p) => p.endsWith("/shell-index.json"))).toBe(true);
  });

  it("valida manifest y shards de quotes by-league contra quotes_latest.json, omite ligas ausentes y hace fallback si está obsoleto", () => {
    const repoRoot = path.resolve(resolveSnapshotsRoot(), "..", "..");
    const quotesPath = path.join(repoRoot, "data", "odds_timeseries", "quotes_latest.json");
    const byLeagueDir = path.join(repoRoot, "data", "odds_timeseries", "by-league");
    const manifest = JSON.parse(
      fs.readFileSync(path.join(byLeagueDir, "manifest.json"), "utf8"),
    ) as RawQuotesManifestFile;

    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.sourceSize).toBe(fs.statSync(quotesPath).size);
    expect(Object.keys(manifest.leagues).sort()).toEqual([...EXPECTED_QUOTE_LEAGUES]);

    const nowMs = Date.parse(manifest.sourceUpdatedAt) + 3_600_000;
    const fullLedger = JSON.parse(fs.readFileSync(quotesPath, "utf8")) as RawQuotesTicksFile;
    const fullByLeague = parseQuotesLedgerTicks(fullLedger.ticks, nowMs);

    for (const league of EXPECTED_QUOTE_LEAGUES) {
      const entry = manifest.leagues[league];
      expect(entry).toBeDefined();
      const shardPath = path.join(byLeagueDir, entry!.file);
      const shardRaw = fs.readFileSync(shardPath, "utf8");
      expect(Buffer.byteLength(shardRaw, "utf8")).toBe(entry!.bytes);
      const shardParsed = JSON.parse(shardRaw) as RawQuotesTicksFile;
      expect(shardParsed.ticks.length).toBe(entry!.ticks);
      const shardByLeague = parseQuotesLedgerTicks(shardParsed.ticks, nowMs);
      expect(shardByLeague.get(league) ?? []).toEqual(fullByLeague.get(league) ?? []);
    }

    resetBookQuotesCachesForTests();
    clearSnapshotCausalityCachesForTests();
    const nbaSpy = vi.spyOn(fs, "readFileSync");
    const nbaRows = enrichMarketRowsWithBookQuotes(
      {
        league: asLeagueId("nba"),
        home: makeTeam("Fixture Alpha"),
        away: makeTeam("Fixture Beta"),
        status: "NS",
      },
      [SAMPLE_ROW],
      nowMs,
    );
    const nbaPaths = nbaSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    nbaSpy.mockRestore();
    expect(nbaRows).toEqual([SAMPLE_ROW]);
    expect(nbaRows[0]?.bookQuotes ?? []).toEqual([]);
    expect(nbaPaths.some((p) => p.endsWith("/by-league/manifest.json"))).toBe(true);
    expect(nbaPaths.some((p) => p.endsWith("/quotes_latest.json"))).toBe(false);

    const mxSample = (fullByLeague.get("liga-mx") ?? [])[0];
    expect(mxSample).toBeDefined();
    resetBookQuotesCachesForTests();
    clearSnapshotCausalityCachesForTests();
    const mxSpy = vi.spyOn(fs, "readFileSync");
    const mxRows = enrichMarketRowsWithBookQuotes(
      {
        league: asLeagueId("liga-mx"),
        home: makeTeam(mxSample!.homeHint),
        away: makeTeam(mxSample!.awayHint),
        status: "NS",
      },
      [SAMPLE_ROW],
      nowMs,
    );
    const mxPaths = mxSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    mxSpy.mockRestore();
    const mxExpected = enrichMarketRowsWithBookQuotes(
      {
        league: asLeagueId("liga-mx"),
        home: makeTeam(mxSample!.homeHint),
        away: makeTeam(mxSample!.awayHint),
        status: "NS",
      },
      [SAMPLE_ROW],
      nowMs,
      fullByLeague,
    );
    expect(mxRows[0]?.bookQuotes).toEqual(mxExpected[0]?.bookQuotes);
    expect(mxPaths.some((p) => p.endsWith("/by-league/liga-mx.json"))).toBe(true);
    expect(mxPaths.some((p) => p.endsWith("/quotes_latest.json"))).toBe(false);

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pl-quotes-stale-"));
    tempDirs.push(tmpRoot);
    const tmpOdds = path.join(tmpRoot, "data", "odds_timeseries");
    const tmpByLeague = path.join(tmpOdds, "by-league");
    fs.mkdirSync(tmpByLeague, { recursive: true });
    fs.writeFileSync(
      path.join(tmpOdds, "quotes_latest.json"),
      JSON.stringify({
        schema_version: "quotes_latest_v1.0.0",
        updated_at_utc: manifest.sourceUpdatedAt,
        ticks: fullLedger.ticks.slice(0, 5),
      }),
      "utf8",
    );
    fs.writeFileSync(
      path.join(tmpByLeague, "manifest.json"),
      JSON.stringify({
        schemaVersion: 1,
        sourceSize: 9_999_999,
        sourceUpdatedAt: manifest.sourceUpdatedAt,
        totalTicks: 5,
        leagues: {},
      }),
      "utf8",
    );

    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
    resetBookQuotesCachesForTests();
    clearSnapshotCausalityCachesForTests();
    const fallbackSpy = vi.spyOn(fs, "readFileSync");
    enrichMarketRowsWithBookQuotes(
      {
        league: asLeagueId("nba"),
        home: makeTeam("Fixture Alpha"),
        away: makeTeam("Fixture Beta"),
        status: "NS",
      },
      [SAMPLE_ROW],
      nowMs,
    );
    const fallbackPaths = fallbackSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    expect(fallbackPaths.some((p) => p.endsWith("/quotes_latest.json"))).toBe(true);
  });

  it("resuelve findLeagueForGameIdInSnapshots y hasRefereeDataForLeagueFast sin leer shell-index.json", () => {
    const snapRoot = resolveSnapshotsRoot();
    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(snapRoot);
    const cal = readShellCalendarIndexFast();
    expect(cal).not.toBeNull();

    let sampleGameId = "";
    let sampleLeague = "";
    for (const league of Object.keys(cal!.leagues)) {
      const game = cal!.leagues[league]?.data?.games[0];
      if (game) {
        sampleGameId = game.id;
        sampleLeague = league;
        break;
      }
    }
    expect(sampleGameId.length).toBeGreaterThan(0);

    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(snapRoot);
    const findSpy = vi.spyOn(fs, "readFileSync");
    expect(findLeagueForGameIdInSnapshots(sampleGameId)).toBe(sampleLeague);
    const findPaths = findSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    findSpy.mockRestore();
    expect(findPaths.some((p) => p.endsWith("/shell-index.json"))).toBe(false);

    clearSnapshotCausalityCachesForTests();
    clearTmpIndexCaches(snapRoot);
    resetRefereesCacheForTests();
    const refSpy = vi.spyOn(fs, "readFileSync");
    const coldRefereeLeagues = listAvailableRefereeLeaguesCached();
    const refPaths = refSpy.mock.calls.map((call) => toNormalizedPath(call[0]));
    refSpy.mockRestore();
    expect(refPaths.some((p) => p.endsWith("/shell-index.json"))).toBe(false);

    clearSnapshotCausalityCachesForTests();
    resetRefereesCacheForTests();
    expect(readShellIndexEntryFast()).not.toBeNull();
    const warmRefereeLeagues = listAvailableRefereeLeaguesCached();
    expect(coldRefereeLeagues).toEqual(warmRefereeLeagues);
  });
});

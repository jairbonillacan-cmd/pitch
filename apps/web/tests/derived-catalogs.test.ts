import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MatchPicksCatalog } from "@pitchlab/ui/picks-catalog";
import {
  clearPlatformDataCachesForTests,
  getCompactCatalogContentStampForTests,
  getCompactCatalogDiskPathForTests,
  getDerivedCompactCatalogPathForTests,
  loadServerPicksCatalogsForScreener,
} from "../src/server/platform-data";
import {
  clearSnapshotCausalityCachesForTests,
  resolveSnapshotsRoot,
} from "../src/server/snapshots";

interface DerivedShardFile {
  readonly schemaVersion: number;
  readonly accessMode: string;
  readonly generatedAtUtc: string;
  readonly entries: Record<string, { readonly stamp: string; readonly catalog: MatchPicksCatalog }>;
}

const SENTINEL_TS = "2020-01-01T00:00:00.000Z";
const tempDirs: string[] = [];
const tempLinks: string[] = [];

function toNormalizedPath(target: fs.PathOrFileDescriptor): string {
  if (typeof target === "number") return "";
  if (Buffer.isBuffer(target)) return target.toString("utf8").replace(/\\/g, "/");
  if (typeof target === "string") return target.replace(/\\/g, "/");
  return target.toString().replace(/\\/g, "/");
}

function linkDir(target: string, dest: string): void {
  fs.symlinkSync(target, dest, process.platform === "win32" ? "junction" : "dir");
  tempLinks.push(dest);
}

function makeLinkedWorkspace(prefix: string): {
  readonly tmpRoot: string;
  readonly derivedDir: string;
} {
  const realSnapshots = resolveSnapshotsRoot();
  const realData = path.resolve(realSnapshots, "..");
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(tmpRoot);
  const tmpData = path.join(tmpRoot, "data");
  const derivedDir = path.join(tmpData, "derived");
  fs.mkdirSync(derivedDir, { recursive: true });
  linkDir(realSnapshots, path.join(tmpData, "snapshots"));
  linkDir(path.join(realData, "odds_timeseries"), path.join(tmpData, "odds_timeseries"));
  linkDir(path.join(realData, "history"), path.join(tmpData, "history"));
  return { tmpRoot, derivedDir };
}

function withSentinelTs(shard: DerivedShardFile): DerivedShardFile {
  const entries: Record<string, { readonly stamp: string; readonly catalog: MatchPicksCatalog }> =
    Object.create(null);
  for (const [id, rec] of Object.entries(shard.entries)) {
    entries[id] = {
      stamp: rec.stamp,
      catalog: { ...rec.catalog, generatedAtUtc: SENTINEL_TS },
    };
  }
  return {
    schemaVersion: 1,
    accessMode: shard.accessMode,
    generatedAtUtc: SENTINEL_TS,
    entries,
  };
}

function assertAllNonFtRedacted(catalogs: Record<string, MatchPicksCatalog>): void {
  const nonFt = Object.values(catalogs).filter((c) => c.gameStatus !== "FT");
  expect(nonFt.length).toBeGreaterThan(0);
  for (const cat of nonFt) {
    expect(cat.isRedactedForVisitor).toBe(true);
    for (const pk of cat.picks) {
      if (!pk.isDailyOpenPromo && !pk.isTipsterWeeklyOpen) {
        expect(pk.isRedacted).toBe(true);
      }
    }
  }
}

function extractStampMxDay(shard: DerivedShardFile): string {
  const first = Object.values(shard.entries)[0];
  expect(first).toBeDefined();
  const parts = first!.stamp.split("|");
  const day = parts[parts.length - 1] ?? "";
  expect(day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  return day;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const dt = new Date(`${ymd}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  while (tempLinks.length > 0) {
    const link = tempLinks.pop();
    if (!link) continue;
    try {
      fs.unlinkSync(link);
    } catch (err) {
      void err;
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  clearSnapshotCausalityCachesForTests();
  clearPlatformDataCachesForTests();
});

describe("derived-catalogs · P2-1c", () => {
  it("mantiene data/derived/compact-cat-v1-{m,v}.json fuera de public/, válidos, separados y sin FD-16", () => {
    const memberPath = getDerivedCompactCatalogPathForTests(true);
    const visitorPath = getDerivedCompactCatalogPathForTests(false);
    expect(memberPath).not.toBe(visitorPath);
    expect(toNormalizedPath(memberPath)).not.toContain("/public/");
    expect(toNormalizedPath(visitorPath)).not.toContain("/public/");
    expect(fs.existsSync(memberPath)).toBe(true);
    expect(fs.existsSync(visitorPath)).toBe(true);

    const memberText = fs.readFileSync(memberPath, "utf8");
    const visitorText = fs.readFileSync(visitorPath, "utf8");
    expect(memberText).not.toMatch(/sofascore/i);
    expect(visitorText).not.toMatch(/sofascore/i);

    const member = JSON.parse(memberText) as DerivedShardFile;
    const visitor = JSON.parse(visitorText) as DerivedShardFile;
    expect(member.schemaVersion).toBe(1);
    expect(member.accessMode).toBe("member");
    expect(visitor.schemaVersion).toBe(1);
    expect(visitor.accessMode).toBe("visitor");
    expect(Object.keys(member.entries).length).toBeGreaterThan(0);
    expect(Object.keys(visitor.entries).length).toBe(Object.keys(member.entries).length);

    const visitorCatalogs: Record<string, MatchPicksCatalog> = Object.create(null);
    for (const [id, rec] of Object.entries(visitor.entries)) {
      visitorCatalogs[id] = rec.catalog;
    }
    assertAllNonFtRedacted(visitorCatalogs);
  });

  it("produce contentStamp determinista sin mtimeMs ni ruta absoluta root e invariante ante utimesSync", async () => {
    const memberShard = JSON.parse(
      fs.readFileSync(getDerivedCompactCatalogPathForTests(true), "utf8"),
    ) as DerivedShardFile;
    const mxDay = extractStampMxDay(memberShard);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${mxDay}T18:00:00Z`));
    vi.stubEnv("PITCHLAB_DISABLE_DISK_CACHE", "1");

    const realRoot = resolveSnapshotsRoot();
    clearSnapshotCausalityCachesForTests();
    clearPlatformDataCachesForTests();
    const sampleCatalogs = await loadServerPicksCatalogsForScreener({ fullAccess: true });
    const sampleId = Object.keys(sampleCatalogs)[0]!;
    const sampleLeague = sampleCatalogs[sampleId]!.league;
    const stampReal = getCompactCatalogContentStampForTests(sampleId);
    expect(stampReal).not.toBeNull();
    expect(stampReal!).not.toContain(realRoot);
    expect(stampReal!).not.toContain(toNormalizedPath(realRoot));
    expect(stampReal!).not.toMatch(/\b1[6-9]\d{11}\b/);

    const { tmpRoot } = makeLinkedWorkspace("pl-derived-root-");
    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
    clearSnapshotCausalityCachesForTests();
    clearPlatformDataCachesForTests();
    const stampLinked = getCompactCatalogContentStampForTests(sampleId);
    expect(stampLinked).toBe(stampReal);

    const tmpCopy = fs.mkdtempSync(path.join(os.tmpdir(), "pl-derived-mtime-"));
    tempDirs.push(tmpCopy);
    const copyData = path.join(tmpCopy, "data");
    const copySnap = path.join(copyData, "snapshots");
    const copyLeagueDir = path.join(copySnap, sampleLeague);
    fs.mkdirSync(copyLeagueDir, { recursive: true });
    const realData = path.resolve(realRoot, "..");
    linkDir(path.join(realData, "odds_timeseries"), path.join(copyData, "odds_timeseries"));
    linkDir(path.join(realData, "history"), path.join(copyData, "history"));
    for (const rootFile of [
      "shell-index.json",
      "shell-calendar-index.json",
      "shell-league-meta.json",
      "live-outlooks.json",
    ]) {
      const src = path.join(realRoot, rootFile);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(copySnap, rootFile));
    }
    const realLeagueDir = path.join(realRoot, sampleLeague);
    for (const file of fs.readdirSync(realLeagueDir)) {
      const src = path.join(realLeagueDir, file);
      if (fs.statSync(src).isFile()) fs.copyFileSync(src, path.join(copyLeagueDir, file));
    }

    vi.spyOn(process, "cwd").mockReturnValue(tmpCopy);
    clearSnapshotCausalityCachesForTests();
    clearPlatformDataCachesForTests();
    const stampBeforeTouch = getCompactCatalogContentStampForTests(sampleId);
    expect(stampBeforeTouch).toBe(stampReal);

    const shifted = new Date(Date.now() - 86_400_000 * 5);
    fs.utimesSync(path.join(copyLeagueDir, "latest.json"), shifted, shifted);
    fs.utimesSync(path.join(copySnap, "shell-index.json"), shifted, shifted);
    clearSnapshotCausalityCachesForTests();
    clearPlatformDataCachesForTests();
    const stampAfterTouch = getCompactCatalogContentStampForTests(sampleId);
    expect(stampAfterTouch).toBe(stampReal);
  });

  it("sirve L3 en frío con /tmp vacío, rechaza tampering Cero-Fuga, protege Object.create(null) y falla en rollover/gameStatus", async () => {
    const memberShard = withSentinelTs(
      JSON.parse(fs.readFileSync(getDerivedCompactCatalogPathForTests(true), "utf8")) as DerivedShardFile,
    );
    const visitorShard = withSentinelTs(
      JSON.parse(fs.readFileSync(getDerivedCompactCatalogPathForTests(false), "utf8")) as DerivedShardFile,
    );
    const mxDay = extractStampMxDay(memberShard);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${mxDay}T18:00:00Z`));
    vi.stubEnv("PITCHLAB_DISABLE_DISK_CACHE", "1");

    const { tmpRoot, derivedDir } = makeLinkedWorkspace("pl-derived-l3-");
    const tmpMember = path.join(derivedDir, "compact-cat-v1-m.json");
    const tmpVisitor = path.join(derivedDir, "compact-cat-v1-v.json");
    const pollutedMemberRaw = JSON.stringify(memberShard).replace(
      '"entries":{',
      '"entries":{"__proto__":{"stamp":"x","catalog":{"polluted":true}},"constructor":{"stamp":"x","catalog":{"polluted":true}},"prototype":{"stamp":"x","catalog":{"polluted":true}},',
    );
    fs.writeFileSync(tmpMember, pollutedMemberRaw, "utf8");
    fs.writeFileSync(tmpVisitor, JSON.stringify(visitorShard), "utf8");

    vi.spyOn(process, "cwd").mockReturnValue(tmpRoot);
    clearSnapshotCausalityCachesForTests();
    clearPlatformDataCachesForTests();
    expect(fs.existsSync(getCompactCatalogDiskPathForTests(true))).toBe(false);

    const readSpy = vi.spyOn(fs, "readFileSync");
    const memberCold = await loadServerPicksCatalogsForScreener({ fullAccess: true });
    const memberReadPaths = readSpy.mock.calls.map((c) => toNormalizedPath(c[0]));
    readSpy.mockRestore();

    const sampleNonFtId = Object.keys(memberCold).find((id) => memberCold[id]!.gameStatus !== "FT")!;
    expect(sampleNonFtId).toBeDefined();
    expect(memberCold[sampleNonFtId]!.generatedAtUtc).toBe(SENTINEL_TS);
    expect(memberReadPaths.some((p) => p.endsWith("/derived/compact-cat-v1-m.json"))).toBe(true);
    expect(memberReadPaths.some((p) => p.endsWith("/derived/compact-cat-v1-v.json"))).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    fs.copyFileSync(tmpMember, tmpVisitor);
    clearPlatformDataCachesForTests();
    const visitorAfterCopy = await loadServerPicksCatalogsForScreener({ fullAccess: false });
    assertAllNonFtRedacted(visitorAfterCopy);
    expect(visitorAfterCopy[sampleNonFtId]!.generatedAtUtc).not.toBe(SENTINEL_TS);

    fs.writeFileSync(
      tmpVisitor,
      JSON.stringify({ ...memberShard, accessMode: "visitor" }),
      "utf8",
    );
    clearPlatformDataCachesForTests();
    const visitorAfterSpoof = await loadServerPicksCatalogsForScreener({ fullAccess: false });
    assertAllNonFtRedacted(visitorAfterSpoof);
    expect(visitorAfterSpoof[sampleNonFtId]!.generatedAtUtc).not.toBe(SENTINEL_TS);

    const pickLeakShard: DerivedShardFile = JSON.parse(JSON.stringify(visitorShard)) as DerivedShardFile;
    const leakRec = pickLeakShard.entries[sampleNonFtId];
    if (leakRec) {
      const targetPick = leakRec.catalog.picks.find(
        (pk) => !pk.isDailyOpenPromo && !pk.isTipsterWeeklyOpen,
      );
      if (targetPick) {
        pickLeakShard.entries[sampleNonFtId] = {
          stamp: leakRec.stamp,
          catalog: {
            ...leakRec.catalog,
            picks: leakRec.catalog.picks.map((pk) =>
              pk === targetPick ? { ...pk, isRedacted: false } : pk,
            ),
          },
        };
      }
    }
    fs.writeFileSync(tmpVisitor, JSON.stringify(pickLeakShard), "utf8");
    clearPlatformDataCachesForTests();
    const visitorAfterPickLeak = await loadServerPicksCatalogsForScreener({ fullAccess: false });
    assertAllNonFtRedacted(visitorAfterPickLeak);
    expect(visitorAfterPickLeak[sampleNonFtId]!.generatedAtUtc).not.toBe(SENTINEL_TS);

    const statusTamperShard: DerivedShardFile = JSON.parse(
      JSON.stringify(visitorShard),
    ) as DerivedShardFile;
    const statusRec = statusTamperShard.entries[sampleNonFtId];
    if (statusRec) {
      statusTamperShard.entries[sampleNonFtId] = {
        stamp: statusRec.stamp,
        catalog: {
          ...statusRec.catalog,
          gameStatus: "FT",
          isRedactedForVisitor: false,
        },
      };
    }
    fs.writeFileSync(tmpVisitor, JSON.stringify(statusTamperShard), "utf8");
    clearPlatformDataCachesForTests();
    const visitorAfterStatusTamper = await loadServerPicksCatalogsForScreener({ fullAccess: false });
    assertAllNonFtRedacted(visitorAfterStatusTamper);
    expect(visitorAfterStatusTamper[sampleNonFtId]!.generatedAtUtc).not.toBe(SENTINEL_TS);

    fs.writeFileSync(tmpMember, JSON.stringify(memberShard), "utf8");
    vi.stubEnv("PITCHLAB_DISABLE_DERIVED_CATALOGS", "1");
    clearPlatformDataCachesForTests();
    const memberDisabled = await loadServerPicksCatalogsForScreener({ fullAccess: true });
    expect(memberDisabled[sampleNonFtId]!.generatedAtUtc).not.toBe(SENTINEL_TS);

    vi.stubEnv("PITCHLAB_DISABLE_DERIVED_CATALOGS", "");
    const nextDay = addDaysYmd(mxDay, 1);
    vi.setSystemTime(new Date(`${nextDay}T18:00:00Z`));
    clearPlatformDataCachesForTests();
    const memberNextDay = await loadServerPicksCatalogsForScreener({ fullAccess: true });
    const nextDaySample = memberNextDay[sampleNonFtId] ?? Object.values(memberNextDay)[0];
    expect(nextDaySample?.generatedAtUtc).not.toBe(SENTINEL_TS);
  });
});

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import fc from "fast-check";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearClientJsonCache } from "@pitchlab/ui/hooks";
import { clearClientSessionArtifacts } from "@pitchlab/ui/platform-provider";
import { BoundedStampCache } from "../src/server/perf-cache";
import {
  getPlatformDataFilesStamp,
  invalidatePlatformDataStampCache,
} from "../src/server/platform-data";
import { clearSnapshotsRootCacheForTests } from "../src/server/snapshots-config";

const NUM_RUNS = 150;

const PRIVATE_LOCAL_STORAGE_KEYS: readonly string[] = [
  "pl-journal-v1",
  "pl-watchlist-v1",
  "pl-follow-alerts-v1",
  "pl-own-posts-v1",
  "pl-prefs-v1",
  "pl-screener-views-v1",
  "pl-responsible-play-v1",
  "pitchlab.signup.details",
  "pl-fav-leagues",
  "pl-odds-fmt",
  "pl-risk-pref",
  "pl-sim-role",
  "pl-month1-nocard",
  "pl-cfdi-v1",
  "pl-notif-read-v1",
  "pitchlab.community.following",
  "pl-follow-topics-v1",
  "pl-frozen-picks-v1",
];

const ALLOWLISTED_LOCAL_STORAGE_KEYS: readonly string[] = [
  "pl-theme",
  "pl-theme-updated-at",
  "pl-style",
  "pitchlab.analytics.consent",
  "pitchlab.analytics.sid",
];

const SIDECAR_FILES: readonly string[] = [
  "live-outlooks.json",
  path.join("liga-mx", "market-lines.json"),
  path.join("liga-mx", "squads.json"),
  path.join("liga-mx", "season-results.json"),
  path.join("nba", "player-props.json"),
];

function createMemoryStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function expectedCapacity(rawMax: number): number {
  return Math.max(1, Number.isFinite(rawMax) ? Math.trunc(rawMax) : 64);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearClientJsonCache();
});

describe("@pitchlab/web · cache, session purge & stamp fast-check properties", () => {
  describe("BoundedStampCache", () => {
    it("enforces bounded capacity for edge maxEntries (0.5, 0, -1, NaN, Infinity), LRU eviction, and non-destructive stamp isolation on get()", () => {
      const arbMaxEntries = fc.oneof(
        fc.constantFrom(
          0.5,
          0.99,
          0,
          -0,
          -1,
          -10,
          1,
          2,
          3.7,
          8,
          Number.NaN,
          Number.POSITIVE_INFINITY,
          Number.NEGATIVE_INFINITY,
        ),
        fc.integer({ min: 1, max: 12 }),
      );
      const arbKey = fc.constantFrom("k0", "k1", "k2", "k3", "k4", "k5", "k6", "k7");
      const arbStamp = fc.constantFrom("s0", "s1", "s2");
      const arbOp = fc.oneof(
        fc.record({ kind: fc.constant("set" as const), key: arbKey, stamp: arbStamp, value: fc.integer() }),
        fc.record({ kind: fc.constant("get" as const), key: arbKey, stamp: arbStamp }),
        fc.record({ kind: fc.constant("delete" as const), key: arbKey }),
        fc.record({ kind: fc.constant("clear" as const) }),
      );

      fc.assert(
        fc.property(
          arbMaxEntries,
          fc.array(arbOp, { minLength: 1, maxLength: 60 }),
          (rawMax, ops) => {
            const cap = expectedCapacity(rawMax);
            const cache = new BoundedStampCache<number>(rawMax);
            const model = new Map<string, { stamp: string; value: number }>();

            for (const op of ops) {
              if (op.kind === "set") {
                const ret = cache.set(op.key, op.stamp, op.value);
                expect(ret).toBe(op.value);
                if (model.has(op.key)) {
                  model.delete(op.key);
                } else if (model.size >= cap) {
                  const oldest = model.keys().next().value;
                  if (oldest !== undefined) model.delete(oldest);
                }
                model.set(op.key, { stamp: op.stamp, value: op.value });
              } else if (op.kind === "get") {
                const actual = cache.get(op.key, op.stamp);
                const existing = model.get(op.key);
                if (!existing) {
                  expect(actual).toBeUndefined();
                } else if (existing.stamp !== op.stamp) {
                  expect(actual).toBeUndefined();
                  expect(cache.getAny(op.key)).toEqual(existing);
                } else {
                  model.delete(op.key);
                  model.set(op.key, existing);
                  expect(actual).toBe(existing.value);
                }
              } else if (op.kind === "delete") {
                expect(cache.delete(op.key)).toBe(model.delete(op.key));
              } else {
                cache.clear();
                model.clear();
              }

              expect(cache.size()).toBe(model.size);
              expect(cache.size()).toBeGreaterThanOrEqual(0);
              expect(cache.size()).toBeLessThanOrEqual(cap);
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );

      const fractional = new BoundedStampCache<string>(0.5);
      fractional.set("a", "s1", "va");
      expect(fractional.size()).toBe(1);
      fractional.set("b", "s1", "vb");
      expect(fractional.size()).toBe(1);
      expect(fractional.get("a", "s1")).toBeUndefined();
      expect(fractional.get("b", "s1")).toBe("vb");
      expect(fractional.get("b", "s2")).toBeUndefined();
      expect(fractional.size()).toBe(1);
      expect(fractional.get("b", "s1")).toBe("vb");
      fractional.set("b", "s2", "vb2");
      expect(fractional.size()).toBe(1);
      expect(fractional.get("b", "s1")).toBeUndefined();
      expect(fractional.get("b", "s2")).toBe("vb2");
      fractional.set("c", "s2", "vc");
      expect(fractional.size()).toBe(1);
      expect(fractional.get("b", "s2")).toBeUndefined();
      expect(fractional.get("c", "s2")).toBe("vc");
    });

    it("returns undefined on stamp mismatch without dropping or promoting the matching-stamp entry until overwritten or evicted", () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1, maxLength: 12 }),
          fc.string({ minLength: 1, maxLength: 12 }),
          fc.integer(),
          (rightStamp, wrongStamp, value) => {
            fc.pre(rightStamp !== wrongStamp);
            const cache = new BoundedStampCache<number>(2);
            cache.set("a", rightStamp, value);
            cache.set("b", rightStamp, value + 1);
            expect(cache.get("a", wrongStamp)).toBeUndefined();
            expect(cache.size()).toBe(2);
            cache.set("c", rightStamp, value + 2);
            expect(cache.get("a", rightStamp)).toBeUndefined();
            expect(cache.get("b", rightStamp)).toBe(value + 1);
            expect(cache.get("c", rightStamp)).toBe(value + 2);
          },
        ),
        { numRuns: NUM_RUNS },
      );

      const cache = new BoundedStampCache<number>(2);
      cache.set("a", "1", 10);
      cache.set("b", "1", 20);
      expect(cache.get("a", "1")).toBe(10);
      expect(cache.get("a", "2")).toBeUndefined();
      expect(cache.get("a", "1")).toBe(10);
      cache.set("c", "1", 30);
      expect(cache.get("b", "1")).toBeUndefined();
      expect(cache.get("a", "1")).toBe(10);
      expect(cache.get("c", "1")).toBe(30);
    });
  });

  describe("clearClientSessionArtifacts", () => {
    it("purges pl_preview_spei_v1, arbitrary pl-/pl_/pitchlab. sessionStorage keys, and private localStorage keys while preserving allowlisted keys", () => {
      const arbSuffix = fc.string({ unit: "binary-ascii", minLength: 0, maxLength: 16 });
      const arbPrivateSessionKey = fc
        .tuple(fc.constantFrom("pl-", "pl_", "pitchlab."), arbSuffix)
        .map(([prefix, suffix]) => `${prefix}${suffix}`);
      const arbExternalKey = arbSuffix.map((suffix) => `ext:${suffix}`);

      fc.assert(
        fc.property(
          fc.array(arbPrivateSessionKey, { minLength: 1, maxLength: 12 }),
          fc.array(arbExternalKey, { minLength: 0, maxLength: 6 }),
          fc.array(arbExternalKey, { minLength: 0, maxLength: 6 }),
          (privateSessionKeys, externalSessionKeys, externalLocalKeys) => {
            const ls = createMemoryStorage();
            const ss = createMemoryStorage();

            for (const key of PRIVATE_LOCAL_STORAGE_KEYS) {
              ls.setItem(key, "secret");
            }
            for (const key of ALLOWLISTED_LOCAL_STORAGE_KEYS) {
              ls.setItem(key, `keep:${key}`);
            }
            for (const key of externalLocalKeys) {
              ls.setItem(key, "keep-local");
            }

            ss.setItem("pl_preview_spei_v1", '{"activeUntilIso":"2027-01-01"}');
            ss.setItem("pl-spei-preview-v1", '{"sku":"mensual"}');
            ss.setItem("pl-route-scroll-v1", "{}");
            ss.setItem("pitchlab.signup.trial", "1");
            for (const key of privateSessionKeys) {
              ss.setItem(key, "ephemeral");
            }
            for (const key of externalSessionKeys) {
              ss.setItem(key, "keep-session");
            }

            const win = Object.assign(new EventTarget(), {
              localStorage: ls,
              sessionStorage: ss,
            });
            vi.stubGlobal("window", win);
            vi.stubGlobal("localStorage", ls);
            vi.stubGlobal("sessionStorage", ss);

            clearClientSessionArtifacts();

            expect(ss.getItem("pl_preview_spei_v1")).toBeNull();
            expect(ss.getItem("pl-spei-preview-v1")).toBeNull();
            expect(ss.getItem("pl-route-scroll-v1")).toBeNull();
            expect(ss.getItem("pitchlab.signup.trial")).toBeNull();
            for (const key of privateSessionKeys) {
              expect(ss.getItem(key)).toBeNull();
            }
            for (const key of externalSessionKeys) {
              expect(ss.getItem(key)).toBe("keep-session");
            }

            for (const key of PRIVATE_LOCAL_STORAGE_KEYS) {
              expect(ls.getItem(key)).toBeNull();
            }
            for (const key of ALLOWLISTED_LOCAL_STORAGE_KEYS) {
              expect(ls.getItem(key)).toBe(`keep:${key}`);
            }
            for (const key of externalLocalKeys) {
              expect(ls.getItem(key)).toBe("keep-local");
            }
          },
        ),
        { numRuns: NUM_RUNS },
      );
    });
  });

  describe("getPlatformDataFilesStamp", () => {
    it("changes whenever live-outlooks.json, market-lines.json, squads.json, season-results.json, or nba/player-props.json mtime changes", () => {
      const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pitchlab-stamp-prop-"));
      const snapshotsDir = path.join(tmpDir, "data", "snapshots");
      const prevCwd = process.cwd();
      const prevLiveOutlooksEnv = process.env.PITCHLAB_LIVE_OUTLOOKS_PATH;

      try {
        fs.mkdirSync(path.join(snapshotsDir, "liga-mx"), { recursive: true });
        fs.mkdirSync(path.join(snapshotsDir, "nba"), { recursive: true });
        for (const rel of SIDECAR_FILES) {
          const full = path.join(snapshotsDir, rel);
          fs.writeFileSync(full, "{}", "utf8");
          fs.utimesSync(full, 1_700_000_000, 1_700_000_000);
        }

        delete process.env.PITCHLAB_LIVE_OUTLOOKS_PATH;
        process.chdir(tmpDir);
        clearSnapshotsRootCacheForTests();
        invalidatePlatformDataStampCache();

        const stableA = getPlatformDataFilesStamp(["liga-mx", "nba"]);
        const stableB = getPlatformDataFilesStamp(["liga-mx", "nba"]);
        expect(stableB).toBe(stableA);

        fc.assert(
          fc.property(
            fc.constantFrom(...SIDECAR_FILES),
            fc.integer({ min: 1, max: 100_000 }),
            fc.integer({ min: 1, max: 100_000 }),
            (relFile, offsetA, offsetB) => {
              fc.pre(offsetA !== offsetB);
              const full = path.join(snapshotsDir, relFile);
              const tA = 1_700_000_000 + offsetA * 2;
              const tB = 1_700_000_000 + offsetB * 2;

              fs.utimesSync(full, tA, tA);
              invalidatePlatformDataStampCache();
              const stampA = getPlatformDataFilesStamp(["liga-mx", "nba"]);

              fs.utimesSync(full, tB, tB);
              invalidatePlatformDataStampCache();
              const stampB = getPlatformDataFilesStamp(["liga-mx", "nba"]);

              expect(stampB).not.toBe(stampA);
            },
          ),
          { numRuns: 25 },
        );

        let bump = 1_705_000_000;
        for (const rel of [
          "live-outlooks.json",
          path.join("liga-mx", "market-lines.json"),
          path.join("nba", "player-props.json"),
        ]) {
          invalidatePlatformDataStampCache();
          const before = getPlatformDataFilesStamp();
          bump += 10;
          fs.utimesSync(path.join(snapshotsDir, rel), bump, bump);
          invalidatePlatformDataStampCache();
          const after = getPlatformDataFilesStamp();
          expect(after).not.toBe(before);
        }
      } finally {
        process.chdir(prevCwd);
        if (prevLiveOutlooksEnv === undefined) {
          delete process.env.PITCHLAB_LIVE_OUTLOOKS_PATH;
        } else {
          process.env.PITCHLAB_LIVE_OUTLOOKS_PATH = prevLiveOutlooksEnv;
        }
        clearSnapshotsRootCacheForTests();
        invalidatePlatformDataStampCache();
        fs.rmSync(tmpDir, { recursive: true, force: true });
      }
    });
  });
});

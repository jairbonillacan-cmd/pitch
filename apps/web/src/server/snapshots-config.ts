import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  COMPETITION_BY_ID,
  LEAGUE_CAPABILITY_LIST,
  type ProductLeagueKey,
} from "@pitchlab/contracts";
import { logSecurityEvent } from "./safe-logger";

const SNAPSHOTS_ROOT_TTL_MS = 5_000;
let cachedSnapshotsRoot: {
  readonly cwd: string;
  readonly resolved: string;
  readonly atMs: number;
} | null = null;

export function clearSnapshotsRootCacheForTests(): void {
  cachedSnapshotsRoot = null;
}

export function resolveSnapshotsRoot(): string {
  const cwd = process.cwd();
  const useCache = process.env.VITEST !== "true" && process.env.NODE_ENV !== "test";
  const nowMs = useCache ? Date.now() : 0;
  if (
    useCache &&
    cachedSnapshotsRoot !== null &&
    cachedSnapshotsRoot.cwd === cwd &&
    nowMs - cachedSnapshotsRoot.atMs < SNAPSHOTS_ROOT_TTL_MS
  ) {
    return cachedSnapshotsRoot.resolved;
  }
  const primary = path.resolve(cwd, "data/snapshots");
  const fallback = path.resolve(cwd, "../../data/snapshots");
  const resolved = fs.existsSync(primary)
    ? primary
    : fs.existsSync(fallback)
      ? fallback
      : fallback;
  if (useCache) {
    cachedSnapshotsRoot = { cwd, resolved, atMs: nowMs };
  }
  return resolved;
}

export const PRODUCT_LEAGUES: readonly ProductLeagueKey[] = Object.freeze(
  LEAGUE_CAPABILITY_LIST.map((entry) => entry.id),
);

export type ProductLeague = (typeof PRODUCT_LEAGUES)[number];

export const LEAGUE_LABELS: Record<ProductLeague, string> = Object.fromEntries(
  PRODUCT_LEAGUES.map((id) => [id, COMPETITION_BY_ID[id]?.label ?? id]),
) as Record<ProductLeague, string>;

const SPACETIME_LIVE_SNAPSHOT_FILE = "live_matchday_v3_snapshot.json";
let cachedSpacetimeDataDir: string | null = null;
const spacetimeJsonMemo = new Map<string, unknown>();

function readConfigModuleDir(): string | null {
  try {
    return path.dirname(fileURLToPath(import.meta.url));
  } catch {
    return typeof __dirname === "string" ? __dirname : null;
  }
}

function probeSpacetimeDataDirFrom(startDir: string): string | null {
  let cursor = path.resolve(startDir);
  for (let depth = 0; depth < 8; depth += 1) {
    const pkgPath = path.join(cursor, "node_modules", "@pitchlab", "spacetime", "package.json");
    if (fs.existsSync(pkgPath)) {
      try {
        const realPkgDir = path.dirname(fs.realpathSync(pkgPath));
        const pkgDataDir = path.join(realPkgDir, "data");
        if (fs.existsSync(path.join(pkgDataDir, SPACETIME_LIVE_SNAPSHOT_FILE))) {
          return pkgDataDir;
        }
      } catch (err) {
        logSecurityEvent("warn", "spacetime_realpath_failed", {
          pkgPath,
          error: err,
        });
      }
    }
    const workspaceDataDir = path.join(cursor, "packages", "spacetime", "data");
    if (fs.existsSync(path.join(workspaceDataDir, SPACETIME_LIVE_SNAPSHOT_FILE))) {
      return workspaceDataDir;
    }
    const directDataDir = path.join(cursor, "data");
    if (fs.existsSync(path.join(directDataDir, SPACETIME_LIVE_SNAPSHOT_FILE))) {
      return directDataDir;
    }
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    cursor = parent;
  }
  return null;
}

export function resolveSpacetimeDataDir(): string {
  if (cachedSpacetimeDataDir) return cachedSpacetimeDataDir;
  const roots = [process.cwd(), path.join(process.cwd(), "apps", "web"), readConfigModuleDir()];
  for (const root of roots) {
    if (!root) continue;
    const found = probeSpacetimeDataDirFrom(root);
    if (found) {
      cachedSpacetimeDataDir = found;
      return found;
    }
  }
  throw new Error(`Unable to locate @pitchlab/spacetime/data (${SPACETIME_LIVE_SNAPSHOT_FILE})`);
}

export function readSpacetimeDataJson<T>(fileName: string): T {
  if (spacetimeJsonMemo.has(fileName)) {
    return spacetimeJsonMemo.get(fileName) as T;
  }
  const filePath = path.join(resolveSpacetimeDataDir(), fileName);
  const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  spacetimeJsonMemo.set(fileName, parsed);
  return parsed;
}

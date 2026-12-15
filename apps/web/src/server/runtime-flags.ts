import { FLAG_MONTH1_NO_CARD, getBoolFlag } from "@pitchlab/db";
import { logSecurityEvent } from "./safe-logger";
import { serverDb } from "./session-user";

const MONTH1_FLAG_TTL_MS = 60_000;

let cachedMonth1Flag: {
  readonly value: boolean;
  readonly expiresAtMs: number;
} | null = null;

let warmInitialShellProbe: ((nowMs?: number) => boolean) | null = null;
const propsExplorerCacheClearers = new Set<() => void>();

export function registerWarmInitialShellProbe(probe: (nowMs?: number) => boolean): void {
  warmInitialShellProbe = probe;
}

export function checkWarmInitialShellCache(nowMs?: number): boolean {
  return warmInitialShellProbe ? warmInitialShellProbe(nowMs) : false;
}

export function registerPropsExplorerCacheClearer(clearer: () => void): void {
  propsExplorerCacheClearers.add(clearer);
}

export function runRegisteredPropsExplorerCacheClearers(): void {
  for (const clearer of propsExplorerCacheClearers) {
    clearer();
  }
}

export function accountsEnabled(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.BETTER_AUTH_SECRET);
}

export function previewToolsEnabled(viewerIsAdmin: boolean = false): boolean {
  if (process.env.NODE_ENV !== "production") return true;
  return process.env.PITCHLAB_PREVIEW_TOOLS === "1" && viewerIsAdmin;
}

export function invalidateMonth1FlagCache(): void {
  cachedMonth1Flag = null;
}

export async function loadMonth1Flag(): Promise<boolean | undefined> {
  const url = process.env.DATABASE_URL;
  if (!accountsEnabled() || !url) return undefined;
  const nowMs = Date.now();
  if (cachedMonth1Flag && nowMs < cachedMonth1Flag.expiresAtMs) {
    return cachedMonth1Flag.value;
  }
  try {
    const db = serverDb(url);
    if (!db) return undefined;
    const value = await getBoolFlag(db, FLAG_MONTH1_NO_CARD, true);
    cachedMonth1Flag = { value, expiresAtMs: nowMs + MONTH1_FLAG_TTL_MS };
    return value;
  } catch (err) {
    logSecurityEvent("warn", "platform_preview_flag_read_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    return cachedMonth1Flag?.value;
  }
}

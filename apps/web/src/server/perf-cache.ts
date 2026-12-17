import fs from "node:fs";

export interface MtimeCacheEntry<T> {
  readonly stamp: string;
  readonly value: T;
}

export class BoundedStampCache<T> {
  private readonly entries = new Map<string, MtimeCacheEntry<T>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 256) {
    this.maxEntries = Math.max(1, Number.isFinite(maxEntries) ? Math.trunc(maxEntries) : 64);
  }

  get(key: string, stamp: string): T | undefined {
    const existing = this.entries.get(key);
    if (!existing) {
      return undefined;
    }
    if (existing.stamp !== stamp) {
      return undefined;
    }
    this.entries.delete(key);
    this.entries.set(key, existing);
    return existing.value;
  }

  getAny(key: string): MtimeCacheEntry<T> | undefined {
    return this.entries.get(key);
  }

  set(key: string, stamp: string, value: T): T {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    } else if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, { stamp, value });
    return value;
  }

  delete(key: string): boolean {
    return this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }

  size(): number {
    return this.entries.size;
  }
}

export function safeStatMtimeMs(filePath: string): number {
  if (!filePath) return 0;
  try {
    const stat = fs.statSync(filePath, { throwIfNoEntry: false });
    return stat && Number.isFinite(stat.mtimeMs) ? stat.mtimeMs : 0;
  } catch {
    return 0;
  }
}

const DEFAULT_RUNTIME_STAMP_TTL_MS = 5_000;
const MAX_MTIME_TTL_ENTRIES = 4096;
let stampTtlOverrideMs: number | null = null;
let mtimeCacheGeneration = 0;
const fileMtimeTtlCache = new Map<
  string,
  { readonly mtimeMs: number; readonly expiresAtMs: number }
>();

export function getEffectiveStampTtlMs(): number {
  if (stampTtlOverrideMs !== null) {
    return stampTtlOverrideMs > 0 ? stampTtlOverrideMs : 0;
  }
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") {
    return 0;
  }
  return DEFAULT_RUNTIME_STAMP_TTL_MS;
}

export function getCachedFileMtimeGeneration(): number {
  return mtimeCacheGeneration;
}

export function setStampTtlOverrideMs(ttlMs: number | null): void {
  stampTtlOverrideMs = ttlMs;
  mtimeCacheGeneration += 1;
  fileMtimeTtlCache.clear();
}

export function clearCachedFileMtimeCache(): void {
  mtimeCacheGeneration += 1;
  fileMtimeTtlCache.clear();
}

export function setCachedFileMtimeMs(filePath: string, mtimeMs: number, expiresAtMs: number): void {
  if (fileMtimeTtlCache.size >= MAX_MTIME_TTL_ENTRIES) {
    fileMtimeTtlCache.clear();
  }
  fileMtimeTtlCache.set(filePath, { mtimeMs, expiresAtMs });
}

export function getCachedFileMtimeMsWithTtl(
  filePath: string,
  nowMs: number,
  ttlMs: number,
): number {
  if (ttlMs > 0) {
    const cached = fileMtimeTtlCache.get(filePath);
    if (cached && nowMs < cached.expiresAtMs) {
      return cached.mtimeMs;
    }
  }
  const mtimeMs = safeStatMtimeMs(filePath);
  if (ttlMs > 0) {
    setCachedFileMtimeMs(filePath, mtimeMs, nowMs + ttlMs);
  }
  return mtimeMs;
}

export function getCachedFileMtimeMs(filePath: string, nowMs: number = Date.now()): number {
  return getCachedFileMtimeMsWithTtl(filePath, nowMs, getEffectiveStampTtlMs());
}

export interface EntityLookupIndex<T> {
  readonly byId: ReadonlyMap<string, T>;
  readonly byKey: ReadonlyMap<string, T>;
  getById(id: string): T | undefined;
  getByKey(key: string): T | undefined;
}

export function buildEntityLookupIndex<T extends { readonly id: string }>(
  items: readonly T[],
  extractExtraKeys?: (item: T) => readonly string[],
): EntityLookupIndex<T> {
  const byId = new Map<string, T>();
  const byKey = new Map<string, T>();
  for (const item of items) {
    if (item.id) {
      byId.set(item.id, item);
      byKey.set(item.id.toLowerCase(), item);
    }
    if (extractExtraKeys) {
      for (const extra of extractExtraKeys(item)) {
        const normalized = extra.trim().toLowerCase();
        if (normalized && !byKey.has(normalized)) {
          byKey.set(normalized, item);
        }
      }
    }
  }
  return {
    byId,
    byKey,
    getById(id: string) {
      return byId.get(id);
    },
    getByKey(key: string) {
      return byKey.get(key.trim().toLowerCase());
    },
  };
}

export interface ServerTimingEntry {
  readonly stage: string;
  readonly durationMs: number;
}

const SAFE_SERVER_TIMING_STAGE_RE = /^[a-z0-9_-]{1,32}$/;

export function sanitizeServerTimingStage(stage: string): string | null {
  const trimmed = stage.trim().toLowerCase();
  if (!SAFE_SERVER_TIMING_STAGE_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function nowPerfMs(): number {
  return performance.now();
}

export function buildServerTimingHeader(entries: readonly ServerTimingEntry[]): string {
  const parts: string[] = [];
  for (const entry of entries) {
    const safeStage = sanitizeServerTimingStage(entry.stage);
    if (!safeStage) continue;
    const duration =
      Number.isFinite(entry.durationMs) && entry.durationMs >= 0 ? entry.durationMs : 0;
    parts.push(`${safeStage};dur=${duration.toFixed(1)}`);
  }
  return parts.join(", ");
}

let cachedMxDayFormatter: Intl.DateTimeFormat | null | undefined;

function getMxDayFormatter(): Intl.DateTimeFormat | null {
  if (cachedMxDayFormatter !== undefined) return cachedMxDayFormatter;
  try {
    cachedMxDayFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch {
    cachedMxDayFormatter = null;
  }
  return cachedMxDayFormatter;
}

export function mxDayId(nowMs: number = Date.now()): string {
  const date = new Date(nowMs);
  const formatter = getMxDayFormatter();
  return formatter ? formatter.format(date) : date.toISOString().slice(0, 10);
}

const TAIL_LINE_SPLIT_RE = /\r?\n/;

export function readTailLines(
  filePath: string,
  maxLines: number,
  initialChunkBytes: number = 524_288,
): string[] {
  if (maxLines <= 0) return [];
  const fd = fs.openSync(filePath, "r");
  try {
    const fileSize = fs.fstatSync(fd).size;
    if (fileSize <= 0) return [];
    let chunkSize = Math.min(fileSize, Math.max(4_096, initialChunkBytes));
    while (true) {
      const start = fileSize - chunkSize;
      const buf = Buffer.allocUnsafe(chunkSize);
      let totalRead = 0;
      while (totalRead < chunkSize) {
        const n = fs.readSync(fd, buf, totalRead, chunkSize - totalRead, start + totalRead);
        if (n <= 0) break;
        totalRead += n;
      }
      const text = buf.toString("utf8", 0, totalRead);
      const rawLines = text.split(TAIL_LINE_SPLIT_RE);
      if (start === 0) {
        const nonEmpty = rawLines.filter((line) => line.length > 0);
        return nonEmpty.length > maxLines ? nonEmpty.slice(-maxLines) : nonEmpty;
      }
      const completeLines = rawLines.slice(1).filter((line) => line.length > 0);
      if (completeLines.length >= maxLines) {
        return completeLines.slice(-maxLines);
      }
      chunkSize = Math.min(fileSize, chunkSize * 2);
    }
  } finally {
    fs.closeSync(fd);
  }
}

import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export type ShellExtendDiskScope = "base" | "parlays";
export type ShellExtendDiskMode = "m" | "v";

export interface ShellExtendDiskReadParams {
  readonly root: string;
  readonly fullAccess: boolean;
  readonly scope: ShellExtendDiskScope;
  readonly stamp: string;
  readonly mxDay: string;
}

export interface ShellExtendDiskWriteParams extends ShellExtendDiskReadParams {
  readonly payloadBytes: Uint8Array<ArrayBuffer>;
}

const MAX_DISK_CACHE_BYTES = 4 * 1024 * 1024;
const MAX_META_LINE_BYTES = 65_536;
const TAIL_CHECK_BYTES = 48;
const NEWLINE_BYTE = 0x0a;
const OPEN_BRACE_BYTE = 0x7b;
const CLOSE_BRACE_BYTE = 0x7d;

const VISITOR_TRUE_MARKER = Buffer.from('"isRedactedForVisitor":true', "utf8");
const VISITOR_FALSE_MARKER = Buffer.from('"isRedactedForVisitor":false', "utf8");

const touchedRoots = new Set<string>();
let tmpWriteSeq = 0;

function isDiskCacheDisabled(): boolean {
  return process.env.PITCHLAB_DISABLE_DISK_CACHE === "1";
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function modeForAccess(fullAccess: boolean): ShellExtendDiskMode {
  return fullAccess ? "m" : "v";
}

function computePayloadSha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function matchesPayloadRedactionMarker(payload: Buffer, fullAccess: boolean): boolean {
  if (
    payload.byteLength < 2 ||
    payload[0] !== OPEN_BRACE_BYTE ||
    payload[payload.byteLength - 1] !== CLOSE_BRACE_BYTE
  ) {
    return false;
  }
  const expectedMarker = fullAccess ? VISITOR_FALSE_MARKER : VISITOR_TRUE_MARKER;
  const forbiddenMarker = fullAccess ? VISITOR_TRUE_MARKER : VISITOR_FALSE_MARKER;
  const tailStart = Math.max(0, payload.byteLength - TAIL_CHECK_BYTES);
  if (!payload.subarray(tailStart).includes(expectedMarker)) {
    return false;
  }
  return !payload.includes(forbiddenMarker);
}

export function getShellExtendDiskPath(
  root: string,
  fullAccess: boolean,
  scope: ShellExtendDiskScope,
): string {
  const mode = modeForAccess(fullAccess);
  const workerId =
    process.env.VITEST_WORKER_ID ?? (process.env.VITEST === "true" ? String(process.pid) : "");
  const seed = workerId ? `${root}\0w:${workerId}` : root;
  const hash = createHash("sha256").update(seed).digest("hex").slice(0, 16);
  return path.join(os.tmpdir(), `pitchlab-shell-extend-v1-${mode}-${scope}-${hash}.ndjson`);
}

export function readShellExtendDiskCache(
  params: ShellExtendDiskReadParams,
): Uint8Array<ArrayBuffer> | null {
  if (isDiskCacheDisabled()) {
    return null;
  }
  const target = getShellExtendDiskPath(params.root, params.fullAccess, params.scope);
  try {
    const raw = fs.readFileSync(target);
    if (raw.byteLength === 0 || raw.byteLength > MAX_DISK_CACHE_BYTES) {
      return null;
    }
    const nlIndex = raw.indexOf(NEWLINE_BYTE);
    if (nlIndex <= 0 || nlIndex > MAX_META_LINE_BYTES) {
      return null;
    }
    const metaText = raw.toString("utf8", 0, nlIndex);
    const parsedMeta: unknown = JSON.parse(metaText);
    if (!isPlainRecord(parsedMeta)) {
      return null;
    }
    const expectedAccessMode = params.fullAccess ? "member" : "visitor";
    const expectedRedacted = !params.fullAccess;
    const payloadSlice = raw.subarray(nlIndex + 1);
    if (
      parsedMeta.schemaVersion !== 1 ||
      parsedMeta.accessMode !== expectedAccessMode ||
      parsedMeta.scope !== params.scope ||
      parsedMeta.root !== params.root ||
      parsedMeta.stamp !== params.stamp ||
      parsedMeta.mxDay !== params.mxDay ||
      parsedMeta.isRedactedForVisitor !== expectedRedacted ||
      parsedMeta.byteLength !== payloadSlice.byteLength ||
      typeof parsedMeta.sha256 !== "string"
    ) {
      return null;
    }
    if (!matchesPayloadRedactionMarker(payloadSlice, params.fullAccess)) {
      return null;
    }
    if (computePayloadSha256(payloadSlice) !== parsedMeta.sha256) {
      return null;
    }
    touchedRoots.add(params.root);
    const copy = new Uint8Array(payloadSlice.byteLength);
    copy.set(payloadSlice);
    return copy;
  } catch (err) {
    void err;
    return null;
  }
}

export function writeShellExtendDiskCache(params: ShellExtendDiskWriteParams): void {
  if (isDiskCacheDisabled()) {
    return;
  }
  const payloadBuf = Buffer.from(
    params.payloadBytes.buffer,
    params.payloadBytes.byteOffset,
    params.payloadBytes.byteLength,
  );
  if (
    payloadBuf.byteLength === 0 ||
    payloadBuf.byteLength > MAX_DISK_CACHE_BYTES - MAX_META_LINE_BYTES ||
    !matchesPayloadRedactionMarker(payloadBuf, params.fullAccess)
  ) {
    return;
  }
  const target = getShellExtendDiskPath(params.root, params.fullAccess, params.scope);
  tmpWriteSeq += 1;
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}-${tmpWriteSeq}`;
  const metaLine = `${JSON.stringify({
    schemaVersion: 1,
    accessMode: params.fullAccess ? "member" : "visitor",
    scope: params.scope,
    root: params.root,
    stamp: params.stamp,
    mxDay: params.mxDay,
    isRedactedForVisitor: !params.fullAccess,
    byteLength: payloadBuf.byteLength,
    sha256: computePayloadSha256(payloadBuf),
  })}\n`;
  try {
    fs.writeFileSync(tmp, Buffer.concat([Buffer.from(metaLine, "utf8"), payloadBuf]), {
      mode: 0o600,
    });
    fs.renameSync(tmp, target);
    touchedRoots.add(params.root);
  } catch (err) {
    void err;
    try {
      fs.rmSync(tmp, { force: true });
    } catch (cleanupErr) {
      void cleanupErr;
    }
  }
}

export function clearShellExtendDiskCache(activeRoot: string): void {
  const roots = new Set<string>(touchedRoots);
  if (activeRoot) {
    roots.add(activeRoot);
  }
  for (const root of roots) {
    for (const fullAccess of [true, false] as const) {
      for (const scope of ["base", "parlays"] as const) {
        try {
          fs.rmSync(getShellExtendDiskPath(root, fullAccess, scope), { force: true });
        } catch (err) {
          void err;
        }
      }
    }
  }
  touchedRoots.clear();
}

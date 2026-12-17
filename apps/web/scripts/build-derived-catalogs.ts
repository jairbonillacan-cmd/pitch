import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildDerivedCompactCatalogPayload } from "../src/server/platform-data";
import { resolveSnapshotsRoot } from "../src/server/snapshots";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stripVolatileGeneratedAt(raw: unknown): string {
  if (!isRecord(raw) || !isRecord(raw.entries)) return "";
  const normalized: Record<string, unknown> = Object.create(null);
  const keys = Object.keys(raw.entries).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const key of keys) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    const rec = raw.entries[key];
    if (!isRecord(rec)) continue;
    if (isRecord(rec.catalog)) {
      const { generatedAtUtc: _ignored, ...restCatalog } = rec.catalog;
      void _ignored;
      normalized[key] = { stamp: rec.stamp, catalog: restCatalog };
    } else {
      normalized[key] = rec;
    }
  }
  return JSON.stringify({
    schemaVersion: raw.schemaVersion,
    accessMode: raw.accessMode,
    entries: normalized,
  });
}

function writeDerivedIfEntriesChanged(filePath: string, payload: unknown): { wrote: boolean; bytes: number } {
  const nextJson = JSON.stringify(payload);
  if (existsSync(filePath)) {
    try {
      const prevRaw = readFileSync(filePath, "utf8");
      const prevParsed: unknown = JSON.parse(prevRaw);
      if (stripVolatileGeneratedAt(prevParsed) === stripVolatileGeneratedAt(payload)) {
        return { wrote: false, bytes: Buffer.byteLength(prevRaw, "utf8") };
      }
    } catch (err) {
      void err;
    }
  }
  writeFileSync(filePath, nextJson, "utf8");
  return { wrote: true, bytes: Buffer.byteLength(nextJson, "utf8") };
}

async function main(): Promise<void> {
  const started = Date.now();
  const snapshotsRoot = resolveSnapshotsRoot();
  const derivedDir = path.resolve(snapshotsRoot, "..", "derived");
  mkdirSync(derivedDir, { recursive: true });

  for (const fullAccess of [true, false] as const) {
    const mode = fullAccess ? "m" : "v";
    const payload = await buildDerivedCompactCatalogPayload(fullAccess);
    const outObj = {
      schemaVersion: payload.schemaVersion,
      accessMode: payload.accessMode,
      generatedAtUtc: payload.generatedAtUtc,
      entries: payload.entries,
    };
    const filePath = path.join(derivedDir, `compact-cat-v1-${mode}.json`);
    const res = writeDerivedIfEntriesChanged(filePath, outObj);
    process.stdout.write(
      `[derived-catalogs] compact-cat-v1-${mode}.json: ${payload.count} entradas, ${res.bytes} B, wrote=${res.wrote}\n`,
    );
  }
  process.stdout.write(`[derived-catalogs] listo en ${Date.now() - started} ms.\n`);
}

await main();

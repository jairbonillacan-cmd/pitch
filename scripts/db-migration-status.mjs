import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "packages/db/migrations");

export function readJournalEntries(migrationsDir = MIGRATIONS_DIR) {
  const journal = JSON.parse(readFileSync(path.join(migrationsDir, "meta", "_journal.json"), "utf8"));
  return journal.entries.map((entry) => ({
    tag: entry.tag,
    when: typeof entry.when === "number" ? entry.when : Number.parseInt(String(entry.when), 10),
    hash: createHash("sha256").update(readFileSync(path.join(migrationsDir, `${entry.tag}.sql`), "utf8")).digest("hex"),
  }));
}

export function computePending(entries, appliedRows) {
  const lastWhen = appliedRows.length > 0
    ? Math.max(...appliedRows.map((row) => Number.parseInt(String(row.created_at), 10)))
    : null;
  const appliedHashes = new Set(appliedRows.map((row) => row.hash));
  return entries
    .filter((entry) => (lastWhen === null ? !appliedHashes.has(entry.hash) : entry.when > lastWhen))
    .map((entry) => entry.tag);
}

async function readAppliedRows(databaseUrl) {
  const requireFromDb = createRequire(path.join(REPO_ROOT, "packages/db/package.json"));
  const mod = requireFromDb("postgres");
  const postgres = typeof mod === "function" ? mod : mod.default;
  const sql = postgres(databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    return await sql.begin("read only", (tx) =>
      tx.unsafe('SELECT hash, created_at FROM "drizzle"."__drizzle_migrations" ORDER BY created_at DESC'),
    );
  } catch (error) {
    if (error && error.code === "42P01") return [];
    throw error;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? "";
  if (!databaseUrl.startsWith("postgres")) {
    process.stderr.write("DATABASE_URL no esta definida o no es una cadena de Postgres.\n");
    process.exitCode = 2;
    return;
  }
  const requireUpToDate = process.argv.includes("--require-up-to-date");
  const entries = readJournalEntries();
  const rows = await readAppliedRows(databaseUrl);
  const pending = computePending(entries, rows);
  process.stdout.write(`${JSON.stringify({ appliedCount: rows.length, journalCount: entries.length, pending })}\n`);
  if (requireUpToDate && pending.length > 0) {
    process.stderr.write(`Quedan ${pending.length} migraciones sin aplicar: ${pending.join(", ")}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`No se pudo leer el estado de migraciones: ${error instanceof Error ? error.message : "error desconocido"}\n`);
    process.exitCode = 1;
  });
}

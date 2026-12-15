import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { LeagueSnapshotSchema } from "@pitchlab/contracts";
import { FINALS_ARCHIVE_FILE, FinalsArchiveSchema, type ArchivedFinalSchema } from "../src/server/final-scores";
import { MAX_DATED_SNAPSHOTS_PER_LEAGUE, REFEREE_WINDOW_DIR } from "../src/server/referees";
import { resolveSnapshotsRoot } from "../src/server/snapshots";
import type { z } from "zod";

const KEEP_DEFAULT = 8;
const DATED = /^\d{4}-\d{2}-\d{2}\.json$/;

function option(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const keep = Number.parseInt(option("keep") ?? String(KEEP_DEFAULT), 10);
const dest = option("dest");
const dryRun = process.argv.includes("--dry-run");
const root = resolveSnapshotsRoot();

if (!Number.isSafeInteger(keep) || keep < KEEP_DEFAULT) {
  process.stderr.write(`--keep debe ser un entero >= ${KEEP_DEFAULT} (snapshots.ts y team-profile.ts leen los últimos ${KEEP_DEFAULT}).\n`);
  process.exit(1);
}
const insideRepo = (target: string) => !path.relative(path.resolve(root, "..", ".."), path.resolve(target)).startsWith("..");
if (!dest || insideRepo(dest)) {
  process.stderr.write("Indica --dest=<carpeta fuera del repo> para guardar los snapshots archivados.\n");
  process.exit(1);
}

function moveFile(from: string, to: string) {
  mkdirSync(path.dirname(to), { recursive: true });
  if (existsSync(to)) throw new Error(`ya existe ${to}`);
  try {
    renameSync(from, to);
  } catch {
    copyFileSync(from, to);
    unlinkSync(from);
  }
}

type Row = z.infer<typeof ArchivedFinalSchema>;
type Json = Record<string, unknown>;

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pick(source: Json, keys: readonly string[]): Json {
  const out: Json = {};
  for (const key of keys) if (key in source) out[key] = source[key];
  return out;
}

function refereeSlim(raw: unknown): Json | null {
  if (!isRecord(raw) || !Array.isArray(raw.games)) return null;
  const analyses = isRecord(raw.analyses) ? raw.analyses : {};
  const games: unknown[] = [];
  const slimAnalyses: Json = {};
  for (const game of raw.games) {
    if (!isRecord(game)) {
      games.push(game);
      continue;
    }
    const slim = pick(game, ["id", "status", "startTime", "referee", "round", "venue", "result"]);
    if (isRecord(game.home)) slim.home = pick(game.home, ["id", "shortName"]);
    if (isRecord(game.away)) slim.away = pick(game.away, ["id", "shortName"]);
    games.push(slim);
    const analysis = typeof game.id === "string" ? analyses[game.id] : undefined;
    if (typeof game.id === "string" && isRecord(analysis) && isRecord(analysis.matchContext)) {
      slimAnalyses[game.id] = { matchContext: pick(analysis.matchContext, ["referee", "refereeStats"]) };
    }
  }
  return { ...pick(raw, ["seasonLabel", "updatedAt"]), games, analyses: slimAnalyses };
}
const totals = { leagues: 0, files: 0, rows: 0 };

for (const entry of readdirSync(root, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const folder = path.join(root, entry.name);
  const dated = readdirSync(folder).filter((name) => DATED.test(name)).sort();
  const old = dated.slice(0, Math.max(0, dated.length - keep)).reverse();
  if (old.length === 0) continue;

  const windowDir = path.join(folder, REFEREE_WINDOW_DIR);
  const windowed = existsSync(windowDir) ? readdirSync(windowDir).filter((name) => DATED.test(name)) : [];
  const refereeWindow = new Set([...new Set([...dated, ...windowed])].sort().slice(-MAX_DATED_SNAPSHOTS_PER_LEAGUE));
  const slims = new Map<string, string>();
  const rows: Row[] = [];
  for (const file of old) {
    try {
      const raw: unknown = JSON.parse(readFileSync(path.join(folder, file), "utf8"));
      if (refereeWindow.has(file)) {
        const slim = refereeSlim(raw);
        if (slim) slims.set(file, `${JSON.stringify(slim)}\n`);
      }
      const snapshot = LeagueSnapshotSchema.parse(raw);
      if (snapshot.isDemo) continue;
      for (const game of snapshot.games) {
        if (game.status !== "final" || !game.result) continue;
        rows.push({
          id: game.id, league: game.league, season: game.season, homeId: game.home.id, awayId: game.away.id,
          startTime: game.startTime, snapshotLeague: snapshot.league, result: game.result,
        });
      }
    } catch {
      process.stdout.write(`${entry.name}/${file} · no válido, se archiva sin marcadores\n`);
    }
  }

  const archivePath = path.join(folder, FINALS_ARCHIVE_FILE);
  const previous = existsSync(archivePath)
    ? FinalsArchiveSchema.parse(JSON.parse(readFileSync(archivePath, "utf8"))).finals
    : [];
  const seen = new Set<string>();
  const finals = [...rows, ...previous].filter((row) => {
    const signature = JSON.stringify(row);
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });

  totals.leagues++;
  totals.files += old.length;
  totals.rows += finals.length - previous.length;
  process.stdout.write(`${entry.name}: ${old.length} snapshots → ${finals.length} marcadores en ${FINALS_ARCHIVE_FILE}\n`);
  if (dryRun) continue;

  const body = `{"schemaVersion":1,"finals":[\n${finals.map((row) => JSON.stringify(row)).join(",\n")}\n]}\n`;
  FinalsArchiveSchema.parse(JSON.parse(body));
  writeFileSync(archivePath, body);
  if (slims.size > 0) mkdirSync(windowDir, { recursive: true });
  for (const [file, body] of slims) writeFileSync(path.join(windowDir, file), body);
  for (const file of old) moveFile(path.join(folder, file), path.join(dest, entry.name, file));
  for (const file of windowed) {
    if (!refereeWindow.has(file)) unlinkSync(path.join(windowDir, file));
  }
}

process.stdout.write(
  `${dryRun ? "[simulación] " : ""}${totals.leagues} ligas · ${totals.files} snapshots archivados · ${totals.rows} marcadores nuevos en archivo\n`,
);

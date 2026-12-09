import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_REL = "packages/db/migrations";

const DESTRUCTIVE_PATTERNS = [
  { id: "drop-table", re: /\bDROP\s+TABLE\b/i },
  { id: "drop-column", re: /\bDROP\s+COLUMN\b/i },
  { id: "rename-column", re: /\bRENAME\s+COLUMN\b/i },
  { id: "rename-table", re: /\bALTER\s+TABLE\s+(?:IF\s+EXISTS\s+)?"?[\w.]+"?\s+RENAME\s+TO\b/i },
  { id: "truncate", re: /\bTRUNCATE\b/i },
];

function normalizeSql(body) {
  return body.replace(/\r\n/g, "\n");
}

function readLocalMigrations(migrationsDir) {
  const journalPath = path.join(migrationsDir, "meta", "_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8"));
  const sqlFiles = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();
  const bodies = new Map(
    sqlFiles.map((file) => [file.replace(/\.sql$/, ""), normalizeSql(readFileSync(path.join(migrationsDir, file), "utf8"))]),
  );
  return { entries: Array.isArray(journal.entries) ? journal.entries : [], bodies };
}

function readBaseFromDir(baseDir) {
  if (!existsSync(baseDir)) return null;
  const bodies = new Map();
  for (const file of readdirSync(baseDir)) {
    if (!file.endsWith(".sql")) continue;
    bodies.set(file.replace(/\.sql$/, ""), normalizeSql(readFileSync(path.join(baseDir, file), "utf8")));
  }
  return bodies;
}

function readBaseFromGit(root, ref) {
  try {
    const listing = execFileSync("git", ["ls-tree", "--name-only", `${ref}:${MIGRATIONS_REL}`], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const bodies = new Map();
    for (const file of listing.split("\n").map((line) => line.trim())) {
      if (!file.endsWith(".sql")) continue;
      const body = execFileSync("git", ["show", `${ref}:${MIGRATIONS_REL}/${file}`], {
        cwd: root,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: 32 * 1024 * 1024,
      });
      bodies.set(file.replace(/\.sql$/, ""), normalizeSql(body));
    }
    return bodies;
  } catch {
    return null;
  }
}

export function auditMigrations({ entries, bodies, baseBodies = null, allowDestructive = false }) {
  const errors = [];
  const warnings = [];
  const journalTags = new Set();

  let previousWhen = -Infinity;
  entries.forEach((entry, position) => {
    const tag = String(entry.tag ?? "");
    journalTags.add(tag);
    if (entry.idx !== position) {
      errors.push(`_journal.json: la entrada ${tag} tiene idx=${entry.idx}, se esperaba ${position}.`);
    }
    const prefix = tag.slice(0, 4);
    if (!/^\d{4}$/.test(prefix) || Number.parseInt(prefix, 10) !== position) {
      errors.push(`_journal.json: el tag ${tag} no empieza con el numero ${String(position).padStart(4, "0")}.`);
    }
    const when = typeof entry.when === "number" ? entry.when : Number.parseInt(String(entry.when), 10);
    if (!Number.isFinite(when) || when <= previousWhen) {
      errors.push(`_journal.json: ${tag} tiene "when" fuera de orden; drizzle la saltaria en produccion.`);
    }
    previousWhen = when;
    if (!bodies.has(tag)) {
      errors.push(`Falta ${MIGRATIONS_REL}/${tag}.sql (esta en _journal.json).`);
    }
  });

  for (const tag of bodies.keys()) {
    if (!journalTags.has(tag)) {
      errors.push(`${MIGRATIONS_REL}/${tag}.sql no esta en _journal.json; drizzle nunca la aplicaria.`);
    }
  }

  if (baseBodies === null) {
    warnings.push("Sin referencia base: se omite la verificacion de inmutabilidad y de operaciones destructivas.");
    return { errors, warnings, added: [] };
  }

  for (const [tag, baseBody] of baseBodies) {
    if (!bodies.has(tag)) {
      errors.push(`${tag}.sql ya estaba publicada en la base y fue borrada o renombrada.`);
    } else if (bodies.get(tag) !== baseBody) {
      errors.push(`${tag}.sql ya estaba publicada en la base y fue modificada; crea una migracion nueva.`);
    }
  }

  const added = [...bodies.keys()].filter((tag) => !baseBodies.has(tag)).sort();
  for (const tag of added) {
    const body = bodies.get(tag) ?? "";
    for (const pattern of DESTRUCTIVE_PATTERNS) {
      if (!pattern.re.test(body)) continue;
      const message = `${tag}.sql contiene una operacion destructiva (${pattern.id}); el codigo desplegado puede romperse antes o despues de migrar.`;
      if (allowDestructive) warnings.push(message);
      else errors.push(`${message} Usa expandir/contraer o define PITCHLAB_ALLOW_DESTRUCTIVE_MIGRATION=1.`);
    }
  }

  return { errors, warnings, added };
}

function parseArgs(argv) {
  const options = { baseDir: null, baseRef: process.env.MIGRATIONS_BASE_REF ?? "origin/main" };
  for (const arg of argv) {
    if (arg.startsWith("--base-dir=")) options.baseDir = arg.slice("--base-dir=".length);
    else if (arg.startsWith("--base-ref=")) options.baseRef = arg.slice("--base-ref=".length);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const { entries, bodies } = readLocalMigrations(path.join(REPO_ROOT, MIGRATIONS_REL));
  const baseBodies = options.baseDir
    ? readBaseFromDir(path.resolve(REPO_ROOT, options.baseDir))
    : readBaseFromGit(REPO_ROOT, options.baseRef);
  const result = auditMigrations({
    entries,
    bodies,
    baseBodies,
    allowDestructive: process.env.PITCHLAB_ALLOW_DESTRUCTIVE_MIGRATION === "1",
  });

  for (const warning of result.warnings) process.stdout.write(`AVISO: ${warning}\n`);
  if (result.errors.length > 0) {
    for (const error of result.errors) process.stderr.write(`ERROR: ${error}\n`);
    process.exitCode = 1;
    return;
  }
  const addedLabel = result.added.length > 0 ? result.added.join(", ") : "ninguna";
  process.stdout.write(`Migraciones OK: ${entries.length} en _journal.json; nuevas frente a la base: ${addedLabel}.\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

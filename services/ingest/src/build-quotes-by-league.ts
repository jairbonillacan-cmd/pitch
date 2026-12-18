import { existsSync, mkdirSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { COMPETITION_BY_ID } from "@pitchlab/contracts";

const QUOTE_LEAGUE_TO_APP: Readonly<Record<string, string>> = {
  MEX: "liga-mx",
  "liga-mx": "liga-mx",
  ligamx: "liga-mx",
  E0: "premier-league",
  epl: "premier-league",
  "premier-league": "premier-league",
  SP1: "laliga",
  laliga: "laliga",
  D1: "bundesliga",
  bundesliga: "bundesliga",
  I1: "serie-a",
  "serie-a": "serie-a",
  F1: "ligue-1",
  "ligue-1": "ligue-1",
  NFL: "nfl",
  nfl: "nfl",
  NBA: "nba",
  nba: "nba",
  NHL: "nhl",
  nhl: "nhl",
  MLB: "mlb",
  mlb: "mlb",
};

export interface QuotesByLeagueManifestEntry {
  readonly file: string;
  readonly ticks: number;
  readonly bytes: number;
}

export interface QuotesByLeagueManifest {
  readonly schemaVersion: 1;
  readonly sourceSize: number;
  readonly sourceUpdatedAt: string;
  readonly totalTicks: number;
  readonly leagues: Readonly<Record<string, QuotesByLeagueManifestEntry>>;
}

export interface BuildQuotesByLeagueResult {
  readonly skipped: boolean;
  readonly leagueCount: number;
  readonly totalTicks: number;
  readonly totalShardBytes: number;
  readonly manifestBytes: number;
  readonly filesWritten: number;
  readonly filesRemoved: number;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function writeIfChanged(filePath: string, content: string): boolean {
  if (existsSync(filePath)) {
    const prev = readFileSync(filePath, "utf8");
    if (prev === content) return false;
  }
  writeFileSync(filePath, content, "utf8");
  return true;
}

export function buildQuotesByLeagueShards(repoRoot: string): BuildQuotesByLeagueResult {
  const oddsDir = join(repoRoot, "data", "odds_timeseries");
  const quotesPath = join(oddsDir, "quotes_latest.json");
  if (!existsSync(quotesPath)) {
    return {
      skipped: true,
      leagueCount: 0,
      totalTicks: 0,
      totalShardBytes: 0,
      manifestBytes: 0,
      filesWritten: 0,
      filesRemoved: 0,
    };
  }

  const rawBuf = readFileSync(quotesPath);
  const parsed: unknown = JSON.parse(rawBuf.toString("utf8"));
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.ticks)) {
    throw new Error("quotes_latest.json no contiene un arreglo ticks valido");
  }

  const sourceUpdatedAt =
    typeof parsed.updated_at_utc === "string" ? parsed.updated_at_utc.trim() : "";
  const grouped = new Map<string, unknown[]>();
  const ticks: readonly unknown[] = parsed.ticks;
  for (let i = 0; i < ticks.length; i += 1) {
    const tick = ticks[i];
    if (!isPlainRecord(tick)) continue;
    const rawLeague = tick.league;
    if (typeof rawLeague !== "string" || rawLeague.length === 0) continue;
    const appLeague =
      QUOTE_LEAGUE_TO_APP[rawLeague] ?? (COMPETITION_BY_ID[rawLeague] ? rawLeague : undefined);
    if (!appLeague) continue;
    const bucket = grouped.get(appLeague);
    if (bucket) {
      bucket.push(tick);
    } else {
      grouped.set(appLeague, [tick]);
    }
  }

  const outDir = join(oddsDir, "by-league");
  mkdirSync(outDir, { recursive: true });

  const sortedLeagues = Array.from(grouped.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const keepFiles = new Set<string>(["manifest.json"]);
  const manifestLeagues: Record<string, QuotesByLeagueManifestEntry> = {};
  let totalShardBytes = 0;
  let filesWritten = 0;

  for (const appLeague of sortedLeagues) {
    const leagueTicks = grouped.get(appLeague) ?? [];
    const fileName = `${appLeague}.json`;
    keepFiles.add(fileName);
    const shardJson = JSON.stringify({
      schemaVersion: 1,
      league: appLeague,
      ticks: leagueTicks,
    });
    const bytes = Buffer.byteLength(shardJson, "utf8");
    totalShardBytes += bytes;
    manifestLeagues[appLeague] = { file: fileName, ticks: leagueTicks.length, bytes };
    if (writeIfChanged(join(outDir, fileName), shardJson)) {
      filesWritten += 1;
    }
  }

  let filesRemoved = 0;
  for (const existing of readdirSync(outDir)) {
    if (!existing.endsWith(".json") || keepFiles.has(existing)) continue;
    unlinkSync(join(outDir, existing));
    filesRemoved += 1;
  }

  const manifest: QuotesByLeagueManifest = {
    schemaVersion: 1,
    sourceSize: rawBuf.byteLength,
    sourceUpdatedAt,
    totalTicks: ticks.length,
    leagues: manifestLeagues,
  };
  const manifestJson = JSON.stringify(manifest);
  const manifestBytes = Buffer.byteLength(manifestJson, "utf8");
  if (writeIfChanged(join(outDir, "manifest.json"), manifestJson)) {
    filesWritten += 1;
  }

  return {
    skipped: false,
    leagueCount: sortedLeagues.length,
    totalTicks: ticks.length,
    totalShardBytes,
    manifestBytes,
    filesWritten,
    filesRemoved,
  };
}

const isMainModule =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const started = Date.now();
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
  const res = buildQuotesByLeagueShards(repoRoot);
  if (res.skipped) {
    console.log("[quotes-by-league] quotes_latest.json ausente; omitido.");
  } else {
    console.log(
      `[quotes-by-league] ${res.leagueCount} ligas, ${res.totalTicks} ticks, ${Math.round(res.totalShardBytes / 1024)} KB (manifest ${res.manifestBytes} B), escritos=${res.filesWritten}, eliminados=${res.filesRemoved} en ${Date.now() - started} ms.`,
    );
  }
}

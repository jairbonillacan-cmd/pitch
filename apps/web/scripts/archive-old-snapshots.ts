import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { isSafePublicLabel, LeagueSnapshotSchema, parseCanonicalPublicSlug } from "@pitchlab/contracts";
import { parseIsoUtcEpochMs } from "@pitchlab/spacetime/v6";
import type { z } from "zod";
import { FINALS_ARCHIVE_FILE, FinalsArchiveSchema, type ArchivedFinalSchema } from "../src/server/final-scores";
import {
  canonicalTeamAlias,
  MAX_DATED_SNAPSHOTS_PER_LEAGUE,
  REFEREE_WINDOW_DIR,
  REFEREE_WINDOW_FILE,
  slugifyRefereeName,
} from "../src/server/referees";
import {
  CAUSALITY_RESCUE_FILE,
  extractCompactPayloadFromRawAnalysis,
  resolveSnapshotsRoot,
} from "../src/server/snapshots";
import { HISTORY_TEAMS_FILE } from "../src/server/team-profile";

const KEEP_DEFAULT = 8;
const MAX_HISTORY_SNAPSHOTS = 8;
const DATED = /^\d{4}-\d{2}-\d{2}\.json$/;

function option(name: string): string | undefined {
  const prefix = `--${name}=`;
  return process.argv.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const rawKeep = option("keep");
const keep = rawKeep === undefined ? KEEP_DEFAULT : Number.parseInt(rawKeep, 10);
const dest = option("dest");
const deleteMode = process.argv.includes("--delete");
const dryRun = process.argv.includes("--dry-run");
const root = resolveSnapshotsRoot();

if (!Number.isSafeInteger(keep) || keep < 0 || (rawKeep !== undefined && !/^\d+$/.test(rawKeep))) {
  process.stderr.write("--keep debe ser un entero >= 0.\n");
  process.exit(1);
}

const repoRoot = path.resolve(root, "..", "..");
const insideRepo = (target: string) => {
  const rel = path.relative(repoRoot, path.resolve(target));
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
};

if (dest && insideRepo(dest)) {
  process.stderr.write("--dest debe apuntar a una carpeta fuera del repo.\n");
  process.exit(1);
}
if (!deleteMode && !dest) {
  process.stderr.write("Indica --dest=<carpeta fuera del repo> o --delete para archivar snapshots.\n");
  process.exit(1);
}

function moveFile(from: string, to: string): void {
  mkdirSync(path.dirname(to), { recursive: true });
  if (existsSync(to)) throw new Error(`ya existe ${to}`);
  try {
    renameSync(from, to);
  } catch (err) {
    void err;
    copyFileSync(from, to);
    unlinkSync(from);
  }
}

function writeIfChanged(filePath: string, content: string): boolean {
  if (existsSync(filePath) && readFileSync(filePath, "utf8") === content) {
    return false;
  }
  writeFileSync(filePath, content, "utf8");
  return true;
}

type Row = z.infer<typeof ArchivedFinalSchema>;
type Json = Record<string, unknown>;

interface MergedRefStats {
  country?: string;
  matches: number;
  avgYellow?: number;
  avgRed?: number;
  avgPenalties?: number;
  avgFouls?: number;
  avgGoals?: number;
}

interface SlimRefGame {
  readonly id: string;
  readonly status: "scheduled" | "in_progress" | "final";
  readonly startTime: string;
  readonly referee: string;
  readonly round?: string;
  readonly venue?: string;
  readonly home: { readonly id: string; readonly shortName: string };
  readonly away: { readonly id: string; readonly shortName: string };
  readonly result?: { readonly home: number; readonly away: number };
}

interface SlimHistoryGame {
  readonly id: string;
  readonly status: "final";
  readonly startTime: string;
  readonly round?: string;
  readonly week?: number;
  readonly neutralSite: boolean;
  readonly home: { readonly id: string; readonly name: string; readonly shortName: string };
  readonly away: { readonly id: string; readonly name: string; readonly shortName: string };
  readonly result: { readonly home: number; readonly away: number; readonly periods?: readonly unknown[] };
}

interface StoredRescueEntry {
  readonly fileDay: string;
  readonly generatedAtMs: number | null;
  readonly status: string;
  readonly payload: unknown;
}

function isRecord(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function asNonNegInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function asNonNegFinite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function sanitizeOptionalLabel(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !isSafePublicLabel(trimmed)) return null;
  return trimmed;
}

function normalizeIsoUtc(raw: string): string {
  const trimmed = raw.trim();
  const ms = Date.parse(trimmed);
  if (Number.isFinite(ms)) return new Date(ms).toISOString();
  const withUtc = Date.parse(`${trimmed}Z`);
  if (Number.isFinite(withUtc)) return new Date(withUtc).toISOString();
  return trimmed;
}

function mergeRefStats(target: MergedRefStats, raw: unknown): void {
  if (!isRecord(raw)) return;
  const matchesVal = raw.matches !== undefined ? asNonNegInt(raw.matches) : undefined;
  if (raw.matches !== undefined && matchesVal === null) return;
  const incomingMatches = matchesVal ?? 0;
  const avgYellow = asNonNegFinite(raw.avgYellow);
  const avgRed = asNonNegFinite(raw.avgRed);
  const avgPenalties = asNonNegFinite(raw.avgPenalties);
  const avgFouls = asNonNegFinite(raw.avgFouls);
  const avgGoals = asNonNegFinite(raw.avgGoals);
  const safeCountry = sanitizeOptionalLabel(raw.country);

  if (incomingMatches >= target.matches) {
    target.matches = Math.max(target.matches, incomingMatches);
    if (safeCountry) target.country = safeCountry;
    if (avgYellow !== undefined) target.avgYellow = round2(avgYellow);
    if (avgRed !== undefined) target.avgRed = round2(avgRed);
    if (avgPenalties !== undefined) target.avgPenalties = round2(avgPenalties);
    if (avgFouls !== undefined) target.avgFouls = round2(avgFouls);
    if (avgGoals !== undefined) target.avgGoals = round2(avgGoals);
    return;
  }
  if (!target.country && safeCountry) target.country = safeCountry;
  if (target.avgYellow === undefined && avgYellow !== undefined) target.avgYellow = round2(avgYellow);
  if (target.avgRed === undefined && avgRed !== undefined) target.avgRed = round2(avgRed);
  if (target.avgPenalties === undefined && avgPenalties !== undefined) {
    target.avgPenalties = round2(avgPenalties);
  }
  if (target.avgFouls === undefined && avgFouls !== undefined) target.avgFouls = round2(avgFouls);
  if (target.avgGoals === undefined && avgGoals !== undefined) target.avgGoals = round2(avgGoals);
}

function readJsonSafe(filePath: string): unknown {
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch (err) {
    void err;
    return null;
  }
}

function foldRefSnapshot(
  raw: unknown,
  state: {
    seasonLabel: string;
    updatedAt: string;
    firstNameBySlug: Map<string, string>;
    statsBySlug: Map<string, MergedRefStats>;
    gamesByKey: Map<string, SlimRefGame>;
  },
): void {
  if (!isRecord(raw) || !Array.isArray(raw.games)) return;
  if (typeof raw.seasonLabel === "string" && raw.seasonLabel.length > 0) {
    state.seasonLabel = raw.seasonLabel;
  }
  if (typeof raw.updatedAt === "string" && raw.updatedAt > state.updatedAt) {
    state.updatedAt = raw.updatedAt;
  }
  const rawAnalyses = isRecord(raw.analyses) ? raw.analyses : null;
  const rawWindowStats = isRecord(raw.refereeStatsBySlug) ? raw.refereeStatsBySlug : null;
  const appliedWindowStats = new Set<string>();

  for (const rawGame of raw.games) {
    if (!isRecord(rawGame)) continue;
    const status = rawGame.status;
    if (status !== "scheduled" && status !== "in_progress" && status !== "final") continue;
    const gameId = typeof rawGame.id === "string" && rawGame.id.length >= 1 ? rawGame.id : null;
    const startTime =
      typeof rawGame.startTime === "string" && rawGame.startTime.length >= 8
        ? rawGame.startTime
        : null;
    if (!gameId || !startTime) continue;

    const analysisRaw = rawAnalyses ? rawAnalyses[gameId] : undefined;
    const matchContextRaw =
      isRecord(analysisRaw) && isRecord(analysisRaw.matchContext) ? analysisRaw.matchContext : null;
    const gameRef = typeof rawGame.referee === "string" ? rawGame.referee : undefined;
    const ctxRef =
      matchContextRaw && typeof matchContextRaw.referee === "string"
        ? matchContextRaw.referee
        : undefined;
    const rawRefName = (gameRef ?? ctxRef ?? "").trim();
    if (!rawRefName || !isSafePublicLabel(rawRefName)) continue;
    const refSlug = slugifyRefereeName(rawRefName);
    if (!refSlug || !parseCanonicalPublicSlug(refSlug)) continue;

    if (!isRecord(rawGame.home) || !isRecord(rawGame.away)) continue;
    const homeId = typeof rawGame.home.id === "string" && rawGame.home.id.length >= 1 ? rawGame.home.id : null;
    const awayId = typeof rawGame.away.id === "string" && rawGame.away.id.length >= 1 ? rawGame.away.id : null;
    const homeShort =
      typeof rawGame.home.shortName === "string" && rawGame.home.shortName.length >= 1
        ? rawGame.home.shortName
        : null;
    const awayShort =
      typeof rawGame.away.shortName === "string" && rawGame.away.shortName.length >= 1
        ? rawGame.away.shortName
        : null;
    if (!homeId || !awayId || !homeShort || !awayShort) continue;

    let canonicalName = state.firstNameBySlug.get(refSlug);
    if (!canonicalName) {
      canonicalName = rawRefName;
      state.firstNameBySlug.set(refSlug, canonicalName);
    }
    let statsAcc = state.statsBySlug.get(refSlug);
    if (!statsAcc) {
      statsAcc = { matches: 0 };
      state.statsBySlug.set(refSlug, statsAcc);
    }
    if (rawWindowStats && !appliedWindowStats.has(refSlug)) {
      appliedWindowStats.add(refSlug);
      mergeRefStats(statsAcc, rawWindowStats[refSlug]);
    }
    if (matchContextRaw) {
      mergeRefStats(statsAcc, matchContextRaw.refereeStats);
    }

    let result: { readonly home: number; readonly away: number } | undefined;
    if (isRecord(rawGame.result)) {
      const rHome = asNonNegInt(rawGame.result.home);
      const rAway = asNonNegInt(rawGame.result.away);
      if (rHome !== null && rAway !== null) {
        result = { home: rHome, away: rAway };
      }
    }

    const slimGame: SlimRefGame = {
      id: gameId,
      status,
      startTime,
      referee: canonicalName,
      ...(typeof rawGame.round === "string" ? { round: rawGame.round } : {}),
      ...(typeof rawGame.venue === "string" ? { venue: rawGame.venue } : {}),
      home: { id: homeId, shortName: homeShort },
      away: { id: awayId, shortName: awayShort },
      ...(result ? { result } : {}),
    };

    const dayKey = normalizeIsoUtc(startTime).slice(0, 10);
    const dedupeKey = `${refSlug}|${dayKey}|${canonicalTeamAlias(homeId)}|${canonicalTeamAlias(awayId)}`;
    const prev = state.gamesByKey.get(dedupeKey);
    const prevIsFinal = prev ? prev.status === "final" || prev.result !== undefined : false;
    const nextIsFinal = status === "final" || result !== undefined;
    if (!prev || !prevIsFinal || nextIsFinal) {
      state.gamesByKey.set(dedupeKey, slimGame);
    }
  }
}

function toSlimHistoryGame(rawGame: unknown): SlimHistoryGame | null {
  if (!isRecord(rawGame)) return null;
  if (
    typeof rawGame.id !== "string" ||
    rawGame.id.length === 0 ||
    rawGame.status !== "final" ||
    typeof rawGame.startTime !== "string" ||
    rawGame.startTime.length < 8
  ) {
    return null;
  }
  if (!isRecord(rawGame.home) || !isRecord(rawGame.away) || !isRecord(rawGame.result)) return null;
  if (
    typeof rawGame.home.id !== "string" ||
    rawGame.home.id.length === 0 ||
    typeof rawGame.home.name !== "string" ||
    typeof rawGame.home.shortName !== "string" ||
    typeof rawGame.away.id !== "string" ||
    rawGame.away.id.length === 0 ||
    typeof rawGame.away.name !== "string" ||
    typeof rawGame.away.shortName !== "string"
  ) {
    return null;
  }
  if (
    typeof rawGame.result.home !== "number" ||
    !Number.isFinite(rawGame.result.home) ||
    typeof rawGame.result.away !== "number" ||
    !Number.isFinite(rawGame.result.away)
  ) {
    return null;
  }
  return {
    id: rawGame.id,
    status: "final",
    startTime: rawGame.startTime,
    ...(typeof rawGame.round === "string" ? { round: rawGame.round } : {}),
    ...(typeof rawGame.week === "number" && Number.isFinite(rawGame.week) ? { week: rawGame.week } : {}),
    neutralSite: Boolean(rawGame.neutralSite),
    home: { id: rawGame.home.id, name: rawGame.home.name, shortName: rawGame.home.shortName },
    away: { id: rawGame.away.id, name: rawGame.away.name, shortName: rawGame.away.shortName },
    result: {
      home: rawGame.result.home,
      away: rawGame.result.away,
      ...(Array.isArray(rawGame.result.periods) ? { periods: rawGame.result.periods } : {}),
    },
  };
}

function serializeMergedStats(
  statsBySlug: ReadonlyMap<string, MergedRefStats>,
): Record<string, Json> {
  const out: Record<string, Json> = {};
  const sortedSlugs = Array.from(statsBySlug.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const slug of sortedSlugs) {
    const st = statsBySlug.get(slug)!;
    const obj: Json = {};
    if (st.country) obj.country = st.country;
    if (st.matches > 0) obj.matches = st.matches;
    if (st.avgYellow !== undefined) obj.avgYellow = st.avgYellow;
    if (st.avgRed !== undefined) obj.avgRed = st.avgRed;
    if (st.avgPenalties !== undefined) obj.avgPenalties = st.avgPenalties;
    if (st.avgFouls !== undefined) obj.avgFouls = st.avgFouls;
    if (st.avgGoals !== undefined) obj.avgGoals = st.avgGoals;
    if (Object.keys(obj).length > 0) {
      out[slug] = obj;
    }
  }
  return out;
}

const totals = {
  leagues: 0,
  fullFiles: 0,
  windowFiles: 0,
  finalsRows: 0,
  refWindowFiles: 0,
  historyFiles: 0,
  rescueFiles: 0,
  rescueEntries: 0,
};

for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
)) {
  if (!entry.isDirectory()) continue;
  const folder = path.join(root, entry.name);
  const dated = readdirSync(folder).filter((name) => DATED.test(name)).sort();
  const windowDir = path.join(folder, REFEREE_WINDOW_DIR);
  const windowed = existsSync(windowDir)
    ? readdirSync(windowDir).filter((name) => DATED.test(name)).sort()
    : [];

  const oldAsc = dated.slice(0, Math.max(0, dated.length - keep));
  const oldSet = new Set(oldAsc);
  const oldDesc = oldAsc.slice().reverse();
  if (oldAsc.length === 0 && windowed.length === 0) continue;

  const rawByDatedFile = new Map<string, unknown>();
  for (const file of oldAsc) {
    rawByDatedFile.set(file, readJsonSafe(path.join(folder, file)));
  }

  const refWindowPath = path.join(folder, REFEREE_WINDOW_FILE);
  const refState = {
    seasonLabel: "",
    updatedAt: "",
    firstNameBySlug: new Map<string, string>(),
    statsBySlug: new Map<string, MergedRefStats>(),
    gamesByKey: new Map<string, SlimRefGame>(),
  };
  const existingRefDates = new Set<string>();
  const existingRefRaw = existsSync(refWindowPath) ? readJsonSafe(refWindowPath) : null;
  if (isRecord(existingRefRaw) && existingRefRaw.schemaVersion === 1) {
    if (Array.isArray(existingRefRaw.dates)) {
      for (const d of existingRefRaw.dates) {
        if (typeof d === "string" && DATED.test(d)) existingRefDates.add(d);
      }
    }
    foldRefSnapshot(existingRefRaw, refState);
  }

  const refSourceByName = new Map<string, "window" | "full">();
  for (const file of windowed) refSourceByName.set(file, "window");
  for (const file of dated) refSourceByName.set(file, "full");
  const refWindowNames = Array.from(refSourceByName.keys())
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .slice(-MAX_DATED_SNAPSHOTS_PER_LEAGUE);
  const archivedDates = new Set<string>(existingRefDates);
  for (const file of refWindowNames) {
    if (existingRefDates.has(file)) continue;
    const src = refSourceByName.get(file);
    if (src === "full" && !oldSet.has(file)) continue;
    const raw =
      src === "full"
        ? rawByDatedFile.get(file)
        : readJsonSafe(path.join(windowDir, file));
    foldRefSnapshot(raw, refState);
    archivedDates.add(file);
  }
  const refGames = Array.from(refState.gamesByKey.values());
  const refStatsObj = serializeMergedStats(refState.statsBySlug);

  const latestPath = path.join(folder, "latest.json");
  const latestRaw = existsSync(latestPath) ? readJsonSafe(latestPath) : null;
  const latestFinals = new Map<string, string>();
  if (isRecord(latestRaw) && Array.isArray(latestRaw.games)) {
    for (const g of latestRaw.games) {
      const slim = toSlimHistoryGame(g);
      if (slim) {
        latestFinals.set(slim.id, `${slim.startTime}|${slim.result.home}|${slim.result.away}`);
      }
    }
  }

  const last8Dated = dated.slice(-MAX_HISTORY_SNAPSHOTS);
  const newestDatedSigById = new Map<string, string>();
  const last8HistoryCandidates: SlimHistoryGame[] = [];
  for (const file of last8Dated) {
    if (!oldSet.has(file)) continue;
    const raw = rawByDatedFile.get(file);
    if (!isRecord(raw) || !Array.isArray(raw.games)) continue;
    for (const g of raw.games) {
      const slim = toSlimHistoryGame(g);
      if (!slim) continue;
      newestDatedSigById.set(slim.id, `${slim.startTime}|${slim.result.home}|${slim.result.away}`);
      last8HistoryCandidates.push(slim);
    }
  }
  const shouldOmitHistoryId = (gameId: string): boolean => {
    const latestSig = latestFinals.get(gameId);
    if (latestSig === undefined) return false;
    const newestDatedSig = newestDatedSigById.get(gameId);
    return newestDatedSig === undefined || newestDatedSig === latestSig;
  };

  const historyPath = path.join(folder, HISTORY_TEAMS_FILE);
  const historyGames: SlimHistoryGame[] = [];
  const historySigs = new Set<string>();
  const existingHistoryRaw = existsSync(historyPath) ? readJsonSafe(historyPath) : null;
  if (
    isRecord(existingHistoryRaw) &&
    existingHistoryRaw.schemaVersion === 1 &&
    Array.isArray(existingHistoryRaw.games)
  ) {
    for (const g of existingHistoryRaw.games) {
      const slim = toSlimHistoryGame(g);
      if (!slim || shouldOmitHistoryId(slim.id)) continue;
      const sig = `${slim.id}|${slim.startTime}|${slim.result.home}|${slim.result.away}`;
      if (!historySigs.has(sig)) {
        historySigs.add(sig);
        historyGames.push(slim);
      }
    }
  }

  for (const slim of last8HistoryCandidates) {
    if (shouldOmitHistoryId(slim.id)) continue;
    const sig = `${slim.id}|${slim.startTime}|${slim.result.home}|${slim.result.away}`;
    if (!historySigs.has(sig)) {
      historySigs.add(sig);
      historyGames.push(slim);
    }
  }

  const rescuePath = path.join(folder, CAUSALITY_RESCUE_FILE);
  const rescueEntries = new Map<string, StoredRescueEntry>();
  const existingRescueRaw = existsSync(rescuePath) ? readJsonSafe(rescuePath) : null;
  if (
    isRecord(existingRescueRaw) &&
    existingRescueRaw.schemaVersion === 1 &&
    isRecord(existingRescueRaw.entries)
  ) {
    for (const [gameId, rawEntry] of Object.entries(existingRescueRaw.entries)) {
      if (!isRecord(rawEntry)) continue;
      const generatedAtMs = rawEntry.generatedAtMs;
      if (
        typeof rawEntry.fileDay === "string" &&
        typeof rawEntry.status === "string" &&
        isRecord(rawEntry.payload) &&
        (generatedAtMs === null || typeof generatedAtMs === "number")
      ) {
        rescueEntries.set(gameId, {
          fileDay: rawEntry.fileDay,
          generatedAtMs,
          status: rawEntry.status,
          payload: rawEntry.payload,
        });
      }
    }
  }
  for (const file of last8Dated.slice().reverse()) {
    if (!oldSet.has(file)) continue;
    const raw = rawByDatedFile.get(file);
    if (!isRecord(raw) || !Array.isArray(raw.games) || !isRecord(raw.analyses)) continue;
    const fileDay = file.slice(0, 10);
    const rawUpdated =
      typeof raw.updatedAt === "string"
        ? raw.updatedAt
        : typeof raw.generatedAt === "string"
          ? raw.generatedAt
          : null;
    const generatedAtMs = rawUpdated ? parseIsoUtcEpochMs(rawUpdated) : null;
    for (const rawGame of raw.games) {
      if (!isRecord(rawGame) || typeof rawGame.id !== "string" || typeof rawGame.startTime !== "string") {
        continue;
      }
      const prev = rescueEntries.get(rawGame.id);
      if (prev && prev.fileDay >= fileDay) continue;
      const koMs = parseIsoUtcEpochMs(rawGame.startTime);
      if (koMs === null) continue;
      if (generatedAtMs !== null && generatedAtMs > koMs) continue;
      const payload = extractCompactPayloadFromRawAnalysis(raw.analyses[rawGame.id], true);
      if (!payload) continue;
      const iaoMs = parseIsoUtcEpochMs(payload.inputsAsOfUtc);
      if (iaoMs === null || iaoMs > koMs) continue;
      rescueEntries.set(rawGame.id, {
        fileDay,
        generatedAtMs,
        status: typeof rawGame.status === "string" ? rawGame.status : "scheduled",
        payload,
      });
    }
  }

  const rows: Row[] = [];
  for (const file of oldDesc) {
    try {
      const raw = rawByDatedFile.get(file);
      if (raw === null) throw new Error("json invalido");
      const snapshot = LeagueSnapshotSchema.parse(raw);
      if (snapshot.isDemo) continue;
      for (const game of snapshot.games) {
        if (game.status !== "final" || !game.result) continue;
        rows.push({
          id: game.id,
          league: game.league,
          season: game.season,
          homeId: game.home.id,
          awayId: game.away.id,
          startTime: game.startTime,
          snapshotLeague: snapshot.league,
          result: game.result,
        });
      }
    } catch (err) {
      void err;
      process.stdout.write(`${entry.name}/${file} · no válido, se archiva sin marcadores\n`);
    }
  }

  const archivePath = path.join(folder, FINALS_ARCHIVE_FILE);
  const previousFinals = existsSync(archivePath)
    ? FinalsArchiveSchema.parse(JSON.parse(readFileSync(archivePath, "utf8"))).finals
    : [];
  const seenFinals = new Set<string>();
  const finals = [...rows, ...previousFinals].filter((row) => {
    const signature = JSON.stringify(row);
    if (seenFinals.has(signature)) return false;
    seenFinals.add(signature);
    return true;
  });

  totals.leagues += 1;
  totals.fullFiles += oldAsc.length;
  totals.windowFiles += windowed.length;
  totals.finalsRows += finals.length - previousFinals.length;
  if (refGames.length > 0) totals.refWindowFiles += 1;
  if (historyGames.length > 0) totals.historyFiles += 1;
  if (rescueEntries.size > 0) {
    totals.rescueFiles += 1;
    totals.rescueEntries += rescueEntries.size;
  }

  process.stdout.write(
    `${entry.name}: ${oldAsc.length} full + ${windowed.length} refwin → finals=${finals.length} ref=${refGames.length} hist=${historyGames.length} rescue=${rescueEntries.size}\n`,
  );
  if (dryRun) continue;

  if (oldAsc.length > 0 && (finals.length > 0 || existsSync(archivePath))) {
    const finalsBody =
      finals.length > 0
        ? `{"schemaVersion":1,"finals":[\n${finals.map((row) => JSON.stringify(row)).join(",\n")}\n]}\n`
        : '{"schemaVersion":1,"finals":[]}\n';
    FinalsArchiveSchema.parse(JSON.parse(finalsBody));
    writeIfChanged(archivePath, finalsBody);
  }

  if (refGames.length > 0) {
    const refPayload: Json = {
      schemaVersion: 1,
      ...(refState.seasonLabel ? { seasonLabel: refState.seasonLabel } : {}),
      ...(refState.updatedAt ? { updatedAt: refState.updatedAt } : {}),
      dates: Array.from(archivedDates).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)),
      games: refGames,
      ...(Object.keys(refStatsObj).length > 0 ? { refereeStatsBySlug: refStatsObj } : {}),
    };
    writeIfChanged(refWindowPath, JSON.stringify(refPayload));
  }

  if (historyGames.length > 0) {
    writeIfChanged(historyPath, JSON.stringify({ schemaVersion: 1, games: historyGames }));
  }

  if (rescueEntries.size > 0) {
    const sortedEntries: Record<string, StoredRescueEntry> = {};
    for (const gameId of Array.from(rescueEntries.keys()).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      sortedEntries[gameId] = rescueEntries.get(gameId)!;
    }
    writeIfChanged(rescuePath, JSON.stringify({ schemaVersion: 1, entries: sortedEntries }));
  }

  for (const file of oldDesc) {
    const from = path.join(folder, file);
    if (dest) {
      moveFile(from, path.join(dest, entry.name, file));
    } else {
      unlinkSync(from);
    }
  }
  for (const file of windowed) {
    const from = path.join(windowDir, file);
    if (dest) {
      moveFile(from, path.join(dest, entry.name, REFEREE_WINDOW_DIR, file));
    } else {
      unlinkSync(from);
    }
  }
  if (existsSync(windowDir) && readdirSync(windowDir).length === 0) {
    rmdirSync(windowDir);
  }
}

process.stdout.write(
  `${dryRun ? "[simulación] " : ""}${totals.leagues} ligas · ${totals.fullFiles} full + ${totals.windowFiles} refwin archivados · +${totals.finalsRows} finals · refwin=${totals.refWindowFiles} · hist=${totals.historyFiles} · rescue=${totals.rescueFiles} (${totals.rescueEntries} entradas)\n`,
);

import { playerExistsInSnapshots } from "./team-profile";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  COMPETITION_BY_ID,
  LeagueSnapshotSchema,
  asLeagueId,
  canonicalPlayerHref,
  cleanTeamRouteSlug,
  isSafePublicLabel,
  slugifyPlayerName,
  sportForLeague,
  type LeagueId,
  type LeagueSnapshot,
  type LeagueSquadsFile,
  type PlatformSport,
} from "@pitchlab/contracts";
import {
  CANONICAL_GK_SAVES_LINES_V6,
  CANONICAL_SHOT_LINES_V6,
  isDoubtfulAvailabilityV6,
  isHardBlockedAvailabilityV6,
  type UsPropsSportV6,
} from "@pitchlab/spacetime/v6";
import { resolvePersonPhotoUrl } from "@pitchlab/sports-assets/client";
import type {
  NbaPropStatCode,
  PropsLabPlayerPropItem,
  PropsLabRefereeSummary,
  PropsStreakExplorerItem,
} from "@pitchlab/ui/parlays";
import type { PropMetricSeries } from "@pitchlab/ui/prop-streak-card";
import type { PlayerPropItem } from "@pitchlab/ui/types";
import {
  checkStrictPlayerMinutesAndAvailabilityGuardV6,
  evaluateGuardedUsPlayerPropsV6,
  getPropsV6ModelArtifact,
  loadNbaGuardedPropsBridge,
  loadNbaInjuriesBridge,
  type GuardedUsPlayerPropProjectionV6,
  type NbaGuardedPlayerProp,
  type NbaRealInjuryBridgeItem,
} from "./player-live-stats";
import { registerPropsExplorerCacheClearer } from "./runtime-flags";
import {
  clearSnapshotSidecarsCachesForTests,
  isValidSquadPlayerEntry,
  loadCachedLeagueInjuriesRaw,
  loadCachedLeagueSquads,
  parseAndCacheLeagueSquadsFromText,
  peekCachedLeagueSquads,
} from "./snapshot-sidecars";
import {
  PRODUCT_LEAGUES,
  getCachedFileMtimeMs,
  loadRawLeagueSnapshot,
  resolveSnapshotsRoot,
  type ProductLeague,
} from "./snapshots";
import { buildLeagueDefenseSummary } from "./standings-brackets";

export {
  checkStrictPlayerMinutesAndAvailabilityGuardV6,
  evaluateGuardedUsPlayerPropsV6,
  getPropsV6ModelArtifact,
  type GuardedUsPlayerPropProjectionV6,
};

export interface ExplorerStreakCard extends PropsStreakExplorerItem {
  readonly id: string;
  readonly sport: PlatformSport;
  readonly leagueLabel: string;
}
import {
  FOOTBALL_MIN_MINUTES,
  METRIC_PRIORITY,
  NBA_MIN_MINUTES_PER_GAME,
  NBA_STAT_LABEL_MAP,
  NON_PROP_STAT_LABELS,
  PROPS_V6_SHARP_EV_CAP_PCT,
  PROPS_V6_SOFT_EV_CAP_PCT,
  evaluateContinuousOverProb,
  evaluateCoupledFootballShotsV6,
  evaluateFootballPropV5,
  evaluateFootballPropV6,
  evaluateGoalkeeperSavesSgpComboV6,
  evaluateGoalkeeperSavesV6,
  evaluateGuardedPropMarketQuoteV6,
  isGoalkeeperSavesLabel,
  isSharpPropQuoteBookV6,
  normKey,
  parseNumericStat,
  resolveFootballTeamExpectedVolumeV6,
  resolveSoccerKnockoutLegTypeV5,
  resolveSoccerPositionClusterV5,
  resolveSoccerPropFamilyV5,
  round1,
  round2,
  teamSlugFromId,
  type CoupledFootballShotsEvalInputV6,
  type CoupledFootballShotsEvalResultV6,
  type FootballPropEvaluationInputV5,
  type FootballPropEvaluationInputV6,
  type FootballPropEvaluationResultV5,
  type FootballPropEvaluationResultV6,
  type GoalkeeperSavesEvalInputV6,
  type GoalkeeperSavesEvalResultV6,
  type GoalkeeperSavesSgpEvalInputV6,
  type GoalkeeperSavesSgpEvalResultV6,
  type GuardedCoupledShotLineV6,
  type GuardedGoalkeeperSavesLineV6,
  type GuardedPropMarketQuoteResultV6,
} from "./props-quant-v6";
import {
  deriveMatchPlayerPropsV6,
  extractStrictAvgMinutesFromSquadPlayer,
  normalizeSeasonMinutesPerGame,
  type DeriveMatchPlayerPropsV6Input,
  type DerivedMatchPlayerPropV6,
} from "./props-match-deriver";

export {
  PROPS_V6_SHARP_EV_CAP_PCT,
  PROPS_V6_SOFT_EV_CAP_PCT,
  deriveMatchPlayerPropsV6,
  evaluateCoupledFootballShotsV6,
  evaluateFootballPropV5,
  evaluateFootballPropV6,
  evaluateGoalkeeperSavesSgpComboV6,
  evaluateGoalkeeperSavesV6,
  evaluateGuardedPropMarketQuoteV6,
  extractStrictAvgMinutesFromSquadPlayer,
  isGoalkeeperSavesLabel,
  isSharpPropQuoteBookV6,
  resolveFootballTeamExpectedVolumeV6,
  resolveSoccerKnockoutLegTypeV5,
  resolveSoccerPositionClusterV5,
  resolveSoccerPropFamilyV5,
  type CoupledFootballShotsEvalInputV6,
  type CoupledFootballShotsEvalResultV6,
  type DeriveMatchPlayerPropsV6Input,
  type DerivedMatchPlayerPropV6,
  type FootballPropEvaluationInputV5,
  type FootballPropEvaluationInputV6,
  type FootballPropEvaluationResultV5,
  type FootballPropEvaluationResultV6,
  type GoalkeeperSavesEvalInputV6,
  type GoalkeeperSavesEvalResultV6,
  type GoalkeeperSavesSgpEvalInputV6,
  type GoalkeeperSavesSgpEvalResultV6,
  type GuardedCoupledShotLineV6,
  type GuardedGoalkeeperSavesLineV6,
  type GuardedPropMarketQuoteResultV6,
};

function defaultLineFromValues(values: readonly number[]): {
  defaultLine: number;
  minLine: number;
  maxLine: number;
  step: number;
} {
  const avg = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const maxVal = Math.max(...values, 1);
  if (maxVal >= 40) {
    const step = 5;
    const base = Math.max(4.5, Math.floor(avg / step) * step - 0.5);
    return {
      defaultLine: base,
      minLine: Math.max(0.5, base - 25),
      maxLine: Math.ceil(maxVal / step) * step + 4.5,
      step,
    };
  }
  if (maxVal >= 12) {
    const step = 1;
    const base = Math.max(0.5, Math.floor(avg) - 0.5);
    return {
      defaultLine: base,
      minLine: Math.max(0.5, base - 6),
      maxLine: Math.ceil(maxVal) + 2.5,
      step,
    };
  }
  const base = Math.max(0.5, Math.floor(avg) + 0.5);
  return {
    defaultLine: base,
    minLine: 0.5,
    maxLine: Math.max(3.5, Math.ceil(maxVal) + 0.5),
    step: 0.5,
  };
}

const MX_KICKOFF_TIME_FMT = new Intl.DateTimeFormat("es-MX", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "America/Mexico_City",
});

const PRODUCT_LEAGUE_SET: ReadonlySet<string> = new Set(PRODUCT_LEAGUES);

function isProductLeague(value: string): value is ProductLeague {
  return PRODUCT_LEAGUE_SET.has(value);
}

function formatKickoffMx(startTimeIso: string): string {
  try {
    const d = new Date(startTimeIso);
    if (Number.isNaN(d.getTime())) return "";
    return MX_KICKOFF_TIME_FMT.format(d);
  } catch (err) {
    void err;
    return "";
  }
}

interface TrackedFileMtime {
  readonly filePath: string;
  readonly mtimeMs: number;
}

type ParsedSquadPlayer = LeagueSquadsFile["teams"][number]["players"][number];

interface StreakCandidateTeamParsed {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly teamName: string;
  readonly players: readonly ParsedSquadPlayer[];
}

const squadsRecentLogMetaCache = new Map<
  string,
  {
    readonly mtimeMs: number;
    readonly hasLogs: boolean;
    readonly teams: readonly StreakCandidateTeamParsed[];
  }
>();
const snapshotFileCache = new Map<
  string,
  { readonly mtimeMs: number; readonly data: LeagueSnapshot | null }
>();

interface SquadsHasLogsDiskEntry {
  readonly mtimeMs: number;
  readonly hasLogs: boolean;
}

interface SquadsHasLogsDiskFile {
  readonly schemaVersion: 1;
  readonly root: string;
  readonly leagues: Record<string, SquadsHasLogsDiskEntry>;
}

let squadsHasLogsDiskCache: {
  readonly root: string;
  readonly leagues: Record<string, SquadsHasLogsDiskEntry>;
} | null = null;
let squadsHasLogsDiskDirty = false;

function squadsHasLogsDiskPath(root: string): string {
  const hash = crypto.createHash("sha256").update(root).digest("hex").slice(0, 16);
  return path.join(os.tmpdir(), `pitchlab-squads-has-logs-v1-${hash}.json`);
}

function getSquadsHasLogsDiskMap(root: string): Record<string, SquadsHasLogsDiskEntry> | null {
  if (process.env.VITEST === "true") return null;
  if (squadsHasLogsDiskCache && squadsHasLogsDiskCache.root === root) {
    return squadsHasLogsDiskCache.leagues;
  }
  const leagues: Record<string, SquadsHasLogsDiskEntry> = {};
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(squadsHasLogsDiskPath(root), "utf8"));
    if (isRecordObject(raw) && raw.schemaVersion === 1 && raw.root === root && isRecordObject(raw.leagues)) {
      for (const [lg, entry] of Object.entries(raw.leagues)) {
        if (
          isRecordObject(entry) &&
          typeof entry.mtimeMs === "number" &&
          Number.isFinite(entry.mtimeMs) &&
          typeof entry.hasLogs === "boolean"
        ) {
          leagues[lg] = { mtimeMs: entry.mtimeMs, hasLogs: entry.hasLogs };
        }
      }
    }
  } catch (err) {
    void err;
  }
  squadsHasLogsDiskCache = { root, leagues };
  return leagues;
}

function flushSquadsHasLogsDiskMap(root: string): void {
  if (
    !squadsHasLogsDiskDirty ||
    process.env.VITEST === "true" ||
    !squadsHasLogsDiskCache ||
    squadsHasLogsDiskCache.root !== root
  ) {
    return;
  }
  squadsHasLogsDiskDirty = false;
  const target = squadsHasLogsDiskPath(root);
  const tmpPath = `${target}.${process.pid}.tmp`;
  const payload: SquadsHasLogsDiskFile = {
    schemaVersion: 1,
    root,
    leagues: squadsHasLogsDiskCache.leagues,
  };
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(payload), "utf8");
    fs.renameSync(tmpPath, target);
  } catch (err) {
    void err;
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      void 0;
    }
  }
}

function safeStatMtime(filePath: string): number {
  return getCachedFileMtimeMs(filePath);
}

function areTrackedFilesFresh(tracked: readonly TrackedFileMtime[]): boolean {
  for (const entry of tracked) {
    if (safeStatMtime(entry.filePath) !== entry.mtimeMs) {
      return false;
    }
  }
  return true;
}

function trackFileMtime(tracker: Map<string, number>, filePath: string, mtimeOverride?: number): void {
  if (!tracker.has(filePath)) {
    tracker.set(filePath, mtimeOverride ?? safeStatMtime(filePath));
  }
}

function toTrackedFiles(tracker: ReadonlyMap<string, number>): readonly TrackedFileMtime[] {
  const out: TrackedFileMtime[] = [];
  for (const [filePath, mtimeMs] of tracker.entries()) {
    out.push({ filePath, mtimeMs });
  }
  return out;
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function extractStreakTeamsFromSquads(
  squads: LeagueSquadsFile,
): StreakCandidateTeamParsed[] {
  const out: StreakCandidateTeamParsed[] = [];
  for (const team of squads.teams) {
    if (!isSafePublicLabel(team.teamName)) continue;
    const withLogs = team.players.filter(
      (p) => Array.isArray(p.recentGames) && p.recentGames.length >= 3,
    );
    if (withLogs.length > 0) {
      out.push({
        teamId: team.teamId,
        teamSlug: team.teamSlug,
        teamName: team.teamName,
        players: withLogs,
      });
    }
  }
  return out;
}

function readStreakCandidateTeams(
  root: string,
  league: string,
  fileTracker: Map<string, number>,
): readonly StreakCandidateTeamParsed[] {
  const squadsPath = path.join(root, league, "squads.json");
  const mtimeMs = safeStatMtime(squadsPath);
  trackFileMtime(fileTracker, squadsPath, mtimeMs);
  if (mtimeMs === 0) {
    squadsRecentLogMetaCache.delete(squadsPath);
    return [];
  }
  const fullCached = peekCachedLeagueSquads(league, root, mtimeMs);
  const diskMap = getSquadsHasLogsDiskMap(root);
  const recordDiskHasLogs = (hasLogs: boolean): void => {
    if (!diskMap) return;
    const prev = diskMap[league];
    if (!prev || prev.mtimeMs !== mtimeMs || prev.hasLogs !== hasLogs) {
      diskMap[league] = { mtimeMs, hasLogs };
      squadsHasLogsDiskDirty = true;
    }
  };
  if (fullCached && fullCached.mtimeMs === mtimeMs) {
    if (!fullCached.data) {
      recordDiskHasLogs(false);
      return [];
    }
    const out = extractStreakTeamsFromSquads(fullCached.data);
    recordDiskHasLogs(out.length > 0);
    return out;
  }
  const cachedMeta = squadsRecentLogMetaCache.get(squadsPath);
  if (cachedMeta && cachedMeta.mtimeMs === mtimeMs) {
    return cachedMeta.hasLogs ? cachedMeta.teams : [];
  }
  const diskEntry = diskMap?.[league];
  if (diskEntry && diskEntry.mtimeMs === mtimeMs && !diskEntry.hasLogs) {
    squadsRecentLogMetaCache.set(squadsPath, { mtimeMs, hasLogs: false, teams: [] });
    return [];
  }
  try {
    if (diskEntry && diskEntry.mtimeMs === mtimeMs && diskEntry.hasLogs) {
      const loaded = loadCachedLeagueSquads(league, root);
      if (loaded) {
        const candidateTeams = extractStreakTeamsFromSquads(loaded);
        const hasLogs = candidateTeams.length > 0;
        squadsRecentLogMetaCache.set(squadsPath, { mtimeMs, hasLogs, teams: candidateTeams });
        recordDiskHasLogs(hasLogs);
        return candidateTeams;
      }
    }
    const rawText = fs.readFileSync(squadsPath, "utf8");
    if (!rawText.includes('"dateIso"')) {
      squadsRecentLogMetaCache.set(squadsPath, { mtimeMs, hasLogs: false, teams: [] });
      recordDiskHasLogs(false);
      return [];
    }
    const { data: parsedSquads, raw: rawJson } = parseAndCacheLeagueSquadsFromText(
      league,
      root,
      mtimeMs,
      rawText,
    );
    if (parsedSquads) {
      const candidateTeams = extractStreakTeamsFromSquads(parsedSquads);
      const hasLogs = candidateTeams.length > 0;
      squadsRecentLogMetaCache.set(squadsPath, { mtimeMs, hasLogs, teams: candidateTeams });
      recordDiskHasLogs(hasLogs);
      return candidateTeams;
    }
    if (!isRecordObject(rawJson) || !Array.isArray(rawJson.teams)) {
      squadsRecentLogMetaCache.set(squadsPath, { mtimeMs, hasLogs: false, teams: [] });
      recordDiskHasLogs(false);
      return [];
    }
    const candidateTeams: StreakCandidateTeamParsed[] = [];
    for (const rawTeam of rawJson.teams) {
      if (!isRecordObject(rawTeam)) continue;
      const teamName = typeof rawTeam.teamName === "string" ? rawTeam.teamName : "";
      const teamSlug = typeof rawTeam.teamSlug === "string" ? rawTeam.teamSlug : "";
      const teamId = typeof rawTeam.teamId === "string" ? rawTeam.teamId : "";
      if (!teamName || !teamSlug || !teamId || !isSafePublicLabel(teamName)) continue;
      const players = Array.isArray(rawTeam.players) ? rawTeam.players : null;
      if (!players) continue;
      const parsedPlayersWithLogs: ParsedSquadPlayer[] = [];
      for (const rp of players) {
        if (!isRecordObject(rp)) continue;
        if (Array.isArray(rp.recentGames) && rp.recentGames.length >= 3 && isValidSquadPlayerEntry(rp)) {
          parsedPlayersWithLogs.push(rp);
        }
      }
      if (parsedPlayersWithLogs.length > 0) {
        candidateTeams.push({
          teamId,
          teamSlug,
          teamName,
          players: parsedPlayersWithLogs,
        });
      }
    }
    const hasLogs = candidateTeams.length > 0;
    squadsRecentLogMetaCache.set(squadsPath, {
      mtimeMs,
      hasLogs,
      teams: candidateTeams,
    });
    recordDiskHasLogs(hasLogs);
    return candidateTeams;
  } catch (err) {
    void err;
    squadsRecentLogMetaCache.set(squadsPath, { mtimeMs, hasLogs: false, teams: [] });
    return [];
  }
}

export function readSquadsFile(root: string, league: string): LeagueSquadsFile | null {
  return loadCachedLeagueSquads(league, root);
}

export interface LeagueInjuryLookupEntry {
  readonly status: string;
  readonly detail: string | null;
}

const leagueInjuriesCache = new Map<
  string,
  { readonly mtimeMs: number; readonly map: ReadonlyMap<string, LeagueInjuryLookupEntry> }
>();

function safeOptionalPublicLabel(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || !isSafePublicLabel(trimmed)) return null;
  return trimmed;
}

export function readLeagueInjuriesMap(
  root: string,
  league: string,
): ReadonlyMap<string, LeagueInjuryLookupEntry> {
  const injPath = path.join(root, league, "injuries.json");
  const mtimeMs = safeStatMtime(injPath);
  if (mtimeMs === 0) {
    leagueInjuriesCache.delete(injPath);
    return new Map<string, LeagueInjuryLookupEntry>();
  }
  try {
    const cached = leagueInjuriesCache.get(injPath);
    if (cached && cached.mtimeMs === mtimeMs) {
      return cached.map;
    }
    const raw = loadCachedLeagueInjuriesRaw(league, root);
    const map = new Map<string, LeagueInjuryLookupEntry>();
    for (const entry of raw?.entries ?? []) {
      const playerName = entry?.player?.trim();
      const teamId = entry?.teamId?.trim();
      const status = entry?.status?.trim();
      if (!playerName || !teamId || !status) continue;
      const pNorm = normKey(playerName);
      if (!pNorm) continue;
      const record: LeagueInjuryLookupEntry = {
        status,
        detail: safeOptionalPublicLabel(entry.detail),
      };
      const canonTeam = cleanTeamRouteSlug(teamId);
      const rawTeam = teamSlugFromId(teamId);
      if (canonTeam) map.set(`${canonTeam}|${pNorm}`, record);
      if (rawTeam) map.set(`${rawTeam}|${pNorm}`, record);
    }
    leagueInjuriesCache.set(injPath, { mtimeMs, map });
    return map;
  } catch (err) {
    void err;
    return new Map<string, LeagueInjuryLookupEntry>();
  }
}

function lookupLeagueInjury(
  injMap: ReadonlyMap<string, LeagueInjuryLookupEntry>,
  teamSlugs: readonly (string | null | undefined)[],
  playerName: string,
): LeagueInjuryLookupEntry | undefined {
  if (injMap.size === 0) return undefined;
  const pNorm = normKey(playerName);
  if (!pNorm) return undefined;
  for (const rawTeam of teamSlugs) {
    if (!rawTeam) continue;
    const canon = cleanTeamRouteSlug(rawTeam);
    if (canon) {
      const hit = injMap.get(`${canon}|${pNorm}`);
      if (hit) return hit;
    }
    const lower = teamSlugFromId(rawTeam);
    if (lower) {
      const hit = injMap.get(`${lower}|${pNorm}`);
      if (hit) return hit;
    }
  }
  return undefined;
}

function readSnapshotFile(root: string, league: string): LeagueSnapshot | null {
  if (root === resolveSnapshotsRoot() && isProductLeague(league)) {
    return loadRawLeagueSnapshot(league);
  }
  const snapPath = path.join(root, league, "latest.json");
  const mtimeMs = safeStatMtime(snapPath);
  if (mtimeMs === 0) {
    snapshotFileCache.delete(snapPath);
    return null;
  }
  const cached = snapshotFileCache.get(snapPath);
  if (cached && cached.mtimeMs === mtimeMs) {
    return cached.data;
  }
  try {
    const parsed = LeagueSnapshotSchema.safeParse(
      JSON.parse(fs.readFileSync(snapPath, "utf8")),
    );
    const data = parsed.success ? parsed.data : null;
    snapshotFileCache.set(snapPath, { mtimeMs, data });
    return data;
  } catch (err) {
    void err;
    snapshotFileCache.set(snapPath, { mtimeMs, data: null });
    return null;
  }
}

function mapBridgeStatKeyToCode(statKey: NbaGuardedPlayerProp["statKey"]): NbaPropStatCode | null {
  if (statKey === "pts") return "PTS";
  if (statKey === "reb") return "REB";
  if (statKey === "ast") return "AST";
  if (statKey === "tpm") return "3PM";
  return null;
}

function extractPlayerMinutesMeta(
  player: LeagueSquadsFile["teams"][number]["players"][number],
  sport: PlatformSport,
): { avgMinutes: number | null; minMinutesGuard: boolean; sampleGames: number } {
  const logs = player.recentGames ?? [];
  const logMins = logs
    .map((g) => {
      const hit = g.stats.find((s) => {
        const lbl = s.label.trim().toUpperCase();
        return lbl === "MIN" || lbl === "MINS" || lbl === "MINUTOS";
      });
      return hit ? parseNumericStat(hit.value) : null;
    })
    .filter((v): v is number => v !== null);

  const seasonMinMetric = player.seasonMetrics?.find((m) => {
    const k = m.key.trim().toLowerCase();
    const l = m.label.trim().toUpperCase();
    return k === "min" || l === "MIN" || k === "min_per_game" || k === "mpg";
  });
  const seasonGpMetric = player.seasonMetrics?.find((m) => {
    const k = m.key.trim().toLowerCase();
    const l = m.label.trim().toUpperCase();
    return k === "gp" || l === "JJ" || l === "PJ";
  });

  const seasonGp =
    (seasonGpMetric ? parseNumericStat(seasonGpMetric.value) : null) ??
    player.stats.appearances;
  const avgFromLogs =
    logMins.length > 0
      ? round1(logMins.reduce((a, b) => a + b, 0) / logMins.length)
      : null;
  const seasonMinPerGame = normalizeSeasonMinutesPerGame(
    sport,
    seasonMinMetric,
    seasonGp,
    avgFromLogs,
  );

  if (sport === "basketball") {
    const avgMinutes = logMins.length >= 3 ? avgFromLogs : (seasonMinPerGame ?? avgFromLogs);
    const sampleGames = Math.max(logMins.length, Math.round(seasonGp));
    const qualifiedLogs = logMins.filter((m) => m >= NBA_MIN_MINUTES_PER_GAME).length;
    const totalSampleMin =
      logMins.length > 0
        ? logMins.reduce((a, b) => a + b, 0)
        : avgMinutes !== null && sampleGames > 0
          ? avgMinutes * sampleGames
          : 0;
    const minMinutesGuard =
      avgMinutes !== null &&
      avgMinutes >= NBA_MIN_MINUTES_PER_GAME &&
      sampleGames >= 3 &&
      totalSampleMin >= FOOTBALL_MIN_MINUTES &&
      (logMins.length < 3 || qualifiedLogs >= 3);
    return { avgMinutes, minMinutesGuard, sampleGames };
  }

  const avgMinutes = avgFromLogs ?? seasonMinPerGame;
  if (logMins.length > 0) {
    const qualifiedCount = logMins.filter((m) => m >= FOOTBALL_MIN_MINUTES).length;
    const minMinutesGuard =
      qualifiedCount >= 3 &&
      avgFromLogs !== null &&
      avgFromLogs >= FOOTBALL_MIN_MINUTES;
    return { avgMinutes: avgFromLogs, minMinutesGuard, sampleGames: qualifiedCount };
  }

  if (seasonMinPerGame !== null) {
    const sampleGames = Math.max(0, Math.round(seasonGp));
    const minMinutesGuard =
      seasonMinPerGame >= FOOTBALL_MIN_MINUTES && sampleGames >= 3;
    return { avgMinutes: seasonMinPerGame, minMinutesGuard, sampleGames };
  }

  const apps = player.stats.appearances;
  if (sport === "football") {
    return { avgMinutes: null, minMinutesGuard: false, sampleGames: apps };
  }

  const starts = Math.max(0, apps - player.stats.subIns);
  const starterRatio = apps > 0 ? starts / apps : 0;
  const minMinutesGuard = apps >= 3 && (starts >= 3 || starterRatio >= 0.5);
  return { avgMinutes, minMinutesGuard, sampleGames: apps };
}

function classifyRigorFromAvgYellow(avgYellow: number | null | undefined): string | null {
  if (avgYellow == null || !Number.isFinite(avgYellow)) return null;
  if (avgYellow >= 4.6) return "Estricto";
  if (avgYellow <= 3.6) return "Permisivo";
  return "Promedio";
}

function findLineupStatusInSnapshot(
  snapshot: LeagueSnapshot | null,
  gameId: string,
  teamSlug: string,
  playerName: string,
  resolvedGame?: LeagueSnapshot["games"][number] | null,
): "confirmed" | "probable" | null {
  if (!snapshot) return null;
  const game = resolvedGame !== undefined ? resolvedGame : snapshot.games.find((g) => g.id === gameId);
  const lineups = snapshot.analyses[gameId]?.lineups;
  if (!game || !lineups) return null;

  const targetTeam = teamSlug.trim().toLowerCase();
  const isHome = teamSlugFromId(game.home.id) === targetTeam;
  const isAway = teamSlugFromId(game.away.id) === targetTeam;
  if (!isHome && !isAway) return null;

  const starters = isHome ? lineups.home.starters : lineups.away.starters;
  const pKey = normKey(playerName);
  const pLast = pKey.split(" ").pop() ?? "";
  const matched = starters.some((s) => {
    const sKey = normKey(s.name);
    if (!sKey) return false;
    if (sKey === pKey) return true;
    const sLast = sKey.split(" ").pop() ?? "";
    return pLast.length >= 5 && pLast === sLast;
  });
  if (!matched) return null;
  return lineups.status === "confirmed" ? "confirmed" : "probable";
}

function extractRefereeSummaryFromSnapshot(
  snapshot: LeagueSnapshot | null,
  gameId: string,
  resolvedGame?: LeagueSnapshot["games"][number] | null,
): PropsLabRefereeSummary | null {
  if (!snapshot) return null;
  const game = resolvedGame !== undefined ? resolvedGame : snapshot.games.find((g) => g.id === gameId);
  const ctx = snapshot.analyses[gameId]?.matchContext;
  const refName = (game?.referee ?? ctx?.referee ?? "").trim();
  if (!refName) return null;
  const stats = ctx?.refereeStats;
  const avgYellow = stats?.avgYellow ?? null;
  const avgFouls = stats?.avgFouls ?? null;
  if (avgYellow === null && avgFouls === null) return null;
  return {
    name: refName,
    avgYellow,
    avgFouls,
    rigorLabel: classifyRigorFromAvgYellow(avgYellow),
  };
}

export interface RivalDefenseContextEntry {
  readonly opponentName: string;
  readonly defenseRank: number;
  readonly leagueSize: number;
  readonly ebLabel: string;
}

const rivalDefenseLeagueCache = new Map<
  string,
  {
    readonly tableRef: ReturnType<typeof buildLeagueDefenseSummary>;
    readonly entries: ReadonlyArray<readonly [string, RivalDefenseContextEntry]>;
  }
>();

export function buildRivalDefenseIndexCached(
  leagues: readonly string[],
): Readonly<Record<string, RivalDefenseContextEntry>> {
  const index: Record<string, RivalDefenseContextEntry> = {};
  const seen = new Set<string>();

  for (const league of leagues) {
    if (seen.has(league)) continue;
    seen.add(league);
    const table = buildLeagueDefenseSummary(league);
    if (!table || table.teams.length === 0) continue;

    const cached = rivalDefenseLeagueCache.get(league);
    if (cached && cached.tableRef === table) {
      for (const [k, v] of cached.entries) {
        index[k] = v;
      }
      continue;
    }

    const entries: Array<readonly [string, RivalDefenseContextEntry]> = [];
    for (const row of table.teams) {
      const conceded = row.goalsAgainstPerGame;
      const ebLabel =
        table.sport === "basketball"
          ? conceded !== null
            ? `Rival permite ${conceded.toFixed(1)} pts/p`
            : `Defensa rival ${row.defenseRank}.º de ${table.leagueSize}`
          : conceded !== null
            ? `Rival cede ${conceded.toFixed(2)} goles/p`
            : `Defensa rival ${row.defenseRank}.º de ${table.leagueSize}`;

      const key = `${league}:${row.teamSlug.toLowerCase()}`;
      const value: RivalDefenseContextEntry = {
        opponentName: row.shortName || row.name,
        defenseRank: row.defenseRank,
        leagueSize: table.leagueSize,
        ebLabel,
      };
      entries.push([key, value]);
      index[key] = value;
    }
    rivalDefenseLeagueCache.set(league, { tableRef: table, entries });
  }

  return index;
}

interface ExplorerStreakCacheEntry {
  readonly at: number;
  readonly root: string;
  readonly cappedAt: number;
  readonly trackedFiles: readonly TrackedFileMtime[];
  readonly items: readonly ExplorerStreakCard[];
}

let cachedExplorer: ExplorerStreakCacheEntry | null = null;
const EXPLORER_TTL_MS = 10 * 60_000;

export function hasWarmPlayerPropStreakCache(
  maxCards = 36,
  nowMs: number = Date.now(),
): boolean {
  const targetPoolCap = Math.max(48, maxCards);
  return Boolean(
    cachedExplorer &&
      cachedExplorer.cappedAt >= targetPoolCap &&
      nowMs - cachedExplorer.at < EXPLORER_TTL_MS,
  );
}

export function clearPropsExplorerCachesForTests(): void {
  cachedExplorer = null;
  squadsRecentLogMetaCache.clear();
  snapshotFileCache.clear();
  leagueInjuriesCache.clear();
  rivalDefenseLeagueCache.clear();
  squadsHasLogsDiskCache = null;
  squadsHasLogsDiskDirty = false;
  clearSnapshotSidecarsCachesForTests();
}

registerPropsExplorerCacheClearer(clearPropsExplorerCachesForTests);

export function loadPlayerPropStreakCards(maxCards = 36): ExplorerStreakCard[] {
  const now = Date.now();
  const root = resolveSnapshotsRoot();
  const targetPoolCap = Math.max(48, maxCards);
  if (
    cachedExplorer &&
    cachedExplorer.root === root &&
    cachedExplorer.cappedAt >= targetPoolCap &&
    now - cachedExplorer.at < EXPLORER_TTL_MS &&
    areTrackedFilesFresh(cachedExplorer.trackedFiles)
  ) {
    return cachedExplorer.items.slice(0, maxCards);
  }

  const fileTracker = new Map<string, number>();
  trackFileMtime(fileTracker, path.join(root, "nba", "injuries.json"));
  trackFileMtime(fileTracker, path.join(root, "nba", "player-props.json"));

  const cards: ExplorerStreakCard[] = [];
  const seenCardIds = new Set<string>();

  const nbaInjuries = loadNbaInjuriesBridge();
  const nbaInjuryByKey = new Map<string, NbaRealInjuryBridgeItem>();
  for (const inj of nbaInjuries) {
    nbaInjuryByKey.set(`${inj.teamSlug}|${normKey(inj.player)}`, inj);
  }

  const nbaBridgeProps = loadNbaGuardedPropsBridge({ injuries: nbaInjuries });
  if (nbaBridgeProps.length > 0) {
    const grouped = new Map<
      string,
      {
        player: string;
        teamSlug: string;
        teamName: string;
        position: string;
        avgMinutes: number | null;
        availabilityStatus: "available" | "doubtful";
        series: PropMetricSeries[];
      }
    >();

    for (const bp of nbaBridgeProps) {
      if (!isSafePublicLabel(bp.player) || !isSafePublicLabel(bp.teamName)) continue;
      const code = mapBridgeStatKeyToCode(bp.statKey);
      if (!code || bp.last10.length < 3) continue;
      const gKey = `${bp.teamSlug}|${normKey(bp.player)}`;
      const bucket = grouped.get(gKey) ?? {
        player: bp.player,
        teamSlug: bp.teamSlug,
        teamName: bp.teamName,
        position: bp.position,
        avgMinutes: bp.avgMinutes,
        availabilityStatus: bp.availabilityStatus,
        series: [],
      };
      if (!bucket.series.some((s) => s.key === code.toLowerCase())) {
        const bounds = defaultLineFromValues(bp.last10);
        bucket.series.push({
          key: code.toLowerCase(),
          label: code,
          unit: code.toLowerCase(),
          defaultLine: bp.baseLine,
          minLine: bounds.minLine,
          maxLine: bounds.maxLine,
          step: code === "PTS" ? 1 : 0.5,
          points: bp.last10
            .slice()
            .reverse()
            .map((value, idx) => ({
              label: `#${idx + 1}`,
              value,
            })),
        });
      }
      grouped.set(gKey, bucket);
    }

    const nbaLeagueId: LeagueId = asLeagueId("nba");
    let nbaBridgeCount = 0;
    for (const item of grouped.values()) {
      if (item.series.length === 0) continue;
      const playerSlug = slugifyPlayerName(item.player);
      if (!playerExistsInSnapshots("nba", item.teamSlug, playerSlug)) continue;
      const id = `nba:${item.teamSlug}:${playerSlug}`;
      if (seenCardIds.has(id)) continue;
      seenCardIds.add(id);
      cards.push({
        id,
        sport: "basketball",
        league: nbaLeagueId,
        leagueLabel: COMPETITION_BY_ID["nba"]?.label ?? "NBA",
        playerName: item.player,
        teamName: item.teamName,
        teamSlug: item.teamSlug,
        positionLabel: item.position,
        series: item.series.slice(0, 4),
        playerHref: canonicalPlayerHref(nbaLeagueId, item.teamSlug, playerSlug),
        avgMinutes: item.avgMinutes,
        minMinutesGuard: true,
        availabilityStatus: item.availabilityStatus,
      });
      nbaBridgeCount += 1;
      if (nbaBridgeCount >= 8) break;
    }
  }

  const prioritizedLeagues: readonly ProductLeague[] = [
    "nba",
    "nfl",
    "mlb",
    "nhl",
    "liga-mx",
    "premier-league",
    "laliga",
    "champions-league",
    "mls",
    ...PRODUCT_LEAGUES,
  ];
  const seenLeagues = new Set<string>();

  for (const lg of prioritizedLeagues) {
    if (seenLeagues.has(lg)) continue;
    seenLeagues.add(lg);
    const candidateTeams = readStreakCandidateTeams(root, lg, fileTracker);
    if (candidateTeams.length === 0) continue;

    let perLeagueCount = 0;
    const leagueId: LeagueId = asLeagueId(lg);
    const sport = sportForLeague(lg);
    const leagueLabel = COMPETITION_BY_ID[lg]?.label ?? lg;
    const prefLabels = METRIC_PRIORITY[sport] ?? [];

    trackFileMtime(fileTracker, path.join(root, lg, "injuries.json"));
    const leagueInjMap = readLeagueInjuriesMap(root, lg);

    for (const team of candidateTeams) {
      for (const player of team.players) {
        if (!isSafePublicLabel(player.name)) continue;
        const leagueInj = lookupLeagueInjury(
          leagueInjMap,
          [team.teamSlug, team.teamId],
          player.name,
        );
        const nbaInj =
          lg === "nba"
            ? nbaInjuryByKey.get(`${team.teamSlug.toLowerCase()}|${normKey(player.name)}`)
            : undefined;
        const reportedStatus = nbaInj?.status ?? leagueInj?.status ?? null;
        if (
          isHardBlockedAvailabilityV6(player.availability, reportedStatus) ||
          isHardBlockedAvailabilityV6(null, leagueInj?.status)
        ) {
          continue;
        }

        const logs = player.recentGames;
        if (!logs || logs.length < 3) continue;

        const minutesMeta = extractPlayerMinutesMeta(player, sport);
        if ((sport === "football" || sport === "basketball") && !minutesMeta.minMinutesGuard) {
          continue;
        }

        const id = `${lg}:${team.teamSlug}:${player.slug}`;
        if (seenCardIds.has(id)) continue;

        const parsedLogs: Array<{
          readonly label: string;
          readonly opponent: string;
          readonly date: string;
          readonly minVal: number | null;
          readonly xgVal: number | null;
          readonly isHome?: boolean;
          readonly byLabel: Map<string, number>;
        }> = [];
        const allLabelSet = new Set<string>();

        for (let idx = logs.length - 1; idx >= 0; idx -= 1) {
          const g = logs[idx]!;
          let minVal: number | null = null;
          let xgVal: number | null = null;
          const byLabel = new Map<string, number>();

          for (const st of g.stats) {
            const rawLbl = st.label;
            const upperLbl = rawLbl.trim().toUpperCase();
            if (minVal === null && (upperLbl === "MIN" || upperLbl === "MINS" || upperLbl === "MINUTOS")) {
              minVal = parseNumericStat(st.value);
            }
            if (sport === "football" && xgVal === null && upperLbl === "XG") {
              xgVal = parseNumericStat(st.value);
            }
            const parsedVal = parseNumericStat(st.value);
            if (parsedVal !== null) {
              if (!byLabel.has(rawLbl)) {
                byLabel.set(rawLbl, parsedVal);
              }
              if (!NON_PROP_STAT_LABELS.has(upperLbl)) {
                allLabelSet.add(rawLbl);
              }
            } else if (!NON_PROP_STAT_LABELS.has(upperLbl)) {
              allLabelSet.add(rawLbl);
            }
          }

          if (sport === "football" && (minVal === null || minVal < FOOTBALL_MIN_MINUTES)) {
            continue;
          }
          if (sport === "basketball" && (minVal === null || minVal < NBA_MIN_MINUTES_PER_GAME)) {
            continue;
          }

          parsedLogs.push({
            label: (g.opponentAbbr ?? g.opponent).slice(0, 8),
            opponent: g.opponent,
            date: g.dateIso,
            minVal,
            xgVal,
            ...(g.isHome === true || g.isHome === false ? { isHome: g.isHome } : {}),
            byLabel,
          });
        }

        if (parsedLogs.length < 3) continue;

        const statLabels = Array.from(allLabelSet);
        const fallbackLabels =
          statLabels.length > 0
            ? statLabels
            : Array.from(new Set(logs.flatMap((g) => g.stats.map((s) => s.label))));
        const orderedLabels = [
          ...prefLabels.filter((lbl) => fallbackLabels.includes(lbl)),
          ...fallbackLabels.filter((lbl) => !prefLabels.includes(lbl)),
        ].slice(0, 6);

        const series: PropMetricSeries[] = [];
        for (const lbl of orderedLabels) {
          const pts: Array<{
            label: string;
            opponent: string;
            date: string;
            value: number;
            minutes?: number;
            xg?: number;
            isHome?: boolean;
          }> = [];
          for (const pl of parsedLogs) {
            const val = pl.byLabel.get(lbl);
            if (val === undefined) continue;
            pts.push({
              label: pl.label,
              opponent: pl.opponent,
              date: pl.date,
              value: val,
              ...(pl.minVal !== null ? { minutes: Math.round(pl.minVal) } : {}),
              ...(pl.xgVal !== null ? { xg: pl.xgVal } : {}),
              ...(pl.isHome !== undefined ? { isHome: pl.isHome } : {}),
            });
          }

          if (pts.length < 3) continue;
          const values = pts.map((p) => p.value);
          if (Math.max(...values) <= 0) continue;
          const bounds = defaultLineFromValues(values);
          series.push({
            key: lbl.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
            label: lbl,
            unit: lbl.toLowerCase(),
            defaultLine: bounds.defaultLine,
            minLine: bounds.minLine,
            maxLine: bounds.maxLine,
            step: bounds.step,
            points: pts,
          });
        }

        if (series.length === 0) continue;
        seenCardIds.add(id);

        cards.push({
          id,
          sport,
          league: leagueId,
          leagueLabel,
          playerName: player.name,
          teamName: team.teamName,
          teamSlug: team.teamSlug,
          photoKey: player.photoKey && resolvePersonPhotoUrl(player.photoKey) ? player.photoKey : null,
          positionLabel: player.positionLabel,
          series,
          playerHref: canonicalPlayerHref(leagueId, team.teamSlug, player.slug),
          avgMinutes: minutesMeta.avgMinutes,
          minMinutesGuard: minutesMeta.minMinutesGuard,
          availabilityStatus: isDoubtfulAvailabilityV6(player.availability, reportedStatus)
            ? "doubtful"
            : "available",
        });
        perLeagueCount += 1;
        if (perLeagueCount >= 6) break;
      }
      if (perLeagueCount >= 6) break;
    }

    if (cards.length >= targetPoolCap) break;
  }

  flushSquadsHasLogsDiskMap(root);
  cachedExplorer = {
    at: now,
    root,
    cappedAt: targetPoolCap,
    trackedFiles: toTrackedFiles(fileTracker),
    items: cards,
  };
  return cards.slice(0, maxCards);
}

function lineStepAndSpanForUsMetric(
  sport: UsPropsSportV6,
  metric: string,
): { readonly step: number; readonly span: number } {
  if (sport === "nfl" && metric === "YDS") return { step: 5, span: 25 };
  if (sport === "nfl" && (metric === "ATT" || metric === "CMP" || metric === "CAR")) {
    return { step: 1, span: 5 };
  }
  if (sport === "nba" && metric === "PTS") return { step: 1, span: 5 };
  return { step: 0.5, span: 2.5 };
}

interface StructuredPropsCacheEntry {
  readonly at: number;
  readonly trackedFiles: readonly TrackedFileMtime[];
  readonly items: readonly PropsLabPlayerPropItem[];
}

const STRUCTURED_PROPS_TTL_MS = 5 * 60_000;
const MAX_STRUCTURED_ENTRIES_PER_REF = 16;
const NO_BASE_PROPS_REF: readonly PlayerPropItem[] = Object.freeze([]);
const structuredPropsWeakMemo = new WeakMap<
  readonly PlayerPropItem[],
  Map<string, StructuredPropsCacheEntry>
>();

function fingerprintBaseProps(baseProps: readonly PlayerPropItem[] | undefined): string {
  if (!baseProps || baseProps.length === 0) return "0";
  const first = baseProps[0]!;
  const last = baseProps[baseProps.length - 1]!;
  return `${baseProps.length}|${first.id}:${first.gameId}:${first.baseLine}:${first.projectionMean}:${first.projectionSd}|${last.id}:${last.gameId}:${last.baseLine}:${last.projectionMean}:${last.projectionSd}`;
}

export function loadStructuredPlayerProps(options: {
  fullAccess: boolean;
  baseProps?: readonly PlayerPropItem[];
  maxItems?: number;
}): PropsLabPlayerPropItem[] {
  if (!options.fullAccess) {
    return [];
  }

  const maxItems = options.maxItems ?? 120;
  const root = resolveSnapshotsRoot();
  const now = Date.now();
  const refKey = options.baseProps ?? NO_BASE_PROPS_REF;
  const cacheKey = `${options.fullAccess ? "full" : "visitor"}|${root}|${maxItems}|${fingerprintBaseProps(options.baseProps)}`;
  const refMap = structuredPropsWeakMemo.get(refKey);
  const cached = refMap?.get(cacheKey);
  if (
    cached &&
    now - cached.at < STRUCTURED_PROPS_TTL_MS &&
    areTrackedFilesFresh(cached.trackedFiles)
  ) {
    return cached.items.slice();
  }

  const fileTracker = new Map<string, number>();
  trackFileMtime(fileTracker, path.join(root, "nba", "latest.json"));
  trackFileMtime(fileTracker, path.join(root, "nba", "squads.json"));
  trackFileMtime(fileTracker, path.join(root, "nba", "injuries.json"));
  trackFileMtime(fileTracker, path.join(root, "nba", "player-props.json"));

  const out: PropsLabPlayerPropItem[] = [];
  const seenIds = new Set<string>();

  const nbaLeagueId: LeagueId = asLeagueId("nba");
  const nbaLeagueLabel = COMPETITION_BY_ID["nba"]?.label ?? "NBA";
  const nbaSnapshot = readSnapshotFile(root, "nba");
  const nbaSquads = readSquadsFile(root, "nba");
  const nbaInjuries = loadNbaInjuriesBridge();
  const nbaInjuryByKey = new Map<string, NbaRealInjuryBridgeItem>();
  for (const inj of nbaInjuries) {
    nbaInjuryByKey.set(`${inj.teamSlug}|${normKey(inj.player)}`, inj);
  }

  const upcomingNbaGames = (nbaSnapshot?.games ?? []).filter(
    (g) => g.status === "scheduled" || g.status === "in_progress",
  );
  const upcomingNbaByTeam = new Map<
    string,
    { gameId: string; matchLabel: string; kickoffLocal: string; opponentShort: string }
  >();
  for (const g of upcomingNbaGames) {
    const hSlug = teamSlugFromId(g.home.id);
    const aSlug = teamSlugFromId(g.away.id);
    const matchLabel = `${g.away.shortName} @ ${g.home.shortName}`;
    const kickoffLocal = formatKickoffMx(g.startTime);
    if (!upcomingNbaByTeam.has(hSlug)) {
      upcomingNbaByTeam.set(hSlug, {
        gameId: g.id,
        matchLabel,
        kickoffLocal,
        opponentShort: g.away.shortName,
      });
    }
    if (!upcomingNbaByTeam.has(aSlug)) {
      upcomingNbaByTeam.set(aSlug, {
        gameId: g.id,
        matchLabel,
        kickoffLocal,
        opponentShort: g.home.shortName,
      });
    }
  }

  const nbaPlayerSlugByKey = new Map<string, string>();
  if (nbaSquads) {
    for (const team of nbaSquads.teams) {
      for (const p of team.players) {
        nbaPlayerSlugByKey.set(`${team.teamSlug.toLowerCase()}|${normKey(p.name)}`, p.slug);
      }
    }
  }

  const guardedNbaBridge = loadNbaGuardedPropsBridge({ injuries: nbaInjuries });
  for (const bp of guardedNbaBridge) {
    if (!isSafePublicLabel(bp.player) || !isSafePublicLabel(bp.teamName)) continue;
    const code = mapBridgeStatKeyToCode(bp.statKey);
    if (!code) continue;
    const matchInfo = upcomingNbaByTeam.get(bp.teamSlug.toLowerCase());
    if (!matchInfo) continue;

    const pSlug =
      nbaPlayerSlugByKey.get(`${bp.teamSlug.toLowerCase()}|${normKey(bp.player)}`) ??
      slugifyPlayerName(bp.player);
    if (!playerExistsInSnapshots("nba", bp.teamSlug, pSlug)) continue;
    const id = `nba-prop:${matchInfo.gameId}:${bp.teamSlug}:${pSlug}:${code.toLowerCase()}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const isPts = code === "PTS";
    const step = isPts ? 1 : 0.5;
    const span = isPts ? 5 : 2.5;
    const minNote = bp.avgMinutes !== null ? ` · ${bp.avgMinutes.toFixed(1)} min/p` : "";

    out.push({
      id,
      league: nbaLeagueId,
      leagueLabel: nbaLeagueLabel,
      sport: "basketball",
      gameId: matchInfo.gameId,
      matchLabel: matchInfo.matchLabel,
      kickoffLocal: matchInfo.kickoffLocal,
      player: bp.player,
      teamSlug: bp.teamSlug,
      teamName: bp.teamName,
      position: bp.position || "NBA",
      statLabel: NBA_STAT_LABEL_MAP[code],
      statCode: code,
      baseLine: bp.baseLine,
      step,
      minLine: Math.max(0.5, round1(bp.baseLine - span)),
      maxLine: round1(bp.baseLine + span),
      projectionMean: bp.projectionMean,
      projectionSd: Math.max(0.6, bp.projectionSd),
      engineName: "Spacetime Props v6.0",
      marketOverDecimal: bp.fairOverDecimal,
      marketUnderDecimal: bp.fairUnderDecimal,
      hasVerifiedMarketQuote: false,
      last10: bp.last10.slice(0, 10),
      contextNote: `Proyección con sus últimos ${bp.sampleGames} juegos${minNote} contra ${matchInfo.opponentShort}.`,
      avgMinutes: bp.avgMinutes,
      sampleGames: bp.sampleGames,
      minMinutesGuard: true,
      availabilityStatus: bp.availabilityStatus,
      injuryNote: safeOptionalPublicLabel(bp.injuryNote),
      playerHref: canonicalPlayerHref(nbaLeagueId, bp.teamSlug, pSlug),
    });
  }

  if (nbaSquads && upcomingNbaGames.length > 0) {
    const nbaTeamBySlug = new Map<string, LeagueSquadsFile["teams"][number]>();
    for (const team of nbaSquads.teams) {
      nbaTeamBySlug.set(team.teamSlug.toLowerCase(), team);
    }
    let nbaDerivedCount = 0;
    for (const game of upcomingNbaGames.slice(0, 14)) {
      const sides = [
        { slug: teamSlugFromId(game.home.id), opponent: game.away.shortName },
        { slug: teamSlugFromId(game.away.id), opponent: game.home.shortName },
      ];
      const matchLabel = `${game.away.shortName} @ ${game.home.shortName}`;
      const kickoffLocal = formatKickoffMx(game.startTime);

      for (const side of sides) {
        const teamEntry = nbaTeamBySlug.get(side.slug);
        if (!teamEntry || !isSafePublicLabel(teamEntry.teamName)) continue;

        const rankedPlayers = teamEntry.players
          .filter((p) => {
            if (!isSafePublicLabel(p.name)) return false;
            const inj = nbaInjuryByKey.get(`${side.slug}|${normKey(p.name)}`);
            if (isHardBlockedAvailabilityV6(p.availability, inj?.status)) return false;
            const meta = extractPlayerMinutesMeta(p, "basketball");
            return meta.minMinutesGuard;
          })
          .sort((a, b) => {
            const aPts =
              parseNumericStat(
                a.seasonMetrics?.find((m) => m.key === "pts" || m.label === "PTS")?.value ?? "",
              ) ?? 0;
            const bPts =
              parseNumericStat(
                b.seasonMetrics?.find((m) => m.key === "pts" || m.label === "PTS")?.value ?? "",
              ) ?? 0;
            return bPts - aPts;
          })
          .slice(0, 2);

        for (const player of rankedPlayers) {
          const inj = nbaInjuryByKey.get(`${side.slug}|${normKey(player.name)}`);
          const v6Props = evaluateGuardedUsPlayerPropsV6({
            sport: "nba",
            playerName: player.name,
            playerSlug: player.slug,
            teamSlug: teamEntry.teamSlug,
            teamName: teamEntry.teamName,
            positionLabel: player.positionLabel,
            availability: player.availability,
            injuryStatus: inj?.status ?? null,
            injuryNote: safeOptionalPublicLabel(inj?.detail ?? player.injuryDetail),
            seasonMetrics: (player.seasonMetrics ?? []).map((m) => ({
              key: m.key,
              label: m.label,
              value: m.value,
            })),
            recentGames: (player.recentGames ?? []).map((rg) => ({
              stats: rg.stats.map((st) => ({ label: st.label, value: st.value })),
            })),
          });

          for (const prop of v6Props) {
            const id = `nba-prop:${game.id}:${teamEntry.teamSlug}:${player.slug}:${prop.metric.toLowerCase()}`;
            if (seenIds.has(id)) continue;
            seenIds.add(id);

            const { step, span } = lineStepAndSpanForUsMetric("nba", prop.metric);
            const minNote =
              prop.avgMinutes !== null ? ` · ${prop.avgMinutes.toFixed(1)} min/p` : "";

            out.push({
              id,
              league: nbaLeagueId,
              leagueLabel: nbaLeagueLabel,
              sport: "basketball",
              gameId: game.id,
              matchLabel,
              kickoffLocal,
              player: prop.playerName,
              teamSlug: teamEntry.teamSlug,
              teamName: teamEntry.teamName,
              position: player.positionLabel || prop.role,
              statLabel: prop.metricLabelEs,
              statCode: prop.metric,
              baseLine: prop.line,
              step,
              minLine: Math.max(0.5, round1(prop.line - span)),
              maxLine: round1(prop.line + span),
              projectionMean: round2(prop.muAdjusted),
              projectionSd: round2(Math.max(0.6, prop.sdEffective)),
              engineName: "Spacetime Props v6.0",
              marketOverDecimal: prop.fairOverDecimal,
              marketUnderDecimal: prop.fairUnderDecimal,
              hasVerifiedMarketQuote: false,
              last10: [...prop.recentValues],
              contextNote: `Proyecta ${prop.muAdjusted.toFixed(1)} ${prop.unitEs} con ${prop.sampleGames} partidos${minNote} contra ${side.opponent}.`,
              avgMinutes: prop.avgMinutes,
              sampleGames: prop.sampleGames,
              minMinutesGuard: true,
              availabilityStatus: prop.availabilityStatus,
              injuryNote: prop.injuryNote,
              playerHref: canonicalPlayerHref(nbaLeagueId, teamEntry.teamSlug, player.slug),
            });
            nbaDerivedCount += 1;
            if (nbaDerivedCount >= 44) break;
          }
          if (nbaDerivedCount >= 44) break;
        }
        if (nbaDerivedCount >= 44) break;
      }
      if (nbaDerivedCount >= 44) break;
    }
  }

  const extraUsLeagues: ReadonlyArray<{
    readonly league: "mlb" | "nhl" | "nfl";
    readonly sport: PlatformSport;
    readonly maxPerLeague: number;
  }> = [
    { league: "mlb", sport: "baseball", maxPerLeague: 18 },
    { league: "nhl", sport: "ice-hockey", maxPerLeague: 18 },
    { league: "nfl", sport: "american-football", maxPerLeague: 18 },
  ];

  for (const cfg of extraUsLeagues) {
    if (out.length >= maxItems) break;
    trackFileMtime(fileTracker, path.join(root, cfg.league, "squads.json"));
    trackFileMtime(fileTracker, path.join(root, cfg.league, "latest.json"));
    const squads = readSquadsFile(root, cfg.league);
    const snapshot = readSnapshotFile(root, cfg.league);
    if (!squads || !snapshot) continue;

    const upcomingGames = snapshot.games
      .filter((g) => g.status === "scheduled" || g.status === "in_progress")
      .slice(0, 10);
    if (upcomingGames.length === 0) continue;

    trackFileMtime(fileTracker, path.join(root, cfg.league, "injuries.json"));
    const leagueInjMap = readLeagueInjuriesMap(root, cfg.league);
    const leagueId = asLeagueId(cfg.league);
    const leagueLabel = COMPETITION_BY_ID[cfg.league]?.label ?? cfg.league.toUpperCase();
    let leagueAdded = 0;

    const usTeamBySlug = new Map<string, LeagueSquadsFile["teams"][number]>();
    for (const team of squads.teams) {
      const lowerSlug = team.teamSlug.toLowerCase();
      if (!usTeamBySlug.has(lowerSlug)) usTeamBySlug.set(lowerSlug, team);
      const canonSlug = cleanTeamRouteSlug(team.teamSlug);
      if (canonSlug && !usTeamBySlug.has(canonSlug)) usTeamBySlug.set(canonSlug, team);
    }

    for (const game of upcomingGames) {
      const sides = [
        { slug: teamSlugFromId(game.home.id), rawId: game.home.id, opponent: game.away.shortName },
        { slug: teamSlugFromId(game.away.id), rawId: game.away.id, opponent: game.home.shortName },
      ];
      const matchLabel = `${game.away.shortName} @ ${game.home.shortName}`;
      const kickoffLocal = formatKickoffMx(game.startTime);

      for (const side of sides) {
        const teamEntry =
          usTeamBySlug.get(side.slug) ?? usTeamBySlug.get(cleanTeamRouteSlug(side.slug));
        if (!teamEntry || !isSafePublicLabel(teamEntry.teamName)) continue;

        for (const player of teamEntry.players.slice(0, 6)) {
          if (!isSafePublicLabel(player.name)) continue;
          const leagueInj = lookupLeagueInjury(
            leagueInjMap,
            [teamEntry.teamSlug, teamEntry.teamId, side.slug, side.rawId],
            player.name,
          );
          if (isHardBlockedAvailabilityV6(player.availability, leagueInj?.status)) continue;

          const v6Props = evaluateGuardedUsPlayerPropsV6({
            sport: cfg.league,
            playerName: player.name,
            playerSlug: player.slug,
            teamSlug: teamEntry.teamSlug,
            teamName: teamEntry.teamName,
            positionLabel: player.positionLabel,
            availability: player.availability,
            injuryStatus: leagueInj?.status ?? null,
            injuryNote: safeOptionalPublicLabel(leagueInj?.detail ?? player.injuryDetail),
            seasonMetrics: (player.seasonMetrics ?? []).map((m) => ({
              key: m.key,
              label: m.label,
              value: m.value,
            })),
            recentGames: (player.recentGames ?? []).map((rg) => ({
              stats: rg.stats.map((st) => ({ label: st.label, value: st.value })),
            })),
          });

          for (const prop of v6Props.slice(0, 2)) {
            const id = `${cfg.league}-prop:${game.id}:${teamEntry.teamSlug}:${player.slug}:${prop.metric.toLowerCase()}`;
            if (seenIds.has(id)) continue;
            seenIds.add(id);

            const { step, span } = lineStepAndSpanForUsMetric(cfg.league, prop.metric);
            out.push({
              id,
              league: leagueId,
              leagueLabel,
              sport: cfg.sport,
              gameId: game.id,
              matchLabel,
              kickoffLocal,
              player: prop.playerName,
              teamSlug: teamEntry.teamSlug,
              teamName: teamEntry.teamName,
              position: player.positionLabel || prop.role,
              statLabel: prop.metricLabelEs,
              statCode: prop.metric,
              baseLine: prop.line,
              step,
              minLine: Math.max(0.5, round1(prop.line - span)),
              maxLine: round1(prop.line + span),
              projectionMean: round2(prop.muAdjusted),
              projectionSd: round2(Math.max(0.5, prop.sdEffective)),
              engineName: "Spacetime Props v6.0",
              marketOverDecimal: prop.fairOverDecimal,
              marketUnderDecimal: prop.fairUnderDecimal,
              hasVerifiedMarketQuote: false,
              last10: [...prop.recentValues],
              contextNote: `Proyecta ${prop.muAdjusted.toFixed(1)} ${prop.unitEs} con ${prop.sampleGames} partidos contra ${side.opponent}.`,
              avgMinutes: prop.avgMinutes,
              sampleGames: prop.sampleGames,
              minMinutesGuard: true,
              availabilityStatus: prop.availabilityStatus,
              injuryNote: prop.injuryNote,
              playerHref: canonicalPlayerHref(leagueId, teamEntry.teamSlug, player.slug),
            });
            leagueAdded += 1;
            if (leagueAdded >= cfg.maxPerLeague || out.length >= maxItems) break;
          }
          if (leagueAdded >= cfg.maxPerLeague || out.length >= maxItems) break;
        }
        if (leagueAdded >= cfg.maxPerLeague || out.length >= maxItems) break;
      }
      if (leagueAdded >= cfg.maxPerLeague || out.length >= maxItems) break;
    }
  }

  const squadsByLeague = new Map<string, LeagueSquadsFile | null>();
  const teamIndexByLeague = new Map<string, Map<string, LeagueSquadsFile["teams"][number]>>();
  const playerIndexByTeam = new WeakMap<
    LeagueSquadsFile["teams"][number],
    Map<string, ParsedSquadPlayer>
  >();
  const snapshotByLeague = new Map<string, LeagueSnapshot | null>();
  const gameIndexByLeague = new Map<string, Map<string, LeagueSnapshot["games"][number]>>();
  const injuriesByLeague = new Map<string, ReadonlyMap<string, LeagueInjuryLookupEntry>>();

  for (const rawProp of options.baseProps ?? []) {
    if (!isSafePublicLabel(rawProp.player) || !isSafePublicLabel(rawProp.statLabel)) continue;
    const sport = sportForLeague(String(rawProp.league));
    if (sport === "basketball") {
      continue;
    }
    if (seenIds.has(rawProp.id)) continue;

    const lgKey = String(rawProp.league);
    let squads = squadsByLeague.get(lgKey);
    if (squads === undefined) {
      trackFileMtime(fileTracker, path.join(root, lgKey, "squads.json"));
      squads = readSquadsFile(root, lgKey);
      squadsByLeague.set(lgKey, squads);
      const teamMap = new Map<string, LeagueSquadsFile["teams"][number]>();
      if (squads) {
        for (const t of squads.teams) {
          const lower = t.teamSlug.toLowerCase();
          if (!teamMap.has(lower)) teamMap.set(lower, t);
          const canon = cleanTeamRouteSlug(t.teamSlug);
          if (canon && !teamMap.has(canon)) teamMap.set(canon, t);
        }
      }
      teamIndexByLeague.set(lgKey, teamMap);
    }
    let snapshot = snapshotByLeague.get(lgKey);
    if (snapshot === undefined) {
      trackFileMtime(fileTracker, path.join(root, lgKey, "latest.json"));
      snapshot = readSnapshotFile(root, lgKey);
      snapshotByLeague.set(lgKey, snapshot);
      const gameMap = new Map<string, LeagueSnapshot["games"][number]>();
      if (snapshot) {
        for (const g of snapshot.games) {
          gameMap.set(g.id, g);
        }
      }
      gameIndexByLeague.set(lgKey, gameMap);
    }
    let leagueInjMap = injuriesByLeague.get(lgKey);
    if (leagueInjMap === undefined) {
      trackFileMtime(fileTracker, path.join(root, lgKey, "injuries.json"));
      leagueInjMap = readLeagueInjuriesMap(root, lgKey);
      injuriesByLeague.set(lgKey, leagueInjMap);
    }

    const teamMap = teamIndexByLeague.get(lgKey);
    const propTeamLower = rawProp.teamSlug.toLowerCase();
    const teamEntry =
      teamMap?.get(propTeamLower) ?? teamMap?.get(cleanTeamRouteSlug(rawProp.teamSlug));
    let matchedPlayer: ParsedSquadPlayer | undefined;
    if (teamEntry) {
      let pMap = playerIndexByTeam.get(teamEntry);
      if (!pMap) {
        pMap = new Map<string, ParsedSquadPlayer>();
        for (const p of teamEntry.players) {
          const nk = normKey(p.name);
          if (nk && !pMap.has(nk)) pMap.set(nk, p);
        }
        playerIndexByTeam.set(teamEntry, pMap);
      }
      matchedPlayer = pMap.get(normKey(rawProp.player));
    }
    const leagueInj = lookupLeagueInjury(
      leagueInjMap,
      [rawProp.teamSlug, teamEntry?.teamSlug, teamEntry?.teamId],
      matchedPlayer?.name ?? rawProp.player,
    );
    if (isHardBlockedAvailabilityV6(matchedPlayer?.availability, leagueInj?.status)) {
      continue;
    }

    const minutesMeta = matchedPlayer
      ? extractPlayerMinutesMeta(matchedPlayer, sport)
      : { avgMinutes: null, minMinutesGuard: false, sampleGames: 0 };
    if (!minutesMeta.minMinutesGuard) {
      continue;
    }

    const resolvedSnapGame = gameIndexByLeague.get(lgKey)?.get(rawProp.gameId) ?? null;
    const lineupStatus = findLineupStatusInSnapshot(
      snapshot,
      rawProp.gameId,
      rawProp.teamSlug,
      rawProp.player,
      resolvedSnapGame,
    );
    const refereeSummary =
      sport === "football"
        ? extractRefereeSummaryFromSnapshot(snapshot, rawProp.gameId, resolvedSnapGame)
        : null;
    const availabilityStatus: "available" | "doubtful" = isDoubtfulAvailabilityV6(
      matchedPlayer?.availability,
      leagueInj?.status,
    )
      ? "doubtful"
      : "available";

    let fairOverDecimal: number;
    let fairUnderDecimal: number;
    let resolvedEngineName = rawProp.engineName;

    if (sport === "football") {
      if (minutesMeta.avgMinutes === null || minutesMeta.avgMinutes < FOOTBALL_MIN_MINUTES) {
        continue;
      }
      const snapGame = resolvedSnapGame;
      const snapAnalysis = snapshot?.analyses[rawProp.gameId] ?? null;
      const matchCtx = snapAnalysis?.matchContext ?? null;
      const targetTeam = rawProp.teamSlug.trim().toLowerCase();
      const isHome = snapGame ? teamSlugFromId(snapGame.home.id) === targetTeam : false;
      const isAway = snapGame ? teamSlugFromId(snapGame.away.id) === targetTeam : false;
      const teamProjectedGoals =
        snapAnalysis?.projection && (isHome || isAway)
          ? isHome
            ? snapAnalysis.projection.home
            : snapAnalysis.projection.away
          : null;
      const oppProjectedGoals =
        snapAnalysis?.projection && (isHome || isAway)
          ? isHome
            ? snapAnalysis.projection.away
            : snapAnalysis.projection.home
          : null;

      const footballEv = evaluateFootballPropV6({
        playerName: rawProp.player,
        statLabel: rawProp.statLabel,
        propId: rawProp.id,
        line: rawProp.baseLine,
        projectionMean: rawProp.projectionMean,
        projectionSd: rawProp.projectionSd,
        league: lgKey,
        positionGroup: matchedPlayer?.positionGroup ?? rawProp.position,
        positionLabel: matchedPlayer?.positionLabel ?? rawProp.position,
        avgMinutes: minutesMeta.avgMinutes,
        sampleGames: minutesMeta.sampleGames,
        playerStats: matchedPlayer?.stats ?? null,
        lineupStatus,
        availabilityStatus,
        availability: matchedPlayer?.availability ?? availabilityStatus,
        injuryStatus: leagueInj?.status ?? null,
        refereeName: snapGame?.referee ?? matchCtx?.referee ?? refereeSummary?.name ?? null,
        refereeAvgYellow: refereeSummary?.avgYellow ?? null,
        round: snapGame?.round ?? null,
        stageName: matchCtx?.stageName ?? snapGame?.phase ?? null,
        previousLegGameId: matchCtx?.previousLegGameId ?? null,
        teamProjectedGoals,
        oppProjectedGoals,
        allowFull: true,
      });
      if (
        !footballEv.eligible ||
        footballEv.fairOverDecimal === null ||
        footballEv.fairUnderDecimal === null
      ) {
        continue;
      }
      fairOverDecimal = footballEv.fairOverDecimal;
      fairUnderDecimal = footballEv.fairUnderDecimal;
      if (
        footballEv.source === "spacetime_coupled_shots_v6" ||
        footballEv.source === "spacetime_goalkeeper_saves_v6"
      ) {
        resolvedEngineName = "Spacetime Props v6.0";
      }
    } else {
      const ev = evaluateContinuousOverProb(
        rawProp.projectionMean,
        rawProp.projectionSd,
        rawProp.baseLine,
      );
      fairOverDecimal = ev.fairOverDecimal;
      fairUnderDecimal = ev.fairUnderDecimal;
    }

    seenIds.add(rawProp.id);
    out.push({
      ...rawProp,
      sport,
      engineName: resolvedEngineName,
      marketOverDecimal: fairOverDecimal,
      marketUnderDecimal: fairUnderDecimal,
      hasVerifiedMarketQuote: false,
      avgMinutes: minutesMeta.avgMinutes,
      sampleGames: minutesMeta.sampleGames > 0 ? minutesMeta.sampleGames : null,
      minMinutesGuard: minutesMeta.minMinutesGuard,
      lineupStatus,
      availabilityStatus,
      injuryNote: safeOptionalPublicLabel(leagueInj?.detail ?? matchedPlayer?.injuryDetail),
      playerHref: matchedPlayer
        ? canonicalPlayerHref(rawProp.league, rawProp.teamSlug, matchedPlayer.slug)
        : null,
      refereeSummary,
    });

    if (out.length >= maxItems) break;
  }

  const result = out.slice(0, maxItems);
  const bucket = refMap ?? new Map<string, StructuredPropsCacheEntry>();
  if (!refMap) {
    structuredPropsWeakMemo.set(refKey, bucket);
  }
  if (bucket.size >= MAX_STRUCTURED_ENTRIES_PER_REF && !bucket.has(cacheKey)) {
    const oldestKey = bucket.keys().next().value;
    if (oldestKey !== undefined) {
      bucket.delete(oldestKey);
    }
  }
  bucket.set(cacheKey, {
    at: now,
    trackedFiles: toTrackedFiles(fileTracker),
    items: result,
  });
  return result.slice();
}

export { CANONICAL_GK_SAVES_LINES_V6, CANONICAL_SHOT_LINES_V6 };


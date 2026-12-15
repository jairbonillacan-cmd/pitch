import fs from "node:fs";
import path from "node:path";
import {
  LeagueInjuriesFileSchema,
  VALID_LEAGUES,
  readSquadsObservation,
  type LeagueId,
  type LeagueInjuriesFile,
  type LeagueSquadsFile,
  type PlayerApplicablePick,
  type PlayerMarketKey,
  type PlayerPositionGroup,
  type PlayerRecentGameLog,
  type PlayerSeasonMetric,
  type SquadCoachProfile,
  type SquadPlayerEntry,
  type SquadPlayerStats,
  type TeamId,
  type TeamSquadEntry,
} from "@pitchlab/contracts";
import { BoundedStampCache, getCachedFileMtimeMs } from "./perf-cache";
import { resolveSnapshotsRoot } from "./snapshots-config";

export interface RawInjuryRecord {
  readonly teamId?: string;
  readonly player?: string;
  readonly position?: string;
  readonly status?: string;
  readonly detail?: string;
  readonly reportedAt?: string;
}

export interface RawInjuriesPayload {
  readonly entries?: readonly RawInjuryRecord[];
}

export interface SquadsObservationSummary {
  readonly observedAtUtc: string | null;
  readonly teamsCount: number;
}

export interface SeasonResultRawRow {
  readonly id?: string;
  readonly date: string;
  readonly startTime?: string;
  readonly round?: string | null;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeScore: number;
  readonly awayScore: number;
  readonly neutralSite?: boolean;
  readonly overtime?: boolean;
  readonly shootout?: boolean;
  readonly extraTime?: boolean;
}

const squadsCache = new BoundedStampCache<{
  readonly data: LeagueSquadsFile | null;
  readonly mtimeMs: number;
}>(96);

const squadsObservationCache = new BoundedStampCache<SquadsObservationSummary>(96);

const injuriesRawCache = new BoundedStampCache<{
  readonly raw: unknown;
  readonly payload: RawInjuriesPayload | null;
  readonly validated: LeagueInjuriesFile | null | undefined;
}>(96);

const seasonResultsCache = new BoundedStampCache<readonly SeasonResultRawRow[]>(96);

const EMPTY_OBSERVATION: SquadsObservationSummary = { observedAtUtc: null, teamsCount: 0 };

const VALID_LEAGUE_ID_SET: ReadonlySet<string> = new Set(VALID_LEAGUES);
const TEAM_ID_PATTERN = new RegExp(`^(${VALID_LEAGUES.join("|")})\\.[a-z0-9-]+$`);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1;
}

function isNullableString(value: unknown): value is string | null {
  return value === null || typeof value === "string";
}

function isOptNullableString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNonNegInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isPosIntOrNull(value: unknown): value is number | null {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value > 0);
}

function isValidLeagueId(value: unknown): value is LeagueId {
  return typeof value === "string" && VALID_LEAGUE_ID_SET.has(value);
}

function isValidTeamId(value: unknown): value is TeamId {
  return typeof value === "string" && TEAM_ID_PATTERN.test(value);
}

function isValidPositionGroup(value: unknown): value is PlayerPositionGroup {
  return value === "GK" || value === "DEF" || value === "MID" || value === "FWD";
}

function isValidPlayerMarketKey(value: unknown): value is PlayerMarketKey {
  return (
    value === "player_shots" ||
    value === "player_sot" ||
    value === "player_goal" ||
    value === "player_goal_or_assist" ||
    value === "player_saves"
  );
}

function isValidSquadPlayerStats(value: unknown): value is SquadPlayerStats {
  if (!isPlainRecord(value)) return false;
  return (
    isNonNegInt(value.appearances) &&
    isNonNegInt(value.subIns) &&
    isNonNegInt(value.goals) &&
    isNonNegInt(value.assists) &&
    isNonNegInt(value.shots) &&
    isNonNegInt(value.shotsOnTarget) &&
    isNonNegInt(value.foulsCommitted) &&
    isNonNegInt(value.foulsSuffered) &&
    isNonNegInt(value.yellowCards) &&
    isNonNegInt(value.redCards) &&
    isNonNegInt(value.offsides) &&
    isNonNegInt(value.saves) &&
    isNonNegInt(value.shotsFaced) &&
    isNonNegInt(value.goalsConceded)
  );
}

function isValidPlayerSeasonMetric(value: unknown): value is PlayerSeasonMetric {
  if (!isPlainRecord(value)) return false;
  return (
    isNonEmptyString(value.key) &&
    isNonEmptyString(value.label) &&
    isNonEmptyString(value.value) &&
    isOptNullableString(value.detail)
  );
}

function isValidPlayerRecentGameLog(value: unknown): value is PlayerRecentGameLog {
  if (!isPlainRecord(value)) return false;
  if (
    typeof value.dateIso !== "string" ||
    value.dateIso.length < 8 ||
    !isNonEmptyString(value.opponent) ||
    !isOptNullableString(value.opponentAbbr) ||
    !(value.isHome === undefined || value.isHome === null || typeof value.isHome === "boolean") ||
    !isOptNullableString(value.score) ||
    !(
      value.result === undefined ||
      value.result === null ||
      value.result === "W" ||
      value.result === "D" ||
      value.result === "L"
    ) ||
    !Array.isArray(value.stats)
  ) {
    return false;
  }
  for (let i = 0; i < value.stats.length; i += 1) {
    const stat = value.stats[i];
    if (!isPlainRecord(stat) || !isNonEmptyString(stat.label) || !isNonEmptyString(stat.value)) {
      return false;
    }
  }
  return true;
}

function isValidPlayerApplicablePick(value: unknown): value is PlayerApplicablePick {
  if (!isPlainRecord(value)) return false;
  return (
    isNonEmptyString(value.id) &&
    isValidPlayerMarketKey(value.marketKey) &&
    isNonEmptyString(value.marketLabel) &&
    isNonEmptyString(value.selectionLabel) &&
    (value.line === null || isFiniteNumber(value.line)) &&
    isFiniteNumber(value.projectionMean) &&
    value.projectionMean >= 0 &&
    isFiniteNumber(value.projectionSd) &&
    value.projectionSd > 0 &&
    isFiniteNumber(value.p) &&
    value.p >= 0.05 &&
    value.p <= 0.95 &&
    isFiniteNumber(value.fairDecimal) &&
    value.fairDecimal >= 1.01 &&
    typeof value.fairAmerican === "number" &&
    Number.isInteger(value.fairAmerican) &&
    isNonEmptyString(value.rationale)
  );
}

function isValidSquadCoachProfile(value: unknown): value is SquadCoachProfile {
  if (!isPlainRecord(value)) return false;
  if (
    !isNonEmptyString(value.name) ||
    !isOptNullableString(value.shortName) ||
    !isOptNullableString(value.photoKey) ||
    !isOptNullableString(value.nationality) ||
    !isOptNullableString(value.nationalityCode) ||
    !isOptNullableString(value.birthDate) ||
    !isOptNullableString(value.preferredFormation) ||
    !isOptNullableString(value.styleLabel)
  ) {
    return false;
  }
  if (value.careerRecord !== undefined && value.careerRecord !== null) {
    const cr = value.careerRecord;
    if (
      !isPlainRecord(cr) ||
      !isNonNegInt(cr.matches) ||
      !isNonNegInt(cr.wins) ||
      !isNonNegInt(cr.draws) ||
      !isNonNegInt(cr.losses) ||
      !(cr.winPct === undefined || cr.winPct === null || isFiniteNumber(cr.winPct))
    ) {
      return false;
    }
  }
  return true;
}

export function isValidSquadPlayerEntry(value: unknown): value is SquadPlayerEntry {
  if (!isPlainRecord(value)) return false;
  if (
    !isNonEmptyString(value.id) ||
    !isNonEmptyString(value.slug) ||
    !isNonEmptyString(value.name) ||
    !isNonEmptyString(value.shortName) ||
    !isNullableString(value.jersey) ||
    !isValidPositionGroup(value.positionGroup) ||
    !isNonEmptyString(value.positionLabel) ||
    !isPosIntOrNull(value.age) ||
    !isOptNullableString(value.birthDate) ||
    !isPosIntOrNull(value.heightCm) ||
    !isPosIntOrNull(value.weightKg) ||
    !(
      value.preferredFoot === undefined ||
      value.preferredFoot === null ||
      value.preferredFoot === "R" ||
      value.preferredFoot === "L" ||
      value.preferredFoot === "B"
    ) ||
    !isNullableString(value.nationality) ||
    !isNullableString(value.nationalityCode) ||
    !isOptNullableString(value.photoKey) ||
    !isOptNullableString(value.fallbackPhotoKey) ||
    !(
      value.availability === undefined ||
      value.availability === null ||
      value.availability === "available" ||
      value.availability === "injured" ||
      value.availability === "doubtful" ||
      value.availability === "suspended"
    ) ||
    !isOptNullableString(value.injuryDetail) ||
    !isOptNullableString(value.expectedReturn) ||
    !isValidSquadPlayerStats(value.stats) ||
    !Array.isArray(value.candidatePicks)
  ) {
    return false;
  }
  if (value.seasonMetrics !== undefined) {
    if (!Array.isArray(value.seasonMetrics)) return false;
    for (let i = 0; i < value.seasonMetrics.length; i += 1) {
      if (!isValidPlayerSeasonMetric(value.seasonMetrics[i])) return false;
    }
  }
  if (value.recentGames !== undefined) {
    if (!Array.isArray(value.recentGames) || value.recentGames.length > 10) return false;
    for (let i = 0; i < value.recentGames.length; i += 1) {
      if (!isValidPlayerRecentGameLog(value.recentGames[i])) return false;
    }
  }
  for (let i = 0; i < value.candidatePicks.length; i += 1) {
    if (!isValidPlayerApplicablePick(value.candidatePicks[i])) return false;
  }
  return true;
}

function isValidTeamSquadEntry(value: unknown): value is TeamSquadEntry {
  if (!isPlainRecord(value)) return false;
  if (
    !isValidTeamId(value.teamId) ||
    !isNonEmptyString(value.teamSlug) ||
    !isNonEmptyString(value.teamName) ||
    !isNullableString(value.coachName) ||
    !(value.coach === undefined || value.coach === null || isValidSquadCoachProfile(value.coach)) ||
    typeof value.updatedAt !== "string" ||
    value.updatedAt.length < 10 ||
    !Array.isArray(value.players)
  ) {
    return false;
  }
  for (let i = 0; i < value.players.length; i += 1) {
    if (!isValidSquadPlayerEntry(value.players[i])) return false;
  }
  return true;
}

export function isValidLeagueSquadsFile(value: unknown): value is LeagueSquadsFile {
  if (!isPlainRecord(value)) return false;
  if (
    value.schemaVersion !== 1 ||
    !isValidLeagueId(value.league) ||
    !isNonEmptyString(value.seasonLabel) ||
    typeof value.observedAt !== "string" ||
    value.observedAt.length < 10 ||
    !Array.isArray(value.teams)
  ) {
    return false;
  }
  for (let i = 0; i < value.teams.length; i += 1) {
    if (!isValidTeamSquadEntry(value.teams[i])) return false;
  }
  return true;
}

export function clearSnapshotSidecarsCachesForTests(): void {
  squadsCache.clear();
  squadsObservationCache.clear();
  injuriesRawCache.clear();
  seasonResultsCache.clear();
}

export function peekCachedLeagueSquads(
  league: string,
  rootOverride?: string,
  mtimeMsOverride?: number,
): { readonly data: LeagueSquadsFile | null; readonly mtimeMs: number } | undefined {
  const root = rootOverride ?? resolveSnapshotsRoot();
  const filePath = path.join(root, league, "squads.json");
  const mtimeMs = mtimeMsOverride ?? getCachedFileMtimeMs(filePath);
  if (mtimeMs <= 0) return undefined;
  return squadsCache.get(filePath, String(mtimeMs));
}

export function parseAndCacheLeagueSquadsFromText(
  league: string,
  rootOverride: string | undefined,
  mtimeMs: number,
  rawText: string,
): { readonly data: LeagueSquadsFile | null; readonly raw: unknown } {
  const root = rootOverride ?? resolveSnapshotsRoot();
  const filePath = path.join(root, league, "squads.json");
  const stamp = String(mtimeMs);
  const raw: unknown = JSON.parse(rawText);
  squadsObservationCache.set(filePath, stamp, readSquadsObservation(raw));
  const data = isValidLeagueSquadsFile(raw) ? raw : null;
  squadsCache.set(filePath, stamp, { data, mtimeMs });
  return { data, raw };
}

export function loadCachedLeagueSquads(
  league: string,
  rootOverride?: string,
): LeagueSquadsFile | null {
  const root = rootOverride ?? resolveSnapshotsRoot();
  const filePath = path.join(root, league, "squads.json");
  const mtimeMs = getCachedFileMtimeMs(filePath);
  if (mtimeMs <= 0) {
    squadsCache.delete(filePath);
    squadsObservationCache.delete(filePath);
    return null;
  }
  const stamp = String(mtimeMs);
  const cached = squadsCache.get(filePath, stamp);
  if (cached) {
    return cached.data;
  }
  try {
    const rawText = fs.readFileSync(filePath, "utf8");
    return parseAndCacheLeagueSquadsFromText(league, root, mtimeMs, rawText).data;
  } catch (err) {
    void err;
    squadsObservationCache.set(filePath, stamp, EMPTY_OBSERVATION);
    squadsCache.set(filePath, stamp, { data: null, mtimeMs });
    return null;
  }
}

export function loadCachedSquadsObservation(
  league: string,
  rootOverride?: string,
): SquadsObservationSummary {
  const root = rootOverride ?? resolveSnapshotsRoot();
  const filePath = path.join(root, league, "squads.json");
  const mtimeMs = getCachedFileMtimeMs(filePath);
  if (mtimeMs <= 0) {
    squadsObservationCache.delete(filePath);
    return EMPTY_OBSERVATION;
  }
  const stamp = String(mtimeMs);
  const cached = squadsObservationCache.get(filePath, stamp);
  if (cached) return cached;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const obs = readSquadsObservation(raw);
    squadsObservationCache.set(filePath, stamp, obs);
    return obs;
  } catch (err) {
    void err;
    squadsObservationCache.set(filePath, stamp, EMPTY_OBSERVATION);
    return EMPTY_OBSERVATION;
  }
}

function readInjuriesEntry(
  league: string,
  rootOverride?: string,
): {
  readonly filePath: string;
  readonly stamp: string;
  readonly entry: {
    readonly raw: unknown;
    readonly payload: RawInjuriesPayload | null;
    readonly validated: LeagueInjuriesFile | null | undefined;
  };
} | null {
  const root = rootOverride ?? resolveSnapshotsRoot();
  const filePath = path.join(root, league, "injuries.json");
  const mtimeMs = getCachedFileMtimeMs(filePath);
  if (mtimeMs <= 0) {
    injuriesRawCache.delete(filePath);
    return null;
  }
  const stamp = String(mtimeMs);
  const cached = injuriesRawCache.get(filePath, stamp);
  if (cached) {
    return { filePath, stamp, entry: cached };
  }
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    const payload: RawInjuriesPayload | null = isPlainRecord(raw)
      ? { entries: Array.isArray(raw.entries) ? (raw.entries as readonly RawInjuryRecord[]) : undefined }
      : null;
    const entry = { raw, payload, validated: undefined as LeagueInjuriesFile | null | undefined };
    injuriesRawCache.set(filePath, stamp, entry);
    return { filePath, stamp, entry };
  } catch (err) {
    void err;
    const entry = { raw: null, payload: null, validated: null };
    injuriesRawCache.set(filePath, stamp, entry);
    return { filePath, stamp, entry };
  }
}

export function loadCachedLeagueInjuriesRaw(
  league: string,
  rootOverride?: string,
): RawInjuriesPayload | null {
  return readInjuriesEntry(league, rootOverride)?.entry.payload ?? null;
}

export function loadCachedLeagueInjuries(
  league: string,
  rootOverride?: string,
): LeagueInjuriesFile | null {
  const loaded = readInjuriesEntry(league, rootOverride);
  if (!loaded || loaded.entry.raw === null) return null;
  if (loaded.entry.validated !== undefined) {
    return loaded.entry.validated;
  }
  const parsed = LeagueInjuriesFileSchema.safeParse(loaded.entry.raw);
  const validated = parsed.success ? parsed.data : null;
  injuriesRawCache.set(loaded.filePath, loaded.stamp, {
    ...loaded.entry,
    validated,
  });
  return validated;
}

export function loadCachedSeasonResults(
  league: string,
  rootOverride?: string,
): readonly SeasonResultRawRow[] {
  const root = rootOverride ?? resolveSnapshotsRoot();
  const filePath = path.join(root, league, "season-results.json");
  const mtimeMs = getCachedFileMtimeMs(filePath);
  if (mtimeMs <= 0) {
    seasonResultsCache.delete(filePath);
    return [];
  }
  const stamp = String(mtimeMs);
  const cached = seasonResultsCache.get(filePath, stamp);
  if (cached) return cached;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (!isPlainRecord(raw) || !Array.isArray(raw.matches)) {
      seasonResultsCache.set(filePath, stamp, []);
      return [];
    }
    const rows: SeasonResultRawRow[] = [];
    for (const item of raw.matches) {
      if (!isPlainRecord(item)) continue;
      if (
        typeof item.date !== "string" ||
        item.date.length < 8 ||
        typeof item.homeTeam !== "string" ||
        item.homeTeam.length < 1 ||
        typeof item.awayTeam !== "string" ||
        item.awayTeam.length < 1 ||
        typeof item.homeScore !== "number" ||
        !Number.isInteger(item.homeScore) ||
        item.homeScore < 0 ||
        typeof item.awayScore !== "number" ||
        !Number.isInteger(item.awayScore) ||
        item.awayScore < 0
      ) {
        continue;
      }
      rows.push({
        ...(typeof item.id === "string" ? { id: item.id } : {}),
        date: item.date,
        ...(typeof item.startTime === "string" ? { startTime: item.startTime } : {}),
        ...(typeof item.round === "string" || item.round === null ? { round: item.round } : {}),
        homeTeam: item.homeTeam,
        awayTeam: item.awayTeam,
        homeScore: item.homeScore,
        awayScore: item.awayScore,
        ...(typeof item.neutralSite === "boolean" ? { neutralSite: item.neutralSite } : {}),
        ...(typeof item.overtime === "boolean" ? { overtime: item.overtime } : {}),
        ...(typeof item.shootout === "boolean" ? { shootout: item.shootout } : {}),
        ...(typeof item.extraTime === "boolean" ? { extraTime: item.extraTime } : {}),
      });
    }
    seasonResultsCache.set(filePath, stamp, rows);
    return rows;
  } catch (err) {
    void err;
    seasonResultsCache.set(filePath, stamp, []);
    return [];
  }
}

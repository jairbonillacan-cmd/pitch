import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { getTeamAsset } from "@pitchlab/sports-assets";
import type {
  ModelArtifact,
  NFLLiveArtifactConfig,
  NFLModelArtifact,
  OddsSnapshotRow,
  TeamMasterFeatureRecord,
} from "@pitchlab/spacetime";
import type {
  LiveCausalStateV61,
  MultiSportModelArtifactV60,
  Soccer57ModelArtifactV60,
} from "@pitchlab/spacetime/v6";
import type { CanonicalLeague } from "../mappings.js";
import {
  LIVE_OUTLOOKS_FILENAME,
  LIVE_OUTLOOKS_SCHEMA_VERSION,
  parseStrictIsoMs,
  validateLiveOutlooksCandidate,
  validateOddsTickBatch,
  type LiveMatchdaySnapshotPayload,
  type LiveOutlooksSnapshotPayload,
  type ValidationIssue,
} from "../validation/snapshot-validator.js";
import {
  buildLiveOutlooksSnapshot,
  type LiveOutlooksV6Context,
} from "./live-outlooks-builder.js";

export const QUOTES_LATEST_SCHEMA_VERSION = "quotes_latest_v1.0.0";
export const DEFAULT_MAX_QUOTE_AGE_HOURS = 72;

export interface QuotesTimeseriesLedger {
  readonly schema_version: typeof QUOTES_LATEST_SCHEMA_VERSION;
  readonly updated_at_utc: string;
  readonly max_quote_age_hours: number;
  readonly active_sources: readonly string[];
  readonly ticks: readonly OddsSnapshotRow[];
}

const V3_LEAGUE_TO_APP: Readonly<Record<string, CanonicalLeague>> = {
  nfl: "nfl",
  epl: "premier-league",
  "premier-league": "premier-league",
  laliga: "laliga",
  bundesliga: "bundesliga",
  "serie-a": "serie-a",
  "ligue-1": "ligue-1",
  "liga-mx": "liga-mx",
  MEX: "liga-mx",
  E0: "premier-league",
  SP1: "laliga",
  D1: "bundesliga",
  I1: "serie-a",
  F1: "ligue-1",
  NFL: "nfl",
};

const TEAM_ALIASES: Readonly<Record<string, string>> = {
  "chivas guadalajara": "guadalajara",
  chivas: "guadalajara",
  "xolos tijuana": "tijuana",
  "racing santander": "real racing",
  "borussia m gladbach": "borussia monchengladbach",
  "m gladbach": "monchengladbach",
};

const TOKEN_ALIASES: Readonly<Record<string, string>> = {
  munchen: "munich",
  koln: "colonia",
  frankfurt: "francfort",
  freiburg: "friburgo",
  augsburg: "augsburgo",
  hamburger: "hamburgo",
  strasbourg: "estrasburgo",
  lyonnais: "lyon",
  marseille: "marsella",
  nice: "niza",
  monaco: "monaco",
  napoli: "napoles",
  internazionale: "inter",
  milano: "milan",
  bologna: "bolonia",
  juventus: "juventus",
};

const GENERIC_TEAM_TOKENS = new Set([
  "fc",
  "cf",
  "cd",
  "ac",
  "as",
  "afc",
  "sv",
  "vfl",
  "vfb",
  "rc",
  "rcd",
  "ssc",
  "us",
  "club",
  "de",
  "del",
  "la",
  "calcio",
  "sc",
  "ca",
  "ud",
  "sd",
  "ogc",
  "tsg",
  "bv",
  "bsc",
  "fsv",
  "1",
  "1899",
  "1900",
  "1904",
  "1907",
  "1909",
  "1913",
  "1846",
  "1848",
  "04",
  "05",
  "07",
  "09",
  "29",
  "and",
  "es",
  "estac",
  "osc",
  "losc",
  "bc",
  "alsace",
]);

function normalizeTokens(raw: string): string[] {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t.length > 0 && !GENERIC_TEAM_TOKENS.has(t))
    .map((t) => TOKEN_ALIASES[t] ?? t);
}

function aliasTokens(raw: string): string[] {
  const base = normalizeTokens(raw);
  const alias = TEAM_ALIASES[base.join(" ")];
  return alias ? normalizeTokens(alias) : base;
}

export function teamSimilarityScore(a: string, b: string): number {
  const ta = aliasTokens(a);
  const tb = aliasTokens(b);
  if (ta.length === 0 || tb.length === 0) return 0;
  const [shorter, longer] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const longSet = new Set(longer);
  return shorter.every((tok) => longSet.has(tok)) ? shorter.length / longer.length : 0;
}

export function extractRowMatchMeta(row: OddsSnapshotRow): {
  appLeague: CanonicalLeague;
  homeTeamId: string;
  awayTeamId: string;
  homeTeamName: string;
  awayTeamName: string;
} | null {
  const appLeague = V3_LEAGUE_TO_APP[row.league];
  if (!appLeague) return null;
  const parts = String(row.event_id ?? "").split(":");
  if (parts.length !== 6 || parts[0] !== "ws") return null;
  const homeSlug = parts[4]!.replace(/_/g, "-");
  const awaySlug = parts[5]!.replace(/_/g, "-");
  if (!homeSlug || !awaySlug) return null;
  const homeTeamId = `${appLeague}.${homeSlug}`;
  const awayTeamId = `${appLeague}.${awaySlug}`;
  const homeAsset = getTeamAsset(homeTeamId);
  const awayAsset = getTeamAsset(awayTeamId);
  return {
    appLeague,
    homeTeamId,
    awayTeamId,
    homeTeamName: homeAsset?.name ?? homeSlug.replace(/-/g, " "),
    awayTeamName: awayAsset?.name ?? awaySlug.replace(/-/g, " "),
  };
}

function writeJsonAtomicPreservingEol(
  filePath: string,
  payload: unknown,
  compact = false,
): void {
  let eol = "\n";
  if (!compact && existsSync(filePath)) {
    try {
      const sample = readFileSync(filePath, "utf8").slice(0, 4096);
      if (sample.includes("\r\n")) eol = "\r\n";
    } catch (err) {
      void err;
    }
  }
  mkdirSync(dirname(filePath), { recursive: true });
  const serialized = compact
    ? `${JSON.stringify(payload)}\n`
    : `${JSON.stringify(payload, null, 2)}\n`.replace(/\r?\n/g, eol);
  const tmpPath = `${filePath}.tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmpPath, serialized, "utf8");
  renameSync(tmpPath, filePath);
}

export function resolveLiveOutlooksPath(rootDir: string): string {
  return resolve(rootDir, "data", "snapshots", LIVE_OUTLOOKS_FILENAME);
}

export function loadLiveOutlooksSnapshot(filePath: string): LiveOutlooksSnapshotPayload | null {
  if (!existsSync(filePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as LiveOutlooksSnapshotPayload;
    if (raw.schema_version !== LIVE_OUTLOOKS_SCHEMA_VERSION || !Array.isArray(raw.outlooks)) {
      return null;
    }
    return raw;
  } catch (err) {
    void err;
    return null;
  }
}

export function loadQuotesLatestLedger(quotesFilePath: string): QuotesTimeseriesLedger | null {
  if (!existsSync(quotesFilePath)) return null;
  try {
    const raw = JSON.parse(readFileSync(quotesFilePath, "utf8")) as QuotesTimeseriesLedger;
    if (!Array.isArray(raw.ticks)) return null;
    return raw;
  } catch (err) {
    void err;
    return null;
  }
}

export function mergeAndValidateOddsTicks(params: {
  readonly incomingTicks: readonly OddsSnapshotRow[];
  readonly existingTicks: readonly OddsSnapshotRow[];
  readonly nowMs?: number;
  readonly maxQuoteAgeHours?: number;
}): {
  readonly validTicks: OddsSnapshotRow[];
  readonly rejectedIssues: ValidationIssue[];
  readonly changed: boolean;
} {
  const nowMs = params.nowMs ?? Date.now();
  const maxAgeMs = (params.maxQuoteAgeHours ?? DEFAULT_MAX_QUOTE_AGE_HOURS) * 3_600_000;

  const unexpiredExistingRaw = params.existingTicks.filter((t) => {
    const capMs = parseStrictIsoMs(t.ts_captured, { requireTimezone: true });
    const startMs = parseStrictIsoMs(t.ts_event_start, { requireTimezone: true });
    if (capMs === null || startMs === null) return false;
    if (nowMs - capMs > maxAgeMs || capMs > nowMs + 10 * 60_000) return false;
    if (capMs > startMs) return false;
    return true;
  });
  const unexpiredExisting = validateOddsTickBatch(unexpiredExistingRaw, { nowMs }).acceptedRows;

  const batchValidation = validateOddsTickBatch(params.incomingTicks, { nowMs });
  const acceptedIncoming = batchValidation.acceptedRows.filter((row) => {
    const capMs = parseStrictIsoMs(row.ts_captured, { requireTimezone: true });
    return capMs !== null && nowMs - capMs <= maxAgeMs;
  });

  const mergedMap = new Map<string, OddsSnapshotRow>();
  for (const tick of [...unexpiredExisting, ...acceptedIncoming]) {
    const meta = extractRowMatchMeta(tick);
    if (!meta) continue;
    const dedupKey = [
      meta.appLeague,
      meta.homeTeamId,
      meta.awayTeamId,
      tick.ts_event_start,
      tick.market.toLowerCase(),
      tick.line === null || tick.line === undefined ? "null" : String(tick.line),
      tick.selection.toLowerCase(),
      tick.book.toLowerCase(),
    ].join("|");
    const prev = mergedMap.get(dedupKey);
    if (!prev) {
      mergedMap.set(dedupKey, tick);
      continue;
    }
    const prevMs = parseStrictIsoMs(prev.ts_captured, { requireTimezone: true }) ?? 0;
    const nextMs = parseStrictIsoMs(tick.ts_captured, { requireTimezone: true }) ?? 0;
    if (nextMs >= prevMs) {
      mergedMap.set(dedupKey, tick);
    }
  }

  const validTicks = [...mergedMap.values()].sort((a, b) => {
    if (a.league !== b.league) return a.league.localeCompare(b.league);
    if (a.ts_event_start !== b.ts_event_start) return a.ts_event_start.localeCompare(b.ts_event_start);
    if (a.event_id !== b.event_id) return a.event_id.localeCompare(b.event_id);
    if (a.market !== b.market) return a.market.localeCompare(b.market);
    if (a.book !== b.book) return a.book.localeCompare(b.book);
    return a.selection.localeCompare(b.selection);
  });

  const serializeSignature = (list: readonly OddsSnapshotRow[]) =>
    list
      .map(
        (t) =>
          `${t.event_id}|${t.market}|${t.line ?? "null"}|${t.selection}|${t.book}|${t.price_decimal}|${t.ts_captured}`,
      )
      .sort()
      .join("\n");

  const changed = serializeSignature(params.existingTicks) !== serializeSignature(validTicks);

  return {
    validTicks,
    rejectedIssues: batchValidation.rejectedIssues,
    changed,
  };
}

function loadOptionalLiveOutlooksV6Context(spacetimeDataDir: string): LiveOutlooksV6Context | null {
  const soccerPath = resolve(spacetimeDataDir, "model_soccer_57_v6_0_candidate.json");
  const multiPath = resolve(spacetimeDataDir, "model_multisport_v6_0_candidate.json");
  const liveStatePath = resolve(spacetimeDataDir, "live_causal_state_v6_1.json");
  if (!existsSync(soccerPath) || !existsSync(multiPath) || !existsSync(liveStatePath)) {
    return null;
  }
  try {
    const soccer57Artifact = JSON.parse(readFileSync(soccerPath, "utf8")) as Soccer57ModelArtifactV60;
    const multisportArtifact = JSON.parse(readFileSync(multiPath, "utf8")) as MultiSportModelArtifactV60;
    const liveState = JSON.parse(readFileSync(liveStatePath, "utf8")) as LiveCausalStateV61;
    return { soccer57Artifact, multisportArtifact, liveState };
  } catch (err) {
    void err;
    return null;
  }
}

function liveOutlooksSignature(snapshot: LiveOutlooksSnapshotPayload | null): string {
  if (!snapshot) return "";
  return snapshot.outlooks
    .map((o) => {
      const mktParts = o.markets
        .filter((m) => m.market !== null)
        .map((m) => `${m.marketKey}:${m.market?.book}:${m.market?.tsCaptured}`)
        .sort()
        .join(",");
      const primary = o.marketsByKey["1x2"] ?? o.marketsByKey.moneyline;
      const probSig = primary
        ? primary.selections.map((s) => `${s.selection}=${s.p.toFixed(4)}`).join(",")
        : "";
      return `${o.matchId}|${o.kickoffUtc ?? ""}|${probSig}|${mktParts}`;
    })
    .sort()
    .join("\n");
}

export interface RegenerateLiveOddsResult {
  readonly ok: boolean;
  readonly wroteLiveSnapshot: boolean;
  readonly wroteQuotesLedger: boolean;
  readonly liveOutlooksPath: string;
  readonly generatedAtUtc: string;
  readonly validTicksCount: number;
  readonly rejectedIssues: readonly ValidationIssue[];
  readonly nOutlooksTotal: number;
  readonly nUpcomingFixturesSeen: number;
  readonly nUpcomingFixturesCovered: number;
  readonly nWithFreshQuotesLt72h: number;
  readonly nWithFreshSharpQuotesLt72h: number;
  readonly captureStatus: string;
}

export function regenerateLiveMatchdaySnapshot(params: {
  readonly rootDir: string;
  readonly incomingTicks: readonly OddsSnapshotRow[];
  readonly activeSources: readonly string[];
  readonly nowIso?: string;
  readonly maxQuoteAgeHours?: number;
  readonly dryRun?: boolean;
  readonly forceSnapshotWrite?: boolean;
}): RegenerateLiveOddsResult {
  const startedAt = performance.now();
  const nowIso = (params.nowIso ?? new Date().toISOString()).replace(/\.\d{3}Z$/, "Z");
  const nowMs = parseStrictIsoMs(nowIso, { requireTimezone: true }) ?? Date.now();
  const maxQuoteAgeHours = params.maxQuoteAgeHours ?? DEFAULT_MAX_QUOTE_AGE_HOURS;

  const spacetimeDataDir = resolve(params.rootDir, "packages", "spacetime", "data");
  const fixtureSnapshotPath = resolve(spacetimeDataDir, "live_matchday_v3_snapshot.json");
  const footballModelPath = resolve(spacetimeDataDir, "model_motor_a.json");
  const nflModelPath = resolve(spacetimeDataDir, "model_nfl.json");
  const quotesLatestPath = resolve(params.rootDir, "data", "odds_timeseries", "quotes_latest.json");
  const snapshotsRoot = resolve(params.rootDir, "data", "snapshots");
  const liveOutlooksPath = resolveLiveOutlooksPath(params.rootDir);

  const existingLedger = loadQuotesLatestLedger(quotesLatestPath);
  const merged = mergeAndValidateOddsTicks({
    incomingTicks: params.incomingTicks,
    existingTicks: existingLedger?.ticks ?? [],
    nowMs,
    maxQuoteAgeHours,
  });

  const baseFixture = JSON.parse(
    readFileSync(fixtureSnapshotPath, "utf8"),
  ) as LiveMatchdaySnapshotPayload;
  const previousLiveOutlooks = loadLiveOutlooksSnapshot(liveOutlooksPath);
  const footballModel = JSON.parse(readFileSync(footballModelPath, "utf8")) as ModelArtifact;
  const nflModel = JSON.parse(readFileSync(nflModelPath, "utf8")) as NFLModelArtifact &
    NFLLiveArtifactConfig;
  const teamMasterRecords = baseFixture.team_master_records as TeamMasterFeatureRecord[];
  const v6Context = loadOptionalLiveOutlooksV6Context(spacetimeDataDir);

  const built = buildLiveOutlooksSnapshot({
    snapshotsRoot,
    teamMasterRecords,
    footballModel,
    nflModel,
    validTicks: merged.validTicks,
    activeSources: params.activeSources,
    nowIso,
    nowMs,
    maxQuoteAgeHours,
    timeseriesFilesScanned: existingLedger ? 1 : 0,
    startedAtMs: startedAt,
    extractRowMatchMeta,
    teamSimilarityScore,
    v6Context,
  });

  const validation = validateLiveOutlooksCandidate(built.payload, previousLiveOutlooks, {
    nowMs,
    upcomingCount: built.upcomingFixturesSeen,
  });

  if (!validation.ok) {
    return {
      ok: false,
      wroteLiveSnapshot: false,
      wroteQuotesLedger: false,
      liveOutlooksPath,
      generatedAtUtc: previousLiveOutlooks?.generated_at ?? baseFixture.generated_at,
      validTicksCount: built.totalFreshTicksUsed,
      rejectedIssues: [...merged.rejectedIssues, ...validation.issues],
      nOutlooksTotal: previousLiveOutlooks?.outlooks.length ?? 0,
      nUpcomingFixturesSeen: built.upcomingFixturesSeen,
      nUpcomingFixturesCovered: previousLiveOutlooks?.outlooks.length ?? 0,
      nWithFreshQuotesLt72h: previousLiveOutlooks?.outlooks_meta.n_with_any_fresh_quotes_lt_72h ?? 0,
      nWithFreshSharpQuotesLt72h:
        previousLiveOutlooks?.outlooks_meta.n_with_fresh_sharp_quotes_lt_72h ?? 0,
      captureStatus: previousLiveOutlooks?.outlooks_meta.capture_status ?? "validation_rejected",
    };
  }

  const prevFreshCount = previousLiveOutlooks?.outlooks_meta.n_with_any_fresh_quotes_lt_72h ?? -1;
  const outlooksChanged =
    liveOutlooksSignature(previousLiveOutlooks) !== liveOutlooksSignature(built.payload);
  const wouldWipeLedgerWithoutIncoming =
    params.incomingTicks.length === 0 &&
    merged.validTicks.length === 0 &&
    (existingLedger?.ticks.length ?? 0) > 0;
  const shouldWriteQuotes =
    !params.dryRun &&
    !wouldWipeLedgerWithoutIncoming &&
    (merged.changed || (!existingLedger && merged.validTicks.length > 0));
  const shouldWriteSnapshot =
    !params.dryRun &&
    (Boolean(params.forceSnapshotWrite) ||
      !previousLiveOutlooks ||
      outlooksChanged ||
      merged.changed ||
      prevFreshCount !== built.nWithAnyFresh);

  if (shouldWriteQuotes) {
    const ledgerPayload: QuotesTimeseriesLedger = {
      schema_version: QUOTES_LATEST_SCHEMA_VERSION,
      updated_at_utc: nowIso,
      max_quote_age_hours: maxQuoteAgeHours,
      active_sources: [...params.activeSources],
      ticks: merged.validTicks,
    };
    writeJsonAtomicPreservingEol(quotesLatestPath, ledgerPayload);
  }

  if (shouldWriteSnapshot) {
    writeJsonAtomicPreservingEol(liveOutlooksPath, built.payload, true);
  }

  return {
    ok: true,
    wroteLiveSnapshot: shouldWriteSnapshot,
    wroteQuotesLedger: shouldWriteQuotes,
    liveOutlooksPath,
    generatedAtUtc: shouldWriteSnapshot
      ? nowIso
      : (previousLiveOutlooks?.generated_at ?? nowIso),
    validTicksCount: built.totalFreshTicksUsed,
    rejectedIssues: merged.rejectedIssues,
    nOutlooksTotal: built.payload.outlooks.length,
    nUpcomingFixturesSeen: built.upcomingFixturesSeen,
    nUpcomingFixturesCovered: built.upcomingFixturesCovered,
    nWithFreshQuotesLt72h: built.nWithAnyFresh,
    nWithFreshSharpQuotesLt72h: built.nWithFreshSharp,
    captureStatus: built.payload.outlooks_meta.capture_status,
  };
}

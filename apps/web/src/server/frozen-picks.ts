import {
  getFrozenMatchMainPick,
  getOrFreezeMatchMainPick,
  type StoredFrozenPick,
} from "@pitchlab/db";
import {
  auditPreKickoffCausalityV6,
  computeCanonicalSealSha256V6,
  formatEpochMsUtc,
  normalizeLifecycleStatusV6,
  parseIsoUtcEpochMs,
  sealPreKickoffOutlookV6,
  type PreKickoffAnalysisPayloadV6,
  type PreKickoffCausalityAuditReportV6,
  type SealedPreKickoffRecordV6,
  type SnapshotCausalityObservationV6,
} from "@pitchlab/spacetime/v6";
import {
  createFrozenMainPickSnapshot,
  PRE_MATCH_FREEZE_WINDOW_MS,
  parseKickoffUtcMs,
} from "@pitchlab/ui/pre-match";
import type { FrozenMainPickSnapshot, PlatformGame } from "@pitchlab/ui/types";
import { serverDb } from "./session-user";

export interface FrozenMainPickResolveOptions {
  readonly now?: Date;
  readonly inputsAsOfUtc?: string | null;
  readonly causalBackfillSnapshot?: FrozenMainPickSnapshot | null;
  readonly causalBackfillInputsAsOfUtc?: string | null;
}

export type ServerFrozenPickGameInput = Pick<PlatformGame, "id" | "kickoffUtc" | "status" | "picks"> &
  Partial<Pick<PlatformGame, "league" | "sport" | "home" | "away" | "x12" | "projection">>;

const MAX_NULL_CACHE_ENTRIES = 4_096;
const NULL_CACHE_TTL_MS = 60_000;

interface NullFrozenCacheEntry {
  readonly cachedAtMs: number;
  readonly untilMs: number;
}

const memoryFrozenByGame = new Map<string, FrozenMainPickSnapshot>();
const memorySealRecordByGame = new Map<string, SealedPreKickoffRecordV6>();
const memoryNullUntilByGame = new Map<string, NullFrozenCacheEntry>();

function cacheNullFrozenPick(gameId: string, untilMs: number, nowMs: number): void {
  if (untilMs <= nowMs) return;
  if (memoryNullUntilByGame.size >= MAX_NULL_CACHE_ENTRIES) {
    for (const [key, entry] of memoryNullUntilByGame) {
      if (nowMs >= entry.untilMs) {
        memoryNullUntilByGame.delete(key);
      }
      if (memoryNullUntilByGame.size < MAX_NULL_CACHE_ENTRIES * 0.8) break;
    }
    while (memoryNullUntilByGame.size >= MAX_NULL_CACHE_ENTRIES) {
      const oldest = memoryNullUntilByGame.keys().next().value;
      if (oldest === undefined) break;
      memoryNullUntilByGame.delete(oldest);
    }
  }
  memoryNullUntilByGame.set(gameId, { cachedAtMs: nowMs, untilMs });
}

function mapStoredFrozenPick(stored: StoredFrozenPick): FrozenMainPickSnapshot {
  return {
    gameId: stored.gameId,
    pickId: stored.pickId,
    label: stored.pickLabel,
    categoryLabel: stored.categoryLabel,
    marketGroup: stored.marketGroup,
    selectionKey: stored.selectionKey,
    p: stored.probability,
    fairDecimal: stored.fairDecimal,
    fairAmerican: stored.fairAmerican,
    kickoffUtc: stored.kickoffAtIso,
    freezeAtUtc: stored.freezeAtIso,
  };
}

function buildFrozenOnlyAnalysisPayloadFromSnapshot(
  snapshot: FrozenMainPickSnapshot,
  inputsAsOfUtc: string,
): PreKickoffAnalysisPayloadV6 {
  return {
    inputsAsOfUtc,
    probabilities: {
      pMainPick: snapshot.p,
      fairDecimalMainPick: snapshot.fairDecimal,
    },
    projection: {},
  };
}

function buildAnalysisPayloadFromSnapshot(
  game: ServerFrozenPickGameInput,
  snapshot: FrozenMainPickSnapshot,
  inputsAsOfUtc: string,
): PreKickoffAnalysisPayloadV6 {
  const probabilities: Record<string, number | null> = {
    pMainPick: snapshot.p,
    fairDecimalMainPick: snapshot.fairDecimal,
  };
  if (game.x12) {
    probabilities.pHome = game.x12[0];
    probabilities.pDraw = game.x12[1];
    probabilities.pAway = game.x12[2];
  }
  const projection: Record<string, number | null> = game.projection
    ? {
        home: game.projection.home,
        away: game.projection.away,
        total: game.projection.total,
      }
    : {};
  return {
    inputsAsOfUtc,
    probabilities,
    projection,
  };
}

function resolveKickoffEpochMs(kickoffUtc: string): number | null {
  const strictMs = parseIsoUtcEpochMs(kickoffUtc);
  if (strictMs !== null && Number.isFinite(strictMs)) {
    return Math.trunc(strictMs);
  }
  const fallbackMs = parseKickoffUtcMs(kickoffUtc);
  return Number.isFinite(fallbackMs) ? Math.trunc(fallbackMs) : null;
}

function resolveGameMeta(game: ServerFrozenPickGameInput): {
  sport: string;
  league: string;
  homeTeam: string;
  awayTeam: string;
} {
  return {
    sport: game.sport ?? "football",
    league: String(game.league ?? "unknown"),
    homeTeam: game.home?.slug ?? "home",
    awayTeam: game.away?.slug ?? "away",
  };
}

function createExistingSealFromSnapshot(
  game: ServerFrozenPickGameInput,
  snapshot: FrozenMainPickSnapshot,
  kickoffMs: number,
): SealedPreKickoffRecordV6 | null {
  const freezeMs = parseIsoUtcEpochMs(snapshot.freezeAtUtc);
  const safeInputsMs =
    freezeMs !== null && freezeMs <= kickoffMs
      ? freezeMs
      : kickoffMs - PRE_MATCH_FREEZE_WINDOW_MS;
  const meta = resolveGameMeta(game);
  const outcome = sealPreKickoffOutlookV6({
    matchId: snapshot.gameId,
    sport: meta.sport,
    league: meta.league,
    homeTeam: meta.homeTeam,
    awayTeam: meta.awayTeam,
    kickoffUtc: formatEpochMsUtc(kickoffMs),
    status: "scheduled",
    incomingAnalysis: buildFrozenOnlyAnalysisPayloadFromSnapshot(
      snapshot,
      formatEpochMsUtc(safeInputsMs),
    ),
  });
  return outcome.sealedRecord;
}

export function verifyPreKickoffSealHashV6(record: SealedPreKickoffRecordV6): boolean {
  if (record.inputsAsOfEpochMs > record.kickoffEpochMs) {
    return false;
  }
  const expected = computeCanonicalSealSha256V6({
    matchId: record.matchId,
    sport: record.sport,
    league: record.league,
    homeTeam: record.homeTeam,
    awayTeam: record.awayTeam,
    kickoffEpochMs: record.kickoffEpochMs,
    inputsAsOfEpochMs: record.inputsAsOfEpochMs,
    sealOrigin: record.sealOrigin,
    prevSealSha256: record.prevSealSha256,
    probabilities: record.probabilities,
    projection: record.projection,
  });
  return expected === record.sealSha256;
}

export function getServerPreKickoffSealRecordV6(
  gameId: string,
): SealedPreKickoffRecordV6 | null {
  return memorySealRecordByGame.get(gameId) ?? null;
}
export function auditServerPreKickoffCausalityV6(
  observations: readonly SnapshotCausalityObservationV6[],
  options?: { readonly allowPreKickoffRefresh?: boolean },
): PreKickoffCausalityAuditReportV6 {
  return auditPreKickoffCausalityV6(observations, options);
}

export async function resolveServerFrozenMainPick(
  game: ServerFrozenPickGameInput,
  nowOrOptions: Date | FrozenMainPickResolveOptions = new Date(),
): Promise<FrozenMainPickSnapshot | null> {
  const options: FrozenMainPickResolveOptions =
    nowOrOptions instanceof Date ? { now: nowOrOptions } : nowOrOptions;
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const kickoffMs = resolveKickoffEpochMs(game.kickoffUtc);
  if (kickoffMs === null) {
    return null;
  }
  const freezeAtMs = kickoffMs - PRE_MATCH_FREEZE_WINDOW_MS;
  const lifecycleStatus = normalizeLifecycleStatusV6(game.status);

  let existingFrozen = memoryFrozenByGame.get(game.id) ?? null;
  let existingSeal = memorySealRecordByGame.get(game.id) ?? null;

  const dbUrl = process.env.DATABASE_URL;
  const cachedNull = memoryNullUntilByGame.get(game.id);
  const hasValidNullCache =
    lifecycleStatus === "scheduled" &&
    cachedNull !== undefined &&
    nowMs >= cachedNull.cachedAtMs &&
    nowMs < cachedNull.untilMs &&
    nowMs < freezeAtMs;
  if (!existingFrozen && !hasValidNullCache && dbUrl) {
    try {
      const activeDb = serverDb(dbUrl);
      const storedExisting = activeDb ? await getFrozenMatchMainPick(activeDb, game.id) : null;
      if (storedExisting) {
        existingFrozen = mapStoredFrozenPick(storedExisting);
        memoryFrozenByGame.set(game.id, existingFrozen);
        memoryNullUntilByGame.delete(game.id);
      } else if (activeDb && lifecycleStatus === "scheduled" && freezeAtMs > nowMs + 1_000) {
        cacheNullFrozenPick(game.id, Math.min(nowMs + NULL_CACHE_TTL_MS, freezeAtMs - 1_000), nowMs);
      }
    } catch (err) {
      void err;
    }
  }

  if (existingFrozen) {
    if (!existingSeal) {
      existingSeal = createExistingSealFromSnapshot(game, existingFrozen, kickoffMs);
      if (existingSeal) {
        memorySealRecordByGame.set(game.id, existingSeal);
      }
    }
    return existingFrozen;
  }

  if (lifecycleStatus === "scheduled" && nowMs < freezeAtMs) {
    return null;
  }

  const kickoffUtcCanonical = formatEpochMsUtc(kickoffMs);
  const meta = resolveGameMeta(game);
  const candidateSnapshot = createFrozenMainPickSnapshot(game);

  let incomingAnalysis: PreKickoffAnalysisPayloadV6 | null = null;
  if (candidateSnapshot) {
    if (options.inputsAsOfUtc !== undefined) {
      if (typeof options.inputsAsOfUtc === "string" && options.inputsAsOfUtc.trim().length > 0) {
        incomingAnalysis = buildAnalysisPayloadFromSnapshot(
          game,
          candidateSnapshot,
          options.inputsAsOfUtc,
        );
      }
    } else if (lifecycleStatus === "scheduled") {
      incomingAnalysis = buildAnalysisPayloadFromSnapshot(
        game,
        candidateSnapshot,
        now.toISOString(),
      );
    } else if (nowMs > kickoffMs) {
      incomingAnalysis = buildAnalysisPayloadFromSnapshot(
        game,
        candidateSnapshot,
        now.toISOString(),
      );
    }
  }

  const causalBackfillAnalysis =
    options.causalBackfillSnapshot &&
    typeof options.causalBackfillInputsAsOfUtc === "string" &&
    options.causalBackfillInputsAsOfUtc.trim().length > 0
      ? buildFrozenOnlyAnalysisPayloadFromSnapshot(
          options.causalBackfillSnapshot,
          options.causalBackfillInputsAsOfUtc,
        )
      : null;

  const sealOutcome = sealPreKickoffOutlookV6({
    matchId: game.id,
    sport: meta.sport,
    league: meta.league,
    homeTeam: meta.homeTeam,
    awayTeam: meta.awayTeam,
    kickoffUtc: kickoffUtcCanonical,
    status: game.status,
    incomingAnalysis,
    existingSealedRecord: null,
    causalBackfillAnalysis,
    allowPreKickoffRefresh: false,
  });

  if (
    !sealOutcome.hasForecast ||
    !sealOutcome.sealedRecord ||
    !verifyPreKickoffSealHashV6(sealOutcome.sealedRecord)
  ) {
    return null;
  }

  const usedCausalBackfill =
    sealOutcome.sealAction === "recovered_ft_from_causal_walkforward" ||
    sealOutcome.sealAction === "rejected_contaminated_sealed_from_causal_backfill";
  const resolvedSnapshot = usedCausalBackfill
    ? (options.causalBackfillSnapshot ?? null)
    : candidateSnapshot;
  if (!resolvedSnapshot) {
    return null;
  }

  if (dbUrl) {
    try {
      const activeDb = serverDb(dbUrl);
      const freezeAnchorDate =
        nowMs >= freezeAtMs ? now : new Date(Math.min(kickoffMs, freezeAtMs));
      const stored = activeDb
        ? await getOrFreezeMatchMainPick(
            activeDb,
            {
              gameId: resolvedSnapshot.gameId,
              pickId: resolvedSnapshot.pickId,
              pickLabel: resolvedSnapshot.label,
              categoryLabel: resolvedSnapshot.categoryLabel,
              marketGroup: resolvedSnapshot.marketGroup,
              selectionKey: resolvedSnapshot.selectionKey,
              probability: resolvedSnapshot.p,
              fairDecimal: resolvedSnapshot.fairDecimal,
              fairAmerican: resolvedSnapshot.fairAmerican,
              kickoffAt: new Date(kickoffMs),
            },
            freezeAnchorDate,
          )
        : null;
      if (stored) {
        const mapped = mapStoredFrozenPick(stored);
        memoryFrozenByGame.set(game.id, mapped);
        memoryNullUntilByGame.delete(game.id);
        const matchesCandidate =
          mapped.pickId === resolvedSnapshot.pickId &&
          mapped.selectionKey === resolvedSnapshot.selectionKey &&
          Math.abs(mapped.p - resolvedSnapshot.p) < 1e-9 &&
          Math.abs(mapped.fairDecimal - resolvedSnapshot.fairDecimal) < 1e-9;
        if (matchesCandidate) {
          memorySealRecordByGame.set(game.id, sealOutcome.sealedRecord);
        } else {
          const mappedSeal = createExistingSealFromSnapshot(game, mapped, kickoffMs);
          if (mappedSeal) {
            memorySealRecordByGame.set(game.id, mappedSeal);
          }
        }
        return mapped;
      }
    } catch (err) {
      void err;
    }
  }

  memoryFrozenByGame.set(game.id, resolvedSnapshot);
  memoryNullUntilByGame.delete(game.id);
  memorySealRecordByGame.set(game.id, sealOutcome.sealedRecord);
  return resolvedSnapshot;
}

export function clearServerFrozenPicksCacheForTests(): void {
  memoryFrozenByGame.clear();
  memorySealRecordByGame.clear();
  memoryNullUntilByGame.clear();
}

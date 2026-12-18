"use client";

import { useCallback, useMemo, useState } from "react";
import { parseStrictFiniteNumber, type LivePhase } from "@pitchlab/contracts/client";
import type { LiveAsianPickState, LivePickLineupAlert } from "../atomic";
import { useSafeEffect, useVisibilityPolling } from "../hooks";

export type LiveTrackedDirection = "over" | "under" | "handicap";

export interface LiveTrackedPickLegSnapshot {
  readonly pickId: string;
  readonly gameId: string;
  readonly phase: LivePhase;
  readonly leagueLabel?: string;
  readonly matchLabel: string;
  readonly pickLabel: string;
  readonly href?: string | null;
  readonly clockLabel: string;
  readonly actualValue: number;
  readonly targetLine: number;
  readonly unitLabel: string;
  readonly direction: LiveTrackedDirection;
  readonly projectedFinal: number | null;
  readonly asianState: LiveAsianPickState | null;
  readonly starterAlert: LivePickLineupAlert;
  readonly starterAlertDetail: string | null;
}

export interface LiveTrackedPickSnapshot {
  readonly id: string;
  readonly pickId: string;
  readonly gameId: string;
  readonly pickKind: "single" | "parlay";
  readonly phase: LivePhase;
  readonly leagueLabel?: string;
  readonly matchLabel: string;
  readonly pickLabel: string;
  readonly href: string | null;
  readonly clockLabel: string;
  readonly actualValue: number;
  readonly targetLine: number;
  readonly unitLabel: string;
  readonly direction: LiveTrackedDirection;
  readonly projectedFinal: number | null;
  readonly asianState: LiveAsianPickState | null;
  readonly starterAlert: LivePickLineupAlert;
  readonly starterAlertDetail: string | null;
  readonly hitLocked?: boolean;
  readonly legs: readonly LiveTrackedPickLegSnapshot[];
}

export interface ParsedLiveTrackedPicksResponse {
  readonly nextPollSeconds: number | null;
  readonly items: readonly LiveTrackedPickSnapshot[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseLivePhase(raw: unknown): LivePhase {
  if (
    raw === "scheduled" ||
    raw === "live" ||
    raw === "halftime" ||
    raw === "final" ||
    raw === "penalties" ||
    raw === "postponed" ||
    raw === "cancelled" ||
    raw === "unknown"
  ) {
    return raw;
  }
  return "unknown";
}

function parseDirection(raw: unknown): LiveTrackedDirection {
  if (raw === "under" || raw === "handicap") return raw;
  return "over";
}

function parseAsianState(raw: unknown): LiveAsianPickState | null {
  if (
    raw === "won_full" ||
    raw === "won_half" ||
    raw === "push" ||
    raw === "lost_half" ||
    raw === "lost_full"
  ) {
    return raw;
  }
  return null;
}

function parseStarterAlert(raw: unknown): LivePickLineupAlert {
  return raw === "titular_en_banca" ? "titular_en_banca" : null;
}

function parseSafeInternalPath(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

export function isLivePhaseOrAlertActive(
  phase: LivePhase,
  starterAlert: LivePickLineupAlert,
): boolean {
  return (
    phase === "live" ||
    phase === "halftime" ||
    phase === "penalties" ||
    starterAlert === "titular_en_banca"
  );
}

export function isActiveLiveTrackedPick(item: LiveTrackedPickSnapshot): boolean {
  return isLivePhaseOrAlertActive(item.phase, item.starterAlert);
}

function parseLiveLeg(raw: unknown): LiveTrackedPickLegSnapshot | null {
  if (!isPlainRecord(raw)) return null;
  const pickId = typeof raw.pickId === "string" ? raw.pickId : "";
  const gameId = typeof raw.gameId === "string" ? raw.gameId : "";
  const pickLabel = typeof raw.pickLabel === "string" ? raw.pickLabel : "";
  const matchLabel = typeof raw.matchLabel === "string" ? raw.matchLabel : "";
  const clockLabel = typeof raw.clockLabel === "string" ? raw.clockLabel : "En vivo";
  const actualValue = parseStrictFiniteNumber(raw.actualValue);
  const targetLine = parseStrictFiniteNumber(raw.targetLine);
  if (!pickId || !pickLabel || actualValue === null || targetLine === null) return null;
  const unitLabel =
    typeof raw.unitLabel === "string" && raw.unitLabel.length > 0 ? raw.unitLabel : "unid.";
  const projectedFinal = parseStrictFiniteNumber(raw.projectedFinal);
  const leagueLabel = typeof raw.leagueLabel === "string" ? raw.leagueLabel : undefined;
  const href = parseSafeInternalPath(raw.href);
  return {
    pickId,
    gameId,
    phase: parseLivePhase(raw.phase),
    ...(leagueLabel !== undefined ? { leagueLabel } : {}),
    matchLabel,
    pickLabel,
    ...(href !== null ? { href } : {}),
    clockLabel,
    actualValue,
    targetLine,
    unitLabel,
    direction: parseDirection(raw.direction),
    projectedFinal,
    asianState: parseAsianState(raw.asianState),
    starterAlert: parseStarterAlert(raw.starterAlert),
    starterAlertDetail:
      typeof raw.starterAlertDetail === "string" ? raw.starterAlertDetail : null,
  };
}

export function parseLiveTrackedPicksResponse(
  raw: unknown,
): ParsedLiveTrackedPicksResponse | null {
  if (!isPlainRecord(raw) || !Array.isArray(raw.items)) return null;
  const parsedPoll = parseStrictFiniteNumber(raw.nextPollSeconds);
  const items: LiveTrackedPickSnapshot[] = [];

  for (const entry of raw.items) {
    if (!isPlainRecord(entry)) continue;
    const id = typeof entry.id === "string" ? entry.id : "";
    const pickId = typeof entry.pickId === "string" ? entry.pickId : id;
    const gameId = typeof entry.gameId === "string" ? entry.gameId : "";
    const pickLabel = typeof entry.pickLabel === "string" ? entry.pickLabel : "";
    const matchLabel = typeof entry.matchLabel === "string" ? entry.matchLabel : "";
    const clockLabel = typeof entry.clockLabel === "string" ? entry.clockLabel : "En vivo";
    const actualValue = parseStrictFiniteNumber(entry.actualValue);
    const targetLine = parseStrictFiniteNumber(entry.targetLine);
    if (!id || !pickLabel || actualValue === null || targetLine === null) continue;
    const unitLabel =
      typeof entry.unitLabel === "string" && entry.unitLabel.length > 0
        ? entry.unitLabel
        : "unid.";
    const projectedFinal = parseStrictFiniteNumber(entry.projectedFinal);
    const leagueLabel = typeof entry.leagueLabel === "string" ? entry.leagueLabel : undefined;
    const legs: LiveTrackedPickLegSnapshot[] = [];
    if (Array.isArray(entry.legs)) {
      for (const legRaw of entry.legs) {
        const parsedLeg = parseLiveLeg(legRaw);
        if (parsedLeg) legs.push(parsedLeg);
      }
    }
    items.push({
      id,
      pickId,
      gameId,
      pickKind: entry.pickKind === "parlay" ? "parlay" : "single",
      phase: parseLivePhase(entry.phase),
      ...(leagueLabel !== undefined ? { leagueLabel } : {}),
      matchLabel,
      pickLabel,
      href: parseSafeInternalPath(entry.href),
      clockLabel,
      actualValue,
      targetLine,
      unitLabel,
      direction: parseDirection(entry.direction),
      projectedFinal,
      asianState: parseAsianState(entry.asianState),
      starterAlert: parseStarterAlert(entry.starterAlert),
      starterAlertDetail:
        typeof entry.starterAlertDetail === "string" ? entry.starterAlertDetail : null,
      ...(entry.hitLocked === true ? { hitLocked: true } : {}),
      legs,
    });
  }

  return {
    nextPollSeconds: parsedPoll !== null && parsedPoll > 0 ? parsedPoll : null,
    items,
  };
}

export interface UseLiveTrackedPicksOptions {
  readonly enabled: boolean;
  readonly endpoint?: string;
  readonly hasPendingEntries?: boolean;
  readonly minPollSeconds?: number;
  readonly maxPollSeconds?: number;
  readonly defaultPollMs?: number;
}

export interface UseLiveTrackedPicksResult {
  readonly items: readonly LiveTrackedPickSnapshot[];
  readonly nextPollSeconds: number | null;
  readonly blocked: boolean;
  readonly loaded: boolean;
}

export function useLiveTrackedPicks({
  enabled,
  endpoint = "/api/me/live-picks",
  hasPendingEntries = false,
  minPollSeconds = 15,
  maxPollSeconds = 120,
  defaultPollMs = 30_000,
}: UseLiveTrackedPicksOptions): UseLiveTrackedPicksResult {
  const [items, setItems] = useState<readonly LiveTrackedPickSnapshot[]>([]);
  const [nextPollSeconds, setNextPollSeconds] = useState<number | null>(null);
  const [blocked, setBlocked] = useState<boolean>(false);
  const [loaded, setLoaded] = useState<boolean>(false);

  const canPoll = Boolean(enabled && !blocked);

  const fetchLivePicks = useCallback(
    async (signal?: AbortSignal) => {
      if (typeof fetch !== "function") return;
      try {
        const response = await fetch(endpoint, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { accept: "application/json" },
          ...(signal ? { signal } : {}),
        });
        if (signal?.aborted) return;
        if (response.status === 401 || response.status === 403) {
          setBlocked(true);
          setItems([]);
          setNextPollSeconds(null);
          setLoaded(true);
          return;
        }
        if (!response.ok) {
          setLoaded(true);
          return;
        }
        const raw: unknown = await response.json().catch(() => null);
        if (signal?.aborted) return;
        const parsed = parseLiveTrackedPicksResponse(raw);
        if (parsed) {
          setItems(parsed.items);
          setNextPollSeconds(parsed.nextPollSeconds);
        }
        setLoaded(true);
      } catch (err) {
        void err;
        if (!signal?.aborted) {
          setLoaded(true);
        }
      }
    },
    [endpoint],
  );

  useSafeEffect(() => {
    if (!canPoll) return;
    const controller = new AbortController();
    void fetchLivePicks(controller.signal);
    return () => {
      controller.abort();
    };
  }, [canPoll, fetchLivePicks]);

  const pollIntervalMs = useMemo(() => {
    if (!canPoll) return null;
    if (nextPollSeconds !== null) {
      return Math.max(minPollSeconds, Math.min(maxPollSeconds, nextPollSeconds)) * 1000;
    }
    if (items.length > 0 || hasPendingEntries) {
      return defaultPollMs;
    }
    return null;
  }, [
    canPoll,
    defaultPollMs,
    hasPendingEntries,
    items.length,
    maxPollSeconds,
    minPollSeconds,
    nextPollSeconds,
  ]);

  useVisibilityPolling(() => fetchLivePicks(), pollIntervalMs, canPoll);

  return {
    items,
    nextPollSeconds,
    blocked,
    loaded,
  };
}

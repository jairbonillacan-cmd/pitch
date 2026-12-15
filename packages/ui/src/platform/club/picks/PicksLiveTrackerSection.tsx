"use client";

import React, { Suspense } from "react";
import { parseStrictFiniteNumber } from "@pitchlab/contracts/client";
import { SofascoreCard } from "../../../components/ui/primitives";
import type {
  LiveAsianPickState,
  LivePickLineupAlert,
  LivePickProgressBarProps,
} from "../../atomic/LivePickProgressBar";
import type {
  LiveTrackedLegView,
  LiveTrackedPickView,
  ParsedLiveTrackedPayload,
} from "./picks-finder-model";
import { ensureLazyCss } from "../../lazy-css-registry";

ensureLazyCss("picks-secondary");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseLiveDirectionValue(value: unknown): "over" | "under" | "handicap" {
  if (value === "under" || value === "handicap") return value;
  return "over";
}

function parseAsianState(value: unknown): LiveAsianPickState | null {
  if (
    value === "won_full" ||
    value === "won_half" ||
    value === "push" ||
    value === "lost_half" ||
    value === "lost_full"
  ) {
    return value;
  }
  return null;
}

function parseStarterAlert(value: unknown): LivePickLineupAlert {
  return value === "titular_en_banca" ? "titular_en_banca" : null;
}

function parseLiveTrackedLeg(raw: unknown): LiveTrackedLegView | null {
  if (!isRecord(raw)) return null;
  const pickId = typeof raw.pickId === "string" ? raw.pickId : "";
  const gameId = typeof raw.gameId === "string" ? raw.gameId : "";
  const pickLabel = typeof raw.pickLabel === "string" ? raw.pickLabel : "";
  const matchLabel = typeof raw.matchLabel === "string" ? raw.matchLabel : "";
  const actualValue = parseStrictFiniteNumber(raw.actualValue);
  const targetLine = parseStrictFiniteNumber(raw.targetLine);
  const projectedFinal = parseStrictFiniteNumber(raw.projectedFinal);
  if (!pickId || !pickLabel || actualValue === null || targetLine === null) {
    return null;
  }
  return {
    pickId,
    gameId,
    leagueLabel: typeof raw.leagueLabel === "string" ? raw.leagueLabel : "",
    matchLabel,
    pickLabel,
    href: typeof raw.href === "string" && raw.href.startsWith("/") ? raw.href : "/app",
    clockLabel: typeof raw.clockLabel === "string" ? raw.clockLabel : "En vivo",
    actualValue,
    targetLine,
    unitLabel: typeof raw.unitLabel === "string" ? raw.unitLabel : "",
    direction: parseLiveDirectionValue(raw.direction),
    projectedFinal: projectedFinal ?? actualValue,
    asianState: parseAsianState(raw.asianState),
    starterAlert: parseStarterAlert(raw.starterAlert),
    starterAlertDetail: typeof raw.starterAlertDetail === "string" ? raw.starterAlertDetail : null,
  };
}

function parseLiveTrackedPick(raw: unknown): LiveTrackedPickView | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "string" ? raw.id : "";
  const pickId = typeof raw.pickId === "string" ? raw.pickId : id;
  const gameId = typeof raw.gameId === "string" ? raw.gameId : "";
  const pickLabel = typeof raw.pickLabel === "string" ? raw.pickLabel : "";
  const matchLabel = typeof raw.matchLabel === "string" ? raw.matchLabel : "";
  const actualValue = parseStrictFiniteNumber(raw.actualValue);
  const targetLine = parseStrictFiniteNumber(raw.targetLine);
  const projectedFinal = parseStrictFiniteNumber(raw.projectedFinal);
  if (!id || !pickLabel || actualValue === null || targetLine === null) {
    return null;
  }
  const rawLegs = Array.isArray(raw.legs) ? raw.legs : [];
  const legs: LiveTrackedLegView[] = [];
  for (const legRaw of rawLegs) {
    const parsedLeg = parseLiveTrackedLeg(legRaw);
    if (parsedLeg) legs.push(parsedLeg);
  }
  return {
    id,
    pickId,
    gameId,
    pickKind: raw.pickKind === "parlay" ? "parlay" : "single",
    leagueLabel: typeof raw.leagueLabel === "string" ? raw.leagueLabel : "",
    matchLabel,
    pickLabel,
    href: typeof raw.href === "string" && raw.href.startsWith("/") ? raw.href : "/app",
    clockLabel: typeof raw.clockLabel === "string" ? raw.clockLabel : "En vivo",
    actualValue,
    targetLine,
    unitLabel: typeof raw.unitLabel === "string" ? raw.unitLabel : "",
    direction: parseLiveDirectionValue(raw.direction),
    projectedFinal: projectedFinal ?? actualValue,
    asianState: parseAsianState(raw.asianState),
    starterAlert: parseStarterAlert(raw.starterAlert),
    starterAlertDetail: typeof raw.starterAlertDetail === "string" ? raw.starterAlertDetail : null,
    hitLocked: raw.hitLocked === true,
    legs,
  };
}

export function parseLiveTrackedPicksPayload(raw: unknown): ParsedLiveTrackedPayload | null {
  if (!isRecord(raw) || !Array.isArray(raw.items)) return null;
  const items: LiveTrackedPickView[] = [];
  for (const entry of raw.items) {
    const parsed = parseLiveTrackedPick(entry);
    if (parsed) items.push(parsed);
  }
  const nextPoll =
    raw.nextPollSeconds === null ? null : parseStrictFiniteNumber(raw.nextPollSeconds);
  return {
    nextPollSeconds: nextPoll,
    items,
  };
}

export interface PicksLiveTrackerSectionProps {
  readonly liveTrackedItems: readonly LiveTrackedPickView[];
  readonly hasAccountSessionAuth: boolean;
  readonly liveTrackerLoaded: boolean;
  readonly ProgressBar: React.ComponentType<LivePickProgressBarProps>;
}

export function PicksLiveTrackerSection({
  liveTrackedItems,
  hasAccountSessionAuth,
  liveTrackerLoaded,
  ProgressBar,
}: PicksLiveTrackerSectionProps): React.JSX.Element {
  return (
    <SofascoreCard
      title="Seguimiento en vivo de tus picks"
      meta={`${liveTrackedItems.length} ${liveTrackedItems.length === 1 ? "seguido" : "seguidos"}`}
      density="compact"
    >
      {liveTrackedItems.length > 0 ? (
        <Suspense fallback={null}>
          <div className="pl-scr-live-tracker-grid" data-live-tracker-strip="">
            {liveTrackedItems.map((tracked) => (
              <div
                key={tracked.id}
                className="pl-scr-live-tracker-card"
                data-picks-live-progress=""
              >
                <ProgressBar
                  pickLabel={tracked.pickLabel}
                  matchLabel={
                    tracked.leagueLabel
                      ? `${tracked.leagueLabel} · ${tracked.matchLabel}`
                      : tracked.matchLabel
                  }
                  clockLabel={tracked.clockLabel}
                  actualValue={tracked.actualValue}
                  targetLine={tracked.targetLine}
                  unitLabel={tracked.unitLabel}
                  direction={tracked.direction}
                  projectedFinal={tracked.projectedFinal}
                  asianState={tracked.asianState}
                  starterAlert={tracked.starterAlert}
                  starterAlertDetail={tracked.starterAlertDetail}
                />
                {tracked.pickKind === "parlay" && tracked.legs.length > 1 ? (
                  <details className="pl-scr-live-legs">
                    <summary className="pl-scr-live-legs-summary num">
                      Ver {tracked.legs.length} piernas del parlay
                    </summary>
                    <div className="pl-scr-live-legs-list">
                      {tracked.legs.map((leg) => (
                        <ProgressBar
                          key={leg.pickId}
                          pickLabel={leg.pickLabel}
                          matchLabel={
                            leg.leagueLabel
                              ? `${leg.leagueLabel} · ${leg.matchLabel}`
                              : leg.matchLabel
                          }
                          clockLabel={leg.clockLabel}
                          actualValue={leg.actualValue}
                          targetLine={leg.targetLine}
                          unitLabel={leg.unitLabel}
                          direction={leg.direction}
                          projectedFinal={leg.projectedFinal}
                          asianState={leg.asianState}
                          starterAlert={leg.starterAlert}
                          starterAlertDetail={leg.starterAlertDetail}
                          compact
                        />
                      ))}
                    </div>
                  </details>
                ) : null}
              </div>
            ))}
          </div>
        </Suspense>
      ) : (
        <p className="pl-scr-live-tracker-note">
          {hasAccountSessionAuth && liveTrackerLoaded
            ? "No tienes picks sellados en juego. Sella uno desde Próximos y aquí verás su avance contra la línea."
            : "Inicia sesión para seguir en vivo tus picks sellados contra su línea."}
        </p>
      )}
    </SofascoreCard>
  );
}

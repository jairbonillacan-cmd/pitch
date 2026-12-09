"use client";

import React from "react";
import {
  LIVE_PHASE_LABEL_ES,
  isLivePhaseActive,
  type LiveScoreboardEntry,
} from "@pitchlab/contracts/client";
import { MaestroIcon } from "../components/MaestroIcon";
import { useSafeEffect } from "../hooks";
import {
  DEFAULT_FOLLOW_ALERTS,
  type FollowAlerts,
  useFollowAlerts,
  usePlatformActions,
  useWatchlistGameIds,
} from "../platform-provider";

export function formatLivePhaseText(
  entry: LiveScoreboardEntry,
  kickoffLocal?: string,
  short = false,
): string {
  if (entry.phase === "live" && entry.clock) {
    return entry.clock.includes(":") || entry.clock.includes("'")
      ? entry.clock
      : `${entry.clock}'`;
  }
  if (entry.phase === "scheduled" && kickoffLocal) return kickoffLocal;
  if (short && entry.phase === "halftime") return "MT";
  return LIVE_PHASE_LABEL_ES[entry.phase];
}

export function LivePhaseBadge({
  entry,
  kickoffLocal,
  short = false,
}: {
  entry: LiveScoreboardEntry;
  kickoffLocal?: string;
  short?: boolean;
}): React.JSX.Element {
  const active = isLivePhaseActive(entry.phase);
  const text = formatLivePhaseText(entry, kickoffLocal, short);
  return (
    <span className={`pl-live-phase pl-live-phase--${entry.phase}`}>
      {active ? <span className="pl-live-pulse" aria-hidden="true" /> : null}
      <span className="num">{text}</span>
      {entry.phase === "live" ? <span className="sr-only"> · en vivo</span> : null}
      {short && entry.phase === "halftime" ? <span className="sr-only"> · medio tiempo</span> : null}
    </span>
  );
}

export function FollowControl({
  gameId,
  compact = false,
}: {
  gameId: string;
  compact?: boolean;
}): React.JSX.Element {
  const { toggleWatchlistGame, setFollowAlerts } = usePlatformActions();
  const watchlistGameIds = useWatchlistGameIds();
  const followAlerts = useFollowAlerts();
  const following = watchlistGameIds.includes(gameId);
  const [closingAlerts, setClosingAlerts] = React.useState(false);
  const [pulseSeq, setPulseSeq] = React.useState(0);
  const prevFollowingRef = React.useRef(following);

  useSafeEffect(() => {
    if (prevFollowingRef.current && !following && !compact) {
      setClosingAlerts(true);
      const t = window.setTimeout(() => setClosingAlerts(false), 230);
      prevFollowingRef.current = following;
      return () => window.clearTimeout(t);
    }
    if (following) {
      setClosingAlerts(false);
    }
    prevFollowingRef.current = following;
    return undefined;
  }, [following, compact]);

  const alerts = followAlerts[gameId] ?? DEFAULT_FOLLOW_ALERTS;
  const toggleAlert = (key: keyof FollowAlerts) =>
    setFollowAlerts(gameId, { ...alerts, [key]: !alerts[key] });
  const showAlerts = !compact && (following || closingAlerts);

  return (
    <div className="pl-live-follow">
      <button
        type="button"
        className={`pl-live-follow-btn${following ? " is-on" : ""}${pulseSeq > 0 ? " is-pulsing" : ""}`}
        data-pulse-seq={pulseSeq > 0 ? pulseSeq : undefined}
        aria-pressed={following}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setPulseSeq((n) => n + 1);
          toggleWatchlistGame(gameId);
        }}
        onAnimationEnd={() => setPulseSeq(0)}
      >
        <span key={following ? "on" : "off"} className="pl-live-follow-ico">
          <MaestroIcon name={following ? "check" : "bell"} size={14} />
        </span>
        <span className={compact ? "sr-only" : undefined}>
          {following ? "Siguiendo" : "Seguir"}
        </span>
      </button>
      {showAlerts ? (
        <div
          className="pl-live-alerts-shell"
          data-closing={!following && closingAlerts ? "" : undefined}
          aria-hidden={!following || undefined}
        >
          <div className="pl-live-alerts-inner">
            <fieldset className="pl-live-alerts">
              <legend className="sr-only">Avisos de este partido</legend>
              {(
                [
                  ["kickoff", "Inicio"],
                  ["goals", "Goles"],
                  ["final", "Final"],
                ] as const
              ).map(([key, label], idx) => (
                <label
                  key={key}
                  className="pl-live-chip"
                  style={{ "--chip-idx": idx } as React.CSSProperties}
                >
                  <input
                    type="checkbox"
                    checked={alerts[key]}
                    onChange={() => toggleAlert(key)}
                  />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
          </div>
        </div>
      ) : null}
    </div>
  );
}

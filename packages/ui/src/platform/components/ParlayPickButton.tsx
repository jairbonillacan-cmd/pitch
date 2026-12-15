"use client";

import React from "react";
import { useIsPickInParlay, usePlatformActions } from "../platform-provider";
import type { MatchPick } from "../types";
import { MaestroIcon } from "./MaestroPrimitives";

export function ParlayPickButton({
  pick,
  matchLabel,
  className = "pl-home-parlay-btn",
}: {
  readonly pick: MatchPick;
  readonly matchLabel: string;
  readonly className?: string;
}): React.JSX.Element {
  const { addPickToParlay, removePickFromParlay } = usePlatformActions();
  const inParlay = useIsPickInParlay(pick.id);
  return (
    <button
      type="button"
      className={`${className} ${inParlay ? "is-on" : ""}`.trim()}
      aria-pressed={inParlay}
      aria-label={`${inParlay ? "Quitar del parlay" : "Agregar al parlay"}: ${pick.label}, ${matchLabel}`}
      onClick={() => (inParlay ? removePickFromParlay(pick.id) : addPickToParlay(pick))}
    >
      <MaestroIcon name={inParlay ? "check" : "plus"} size={14} />
      <span>{inParlay ? "En parlay" : "Parlay"}</span>
    </button>
  );
}

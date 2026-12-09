"use client";

import React, { useCallback } from "react";
import { DailyResultsCalendar } from "../components/DailyResultsCalendar";
import { buildModelDailyCalendar } from "../record-stats";
import type { LandingFinishedResultItem } from "./landing-builders";

export function PublicResultsCalendar({
  filtered,
}: {
  readonly filtered: readonly LandingFinishedResultItem[];
}): React.JSX.Element {
  const buildPublicCalendar = useCallback(
    (ym: string) =>
      buildModelDailyCalendar(
        filtered
          .filter((item) => Boolean(item.kickoffUtc))
          .map((item) => ({
            id: item.id,
            kickoffUtc: item.kickoffUtc ?? "",
            label: item.scoreLabel,
            subtitle: `${item.leagueLabel} · ${item.pickLabel}`,
            hit: item.hit,
          })),
        ym || undefined,
      ),
    [filtered],
  );

  return <DailyResultsCalendar buildMonth={buildPublicCalendar} mode="model" />;
}

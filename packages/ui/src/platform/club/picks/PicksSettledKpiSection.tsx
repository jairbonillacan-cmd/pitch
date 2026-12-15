"use client";

import React, { useMemo } from "react";
import { SofascoreKpiStrip, type SofascoreKpiItem } from "../../../components/ui/primitives";
import type { ScreenerItem, TimingMode } from "./picks-finder-model";
import { ensureLazyCss } from "../../lazy-css-registry";

ensureLazyCss("picks-secondary");

export function computeSettledScreenerKpis(
  rows: readonly ScreenerItem[],
  timing: TimingMode,
): readonly SofascoreKpiItem[] {
  if (timing !== "settled") return [];
  let hits = 0;
  let misses = 0;
  let pushes = 0;
  for (const item of rows) {
    if (item.settlement === "hit") hits += 1;
    else if (item.settlement === "miss") misses += 1;
    else if (item.settlement === "push") pushes += 1;
  }
  const decided = hits + misses;
  const hitRateLabel = decided > 0 ? `${((hits / decided) * 100).toFixed(1)} %` : "—";
  return [
    {
      id: "settled-total",
      label: "Picks terminados",
      value: String(rows.length),
      delta: pushes > 0 ? `${pushes} push` : null,
    },
    {
      id: "settled-hits",
      label: "Ganados",
      value: String(hits),
      tone: "positive",
    },
    {
      id: "settled-misses",
      label: "Perdidos",
      value: String(misses),
      tone: misses > 0 ? "negative" : "default",
    },
    {
      id: "settled-rate",
      label: "Tasa real",
      value: hitRateLabel,
      tone: decided > 0 && hits / decided >= 0.55 ? "positive" : "brand",
    },
  ];
}

export function PicksSettledKpiSection({
  rows,
  timing,
}: {
  readonly rows: readonly ScreenerItem[];
  readonly timing: TimingMode;
}): React.JSX.Element | null {
  const settledKpis = useMemo(
    () => computeSettledScreenerKpis(rows, timing),
    [rows, timing],
  );
  if (settledKpis.length === 0) return null;
  return <SofascoreKpiStrip items={settledKpis} />;
}

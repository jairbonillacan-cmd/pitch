"use client";

import React, { useMemo } from "react";
import type { OddsFormat, PlatformGame, PlatformGameDetail } from "../../../types";
import { SportOutlookCard } from "./SportOutlookCard";
import { platformGameToSportOutlook } from "./sport-outlook-mapper";

export function GameSportOutlookSection({
  game,
  detail,
  oddsFormat,
}: {
  game: PlatformGame;
  detail?: PlatformGameDetail | null;
  oddsFormat: OddsFormat;
}): React.JSX.Element | null {
  const outlook = useMemo(
    () => platformGameToSportOutlook(game, detail),
    [detail, game],
  );
  if (!outlook) return null;
  return <SportOutlookCard outlook={outlook} oddsFormat={oddsFormat} />;
}

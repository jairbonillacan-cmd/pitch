import "../club-sports-pages.css";
import "../club-home-rail.css";
import "../club-home.css";
import "../atomic-core.css";
import React, { Suspense } from "react";
import { PlatformGamesSupplement } from "@pitchlab/ui/games-supplement";
import { HomeClubView } from "@pitchlab/ui/home";
import { HomeClubSkeleton } from "@pitchlab/ui/route-skeletons";
import type { PlatformLeagueSummary } from "@pitchlab/ui/types";
import {
  buildDeferredLeagueSummaries,
  yieldForStreamFlush,
} from "../../src/server/club-shell-viewer";
import { loadInitialShellDatasetForAccess } from "../../src/server/platform-data";
import { getViewerAccess } from "../../src/server/viewer-access";

function leagueSummaryMatchesBase(
  stage: PlatformLeagueSummary,
  base: PlatformLeagueSummary,
): boolean {
  return (
    stage.league === base.league &&
    stage.label === base.label &&
    stage.logoUrl === base.logoUrl &&
    stage.sport === base.sport &&
    stage.season === base.season &&
    stage.roundLabel === base.roundLabel &&
    stage.totalGames === base.totalGames &&
    stage.upcomingCount === base.upcomingCount &&
    stage.finishedCount === base.finishedCount &&
    Boolean(stage.activeInWindow) === Boolean(base.activeInWindow) &&
    stage.leaderName === base.leaderName &&
    stage.leaderPoints === base.leaderPoints &&
    stage.standings.length === 0 &&
    base.standings.length === 0
  );
}

function selectChangedLeagueSummaries(
  stageLeagues: readonly PlatformLeagueSummary[],
): PlatformLeagueSummary[] | undefined {
  const baseByLeague = new Map(
    buildDeferredLeagueSummaries().map((entry) => [entry.league, entry]),
  );
  const changed: PlatformLeagueSummary[] = [];
  for (const entry of stageLeagues) {
    const base = baseByLeague.get(entry.league);
    if (!base || !leagueSummaryMatchesBase(entry, base)) {
      changed.push(entry);
    }
  }
  return changed.length > 0 ? changed : undefined;
}

async function HomeClubStreamContent(): Promise<React.JSX.Element> {
  await yieldForStreamFlush();
  const access = await getViewerAccess();
  const stage1 = loadInitialShellDatasetForAccess(access.fullAccess);
  const changedLeagues = selectChangedLeagueSummaries(stage1.leagues);
  return (
    <PlatformGamesSupplement
      games={stage1.games}
      leagues={changedLeagues}
      teams={stage1.teams}
      dailyPromoPickId={stage1.dailyPromoPickId}
      tipsterWeeklyPickId={stage1.tipsterWeeklyPickId}
      tipsterWeeklySlug={stage1.tipsterWeeklySlug}
    >
      <HomeClubView />
    </PlatformGamesSupplement>
  );
}

export default function ClubHomePage(): React.JSX.Element {
  return (
    <Suspense fallback={<HomeClubSkeleton />}>
      <HomeClubStreamContent />
    </Suspense>
  );
}

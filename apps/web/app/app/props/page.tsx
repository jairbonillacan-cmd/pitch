import "../../atomic-core.css";
import "../../atomic-table.css";
import "../../atomic-betlab.css";
import "../../editorial-primitives.css";
import "../../props-betlab.css";
import React, { Suspense } from "react";
import { PropsLabClubView } from "@pitchlab/ui/props";
import { PropsSkeleton } from "@pitchlab/ui/route-skeletons";
import { yieldForStreamFlush } from "../../../src/server/club-shell-viewer";
import {
  hasWarmInitialShellCache,
  loadShellPlayerProps,
} from "../../../src/server/platform-data";
import {
  buildRivalDefenseIndexCached,
  hasWarmPlayerPropStreakCache,
  loadPlayerPropStreakCards,
  loadStructuredPlayerProps,
} from "../../../src/server/props-explorer";
import { getViewerAccess } from "../../../src/server/viewer-access";

export const dynamic = "force-dynamic";

async function ClubPropsStreamContent(): Promise<React.JSX.Element> {
  const access = await getViewerAccess();
  const isWarm =
    !access.fullAccess || (hasWarmInitialShellCache() && hasWarmPlayerPropStreakCache(36));
  await yieldForStreamFlush({ force: !isWarm, warm: isWarm });
  const streakCards = access.fullAccess ? loadPlayerPropStreakCards(36) : [];
  const basePlayerProps = loadShellPlayerProps({ fullAccess: access.fullAccess });
  const playerProps = access.fullAccess
    ? loadStructuredPlayerProps({ fullAccess: true, baseProps: basePlayerProps })
    : [];
  const rivalDefenseByLeagueTeam = access.fullAccess
    ? buildRivalDefenseIndexCached(playerProps.map((prop) => String(prop.league)))
    : undefined;

  return (
    <PropsLabClubView
      streakCards={streakCards}
      playerProps={playerProps}
      rivalDefenseByLeagueTeam={rivalDefenseByLeagueTeam}
    />
  );
}

export default function ClubPropsPage(): React.JSX.Element {
  return (
    <Suspense fallback={<PropsSkeleton />}>
      <ClubPropsStreamContent />
    </Suspense>
  );
}

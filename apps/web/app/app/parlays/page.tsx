import React, { Suspense } from "react";
import "../../picks-evidence.css";
import "../../editorial-primitives.css";
import "../../parlays-builder.css";
import { PlatformGamesSupplement } from "@pitchlab/ui/games-supplement";
import { ParlayBuilderClubView } from "@pitchlab/ui/parlays";
import { ParlaysSkeleton } from "@pitchlab/ui/route-skeletons";
import { yieldForStreamFlush } from "../../../src/server/club-shell-viewer";
import {
  hasWarmParlayStreamCache,
  loadParlayStreamSupplementForAccess,
} from "../../../src/server/platform-data";
import { getViewerAccess } from "../../../src/server/viewer-access";

async function ParlaysStreamContent(): Promise<React.JSX.Element> {
  const access = await getViewerAccess();
  const isWarm = hasWarmParlayStreamCache(access.fullAccess);
  await yieldForStreamFlush({ force: !isWarm, warm: isWarm });
  const supplement = loadParlayStreamSupplementForAccess(access.fullAccess);
  return (
    <PlatformGamesSupplement
      games={supplement.games}
      dailyPromoPickId={supplement.dailyPromoPickId}
      tipsterWeeklyPickId={supplement.tipsterWeeklyPickId}
      tipsterWeeklySlug={supplement.tipsterWeeklySlug}
    >
      <ParlayBuilderClubView />
    </PlatformGamesSupplement>
  );
}

export default function ClubParlaysPage(): React.JSX.Element {
  return (
    <Suspense fallback={<ParlaysSkeleton />}>
      <ParlaysStreamContent />
    </Suspense>
  );
}

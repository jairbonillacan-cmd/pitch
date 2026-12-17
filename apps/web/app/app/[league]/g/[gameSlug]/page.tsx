import "../../../../club-sports-pages.css";
import "../../../../badges.css";
import "../../../../match-studio.css";
import "../../../../referee-rigor.css";
import "../../../../live.css";
import "../../../../pre-match.css";
import "../../../../sport-outlook.css";
import "../../../../picks-evidence.css";
import "../../../../atomic-core.css";
import "../../../../atomic-table.css";
import "../../../../atomic-pitch.css";
import "../../../../match-deep-panels.css";
import path from "node:path";
import React, { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { asLeagueId, isOverdueEvent, resolveGameBySlugOrId } from "@pitchlab/contracts";
import { PlatformGamesSupplement } from "@pitchlab/ui/games-supplement";
import { MatchStudioClubView } from "@pitchlab/ui/match-studio";
import { normalizeMatchTab } from "@pitchlab/ui/match-tab";
import { MatchDetailSkeleton } from "@pitchlab/ui/route-skeletons";
import { yieldForStreamFlush } from "../../../../../src/server/club-shell-viewer";
import {
  hasWarmSingleLeagueCache,
  loadGameDetail,
  loadGameSummary,
  loadLeagueStandings,
} from "../../../../../src/server/platform-data";
import {
  getCachedFileMtimeMs,
  loadCortexWriteup,
  loadLeagueSnapshotEnvelope,
  peekWarmShellIndexEntry,
  PRODUCT_LEAGUES,
  type ProductLeague,
} from "../../../../../src/server/snapshots";
import { getViewerAccess } from "../../../../../src/server/viewer-access";

function isProductLeague(val: string): val is ProductLeague {
  return (PRODUCT_LEAGUES as readonly string[]).includes(val);
}

type ResolvedMatchTab = ReturnType<typeof normalizeMatchTab>;

function resolveMatchGame(league: ProductLeague, gameSlug: string) {
  const idx = peekWarmShellIndexEntry();
  const entry = idx?.leagues[league];
  if (idx && entry?.state === "ready" && entry.data) {
    const latestMtime = getCachedFileMtimeMs(path.join(idx.root, league, "latest.json"));
    if (latestMtime > 0 && latestMtime <= idx.mtime) {
      const fastFound = resolveGameBySlugOrId(entry.data.games, gameSlug);
      if (fastFound) return fastFound;
    }
  }
  const envelope = loadLeagueSnapshotEnvelope(league);
  return envelope.data ? resolveGameBySlugOrId(envelope.data.games, gameSlug) : null;
}

async function CanonicalMatchStreamContent({
  league,
  gameId,
  initialTab,
}: {
  league: ProductLeague;
  gameId: string;
  initialTab: ResolvedMatchTab;
}): Promise<React.JSX.Element> {
  const isWarm = hasWarmSingleLeagueCache(league);
  await yieldForStreamFlush({ force: !isWarm, warm: isWarm });
  const writeup = loadCortexWriteup(league, gameId);
  const [access, detail, summary, leagueStandings] = await Promise.all([
    writeup ? getViewerAccess() : Promise.resolve(null),
    loadGameDetail(gameId),
    loadGameSummary(gameId),
    Promise.resolve().then(() => loadLeagueStandings(league)),
  ]);
  if (!summary || summary.id !== gameId || summary.league !== league) {
    redirect(`/app/${league}`);
  }
  const showCortex = Boolean(writeup && access?.fullAccess);
  const cortexSections = showCortex && writeup ? writeup.sections : null;
  const cortexHeadline = showCortex && writeup ? writeup.headline : null;

  return (
    <PlatformGamesSupplement games={[summary]}>
      <MatchStudioClubView
        leagueId={asLeagueId(league)}
        gameId={gameId}
        cortexSections={cortexSections}
        cortexHeadline={cortexHeadline}
        detail={detail}
        leagueStandings={leagueStandings}
        initialTab={initialTab}
      />
    </PlatformGamesSupplement>
  );
}

export default async function CanonicalMatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ league: string; gameSlug: string }>;
  searchParams?: Promise<{ tab?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const [{ league, gameSlug }, resolvedSearch] = await Promise.all([
    params,
    searchParams ?? Promise.resolve<{ tab?: string | string[] }>({}),
  ]);
  const initialTab = normalizeMatchTab(resolvedSearch.tab);
  if (!isProductLeague(league)) {
    notFound();
  }

  const resolvedGame = resolveMatchGame(league, gameSlug);
  if (!resolvedGame) {
    notFound();
  }
  if (isOverdueEvent(league, resolvedGame.status, resolvedGame.kickoffUtc, Date.now())) {
    redirect(`/app/${league}`);
  }

  const gameId = resolvedGame.id;

  return (
    <Suspense fallback={<MatchDetailSkeleton />}>
      <CanonicalMatchStreamContent
        league={league}
        gameId={gameId}
        initialTab={initialTab}
      />
    </Suspense>
  );
}

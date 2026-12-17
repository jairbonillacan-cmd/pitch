import "../../picks-evidence.css";
import "../../editorial-primitives.css";
import "../../picks-screener.css";
import React, { Suspense } from "react";
import { PlatformGamesSupplement } from "@pitchlab/ui/games-supplement";
import { PicksFinderClubView } from "@pitchlab/ui/picks";
import {
  selectPicksOfTheDay,
  type CatalogPickItem,
  type MarketFamilyId,
  type MatchPicksCatalog,
} from "@pitchlab/ui/picks-catalog";
import { PicksSkeleton } from "@pitchlab/ui/route-skeletons";
import type { MatchPick, PlatformDataset, PlatformGame } from "@pitchlab/ui/types";
import { yieldForStreamFlush } from "../../../src/server/club-shell-viewer";
import {
  hasWarmInitialShellCache,
  hasWarmScreenerCatalogsCache,
  loadGameSummary,
  loadInitialShellDatasetForAccess,
  loadServerPicksCatalogsForScreener,
  withoutGameDetail,
} from "../../../src/server/platform-data";
import { getViewerAccess } from "../../../src/server/viewer-access";

const SSR_MAX_PICKS_PER_CATALOG_GAME = 6;

interface MemoizedSlimCatalogBundle {
  readonly initialPicksOfTheDay: CatalogPickItem[];
  readonly slimInitialCatalogs: Record<string, MatchPicksCatalog>;
}

const slimCatalogsMemo = new WeakMap<
  Readonly<Record<string, MatchPicksCatalog>>,
  MemoizedSlimCatalogBundle
>();

function slimCatalogPickForSsr(item: CatalogPickItem): CatalogPickItem {
  if (item.evidence.windows.length >= 3 && item.evidence.bullets.length > 1) {
    return {
      ...item,
      evidence: {
        ...item.evidence,
        bullets: item.evidence.bullets.slice(0, 1),
      },
    };
  }
  return item;
}

function slimCatalogsForSsr(
  catalogs: Readonly<Record<string, MatchPicksCatalog>>,
  potdPickIds: ReadonlySet<string>,
): Record<string, MatchPicksCatalog> {
  const out: Record<string, MatchPicksCatalog> = {};
  for (const [gameId, catalog] of Object.entries(catalogs)) {
    const selected: CatalogPickItem[] = [];
    const selectedIds = new Set<string>();
    const addPick = (item: CatalogPickItem): void => {
      if (selectedIds.has(item.id)) return;
      selectedIds.add(item.id);
      selected.push(slimCatalogPickForSsr(item));
    };

    for (const item of catalog.picks) {
      if (
        potdPickIds.has(item.id) ||
        item.isDailyOpenPromo ||
        item.isTipsterWeeklyOpen
      ) {
        addPick(item);
      }
    }
    for (const item of catalog.picks) {
      if (selected.length >= SSR_MAX_PICKS_PER_CATALOG_GAME) break;
      if (item.isRecommendedByModel !== false) {
        addPick(item);
      }
    }
    for (const item of catalog.picks) {
      if (selected.length >= SSR_MAX_PICKS_PER_CATALOG_GAME) break;
      addPick(item);
    }

    const familyCounts: Partial<Record<MarketFamilyId, number>> = {};
    const availableFamilies: MarketFamilyId[] = [];
    for (const item of selected) {
      const prev = familyCounts[item.family] ?? 0;
      if (prev === 0) availableFamilies.push(item.family);
      familyCounts[item.family] = prev + 1;
    }

    out[gameId] = {
      ...catalog,
      totalPicks: selected.length,
      availableFamilies,
      familyCounts,
      picks: selected,
    };
  }
  return out;
}

function selectMinimalNonCatalogPicks(picks: readonly MatchPick[]): MatchPick[] {
  if (picks.length <= 1) return [...picks];
  const kept: MatchPick[] = [picks[0]!];
  const keptIds = new Set<string>([picks[0]!.id]);
  for (let i = 1; i < picks.length; i += 1) {
    const pk = picks[i]!;
    if ((pk.isDailyOpenPromo || pk.isTipsterWeeklyOpen) && !keptIds.has(pk.id)) {
      keptIds.add(pk.id);
      kept.push(pk);
    }
  }
  return kept;
}

function slimGameForPicksSsr(
  game: PlatformGame,
  hasCatalog: boolean,
): PlatformGame {
  const nextPicks = hasCatalog ? [] : selectMinimalNonCatalogPicks(game.picks);
  const baseMatchContext = game.preGame?.matchContext;
  const slimPreGame =
    game.preGame && baseMatchContext?.refereeStats
      ? {
          ...game.preGame,
          matchContext: {
            ...(baseMatchContext.isLocalDerby ? { isLocalDerby: true } : {}),
            ...(baseMatchContext.referee ? { referee: baseMatchContext.referee } : {}),
          },
        }
      : game.preGame;

  const { counts: _counts, restDays: _restDays, ...restGame } = game;
  void _counts;
  void _restDays;
  return {
    ...restGame,
    picks: nextPicks,
    preGame: slimPreGame,
  };
}

function getOrBuildSlimCatalogBundle(
  initialCatalogs: Readonly<Record<string, MatchPicksCatalog>>,
  hasCatalogs: boolean,
): MemoizedSlimCatalogBundle {
  const cached = slimCatalogsMemo.get(initialCatalogs);
  if (cached) return cached;
  const allCatalogPicks = Object.values(initialCatalogs).flatMap((catalog) => catalog.picks);
  const initialPicksOfTheDay = selectPicksOfTheDay(allCatalogPicks, 3).map(slimCatalogPickForSsr);
  const potdPickIds = new Set(initialPicksOfTheDay.map((item) => item.id));
  const slimInitialCatalogs = hasCatalogs
    ? slimCatalogsForSsr(initialCatalogs, potdPickIds)
    : {};
  const entry: MemoizedSlimCatalogBundle = { initialPicksOfTheDay, slimInitialCatalogs };
  slimCatalogsMemo.set(initialCatalogs, entry);
  return entry;
}

interface MemoizedSupplementalBundle {
  readonly hasCatalogs: boolean;
  readonly missingIds: readonly string[];
  readonly supplementalGames: readonly PlatformGame[] | null;
}

const supplementalGamesMemo = new WeakMap<
  PlatformDataset,
  WeakMap<Readonly<Record<string, MatchPicksCatalog>>, MemoizedSupplementalBundle>
>();

function getOrBuildSupplementalMeta(
  stage1: PlatformDataset,
  initialCatalogs: Readonly<Record<string, MatchPicksCatalog>>,
  slimInitialCatalogs: Readonly<Record<string, MatchPicksCatalog>>,
  hasCatalogs: boolean,
): MemoizedSupplementalBundle {
  let byCatalog = supplementalGamesMemo.get(stage1);
  if (byCatalog) {
    const cached = byCatalog.get(initialCatalogs);
    if (cached) return cached;
  } else {
    byCatalog = new WeakMap();
    supplementalGamesMemo.set(stage1, byCatalog);
  }
  const catalogGameIds = hasCatalogs ? Object.keys(initialCatalogs) : [];
  const stage1Ids = hasCatalogs ? new Set(stage1.games.map((g) => g.id)) : null;
  const missingIds = stage1Ids ? catalogGameIds.filter((id) => !stage1Ids.has(id)) : [];
  const supplementalGames: readonly PlatformGame[] | null =
    missingIds.length === 0
      ? hasCatalogs
        ? stage1.games.map((game) =>
            slimGameForPicksSsr(
              game,
              Boolean(
                slimInitialCatalogs[game.id] && slimInitialCatalogs[game.id]!.picks.length > 0,
              ),
            ),
          )
        : stage1.games
      : null;
  const entry: MemoizedSupplementalBundle = {
    hasCatalogs,
    missingIds,
    supplementalGames,
  };
  byCatalog.set(initialCatalogs, entry);
  return entry;
}

async function PicksScreenerStreamContent(): Promise<React.JSX.Element> {
  const access = await getViewerAccess();
  const isWarm =
    hasWarmInitialShellCache() && hasWarmScreenerCatalogsCache(access.fullAccess);
  await yieldForStreamFlush({ force: !isWarm, warm: isWarm });
  const initialCatalogs = await loadServerPicksCatalogsForScreener({
    fullAccess: access.fullAccess,
  });
  const stage1 = loadInitialShellDatasetForAccess(access.fullAccess);
  const hasCatalogsInitial = Object.keys(initialCatalogs).length > 0;
  const { initialPicksOfTheDay, slimInitialCatalogs } = getOrBuildSlimCatalogBundle(
    initialCatalogs,
    hasCatalogsInitial,
  );
  const meta = getOrBuildSupplementalMeta(
    stage1,
    initialCatalogs,
    slimInitialCatalogs,
    hasCatalogsInitial,
  );
  let supplementalGames: readonly PlatformGame[];
  if (meta.supplementalGames !== null) {
    supplementalGames = meta.supplementalGames;
  } else {
    const extraSummaries = (
      await Promise.all(meta.missingIds.map((id) => loadGameSummary(id)))
    ).filter((g): g is NonNullable<typeof g> => g !== null);
    const slimExtra =
      extraSummaries.length > 0
        ? withoutGameDetail({ ...stage1, games: extraSummaries }).games
        : [];
    const rawSupplementalGames =
      slimExtra.length > 0 ? [...stage1.games, ...slimExtra] : stage1.games;
    supplementalGames = meta.hasCatalogs
      ? rawSupplementalGames.map((game) =>
          slimGameForPicksSsr(
            game,
            Boolean(
              slimInitialCatalogs[game.id] && slimInitialCatalogs[game.id]!.picks.length > 0,
            ),
          ),
        )
      : rawSupplementalGames;
  }

  return (
    <PlatformGamesSupplement
      games={supplementalGames}
      dailyPromoPickId={stage1.dailyPromoPickId}
      tipsterWeeklyPickId={stage1.tipsterWeeklyPickId}
      tipsterWeeklySlug={stage1.tipsterWeeklySlug}
    >
      <PicksFinderClubView
        initialCatalogs={slimInitialCatalogs}
        initialPicksOfTheDay={initialPicksOfTheDay}
      />
    </PlatformGamesSupplement>
  );
}

export default function ClubPicksPage(): React.JSX.Element {
  return (
    <Suspense fallback={<PicksSkeleton />}>
      <PicksScreenerStreamContent />
    </Suspense>
  );
}

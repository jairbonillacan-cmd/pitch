"use client";

import React, {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useDeferredValue,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { pluralEs, type LiveScoreboardEntry } from "@pitchlab/contracts/client";
import {
  Button,
  SofascoreEmptyState,
} from "../../components/ui/primitives";
import { isPickUnlocked } from "../access-guard";
import { normalizeBookKey } from "../bookmakers";
import { MaestroIcon, type MaestroIconName } from "../components/MaestroPrimitives";
import { MarketCategoryIcon } from "../components/MarketCategoryIcon";
import { PanelErrorBoundary } from "../components/PanelErrorBoundary";
import { AtmosphereStage, ClubWorkspaceShell } from "../components/ShellChrome";
import {
  useAbortableJson,
  useDebouncedValue,
  useMediaQuery,
  useSafeEffect,
  useVisibilityPolling,
} from "../hooks";
import { ensureLazyCss } from "../lazy-css-registry";
import type { computeLivePickProgress } from "../live/live-pick-progress";
import { useLiveScoreboard } from "../live/live-store";
import { catalogPickItemToMatchPick } from "../picks-catalog/catalog-adapters";
import type {
  CatalogPickItem,
  MatchPicksCatalog,
  PickLabResponsePayload,
  ScreenerApiResponse,
} from "../picks-catalog/catalog-types";
import {
  useJournalEntries,
  usePlatformActions,
  usePlatformCore,
} from "../platform-provider";
import {
  MAX_SAVED_SCREENER_VIEWS,
  sliderStepToOdds,
  type SavedScreenerView,
  type ScreenerSportFilter,
  type ScreenerWindowFilter,
} from "../screener-views";
import type {
  MatchPick,
  PlatformGame,
} from "../types";
import { addDays, matchesSportFilter, todayId } from "./home/home-model";
import type { PickLabCustomSelection } from "./picks/PickEvidenceLabDrawer";
import {
  DEFAULT_LIVE_TRACKER_POLL_MS,
  FLAT_PICKS_STEP,
  GAMES_PAGE_STEP,
  INITIAL_FLAT_PICKS,
  INITIAL_GAMES_SHOWN,
  MARKET_FAMILY_SHORT_LABELS,
  PER_MATCH_INITIAL_PICKS,
  PER_MATCH_LOAD_STEP,
  QUICK_PRESETS,
  TRIVIAL_ODDS_FLOOR,
  countAdvancedLayerFilters,
  normText,
  toSavedKind,
  toSavedSort,
  type Band,
  type DirectionFilter,
  type FilterAccordionId,
  type GroupMode,
  type LegacyFamilyGroup,
  type LiveTrackedPickView,
  type MarketFamilyFilter,
  type PeriodFilter,
  type PickTypeFilter,
  type PositionFilter,
  type QuickPresetId,
  type ScreenerItem,
  type ScreenerSortExtended,
  type TimingMode,
} from "./picks/picks-finder-model";
import {
  ScreenerMarketGroupHeader,
  ScreenerMatchGroupHeader,
  ScreenerPickTable,
  ScreenerPotdSection,
  loadBetBuilderDrawer,
  loadPickEvidenceLabDrawer,
} from "./picks/PicksScreenerWidgets";

import { PicksWorkspaceNav } from "./picks/PicksWorkspaceNav";
import {
  buildAllScreenerItems,
  evaluateScreenerSinglePass,
  resolvePicksOfTheDayItems,
} from "./picks/picks-screener-engine";
const LazyPickEvidenceLabDrawer = lazy(loadPickEvidenceLabDrawer);
const LazyBetBuilderDrawer = lazy(loadBetBuilderDrawer);
const LazyLivePickProgressBar = lazy(() => {
  ensureLazyCss("atomic-livebar");
  return import("../atomic/LivePickProgressBar").then((m) => ({
    default: m.LivePickProgressBar,
  }));
});
const LazyNonLinearOddsSlider = lazy(() =>
  import("./picks/NonLinearOddsSlider").then((m) => ({ default: m.NonLinearOddsSlider })),
);
const loadMobileFiltersSheet = () =>
  import("./picks/MobileFiltersSheet").then((m) => ({ default: m.MobileFiltersSheet }));
const LazyMobileFiltersSheet = lazy(loadMobileFiltersSheet);
const loadPicksFilterRail = () =>
  import("./picks/PicksFilterRail").then((m) => ({ default: m.PicksFilterRail }));
const LazyPicksFilterRail = lazy(loadPicksFilterRail);
const loadPicksLiveTrackerSection = () =>
  import("./picks/PicksLiveTrackerSection").then((m) => ({
    default: m.PicksLiveTrackerSection,
  }));
const LazyPicksLiveTrackerSection = lazy(loadPicksLiveTrackerSection);
const loadPicksSettledKpiSection = () =>
  import("./picks/PicksSettledKpiSection").then((m) => ({
    default: m.PicksSettledKpiSection,
  }));
const LazyPicksSettledKpiSection = lazy(loadPicksSettledKpiSection);
type ComputeLivePickProgressFn = typeof computeLivePickProgress;
let cachedLivePickProgressFn: ComputeLivePickProgressFn | null = null;
let pendingLivePickProgressFn: Promise<ComputeLivePickProgressFn> | null = null;
function loadLivePickProgress(): Promise<ComputeLivePickProgressFn> {
  if (cachedLivePickProgressFn) return Promise.resolve(cachedLivePickProgressFn);
  if (!pendingLivePickProgressFn) {
    pendingLivePickProgressFn = import("../live/live-pick-progress").then((m) => {
      cachedLivePickProgressFn = m.computeLivePickProgress;
      return m.computeLivePickProgress;
    });
  }
  return pendingLivePickProgressFn;
}

function PicksFilterRailFallback(): React.JSX.Element {
  return (
    <div
      className="pl-skel-card rounded-xl p-3 space-y-2.5"
      style={{ minBlockSize: "480px", inlineSize: "100%" }}
      role="status"
      aria-busy="true"
      aria-label="Cargando filtros"
    >
      <div className="pl-skel-bar h-5 w-28 rounded-md" />
      <div className="pl-skel-bar h-10 w-full rounded-lg" />
      <div className="pl-skel-bar h-10 w-full rounded-lg" />
      <div className="pl-skel-bar h-10 w-full rounded-lg" />
    </div>
  );
}

function subscribePageVisibility(onStoreChange: () => void): () => void {
  if (typeof document === "undefined") return () => undefined;
  document.addEventListener("visibilitychange", onStoreChange);
  return () => document.removeEventListener("visibilitychange", onStoreChange);
}

function getPageVisibilitySnapshot(): boolean {
  return typeof document === "undefined" ? true : document.visibilityState === "visible";
}

function getServerVisibilitySnapshot(): boolean {
  return true;
}

function hasHorizontalOverflow(el: HTMLElement): boolean {
  const parent = el.parentElement;
  if (!parent) return false;
  if (parent.scrollWidth > parent.clientWidth + 1) return true;
  const grandParent = parent.parentElement;
  return Boolean(grandParent && grandParent.scrollWidth > grandParent.clientWidth + 1);
}

function areGameListsStructurallySame(
  prev: readonly PlatformGame[],
  next: readonly PlatformGame[],
): boolean {
  if (prev === next) return true;
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i += 1) {
    const a = prev[i]!;
    const b = next[i]!;
    if (
      a.id !== b.id ||
      a.status !== b.status ||
      a.kickoffLocal !== b.kickoffLocal ||
      a.score?.home !== b.score?.home ||
      a.score?.away !== b.score?.away ||
      a.picks.length !== b.picks.length ||
      (a.parlayCandidates?.length ?? 0) !== (b.parlayCandidates?.length ?? 0) ||
      a.markets.length !== b.markets.length
    ) {
      return false;
    }
    for (let j = 0; j < a.picks.length; j += 1) {
      const ap = a.picks[j]!;
      const bp = b.picks[j]!;
      if (
        ap.id !== bp.id ||
        ap.label !== bp.label ||
        ap.result !== bp.result ||
        ap.isRedacted !== bp.isRedacted ||
        ap.marketDecimal !== bp.marketDecimal ||
        (ap.bookQuotes?.length ?? 0) !== (bp.bookQuotes?.length ?? 0)
      ) {
        return false;
      }
    }
  }
  return true;
}

export interface PicksFinderClubViewProps {
  readonly initialCatalogs?: Readonly<Record<string, MatchPicksCatalog>> | null;
  readonly initialPicksOfTheDay?: readonly CatalogPickItem[] | null;
}

interface ScreenerExtendedWireResponse extends ScreenerApiResponse {
  readonly tabCounts?: {
    readonly upcoming: number;
    readonly live: number;
    readonly settled: number;
  };
  readonly leagueFacets?: readonly {
    readonly league: string;
    readonly label: string;
    readonly sport: PlatformGame["sport"];
    readonly count: number;
  }[];
  readonly games?: Readonly<Record<string, PlatformGame>>;
}

export function PicksFinderClubView({
  initialCatalogs = null,
  initialPicksOfTheDay = null,
}: PicksFinderClubViewProps = {}): React.JSX.Element {
  const {
    dataset,
    viewerRole,
    hasAccountSessionAuth,
    oddsFormat,
    preferredBooks,
    userTimezone,
    savedScreenerViews,
  } = usePlatformCore();
  const {
    setSavedScreenerViews,
    setPreferredBooks,
    pushToast,
    openComposer,
    addPickToParlay,
    navigateTo,
    prefetchRoute,
  } = usePlatformActions();
  const journalEntries = useJournalEntries();
  const journalCount = journalEntries.length;
  const isDesktopViewport = useMediaQuery("(min-width: 1024px)", false);
  const [hideDesktopRailOnMobile, setHideDesktopRailOnMobile] = useState<boolean>(false);
  useSafeEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => {
      const shouldHide = !mq.matches;
      startTransition(() => {
        setHideDesktopRailOnMobile((prev) => (prev === shouldHide ? prev : shouldHide));
      });
    };
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const stableGamesRef = useRef<{
    readonly redacted: boolean;
    readonly games: readonly PlatformGame[];
  }>({
    redacted: Boolean(dataset.isServerRedactedForVisitor),
    games: dataset.games,
  });
  const stableDatasetGames = useMemo<readonly PlatformGame[]>(() => {
    const nextRedacted = Boolean(dataset.isServerRedactedForVisitor);
    if (
      stableGamesRef.current.redacted === nextRedacted &&
      areGameListsStructurallySame(stableGamesRef.current.games, dataset.games)
    ) {
      return stableGamesRef.current.games;
    }
    stableGamesRef.current = { redacted: nextRedacted, games: dataset.games };
    return dataset.games;
  }, [dataset.games, dataset.isServerRedactedForVisitor]);
  const tabsUid = useId();
  const tabPanelId = `${tabsUid}-panel`;
  const tabButtonRefs = useRef<Record<TimingMode, HTMLButtonElement | null>>({
    upcoming: null,
    live: null,
    settled: null,
  });

  const isPageVisible = useSyncExternalStore(
    subscribePageVisibility,
    getPageVisibilitySnapshot,
    getServerVisibilitySnapshot,
  );

  const [timing, setTiming] = useState<TimingMode>("upcoming");
  const deferredTiming = useDeferredValue(timing);
  const [groupMode, setGroupMode] = useState<GroupMode>("match");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [sport, setSport] = useState<ScreenerSportFilter>("all");
  const [league, setLeague] = useState<string>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [windowFilter, setWindowFilter] = useState<ScreenerWindowFilter>("all");
  const [band, setBand] = useState<Band>("all");
  const [family, setFamily] = useState<MarketFamilyFilter>("all");
  const [pickTypeFilter, setPickTypeFilter] = useState<PickTypeFilter>("all");
  const [directionFilter, setDirectionFilter] = useState<DirectionFilter>("all");
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("all");
  const [positionFilter, setPositionFilter] = useState<PositionFilter>("all");
  const [onlyRecommended, setOnlyRecommended] = useState<boolean>(true);
  const [includeTrivialOdds, setIncludeTrivialOdds] = useState<boolean>(false);
  const [onlyPositiveEdge, setOnlyPositiveEdge] = useState<boolean>(false);
  const [sort, setSort] = useState<ScreenerSortExtended>("recomendados");
  const [minOddsStep, setMinOddsStep] = useState<number>(0);
  const [maxOddsStep, setMaxOddsStep] = useState<number>(100);
  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(() => new Set());
  const [openAccordions, setOpenAccordions] = useState<ReadonlySet<FilterAccordionId>>(
    () => new Set<FilterAccordionId>(["casas"]),
  );
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState<boolean>(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState<boolean>(false);
  const [potdExpanded, setPotdExpanded] = useState<boolean>(false);
  const [visibleGamesCount, setVisibleGamesCount] = useState<number>(INITIAL_GAMES_SHOWN);
  const [perMatchVisibleCounts, setPerMatchVisibleCounts] = useState<
    Readonly<Record<string, number>>
  >({});
  const [flatShown, setFlatShown] = useState<number>(INITIAL_FLAT_PICKS);
  const [manualOddsByPick, setManualOddsByPick] = useState<Readonly<Record<string, string>>>({});
  const [openManualPickId, setOpenManualPickId] = useState<string | null>(null);
  const [builderTarget, setBuilderTarget] = useState<{
    readonly pick: MatchPick;
    readonly game: PlatformGame;
  } | null>(null);
  const [activeLabPickId, setActiveLabPickId] = useState<string | null>(null);
  const [activeLabOverride, setActiveLabOverride] = useState<CatalogPickItem | null>(null);

  useSafeEffect(() => {
    if (isDesktopViewport && mobileSheetOpen) {
      setMobileSheetOpen(false);
    }
  }, [isDesktopViewport, mobileSheetOpen]);

  const [extraCatalogs, setExtraCatalogs] = useState<Readonly<Record<string, MatchPicksCatalog>>>(
    {},
  );
  const [apiGamesById, setApiGamesById] = useState<Readonly<Record<string, PlatformGame>>>({});
  const [apiTabCounts, setApiTabCounts] = useState<{
    readonly upcoming: number;
    readonly live: number;
    readonly settled: number;
  } | null>(null);
  const [apiLeagueFacets, setApiLeagueFacets] = useState<
    readonly { readonly league: string; readonly label: string; readonly sport: PlatformGame["sport"] }[]
  >([]);
  const [apiPicksOfTheDay, setApiPicksOfTheDay] = useState<readonly CatalogPickItem[]>([]);
  const [apiPage, setApiPage] = useState<number>(1);
  const [loadedApiPage, setLoadedApiPage] = useState<number>(1);
  const [apiHasMore, setApiHasMore] = useState<boolean>(true);
  const lastMergedApiStampRef = useRef<string>("");
  const lastFilterSigRef = useRef<string>("");
  const leagueRef = useRef<string>(league);
  leagueRef.current = league;

  const [liveTrackedItems, setLiveTrackedItems] = useState<readonly LiveTrackedPickView[]>([]);
  const [liveTrackerLoaded, setLiveTrackerLoaded] = useState<boolean>(false);
  const [liveTrackerAuthBlocked, setLiveTrackerAuthBlocked] = useState<boolean>(false);
  const [liveTrackerPollMs, setLiveTrackerPollMs] = useState<number | null>(
    DEFAULT_LIVE_TRACKER_POLL_MS,
  );

  const debouncedSearch = useDebouncedValue(searchQuery, 180);
  const debouncedMinOddsStep = useDebouncedValue(minOddsStep, 180);
  const debouncedMaxOddsStep = useDebouncedValue(maxOddsStep, 180);
  const normalizedSearch = useMemo(() => normText(debouncedSearch.trim()), [debouncedSearch]);

  const debouncedMinOddsVal = useMemo(
    () => sliderStepToOdds(debouncedMinOddsStep) ?? 1.01,
    [debouncedMinOddsStep],
  );
  const debouncedMaxOddsVal = useMemo(
    () => sliderStepToOdds(debouncedMaxOddsStep),
    [debouncedMaxOddsStep],
  );
  const effectiveIncludeTrivial =
    includeTrivialOdds ||
    (debouncedMinOddsStep > 0 && debouncedMinOddsVal < TRIVIAL_ODDS_FLOOR);

  const screenerFilterSig = useMemo(
    () =>
      [
        timing,
        windowFilter,
        sort,
        sport,
        league,
        band,
        family,
        pickTypeFilter,
        onlyRecommended ? "1" : "0",
        effectiveIncludeTrivial ? "1" : "0",
        onlyPositiveEdge ? "1" : "0",
        String(debouncedMinOddsStep),
        String(debouncedMaxOddsStep),
        normalizedSearch,
      ].join("|"),
    [
      band,
      debouncedMaxOddsStep,
      debouncedMinOddsStep,
      effectiveIncludeTrivial,
      family,
      league,
      normalizedSearch,
      onlyPositiveEdge,
      onlyRecommended,
      pickTypeFilter,
      sort,
      sport,
      timing,
      windowFilter,
    ],
  );

  useSafeEffect(() => {
    if (!lastFilterSigRef.current) {
      lastFilterSigRef.current = screenerFilterSig;
      return;
    }
    if (lastFilterSigRef.current !== screenerFilterSig) {
      lastFilterSigRef.current = screenerFilterSig;
      lastMergedApiStampRef.current = "";
      setApiPage(1);
      setLoadedApiPage(1);
      setApiHasMore(true);
      setExtraCatalogs({});
      setApiGamesById({});
    }
  }, [screenerFilterSig]);

  const screenerFetchUrl = useMemo(() => {
    const params = new URLSearchParams({
      page: String(apiPage),
      pageSize: "24",
      tab: timing,
      day: windowFilter,
      sort,
      onlyRecommended: onlyRecommended ? "1" : "0",
      includeTrivial: effectiveIncludeTrivial ? "1" : "0",
    });
    if (sport !== "all") params.set("sport", sport);
    if (league !== "all") params.set("league", league);
    if (band !== "all") params.set("band", band);
    if (family !== "all") params.set("family", family);
    if (pickTypeFilter !== "all") params.set("pickType", pickTypeFilter);
    if (onlyPositiveEdge) params.set("onlyPositiveEdge", "1");
    if (debouncedMinOddsStep > 0) params.set("minOdds", debouncedMinOddsVal.toFixed(2));
    if (debouncedMaxOddsVal !== null) params.set("maxOdds", debouncedMaxOddsVal.toFixed(2));
    if (normalizedSearch.length > 0) params.set("q", normalizedSearch);
    return `/api/picks/screener?${params.toString()}`;
  }, [
    apiPage,
    band,
    debouncedMaxOddsVal,
    debouncedMinOddsStep,
    debouncedMinOddsVal,
    effectiveIncludeTrivial,
    family,
    league,
    normalizedSearch,
    onlyPositiveEdge,
    onlyRecommended,
    pickTypeFilter,
    sort,
    sport,
    timing,
    windowFilter,
  ]);

  const hasInitialSsrCatalogs = useMemo(
    () =>
      (initialCatalogs !== null && Object.keys(initialCatalogs).length > 0) ||
      (initialPicksOfTheDay !== null && initialPicksOfTheDay.length > 0),
    [initialCatalogs, initialPicksOfTheDay],
  );

  const isInitialDefaultQuery =
    apiPage === 1 &&
    timing === "upcoming" &&
    windowFilter === "all" &&
    sort === "recomendados" &&
    sport === "all" &&
    league === "all" &&
    band === "all" &&
    family === "all" &&
    pickTypeFilter === "all" &&
    onlyRecommended &&
    !effectiveIncludeTrivial &&
    !onlyPositiveEdge &&
    debouncedMinOddsStep === 0 &&
    debouncedMaxOddsStep === 100 &&
    normalizedSearch.length === 0;

  const shouldFetchScreenerPage =
    typeof window !== "undefined" && (!hasInitialSsrCatalogs || !isInitialDefaultQuery);

  const screenerPageFetch = useAbortableJson<ScreenerExtendedWireResponse>(screenerFetchUrl, {
    enabled: shouldFetchScreenerPage,
  });

  useSafeEffect(() => {
    const payload = screenerPageFetch.data;
    if (!payload || !payload.ok) return;
    const stamp = `${payload.page}:${payload.generatedAtUtc}`;
    if (lastMergedApiStampRef.current === stamp) return;
    lastMergedApiStampRef.current = stamp;
    startTransition(() => {
      setExtraCatalogs((prev) =>
        payload.page === 1 ? payload.catalogs : { ...prev, ...payload.catalogs },
      );
      if (payload.games) {
        const nextGames = payload.games;
        setApiGamesById((prev) => (payload.page === 1 ? nextGames : { ...prev, ...nextGames }));
      }
      if (payload.tabCounts) {
        setApiTabCounts(payload.tabCounts);
      }
      if (payload.leagueFacets && leagueRef.current === "all") {
        setApiLeagueFacets(payload.leagueFacets);
      }
      setLoadedApiPage(payload.page);
      setApiHasMore(payload.hasMore);
      if (payload.picksOfTheDay.length > 0) {
        setApiPicksOfTheDay(payload.picksOfTheDay);
      }
      if (payload.page > 1) {
        setVisibleGamesCount((count) => count + GAMES_PAGE_STEP);
      }
    });
  }, [screenerPageFetch.data]);

  useSafeEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const labId = params.get("lab");
    if (labId && labId.trim().length > 0) {
      setActiveLabPickId(labId.trim());
    }
  }, []);

  const mergedCatalogs = useMemo<Readonly<Record<string, MatchPicksCatalog>>>(() => {
    const hasExtra = Object.keys(extraCatalogs).length > 0;
    if (hasExtra) {
      return initialCatalogs ? { ...initialCatalogs, ...extraCatalogs } : extraCatalogs;
    }
    return initialCatalogs ?? extraCatalogs;
  }, [extraCatalogs, initialCatalogs]);

  const screenerGames = useMemo<readonly PlatformGame[]>(() => {
    const apiList = Object.values(apiGamesById);
    if (apiList.length === 0) return stableDatasetGames;
    const seen = new Set(stableDatasetGames.map((g) => g.id));
    const merged = [...stableDatasetGames];
    for (const game of apiList) {
      if (!seen.has(game.id)) {
        seen.add(game.id);
        merged.push(game);
      }
    }
    return merged;
  }, [apiGamesById, stableDatasetGames]);

  const canPollLiveTrackedPicks =
    hasAccountSessionAuth && viewerRole !== "visitor" && !liveTrackerAuthBlocked;

  const fetchLiveTrackedPicks = useCallback(async (signal?: AbortSignal): Promise<void> => {
    if (typeof fetch !== "function") return;
    try {
      const response = await fetch("/api/me/live-picks?limit=20", {
        method: "GET",
        credentials: "same-origin",
        headers: { accept: "application/json" },
        ...(signal ? { signal } : {}),
      });
      if (signal?.aborted) return;
      if (response.status === 401 || response.status === 403) {
        setLiveTrackerAuthBlocked(true);
        setLiveTrackedItems([]);
        setLiveTrackerPollMs(null);
        setLiveTrackerLoaded(true);
        return;
      }
      if (!response.ok) {
        setLiveTrackerLoaded(true);
        return;
      }
      const rawJson: unknown = await response.json();
      if (signal?.aborted) return;
      const { parseLiveTrackedPicksPayload } = await import("./picks/PicksLiveTrackerSection");
      if (signal?.aborted) return;
      const parsed = parseLiveTrackedPicksPayload(rawJson);
      if (parsed) {
        setLiveTrackedItems(parsed.items);
        if (parsed.nextPollSeconds === null) {
          setLiveTrackerPollMs(null);
        } else {
          const clamped = Math.max(15, Math.min(90, Math.round(parsed.nextPollSeconds)));
          setLiveTrackerPollMs(clamped * 1000);
        }
      }
      setLiveTrackerLoaded(true);
    } catch (err) {
      void err;
      if (!signal?.aborted) {
        setLiveTrackerLoaded(true);
      }
    }
  }, []);

  const prevLiveTriggerRef = useRef<string>("");

  useSafeEffect(() => {
    if (!canPollLiveTrackedPicks) return undefined;
    const triggerKey = `${timing}:${journalCount}`;
    const enteringLiveOrSealed =
      timing === "live" ||
      (prevLiveTriggerRef.current !== "" && prevLiveTriggerRef.current !== triggerKey);
    prevLiveTriggerRef.current = triggerKey;
    if (enteringLiveOrSealed) {
      setLiveTrackerPollMs((prev) => prev ?? DEFAULT_LIVE_TRACKER_POLL_MS);
    }
    const controller = new AbortController();
    void fetchLiveTrackedPicks(controller.signal);
    return () => {
      controller.abort();
    };
  }, [canPollLiveTrackedPicks, fetchLiveTrackedPicks, journalCount, timing]);

  useVisibilityPolling(
    () => fetchLiveTrackedPicks(),
    liveTrackerPollMs,
    canPollLiveTrackedPicks &&
      (timing === "live" || liveTrackedItems.length > 0 || journalCount > 0),
  );

  const hasDatasetLiveGames = useMemo(
    () => stableDatasetGames.some((g) => g.status === "LIVE"),
    [stableDatasetGames],
  );
  const liveBoard = useLiveScoreboard(
    viewerRole !== "visitor" && (deferredTiming === "live" || hasDatasetLiveGames) && isPageVisible,
  );

  const liveTrackedByPickId = useMemo(() => {
    const map = new Map<string, LiveTrackedPickView>();
    for (const entry of liveTrackedItems) {
      map.set(entry.pickId, entry);
      for (const leg of entry.legs) {
        if (!map.has(leg.pickId)) {
          map.set(leg.pickId, {
            ...entry,
            id: leg.pickId,
            pickId: leg.pickId,
            gameId: leg.gameId,
            pickKind: "single",
            leagueLabel: leg.leagueLabel,
            matchLabel: leg.matchLabel,
            pickLabel: leg.pickLabel,
            href: leg.href,
            clockLabel: leg.clockLabel,
            actualValue: leg.actualValue,
            targetLine: leg.targetLine,
            unitLabel: leg.unitLabel,
            direction: leg.direction,
            projectedFinal: leg.projectedFinal,
            asianState: leg.asianState,
            starterAlert: leg.starterAlert,
            starterAlertDetail: leg.starterAlertDetail,
            legs: [],
          });
        }
      }
    }
    return map;
  }, [liveTrackedItems]);

  const today = useMemo(() => todayId(userTimezone || "America/Mexico_City"), [userTimezone]);
  const plus2Days = useMemo(() => addDays(today, 2), [today]);

  const minOddsVal = useMemo(() => sliderStepToOdds(minOddsStep) ?? 1.01, [minOddsStep]);
  const maxOddsVal = useMemo(() => sliderStepToOdds(maxOddsStep), [maxOddsStep]);

  const preferredBookSet = useMemo(
    () => new Set(preferredBooks.map((b) => normalizeBookKey(b))),
    [preferredBooks],
  );

  const togglePreferredBook = useCallback(
    (bookId: string) => {
      const key = normalizeBookKey(bookId);
      const next = preferredBookSet.has(key)
        ? preferredBooks.filter((b) => normalizeBookKey(b) !== key)
        : [...preferredBooks, key];
      if (next.length === 0) {
        pushToast("Mantén al menos 1 casa de referencia seleccionada.", "warning");
        return;
      }
      setPreferredBooks(next);
    },
    [preferredBookSet, preferredBooks, pushToast, setPreferredBooks],
  );

  const [livePickProgressFn, setLivePickProgressFn] = useState<ComputeLivePickProgressFn | null>(
    () => cachedLivePickProgressFn,
  );
  useSafeEffect(() => {
    if (
      deferredTiming !== "live" ||
      livePickProgressFn ||
      (!hasDatasetLiveGames && liveTrackedItems.length === 0)
    ) {
      return;
    }
    let active = true;
    void loadLivePickProgress().then((fn) => {
      if (active) {
        startTransition(() => {
          setLivePickProgressFn(() => fn);
        });
      }
    });
    return () => {
      active = false;
    };
  }, [deferredTiming, hasDatasetLiveGames, livePickProgressFn, liveTrackedItems.length]);

  const all = useMemo<ScreenerItem[]>(() => buildAllScreenerItems({
    screenerGames,
    liveBoardEntries: liveBoard.data?.entries,
    mergedCatalogs,
    preferredBooks,
    viewerRole,
    computeLiveProgress: livePickProgressFn,
  }), [screenerGames, liveBoard.data?.entries, mergedCatalogs, preferredBooks, viewerRole, livePickProgressFn]);

  const itemByPickId = useMemo(() => {
    const map = new Map<string, ScreenerItem>();
    for (const item of all) {
      map.set(item.pick.id, item);
    }
    return map;
  }, [all]);

  const gameById = useMemo(() => {
    const map = new Map<string, PlatformGame>();
    for (const game of screenerGames) {
      map.set(game.id, game);
    }
    return map;
  }, [screenerGames]);

  const picksOfTheDay = useMemo<readonly ScreenerItem[]>(() => resolvePicksOfTheDayItems({
    all,
    apiPicksOfTheDay,
    initialPicksOfTheDay,
    itemByPickId,
    gameById,
    league,
    sport,
  }), [all, apiPicksOfTheDay, gameById, initialPicksOfTheDay, itemByPickId, league, sport]);

  const applySavedView = (view: SavedScreenerView) => {
    startTransition(() => {
      setActiveViewId(view.id);
      setSport(view.sport);
      setLeague(view.league);
      setTeamFilter("all");
      setBand(view.band);
      setFamily(view.kind);
      setSort(
        view.sort === "ventaja"
          ? "ev"
          : view.sort === "relevancia"
            ? "recomendados"
            : view.sort,
      );
      setOnlyPositiveEdge(view.onlyPositiveEdge);
      setMinOddsStep(view.minOddsStep);
      setMaxOddsStep(view.maxOddsStep);
      setWindowFilter(view.window);
      setPickTypeFilter("all");
      setDirectionFilter("all");
      setPeriodFilter("all");
      setPositionFilter("all");
      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
      setFlatShown(INITIAL_FLAT_PICKS);
    });
  };

  const handleSaveView = (cleanName: string): boolean => {
    if (cleanName.length < 2) {
      pushToast("Escribe un nombre corto para tu vista (mínimo 2 caracteres).", "warning");
      return false;
    }
    if (savedScreenerViews.length >= MAX_SAVED_SCREENER_VIEWS) {
      pushToast(`Puedes guardar hasta ${MAX_SAVED_SCREENER_VIEWS} vistas personalizadas.`, "warning");
      return false;
    }
    const newView: SavedScreenerView = {
      id: `sv-${Date.now().toString(36)}`,
      name: cleanName,
      sport,
      league,
      band,
      kind: toSavedKind(family),
      sort: toSavedSort(sort),
      onlyPositiveEdge,
      minOddsStep,
      maxOddsStep,
      window: windowFilter,
    };
    setSavedScreenerViews([newView, ...savedScreenerViews]);
    setActiveViewId(newView.id);
    pushToast(`Vista «${cleanName}» guardada.`, "success");
    return true;
  };

  const handleDeleteSavedView = (viewId: string) => {
    const prevViews = savedScreenerViews;
    const removed = prevViews.find((v) => v.id === viewId);
    const nextViews = prevViews.filter((v) => v.id !== viewId);
    setSavedScreenerViews(nextViews);
    if (activeViewId === viewId) setActiveViewId(null);
    pushToast(
      removed ? `Vista «${removed.name}» eliminada.` : "Vista guardada eliminada.",
      "default",
      removed
        ? {
            actionLabel: "Deshacer",
            onAction: () => {
              setSavedScreenerViews(prevViews);
              setActiveViewId(removed.id);
            },
          }
        : undefined,
    );
  };

  const resetAllFilters = () => {
    setSearchQuery("");
    startTransition(() => {
      setActiveViewId(null);
      setGroupMode("match");
      setSort("recomendados");
      setSport("all");
      setLeague("all");
      setTeamFilter("all");
      setWindowFilter("all");
      setBand("all");
      setFamily("all");
      setPickTypeFilter("all");
      setDirectionFilter("all");
      setPeriodFilter("all");
      setPositionFilter("all");
      setOnlyRecommended(true);
      setIncludeTrivialOdds(false);
      setOnlyPositiveEdge(false);
      setMinOddsStep(0);
      setMaxOddsStep(100);
      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
      setPerMatchVisibleCounts({});
      setFlatShown(INITIAL_FLAT_PICKS);
    });
  };

  const handleAccordionToggle = useCallback((id: FilterAccordionId, isOpen: boolean) => {
    setOpenAccordions((prev) => {
      if (prev.has(id) === isOpen) return prev;
      const next = new Set(prev);
      if (isOpen) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const activePresetId = useMemo<QuickPresetId | null>(() => {
    if (timing === "live") return "en-vivo";
    if (timing !== "upcoming") return null;
    if (onlyPositiveEdge && sort === "ev" && family === "all" && band === "all" && pickTypeFilter === "all") {
      return "mejor-valor";
    }
    if (band === "alta" && sort === "p" && family === "all" && !onlyPositiveEdge && pickTypeFilter === "all") {
      return "alta-prob";
    }
    if (family === "goles" && band === "all" && !onlyPositiveEdge && pickTypeFilter === "all") {
      return "goles";
    }
    if (family === "resultado" && pickTypeFilter === "team_match" && band === "all" && !onlyPositiveEdge) {
      return "principales";
    }
    if (family === "props" && band === "all" && !onlyPositiveEdge) {
      return "props";
    }
    return null;
  }, [band, family, onlyPositiveEdge, pickTypeFilter, sort, timing]);

  const applyQuickPreset = useCallback(
    (presetId: QuickPresetId) => {
      startTransition(() => {
        setActiveViewId(null);
        setVisibleGamesCount(INITIAL_GAMES_SHOWN);
        setPerMatchVisibleCounts({});
        setFlatShown(INITIAL_FLAT_PICKS);
      });

      if (activePresetId === presetId) {
        setTiming("upcoming");
        setSort("recomendados");
        setBand("all");
        setFamily("all");
        setPickTypeFilter("all");
        setOnlyPositiveEdge(false);
        setOnlyRecommended(true);
        return;
      }

      if (presetId === "en-vivo") {
        setTiming("live");
        return;
      }

      setTiming("upcoming");
      setBand("all");
      setFamily("all");
      setPickTypeFilter("all");
      setOnlyPositiveEdge(false);
      setOnlyRecommended(true);
      setSort("recomendados");

      if (presetId === "mejor-valor") {
        setOnlyPositiveEdge(true);
        setSort("ev");
      } else if (presetId === "alta-prob") {
        setBand("alta");
        setOnlyRecommended(false);
        setSort("p");
      } else if (presetId === "goles") {
        setFamily("goles");
      } else if (presetId === "principales") {
        setFamily("resultado");
        setPickTypeFilter("team_match");
      } else if (presetId === "props") {
        setFamily("props");
        setOnlyRecommended(false);
      }
    },
    [activePresetId],
  );

  const advancedLayerCount = useMemo(
    () =>
      countAdvancedLayerFilters({
        timing,
        includeTrivialOdds,
        groupMode,
        sort,
        directionFilter,
        periodFilter,
        positionFilter,
        teamFilter,
        minOddsStep,
        maxOddsStep,
        band,
      }),
    [
      band,
      directionFilter,
      groupMode,
      includeTrivialOdds,
      maxOddsStep,
      minOddsStep,
      periodFilter,
      positionFilter,
      sort,
      teamFilter,
      timing,
    ],
  );

  const activeAdvancedCount =
    (sport !== "all" ? 1 : 0) +
    (league !== "all" ? 1 : 0) +
    (windowFilter !== "all" ? 1 : 0) +
    (family !== "all" ? 1 : 0) +
    (pickTypeFilter !== "all" ? 1 : 0) +
    (onlyPositiveEdge ? 1 : 0) +
    (!onlyRecommended ? 1 : 0) +
    (normalizedSearch.length > 0 ? 1 : 0) +
    advancedLayerCount;

  const matchesWindow = useCallback(
    (game: PlatformGame): boolean => {
      if (timing !== "upcoming") return true;
      if (windowFilter === "all") return true;
      if (windowFilter === "today") return game.dayId === today;
      return game.dayId >= today && game.dayId <= plus2Days;
    },
    [plus2Days, timing, today, windowFilter],
  );

  const matchesOddsRange = useCallback(
    (effectiveDec: number): boolean => {
      if (debouncedMinOddsStep > 0 && effectiveDec < debouncedMinOddsVal - 0.001) return false;
      if (debouncedMaxOddsVal !== null && effectiveDec > debouncedMaxOddsVal + 0.001) return false;
      return true;
    },
    [debouncedMaxOddsVal, debouncedMinOddsStep, debouncedMinOddsVal],
  );

  const matchesPosition = useCallback(
    (item: ScreenerItem): boolean => {
      if (positionFilter === "all") return true;
      if (positionFilter === "home" || positionFilter === "away" || positionFilter === "total") {
        return item.sideBucket === positionFilter;
      }
      return item.playerPositionBucket === positionFilter;
    },
    [positionFilter],
  );

  const filterSnapshot = useMemo(
    () => ({
      band,
      directionFilter,
      effectiveIncludeTrivial,
      family,
      groupMode,
      league,
      matchesOddsRange,
      matchesPosition,
      matchesWindow,
      normalizedSearch,
      onlyPositiveEdge,
      onlyRecommended,
      periodFilter,
      pickTypeFilter,
      sort,
      sport,
      teamFilter,
      timing,
    }),
    [
      band, directionFilter, effectiveIncludeTrivial, family, groupMode, league,
      matchesOddsRange, matchesPosition, matchesWindow, normalizedSearch, onlyPositiveEdge,
      onlyRecommended, periodFilter, pickTypeFilter, sort, sport, teamFilter, timing,
    ],
  );
  const deferredFilters = useDeferredValue(filterSnapshot);
  const deferredGroupMode = deferredFilters.groupMode;
  const deferredListTiming = deferredFilters.timing;
  const isFilterListPending = deferredFilters !== filterSnapshot;

  const singlePassEvaluation = useMemo(() => evaluateScreenerSinglePass({
    all,
    band: deferredFilters.band,
    directionFilter: deferredFilters.directionFilter,
    effectiveIncludeTrivial: deferredFilters.effectiveIncludeTrivial,
    family: deferredFilters.family,
    league: deferredFilters.league,
    liveTrackedItems,
    matchesOddsRange: deferredFilters.matchesOddsRange,
    matchesPosition: deferredFilters.matchesPosition,
    matchesWindow: deferredFilters.matchesWindow,
    normalizedSearch: deferredFilters.normalizedSearch,
    onlyPositiveEdge: deferredFilters.onlyPositiveEdge,
    onlyRecommended: deferredFilters.onlyRecommended,
    periodFilter: deferredFilters.periodFilter,
    pickTypeFilter: deferredFilters.pickTypeFilter,
    sort: deferredFilters.sort,
    sport: deferredFilters.sport,
    teamFilter: deferredFilters.teamFilter,
    timing: deferredFilters.timing,
  }), [all, deferredFilters, liveTrackedItems]);

  const { rows, counts, localTimingCounts, localLeagues, teams } = singlePassEvaluation;

  const timingCounts = useMemo(() => {
    if (!apiTabCounts) return localTimingCounts;
    return {
      upcoming: Math.max(apiTabCounts.upcoming, localTimingCounts.upcoming),
      live: Math.max(apiTabCounts.live, localTimingCounts.live),
      settled: Math.max(apiTabCounts.settled, localTimingCounts.settled),
    };
  }, [apiTabCounts, localTimingCounts]);

  const tabItems = useMemo<
    readonly {
      readonly id: TimingMode;
      readonly label: string;
      readonly count: number;
      readonly icon: MaestroIconName;
    }[]
  >(
    () => [
      {
        id: "upcoming",
        label: "Recomendados / Próximos",
        count: timingCounts.upcoming,
        icon: "target-picks",
      },
      {
        id: "live",
        label: "Activos / En vivo",
        count: timingCounts.live,
        icon: "live-pulse",
      },
      {
        id: "settled",
        label: "Terminados",
        count: timingCounts.settled,
        icon: "verified-seal",
      },
    ],
    [timingCounts.live, timingCounts.settled, timingCounts.upcoming],
  );

  const leagues = useMemo(() => {
    if (apiLeagueFacets.length === 0) return localLeagues;
    const seen = new Map<string, string>(localLeagues);
    for (const f of apiLeagueFacets) {
      if (
        sport !== "all" &&
        !matchesSportFilter(
          { sport: f.sport, league: f.league } as Pick<PlatformGame, "sport" | "league">,
          sport,
        )
      ) {
        continue;
      }
      if (!seen.has(f.league)) {
        seen.set(f.league, f.label);
      }
    }
    return Array.from(seen.entries());
  }, [apiLeagueFacets, localLeagues, sport]);

  const allGroupedByMatch = useMemo(() => {
    const map = new Map<
      string,
      { game: PlatformGame; liveEntry?: LiveScoreboardEntry; items: ScreenerItem[] }
    >();
    for (const item of rows) {
      const existing = map.get(item.game.id);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.game.id, { game: item.game, liveEntry: item.liveEntry, items: [item] });
      }
    }
    return Array.from(map.values());
  }, [rows]);

  const visibleMatchGroups = useMemo(
    () => allGroupedByMatch.slice(0, visibleGamesCount),
    [allGroupedByMatch, visibleGamesCount],
  );

  const visibleFlatRows = useMemo(() => rows.slice(0, flatShown), [flatShown, rows]);

  const groupedByMarket = useMemo(() => {
    if (deferredGroupMode !== "market") return [];
    const map = new Map<Exclude<LegacyFamilyGroup, "all">, ScreenerItem[]>();
    for (const item of visibleFlatRows) {
      const arr = map.get(item.family) ?? [];
      arr.push(item);
      map.set(item.family, arr);
    }
    return Array.from(map.entries()).map(([key, items]) => ({
      key,
      label: MARKET_FAMILY_SHORT_LABELS[key],
      items,
    }));
  }, [deferredGroupMode, visibleFlatRows]);

  const activeLabItem = useMemo<ScreenerItem | null>(() => {
    if (!activeLabPickId) return null;
    const direct = itemByPickId.get(activeLabPickId);
    if (direct) return direct;
    const inPotd = picksOfTheDay.find((p) => p.pick.id === activeLabPickId);
    return inPotd ?? null;
  }, [activeLabPickId, itemByPickId, picksOfTheDay]);

  const missingLabUrl = useMemo<string | null>(() => {
    if (!activeLabPickId || activeLabItem) return null;
    if (activeLabOverride && activeLabOverride.id === activeLabPickId) return null;
    return `/api/picks/lab/${encodeURIComponent(activeLabPickId)}`;
  }, [activeLabItem, activeLabOverride, activeLabPickId]);

  const missingLabFetch = useAbortableJson<PickLabResponsePayload>(missingLabUrl, {
    enabled: missingLabUrl !== null,
  });

  useSafeEffect(() => {
    const payload = missingLabFetch.data;
    if (payload && payload.ok && payload.pick.id === activeLabPickId) {
      setActiveLabOverride(payload.pick);
    }
  }, [activeLabPickId, missingLabFetch.data]);

  const resolvedLabPick = useMemo<CatalogPickItem | null>(() => {
    if (!activeLabPickId) return null;
    if (activeLabItem) return activeLabItem.catalogPick;
    if (activeLabOverride && activeLabOverride.id === activeLabPickId) {
      return activeLabOverride;
    }
    if (missingLabFetch.data?.ok && missingLabFetch.data.pick.id === activeLabPickId) {
      return missingLabFetch.data.pick;
    }
    return null;
  }, [activeLabItem, activeLabOverride, activeLabPickId, missingLabFetch.data]);

  const resolvedLabGame = useMemo<PlatformGame | null>(() => {
    if (activeLabItem) return activeLabItem.game;
    if (!resolvedLabPick) return null;
    return gameById.get(resolvedLabPick.gameId) ?? null;
  }, [activeLabItem, gameById, resolvedLabPick]);

  const resolvedLabDataOverride = useMemo<PickLabResponsePayload | null>(() => {
    if (
      missingLabFetch.data &&
      missingLabFetch.data.ok &&
      resolvedLabPick &&
      missingLabFetch.data.pick.id === resolvedLabPick.id
    ) {
      return missingLabFetch.data;
    }
    return null;
  }, [missingLabFetch.data, resolvedLabPick]);

  const activeLabRelatedPicks = useMemo<readonly CatalogPickItem[]>(() => {
    if (!resolvedLabPick) return [];
    const targetGameId = resolvedLabPick.gameId;
    const targetPlayer = resolvedLabPick.playerMeta?.playerName ?? null;
    const fromCatalog = all
      .filter(
        (candidate) =>
          candidate.game.id === targetGameId &&
          candidate.pick.id !== resolvedLabPick.id &&
          !candidate.catalogPick.isRedacted &&
          isPickUnlocked(candidate.pick, candidate.game.status, viewerRole),
      )
      .sort((a, b) => {
        const aSamePlayer = targetPlayer && a.playerMeta?.playerName === targetPlayer ? 1 : 0;
        const bSamePlayer = targetPlayer && b.playerMeta?.playerName === targetPlayer ? 1 : 0;
        return bSamePlayer - aSamePlayer || b.recommendationScore - a.recommendationScore;
      })
      .slice(0, 8)
      .map((candidate) => candidate.catalogPick);

    if (fromCatalog.length > 0) return fromCatalog;
    if (resolvedLabDataOverride?.relatedPicks && resolvedLabDataOverride.relatedPicks.length > 0) {
      return resolvedLabDataOverride.relatedPicks
        .filter((candidate) => candidate.id !== resolvedLabPick.id)
        .slice(0, 8);
    }
    return [];
  }, [all, resolvedLabDataOverride, resolvedLabPick, viewerRole]);

  const toggleGroupCollapse = useCallback((groupKey: string) => {
    startTransition(() => {
      setCollapsedGroups((prev) => {
        const next = new Set(prev);
        if (next.has(groupKey)) next.delete(groupKey);
        else next.add(groupKey);
        return next;
      });
    });
  }, []);

  const handleLoadMorePicksForGame = useCallback((gameId: string) => {
    startTransition(() => {
      setPerMatchVisibleCounts((prev) => ({
        ...prev,
        [gameId]: (prev[gameId] ?? PER_MATCH_INITIAL_PICKS) + PER_MATCH_LOAD_STEP,
      }));
    });
  }, []);

  const handleLoadMoreMatches = useCallback(() => {
    const remainingLocal = allGroupedByMatch.length - visibleGamesCount;
    startTransition(() => {
      if (remainingLocal > 0) {
        setVisibleGamesCount((count) => count + GAMES_PAGE_STEP);
      }
      if (remainingLocal <= GAMES_PAGE_STEP && apiHasMore && !screenerPageFetch.loading) {
        setApiPage(loadedApiPage + 1);
      }
    });
  }, [
    allGroupedByMatch.length,
    apiHasMore,
    loadedApiPage,
    screenerPageFetch.loading,
    visibleGamesCount,
  ]);

  const handleOpenLab = useCallback((item: ScreenerItem) => {
    startTransition(() => {
      setActiveLabPickId(item.pick.id);
      setActiveLabOverride(item.catalogPick);
    });
  }, []);

  const handleCloseLab = useCallback(() => {
    setActiveLabPickId(null);
    setActiveLabOverride(null);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (url.searchParams.has("lab")) {
        url.searchParams.delete("lab");
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      }
    }
  }, []);

  const handleSelectRelatedPick = useCallback((relatedPick: CatalogPickItem) => {
    setActiveLabPickId(relatedPick.id);
    setActiveLabOverride(relatedPick);
  }, []);

  const handleLabAddToParlay = useCallback(
    (catPick: CatalogPickItem) => {
      const game = gameById.get(catPick.gameId) ?? resolvedLabGame ?? null;
      const matchPick = catalogPickItemToMatchPick(catPick, game, 0);
      addPickToParlay(matchPick);
    },
    [addPickToParlay, gameById, resolvedLabGame],
  );

  const handleLabSealPick = useCallback(
    (catPick: CatalogPickItem, customSpec?: PickLabCustomSelection) => {
      const game = gameById.get(catPick.gameId) ?? resolvedLabGame ?? null;
      const basePick = catalogPickItemToMatchPick(catPick, game, 0);
      const finalPick: MatchPick = customSpec
        ? {
            ...basePick,
            label: customSpec.label,
            line: customSpec.line,
            selectionKey: `${customSpec.metricKey}_${customSpec.direction}_${customSpec.line}`,
            marketDecimal: customSpec.oddsDecimal ?? basePick.marketDecimal,
          }
        : basePick;
      handleCloseLab();
      openComposer(finalPick);
    },
    [gameById, handleCloseLab, openComposer, resolvedLabGame],
  );

  const handleOpenManual = useCallback((pickId: string) => {
    setOpenManualPickId(pickId);
  }, []);

  const handleManualChange = useCallback((pickId: string, value: string) => {
    setManualOddsByPick((prev) => ({ ...prev, [pickId]: value }));
  }, []);

  const handleOpenBuilder = useCallback((pick: MatchPick, game: PlatformGame) => {
    setBuilderTarget({ pick, game });
  }, []);

  const handleCloseBuilder = useCallback(() => {
    setBuilderTarget(null);
  }, []);

  const handleTogglePotdExpanded = useCallback(() => {
    setPotdExpanded((v) => !v);
  }, []);

  const handleCloseMobileSheet = useCallback(() => {
    setMobileSheetOpen(false);
  }, []);

  const handleLoadMoreFlat = useCallback(() => {
    startTransition(() => {
      setFlatShown((n) => n + FLAT_PICKS_STEP);
    });
  }, []);

  const handleSelectTiming = useCallback((nextTiming: TimingMode) => {
    setTiming(nextTiming);
    startTransition(() => {
      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
      setFlatShown(INITIAL_FLAT_PICKS);
    });
  }, []);

  const handleRailOnlyRecommended = useCallback((v: boolean) => {
    startTransition(() => setOnlyRecommended(v));
  }, []);
  const handleRailOnlyPositiveEdge = useCallback((v: boolean) => {
    startTransition(() => setOnlyPositiveEdge(v));
  }, []);
  const handleRailIncludeTrivialOdds = useCallback((v: boolean) => {
    startTransition(() => setIncludeTrivialOdds(v));
  }, []);
  const handleRailVisibleGamesCount = useCallback((n: number) => {
    startTransition(() => setVisibleGamesCount(n));
  }, []);
  const handleRailGroupMode = useCallback((v: GroupMode) => {
    startTransition(() => setGroupMode(v));
  }, []);
  const handleRailSort = useCallback((v: ScreenerSortExtended) => {
    startTransition(() => setSort(v));
  }, []);
  const handleRailPickTypeFilter = useCallback((v: PickTypeFilter) => {
    startTransition(() => setPickTypeFilter(v));
  }, []);
  const handleRailDirectionFilter = useCallback((v: DirectionFilter) => {
    startTransition(() => setDirectionFilter(v));
  }, []);
  const handleRailPeriodFilter = useCallback((v: PeriodFilter) => {
    startTransition(() => setPeriodFilter(v));
  }, []);
  const handleRailFamily = useCallback((v: MarketFamilyFilter) => {
    startTransition(() => setFamily(v));
  }, []);
  const handleRailPositionFilter = useCallback((v: PositionFilter) => {
    startTransition(() => setPositionFilter(v));
  }, []);
  const handleRailSport = useCallback((v: ScreenerSportFilter) => {
    startTransition(() => setSport(v));
  }, []);
  const handleRailLeague = useCallback((v: string) => {
    startTransition(() => setLeague(v));
  }, []);
  const handleRailTeamFilter = useCallback((v: string) => {
    startTransition(() => setTeamFilter(v));
  }, []);
  const handleRailBand = useCallback((v: Band) => {
    startTransition(() => setBand(v));
  }, []);
  const handleRailWindowFilter = useCallback((v: ScreenerWindowFilter) => {
    startTransition(() => setWindowFilter(v));
  }, []);

  const oddsAccordionOpen = openAccordions.has("odds");
  const oddsSliderSlot = useMemo(
    () =>
      oddsAccordionOpen ? (
        <PanelErrorBoundary
          variant="inline"
          title="No pudimos cargar el selector de momios"
          resetKeys={[oddsAccordionOpen]}
        >
          <Suspense fallback={null}>
            <LazyNonLinearOddsSlider
              minStep={minOddsStep}
              maxStep={maxOddsStep}
              oddsFormat={oddsFormat}
              compact
              onChange={(nextMin, nextMax) => {
                setActiveViewId(null);
                setMinOddsStep(nextMin);
                setMaxOddsStep(nextMax);
                setVisibleGamesCount(INITIAL_GAMES_SHOWN);
              }}
            />
          </Suspense>
        </PanelErrorBoundary>
      ) : null,
    [maxOddsStep, minOddsStep, oddsAccordionOpen, oddsFormat],
  );
  const renderFilterRailContent = (inSheet: boolean) => (
    <PanelErrorBoundary
      title="No pudimos cargar los filtros"
      resetKeys={[inSheet, timing]}
    >
      <Suspense fallback={<PicksFilterRailFallback />}>
      <LazyPicksFilterRail
        inSheet={inSheet}
        timing={timing}
        onlyRecommended={onlyRecommended}
        onlyPositiveEdge={onlyPositiveEdge}
        includeTrivialOdds={includeTrivialOdds}
        openAccordions={openAccordions}
        groupMode={groupMode}
        sort={sort}
        pickTypeFilter={pickTypeFilter}
        directionFilter={directionFilter}
        periodFilter={periodFilter}
        family={family}
        positionFilter={positionFilter}
        sport={sport}
        league={league}
        leagues={leagues}
        teamFilter={teamFilter}
        teams={teams}
        band={band}
        counts={counts}
        windowFilter={windowFilter}
        minOddsStep={minOddsStep}
        maxOddsStep={maxOddsStep}
        minOddsVal={minOddsVal}
        maxOddsVal={maxOddsVal}
        oddsFormat={oddsFormat}
        all={all}
        preferredBooks={preferredBooks}
        preferredBookSet={preferredBookSet}
        activeAdvancedCount={activeAdvancedCount}
        advancedLayerCount={advancedLayerCount}
        advancedFiltersOpen={advancedFiltersOpen}
        onAdvancedFiltersToggle={setAdvancedFiltersOpen}
        savedScreenerViews={savedScreenerViews}
        activeViewId={activeViewId}
        oddsSliderSlot={oddsSliderSlot}
        setActiveViewId={setActiveViewId}
        setOnlyRecommended={handleRailOnlyRecommended}
        setOnlyPositiveEdge={handleRailOnlyPositiveEdge}
        setIncludeTrivialOdds={handleRailIncludeTrivialOdds}
        setVisibleGamesCount={handleRailVisibleGamesCount}
        handleAccordionToggle={handleAccordionToggle}
        setGroupMode={handleRailGroupMode}
        setSort={handleRailSort}
        setPickTypeFilter={handleRailPickTypeFilter}
        setDirectionFilter={handleRailDirectionFilter}
        setPeriodFilter={handleRailPeriodFilter}
        setFamily={handleRailFamily}
        setPositionFilter={handleRailPositionFilter}
        setSport={handleRailSport}
        setLeague={handleRailLeague}
        setTeamFilter={handleRailTeamFilter}
        setBand={handleRailBand}
        setWindowFilter={handleRailWindowFilter}
        togglePreferredBook={togglePreferredBook}
        navigateTo={navigateTo}
        resetAllFilters={resetAllFilters}
        applySavedView={applySavedView}
        handleSaveView={handleSaveView}
        handleDeleteSavedView={handleDeleteSavedView}
      />
      </Suspense>
    </PanelErrorBoundary>
  );

  const featuredPotd = picksOfTheDay[0] ?? null;
  const secondaryPotds = useMemo(() => picksOfTheDay.slice(1, 3), [picksOfTheDay]);
  const canLoadMoreMatches = visibleGamesCount < allGroupedByMatch.length || apiHasMore;

  return (
    <AtmosphereStage activePath="/app/picks">
      <ClubWorkspaceShell activePath="/app/picks">
        <div
          className="pl-scr-root"
          data-catalog-wired={Object.keys(mergedCatalogs).length > 0 ? "true" : "false"}
        >
          <PicksWorkspaceNav active="mercados" />
          <header className="pl-scr-topbar">
            <div className="pl-scr-topbar-left">
              <h1 className="pl-scr-h1">Explorar picks</h1>
              <div className="pl-scr-tabs-bar" data-screener-timing="">
                <div
                  role="tablist"
                  aria-label="Estado de los picks"
                  aria-orientation="horizontal"
                  className="pl-sf-tabs is-underline"
                  data-pl-sf-tabs="underline"
                >
                  {tabItems.map((tabItem, tabIndex) => {
                    const isSelected = tabItem.id === timing;
                    return (
                      <button
                        key={tabItem.id}
                        id={`${tabsUid}-tab-${tabItem.id}`}
                        ref={(el) => {
                          tabButtonRefs.current[tabItem.id] = el;
                        }}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls={tabPanelId}
                        tabIndex={isSelected ? 0 : -1}
                        data-pl-sf-tab={tabItem.id}
                        className="pl-sf-tab"
                        onPointerEnter={() => {
                          if (tabItem.id === "live") {
                            void loadPicksLiveTrackerSection();
                            if (hasDatasetLiveGames || liveTrackedItems.length > 0) {
                              void loadLivePickProgress();
                            }
                          } else if (tabItem.id === "settled") {
                            void loadPicksSettledKpiSection();
                          }
                        }}
                        onFocus={() => {
                          if (tabItem.id === "live") {
                            void loadPicksLiveTrackerSection();
                            if (hasDatasetLiveGames || liveTrackedItems.length > 0) {
                              void loadLivePickProgress();
                            }
                          } else if (tabItem.id === "settled") {
                            void loadPicksSettledKpiSection();
                          }
                        }}
                        onClick={(event) => {
                          const targetBtn = event.currentTarget;
                          if (tabItem.id !== timing) {
                            handleSelectTiming(tabItem.id);
                          }
                          if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
                            window.requestAnimationFrame(() => {
                              if (hasHorizontalOverflow(targetBtn)) {
                                targetBtn.scrollIntoView({
                                  behavior: "auto",
                                  inline: "nearest",
                                  block: "nearest",
                                });
                              }
                            });
                          }
                        }}
                        onKeyDown={(event) => {
                          let nextIdx = -1;
                          if (event.key === "ArrowRight") {
                            nextIdx = (tabIndex + 1) % tabItems.length;
                          } else if (event.key === "ArrowLeft") {
                            nextIdx = (tabIndex - 1 + tabItems.length) % tabItems.length;
                          } else if (event.key === "Home") {
                            nextIdx = 0;
                          } else if (event.key === "End") {
                            nextIdx = tabItems.length - 1;
                          }
                          if (nextIdx < 0) return;
                          event.preventDefault();
                          const targetTab = tabItems[nextIdx];
                          if (!targetTab) return;
                          const btn = tabButtonRefs.current[targetTab.id];
                          btn?.focus();
                          if (targetTab.id !== timing) {
                            handleSelectTiming(targetTab.id);
                          }
                          if (btn && typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
                            window.requestAnimationFrame(() => {
                              if (hasHorizontalOverflow(btn)) {
                                btn.scrollIntoView({
                                  behavior: "auto",
                                  inline: "nearest",
                                  block: "nearest",
                                });
                              }
                            });
                          }
                        }}
                      >
                        <MaestroIcon name={tabItem.icon} size={14} className="pl-scr-tab-icon" />
                        <span className="pl-sf-tab-label">{tabItem.label}</span>
                        <span className="pl-sf-tab-count num">{tabItem.count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="pl-scr-topbar-right">
              <label className="pl-scr-search-box">
                <MaestroIcon name="search" size={14} className="pl-scr-search-icon" />
                <span className="sr-only">Buscar equipo, liga, mercado o jugador</span>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    startTransition(() => {
                      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                      setFlatShown(INITIAL_FLAT_PICKS);
                    });
                  }}
                  placeholder="Buscar equipo, mercado o jugador…"
                  className="pl-scr-search-input"
                  autoComplete="off"
                />
              </label>

              <span className="pl-scr-count-badge num" data-screener-result-count="">
                {rows.length} {rows.length === 1 ? "pick" : "picks"}
              </span>

              <button
                type="button"
                className="pl-scr-mobile-filter-btn"
                aria-haspopup="dialog"
                aria-expanded={mobileSheetOpen}
                data-picks-mobile-filters-trigger=""
                data-mobile-filters-toggle=""
                onPointerEnter={() => {
                  void loadMobileFiltersSheet();
                  void loadPicksFilterRail();
                }}
                onFocus={() => {
                  void loadMobileFiltersSheet();
                  void loadPicksFilterRail();
                }}
                onClick={() => {
                  void loadMobileFiltersSheet();
                  void loadPicksFilterRail();
                  setMobileSheetOpen(true);
                }}
              >
                <MaestroIcon name="sliders" size={14} />
                <span>Filtros{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ""}</span>
              </button>
            </div>
          </header>

          {deferredListTiming === "upcoming" && featuredPotd ? (
            <ScreenerPotdSection
              featuredPotd={featuredPotd}
              secondaryPotds={secondaryPotds}
              totalCount={picksOfTheDay.length}
              potdExpanded={potdExpanded}
              oddsFormat={oddsFormat}
              onToggleExpanded={handleTogglePotdExpanded}
              onOpenLab={handleOpenLab}
            />
          ) : null}

          <div className="pl-scr-layout" data-picks-layout="">
            <div
              id={tabPanelId}
              className="pl-scr-main"
              role="tabpanel"
              aria-labelledby={`${tabsUid}-tab-${timing}`}
              aria-busy={isFilterListPending || undefined}
              data-picks-main=""
            >
              <div
                className="pl-scr-presets-bar"
                role="group"
                aria-label="Filtros rápidos de picks"
                data-picks-presets=""
                data-finder-quick-chips=""
              >
                {QUICK_PRESETS.map((preset) => {
                  const isActive = activePresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`pl-scr-preset-pill${isActive ? " is-active" : ""}`}
                      aria-pressed={isActive}
                      data-picks-preset={preset.id}
                      onClick={() => applyQuickPreset(preset.id)}
                    >
                      {preset.marketIcon ? (
                        <MarketCategoryIcon name={preset.marketIcon} size={14} />
                      ) : preset.maestroIcon ? (
                        <MaestroIcon name={preset.maestroIcon} size={14} />
                      ) : null}
                      <span>{preset.label}</span>
                      {preset.id === "en-vivo" && timingCounts.live > 0 ? (
                        <span className="pl-scr-preset-count num">{timingCounts.live}</span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {deferredListTiming === "live" ? (
                <PanelErrorBoundary
                  title="No pudimos cargar el seguimiento en vivo"
                  resetKeys={[deferredListTiming, liveTrackedItems.length]}
                >
                  <Suspense fallback={null}>
                    <LazyPicksLiveTrackerSection
                      liveTrackedItems={liveTrackedItems}
                      hasAccountSessionAuth={hasAccountSessionAuth}
                      liveTrackerLoaded={liveTrackerLoaded}
                      ProgressBar={LazyLivePickProgressBar}
                    />
                  </Suspense>
                </PanelErrorBoundary>
              ) : null}

              {deferredListTiming === "settled" ? (
                <PanelErrorBoundary
                  title="No pudimos cargar el resumen liquidado"
                  resetKeys={[deferredListTiming, rows.length]}
                >
                  <Suspense fallback={null}>
                    <LazyPicksSettledKpiSection rows={rows} timing={deferredListTiming} />
                  </Suspense>
                </PanelErrorBoundary>
              ) : null}

              {rows.length === 0 ? (
                <div data-screener-empty="">
                  <SofascoreEmptyState
                    title={
                      deferredListTiming === "live"
                        ? "No hay partidos en vivo con picks activos en este momento"
                        : deferredListTiming === "settled"
                          ? "No hay picks liquidados FT con estos filtros"
                          : "No hay picks que coincidan con los criterios seleccionados"
                    }
                    description={
                      deferredListTiming === "live"
                        ? "Revisa los picks recomendados de los próximos partidos o los de partidos terminados."
                        : "Ajusta los filtros del panel derecho o incluye cuotas menores a 1.25 para ampliar resultados."
                    }
                    actionLabel={
                      activeAdvancedCount > 0
                        ? "Restablecer criterios"
                        : deferredListTiming === "upcoming" && deferredFilters.onlyRecommended
                          ? "Mostrar todos los picks"
                          : deferredListTiming !== "upcoming"
                            ? "Ver recomendados"
                            : undefined
                    }
                    onAction={
                      activeAdvancedCount > 0
                        ? resetAllFilters
                        : deferredListTiming === "upcoming" && deferredFilters.onlyRecommended
                          ? () => {
                              startTransition(() => {
                                setOnlyRecommended(false);
                                setIncludeTrivialOdds(true);
                              });
                            }
                          : deferredListTiming !== "upcoming"
                            ? () => handleSelectTiming("upcoming")
                            : undefined
                    }
                  />
                </div>
              ) : deferredGroupMode === "match" ? (
                <div
                  key={`match:${deferredListTiming}`}
                  className="pl-scr-groups pl-soft-reveal pl-soft-busy"
                  data-screener-view="match"
                  data-loading-soft={screenerPageFetch.loading || isFilterListPending ? "true" : undefined}
                >
                  {visibleMatchGroups.map(({ game, liveEntry, items }) => {
                    const isCollapsed = collapsedGroups.has(`m:${game.id}`);
                    const matchCap = perMatchVisibleCounts[game.id] ?? PER_MATCH_INITIAL_PICKS;
                    const remainingInMatch = Math.max(0, items.length - Math.min(items.length, matchCap));

                    return (
                      <section
                        key={game.id}
                        className="pl-scr-group"
                        data-screener-match-group={game.id}
                      >
                        <ScreenerMatchGroupHeader
                          game={game}
                          liveEntry={liveEntry}
                          itemsCount={items.length}
                          isCollapsed={isCollapsed}
                          onToggleCollapse={toggleGroupCollapse}
                          onPrefetchRoute={prefetchRoute}
                          onNavigateTo={navigateTo}
                        />

                        {!isCollapsed ? (
                          <>
                            <ScreenerPickTable
                              items={items}
                              limit={matchCap}
                              caption={`Picks de ${game.home.name} vs ${game.away.name}`}
                              showMatchMeta={false}
                              tableKey={`m-${game.id}`}
                              timing={deferredListTiming}
                              viewerRole={viewerRole}
                              oddsFormat={oddsFormat}
                              manualOddsByPick={manualOddsByPick}
                              openManualPickId={openManualPickId}
                              liveTrackedByPickId={liveTrackedByPickId}
                              onOpenLab={handleOpenLab}
                              onOpenBuilder={handleOpenBuilder}
                              onOpenComposer={openComposer}
                              onOpenManual={handleOpenManual}
                              onManualChange={handleManualChange}
                            />
                            {remainingInMatch > 0 ? (
                              <div className="pl-scr-group-more">
                                <button
                                  type="button"
                                  className="pl-scr-load-more-game num"
                                  data-picks-load-more-game={game.id}
                                  onClick={() => handleLoadMorePicksForGame(game.id)}
                                >
                                  Cargar más picks (+{remainingInMatch})
                                </button>
                              </div>
                            ) : null}
                          </>
                        ) : null}
                      </section>
                    );
                  })}

                  {canLoadMoreMatches ? (
                    <div className="pl-scr-more-matches">
                      <Button
                        type="button"
                        variant="secondary"
                        size="default"
                        className="num"
                        disabled={screenerPageFetch.loading}
                        data-picks-load-more-matches=""
                        onClick={handleLoadMoreMatches}
                      >
                        {screenerPageFetch.loading
                          ? "Cargando más partidos…"
                          : visibleGamesCount < allGroupedByMatch.length
                            ? `Cargar más partidos (+${allGroupedByMatch.length - visibleGamesCount})`
                            : "Cargar más partidos"}
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : deferredGroupMode === "market" ? (
                <div
                  key={`market:${deferredListTiming}`}
                  className="pl-scr-groups pl-soft-reveal pl-soft-busy"
                  data-screener-view="market"
                  data-loading-soft={screenerPageFetch.loading || isFilterListPending ? "true" : undefined}
                >
                  {groupedByMarket.map((grp) => {
                    const isCollapsed = collapsedGroups.has(`k:${grp.key}`);
                    return (
                      <section
                        key={grp.key}
                        className="pl-scr-group"
                        data-screener-market-group={grp.key}
                      >
                        <ScreenerMarketGroupHeader
                          groupKey={grp.key}
                          label={grp.label}
                          family={grp.items[0]?.catalogFamilyId ?? grp.key}
                          itemsCount={grp.items.length}
                          isCollapsed={isCollapsed}
                          onToggleCollapse={toggleGroupCollapse}
                        />

                        {!isCollapsed ? (
                          <ScreenerPickTable
                            items={grp.items}
                            caption={`Picks de ${grp.label}`}
                            showMatchMeta
                            tableKey={`k-${grp.key}`}
                            timing={deferredListTiming}
                            viewerRole={viewerRole}
                            oddsFormat={oddsFormat}
                            manualOddsByPick={manualOddsByPick}
                            openManualPickId={openManualPickId}
                            liveTrackedByPickId={liveTrackedByPickId}
                            onOpenLab={handleOpenLab}
                            onOpenBuilder={handleOpenBuilder}
                            onOpenComposer={openComposer}
                            onOpenManual={handleOpenManual}
                            onManualChange={handleManualChange}
                          />
                        ) : null}
                      </section>
                    );
                  })}

                  {rows.length > flatShown ? (
                    <div className="pl-scr-more-matches">
                      <Button
                        type="button"
                        variant="secondary"
                        size="default"
                        className="num"
                        onClick={handleLoadMoreFlat}
                      >
                        Ver más picks (+{rows.length - flatShown})
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="pl-scr-groups" data-screener-view="flat">
                  <div className="pl-scr-group">
                    <ScreenerPickTable
                      items={visibleFlatRows}
                      caption={pluralEs(rows.length, "pick filtrado", "picks filtrados")}
                      showMatchMeta
                      tableKey="flat"
                      timing={deferredListTiming}
                      viewerRole={viewerRole}
                      oddsFormat={oddsFormat}
                      manualOddsByPick={manualOddsByPick}
                      openManualPickId={openManualPickId}
                      liveTrackedByPickId={liveTrackedByPickId}
                      onOpenLab={handleOpenLab}
                      onOpenBuilder={handleOpenBuilder}
                      onOpenComposer={openComposer}
                      onOpenManual={handleOpenManual}
                      onManualChange={handleManualChange}
                    />
                  </div>
                  {rows.length > flatShown ? (
                    <div className="pl-scr-more-matches">
                      <Button
                        type="button"
                        variant="secondary"
                        size="default"
                        className="num"
                        onClick={handleLoadMoreFlat}
                      >
                        Ver más picks (+{rows.length - flatShown})
                      </Button>
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {!hideDesktopRailOnMobile ? (
              <aside
                id="pl-finder-advanced-panel"
                className="pl-scr-filter-rail"
                aria-label="Filtros de picks"
                data-picks-filter-rail=""
              >
                <div className="pl-scr-rail-card">
                  <div className="pl-scr-rail-head">
                    <span className="pl-scr-rail-title">Filtros</span>
                    {activeAdvancedCount > 0 ? (
                      <span className="pl-scr-rail-badge num">{activeAdvancedCount}</span>
                    ) : null}
                  </div>
                  {!mobileSheetOpen ? renderFilterRailContent(false) : null}
                </div>
              </aside>
            ) : null}
          </div>
        </div>

        {mobileSheetOpen ? (
          <PanelErrorBoundary
            variant="drawer"
            title="No pudimos abrir los filtros"
            resetKeys={[mobileSheetOpen]}
            onClose={handleCloseMobileSheet}
          >
            <Suspense fallback={null}>
              <LazyMobileFiltersSheet
                resultCount={rows.length}
                onReset={resetAllFilters}
                onClose={handleCloseMobileSheet}
              >
                {renderFilterRailContent(true)}
              </LazyMobileFiltersSheet>
            </Suspense>
          </PanelErrorBoundary>
        ) : null}

        {builderTarget ? (
          <PanelErrorBoundary
            variant="drawer"
            title="No pudimos abrir el constructor"
            resetKeys={[builderTarget.pick.id]}
            onClose={handleCloseBuilder}
          >
            <Suspense fallback={null}>
              <LazyBetBuilderDrawer
                open
                pick={builderTarget.pick}
                game={builderTarget.game}
                onClose={handleCloseBuilder}
              />
            </Suspense>
          </PanelErrorBoundary>
        ) : null}

        {activeLabPickId && resolvedLabPick ? (
          <PanelErrorBoundary
            variant="drawer"
            title="No pudimos abrir el laboratorio de evidencia"
            resetKeys={[activeLabPickId]}
            onClose={handleCloseLab}
          >
            <Suspense fallback={null}>
              <LazyPickEvidenceLabDrawer
                open
                pick={resolvedLabPick}
                game={resolvedLabGame}
                relatedPicks={activeLabRelatedPicks}
                labDataOverride={resolvedLabDataOverride}
                onClose={handleCloseLab}
                onSelectRelatedPick={handleSelectRelatedPick}
                onAddToParlay={handleLabAddToParlay}
                onSealPick={handleLabSealPick}
              />
            </Suspense>
          </PanelErrorBoundary>
        ) : null}
      </ClubWorkspaceShell>
    </AtmosphereStage>
  );
}

"use client";

import React, {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { type LeagueId } from "@pitchlab/contracts";
import { getTeamColors } from "@pitchlab/sports-assets";
import { AuthRuntimeProvider, type AuthRuntimeContextValue } from "./auth-runtime-context";
import {
  containsExternalLink,
  journalRecord,
  redactDatasetForVisitor,
} from "./access-guard";
import {
  buildParlayMatchSummary,
  buildParlayPickSummary,
  normalizePickLabelWithUnit,
  sanitizeJournalDisplayNote,
} from "./club/record/record-audit-helpers";
import { sanitizeInternalHref } from "./navigation-helpers";
import {
  buildJournalCsvContent,
  DEFAULT_FOLLOW_ALERTS,
  formatClvBadge,
  isJournalEntry,
  isOwnSocialPost,
  MAX_PARLAY_LEGS,
  mergeSupplementalDataset,
  ownHandleFor,
  readStoredArray,
  sanitizeFollowAlerts,
  socialScopeKey,
  STORAGE_KEYS,
  writeStored,
  type FollowAlerts,
  type PinUnlockResult,
  type ShareTicketLegItem,
  type ShareTicketPayload,
  type SocialFeedPageState,
  type SocialFeedScope,
  type ToastMessage,
  type ToastOptions,
  type ViewerIdentity,
} from "./platform-storage";
import {
  buildSocialFeedQueryParams,
  fromServerRow,
  getJson,
  postJson,
  SEAL_ERRORS,
  sealOnServer,
  type ServerJournalRow,
} from "./platform-sync-client";
import type {
  DaySelection,
  LeagueFilter,
  SportFilter,
} from "./club/home/home-model";
import {
  fromServerComment,
  fromServerPost,
  isPendingPost,
  mergeSocialPosts,
  type ServerSocialComment,
  type ServerSocialPost,
} from "./social-sync";
import {
  buildSmartAutoParlay,
  checkParlayCompatibility,
  computeParlaySummary,
} from "./parlay-engine";
import { reparentDeletedComment } from "./club/comment-tree";
import { INITIAL_SOCIAL_POSTS } from "./spacetime-catalog";
import { attachExamplePostPicks } from "./community-examples";
import {
  DEFAULT_STORED_PREFS_V1,
  formatKickoffByTimezone,
  readStoredPrefs,
  writeStoredPrefs,
  type ServerProfileSummary,
} from "./club/account/account-helpers";
import {
  DEFAULT_PREFERRED_BOOKS,
  sanitizePreferredBooks,
} from "./bookmakers";
import {
  readSavedScreenerViews,
  sanitizeSavedScreenerViews,
  writeSavedScreenerViews,
  type SavedScreenerView,
} from "./screener-views";
import { triggerHaptic } from "./navigation-helpers";
import { clearClientJsonCache, invalidateClientJsonCache, setClientJsonCacheScope } from "./hooks/useClientJsonCache";
import {
  refreshInboxServerRows,
  resetNotificationInboxStore,
  setNotificationInboxScope,
} from "./notification-inbox-store";
import { usePlatformSocial } from "./use-platform-social";
import type {
  JournalEntry,
  MatchPick,
  OddsFormat,
  ParlayLeg,
  ParlaySummary,
  PaymentMode,
  PlatformDataset,
  PlatformGame,
  RiskBand,
  SocialPost,
  SocialReportReason,
  ViewerRole,
  ViewerVia,
} from "./types";

export {
  DEFAULT_FOLLOW_ALERTS,
  ownHandleFor,
  socialScopeKey,
  type FollowAlerts,
  type PinUnlockResult,
  type ShareTicketLegItem,
  type ShareTicketPayload,
  type SocialFeedPageState,
  type SocialFeedScope,
  type ToastMessage,
  type ToastOptions,
  type ViewerIdentity,
} from "./platform-storage";

import {
  AuraStoreContext,
  FollowAlertsContext,
  HomeNavFilterContext,
  JournalContext,
  OverlayStateContext,
  ParlayIdStoreContext,
  ParlayStateContext,
  PlatformActionsContext,
  PlatformContext,
  PlatformCoreContext,
  PlatformSupplementSetterContext,
  SocialStateContext,
  WatchlistContext,
  createAuraStore,
  createParlayIdStore,
  mergeSupplementIntoDataset,
  notifyPlanUpdatedIfExpired,
  useAuraColors,
  useFollowAlerts,
  useHomeNavFilter,
  useIsPickInParlay,
  useJournalEntries,
  useOptionalHomeNavFilter,
  useOptionalPlatformActions,
  useOptionalPlatformCore,
  useOverlayState,
  useParlayState,
  usePlatformActions,
  usePlatformCore,
  useSocialState,
  useWatchlistGameIds,
  type AuraStore,
  type HomeNavFilterValue,
  type OverlayStateValue,
  type ParlayIdStore,
  type ParlayStateValue,
  type PlatformActions,
  type PlatformContextValue,
  type PlatformCoreValue,
  type PlatformSupplementContextValue,
  type PlatformSupplementData,
  type ScopedPlatformSupplement,
  type ServerAccountPreferencesSnapshot,
  type SocialStateValue,
} from "./platform-contexts";

export {
  useAuraColors,
  useFollowAlerts,
  useHomeNavFilter,
  useIsPickInParlay,
  useJournalEntries,
  useOptionalHomeNavFilter,
  useOptionalPlatformActions,
  useOptionalPlatformCore,
  useOverlayState,
  useParlayState,
  usePlatformActions,
  usePlatformCore,
  useSocialState,
  useWatchlistGameIds,
  type HomeNavFilterValue,
  type OverlayStateValue,
  type ParlayStateValue,
  type PlatformActions,
  type PlatformContextValue,
  type PlatformCoreValue,
  type ServerAccountPreferencesSnapshot,
  type SocialStateValue,
};

const PRIVATE_LOCAL_STORAGE_KEYS = [
  STORAGE_KEYS.journal,
  STORAGE_KEYS.watchlist,
  STORAGE_KEYS.followAlerts,
  STORAGE_KEYS.ownPosts,
  "pl-prefs-v1",
  "pl-screener-views-v1",
  "pl-responsible-play-v1",
  "pitchlab.signup.details",
  "pl-fav-leagues",
  "pl-odds-fmt",
  "pl-risk-pref",
  "pl-sim-role",
  "pl-month1-nocard",
  "pl-cfdi-v1",
  "pl-notif-read-v1",
  "pitchlab.community.following",
  "pl-follow-topics-v1",
  "pl-frozen-picks-v1",
] as const;

const PRIVATE_SESSION_STORAGE_KEYS = [
  "pl-spei-preview-v1",
  "pl-route-scroll-v1",
  "pitchlab.signup.trial",
] as const;

export function clearClientSessionArtifacts(): void {
  clearClientJsonCache();
  resetNotificationInboxStore();
  if (typeof window === "undefined") return;
  try {
    const ls = window.localStorage;
    for (const key of PRIVATE_LOCAL_STORAGE_KEYS) {
      ls.removeItem(key);
    }
  } catch (err) {
    void err;
  }
  try {
    const ss = window.sessionStorage;
    for (const key of PRIVATE_SESSION_STORAGE_KEYS) {
      ss.removeItem(key);
    }
    const existingKeys: string[] = [];
    for (let i = 0; i < ss.length; i += 1) {
      const k = ss.key(i);
      if (k) existingKeys.push(k);
    }
    for (const k of existingKeys) {
      if (k.startsWith("pl-") || k.startsWith("pitchlab.")) {
        ss.removeItem(k);
      }
    }
  } catch (err) {
    void err;
  }
}

function scheduleIdleWrite(task: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  if (
    typeof window.requestIdleCallback === "function" &&
    typeof window.cancelIdleCallback === "function"
  ) {
    const idleId = window.requestIdleCallback(() => task(), { timeout: 1_000 });
    return () => window.cancelIdleCallback(idleId);
  }
  const timerId = window.setTimeout(task, 0);
  return () => window.clearTimeout(timerId);
}

function isSocialFeedRoutePath(pathname: string): boolean {
  const cleanPath = (pathname.split(/[?#]/, 1)[0] ?? "").replace(/\/+$/, "") || "/";
  return (
    cleanPath === "/app/social" ||
    cleanPath.startsWith("/app/social/") ||
    /^\/app\/[^/]+\/g\/[^/]+$/.test(cleanPath)
  );
}


export function PlatformProvider({
  dataset: incomingRawDataset,
  initialRole = "visitor",
  allowRoleSimulation = false,
  accountsEnabled = false,
  viewerVia,
  paymentMode = "transfer",
  viewerIdentity: initialViewerIdentity = null,
  serverMonth1NoCardMode,
  initialWatchlistGameIds,
  initialShareTicket = null,
  initialCmdkOpen = false,
  onNavigate,
  onPrefetchRoute,
  onRequestFullShell,
  onSubmitPinOverride,
  onLogoutOverride,
  children,
}: {
  dataset: PlatformDataset;
  initialRole?: ViewerRole;
  allowRoleSimulation?: boolean;
  accountsEnabled?: boolean;
  viewerVia?: ViewerVia;
  paymentMode?: PaymentMode;
  viewerIdentity?: ViewerIdentity | null;
  serverMonth1NoCardMode?: boolean;
  initialWatchlistGameIds?: readonly string[];
  initialShareTicket?: ShareTicketPayload | null;
  initialCmdkOpen?: boolean;
  onNavigate?: (href: string) => void;
  onPrefetchRoute?: (href: string) => void;
  onRequestFullShell?: () => void;
  onSubmitPinOverride?: (code: string, nextPath: string) => Promise<PinUnlockResult>;
  onLogoutOverride?: () => Promise<void>;
  children: React.ReactNode;
}): React.JSX.Element {
  const [viewerRole, setViewerRoleState] = useState<ViewerRole>(initialRole);
  const [viewerIdentity, setViewerIdentity] = useState(initialViewerIdentity);
  const [clientSupplement, setClientSupplement] = useState<ScopedPlatformSupplement | null>(null);
  const currentScopeKey = `${viewerRole}:${viewerIdentity?.handle ?? "anon"}:${incomingRawDataset.isServerRedactedForVisitor ? "1" : "0"}`;
  const inboxScopeKey = viewerIdentity?.handle ? `${viewerRole}:${viewerIdentity.handle}` : null;
  useLayoutEffect(() => {
    setClientJsonCacheScope(currentScopeKey);
  }, [currentScopeKey]);
  useLayoutEffect(() => {
    setNotificationInboxScope(inboxScopeKey);
  }, [inboxScopeKey]);
  const registerClientSupplement = useCallback((payload: ScopedPlatformSupplement) => {
    startTransition(() => {
      setClientSupplement((prev) => {
        if (!prev || prev.scopeKey !== payload.scopeKey) {
          return payload;
        }
        if (
          prev.games === payload.games &&
          prev.leagues === payload.leagues &&
          prev.teams === payload.teams &&
          prev.dailyPromoPickId === payload.dailyPromoPickId &&
          prev.tipsterWeeklyPickId === payload.tipsterWeeklyPickId &&
          prev.tipsterWeeklySlug === payload.tipsterWeeklySlug
        ) {
          return prev;
        }
        return payload;
      });
    });
  }, []);
  const supplementContextValue = useMemo<PlatformSupplementContextValue>(
    () => ({ register: registerClientSupplement, activeSupplement: clientSupplement }),
    [clientSupplement, registerClientSupplement],
  );
  const rawDataset = useMemo(() => {
    if (!clientSupplement || clientSupplement.scopeKey !== currentScopeKey) {
      return incomingRawDataset;
    }
    return mergeSupplementIntoDataset(incomingRawDataset, clientSupplement, false, "");
  }, [clientSupplement, currentScopeKey, incomingRawDataset]);
  useEffect(() => {
    document.documentElement.dataset.plHydrated = "1";
  }, []);
  const effectiveViewerVia: ViewerVia = viewerVia ?? (viewerIdentity ? "account" : "none");
  const hasAccountSession = Boolean(viewerIdentity);
  const hasAccountSessionAuth = Boolean(accountsEnabled && effectiveViewerVia === "account");
  const upgradeHref = hasAccountSession ? "/app/account?tab=plan" : "/signup";
  const [oddsFormat, setOddsFormatState] = useState<OddsFormat>("american");
  const [parlayLegs, setParlayLegs] = useState<ParlayLeg[]>([]);
  const [allowSgp, setAllowSgp] = useState<boolean>(false);
  const [parlayStakeUnits, setParlayStakeUnits] = useState<number>(1.0);
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [socialPosts, setSocialPosts] = useState<SocialPost[]>(() =>
    attachExamplePostPicks(INITIAL_SOCIAL_POSTS, incomingRawDataset.games),
  );
  const examplePicksAttachedRef = useRef<{ ns: boolean; ft: boolean }>({
    ns: incomingRawDataset.games.some((g) => g.status !== "FT"),
    ft: incomingRawDataset.games.some((g) => g.status === "FT"),
  });
  useEffect(() => {
    const hasNs = rawDataset.games.some((g) => g.status !== "FT");
    const hasFt = rawDataset.games.some((g) => g.status === "FT");
    if (
      (!hasNs || examplePicksAttachedRef.current.ns) &&
      (!hasFt || examplePicksAttachedRef.current.ft)
    ) {
      return;
    }
    if (hasNs) examplePicksAttachedRef.current.ns = true;
    if (hasFt) examplePicksAttachedRef.current.ft = true;
    startTransition(() => {
      setSocialPosts((prev) => attachExamplePostPicks(prev, rawDataset.games));
    });
  }, [rawDataset.games]);
  const [socialOnServer, setSocialOnServer] = useState<boolean>(false);
  const [socialFeedPages, setSocialFeedPages] = useState<Record<string, SocialFeedPageState>>({});
  const socialFeedPagesRef = useRef<Record<string, SocialFeedPageState>>({});
  const updateFeedPage = useCallback((key: string, next: SocialFeedPageState) => {
    socialFeedPagesRef.current = { ...socialFeedPagesRef.current, [key]: next };
    setSocialFeedPages(socialFeedPagesRef.current);
  }, []);
  const updateViewerIdentity = useCallback(
    (profile: Pick<ViewerIdentity, "displayName" | "handle"> & { avatarUrl?: string | null }) => {
      if (!viewerIdentity) return;
      const words = profile.displayName.trim().split(/\s+/);
      const first = words[0] ?? "";
      const last = words.length > 1 ? (words.at(-1)?.[0] ?? "") : (first[1] ?? "");
      const initials = ((first[0] ?? "") + last).toUpperCase() || "PL";
      const nextAvatarUrl = profile.avatarUrl !== undefined ? profile.avatarUrl : viewerIdentity.avatarUrl;
      setViewerIdentity({ ...viewerIdentity, ...profile, avatarUrl: nextAvatarUrl, initials });

      const renameAuthor = <
        T extends { authorHandle: string; authorName: string; authorAvatarUrl?: string | null },
      >(
        item: T,
      ): T =>
        item.authorHandle === viewerIdentity.handle
          ? {
              ...item,
              authorHandle: profile.handle,
              authorName: profile.displayName,
              ...(profile.avatarUrl !== undefined ? { authorAvatarUrl: profile.avatarUrl } : {}),
            }
          : item;
      setSocialPosts((posts) =>
        posts.map((post) =>
          post.isExample
            ? post
            : {
                ...renameAuthor(post),
                comments: post.comments.map(renameAuthor),
              },
        ),
      );
    },
    [viewerIdentity],
  );

  const [blockedSpamAttempts, setBlockedSpamAttempts] = useState<number>(0);
  const [watchlistGameIds, setWatchlistGameIds] = useState<string[]>(() =>
    initialWatchlistGameIds ? [...initialWatchlistGameIds] : [],
  );
  const [followAlerts, setFollowAlertsState] = useState<Record<string, FollowAlerts>>({});
  const [favoriteLeagues, setFavoriteLeaguesState] = useState<LeagueId[]>(() =>
    rawDataset.leagues.slice(0, 3).map((l) => l.league),
  );
  const [riskPreference, setRiskPreferenceState] = useState<RiskBand>("medio");
  const [userTimezone, setUserTimezoneState] = useState<string>(
    DEFAULT_STORED_PREFS_V1.timezone,
  );
  const [showMxnBalance, setShowMxnBalanceState] = useState<boolean>(
    DEFAULT_STORED_PREFS_V1.showMxnBalance,
  );
  const [unitMxn, setUnitMxnState] = useState<number>(
    DEFAULT_STORED_PREFS_V1.unitMxn,
  );
  const [preferredBooks, setPreferredBooksState] = useState<string[]>(() => [
    ...DEFAULT_PREFERRED_BOOKS,
  ]);
  const [savedScreenerViews, setSavedScreenerViewsState] = useState<SavedScreenerView[]>([]);
  const [referralPaidFriends, setReferralPaidFriends] = useState<number>(0);
  const [memberReferralsSnapshot, setMemberReferralsSnapshot] = useState<
    | (ServerProfileSummary & {
        referralCode: string | null;
        paidFriends: number;
        pendingFriends: number;
      })
    | null
  >(null);
  const [memberReferralsLoaded, setMemberReferralsLoaded] = useState<boolean>(
    !hasAccountSessionAuth,
  );
  const [month1NoCardMode, setMonth1NoCardMode] = useState<boolean>(serverMonth1NoCardMode ?? true);
  const [tipsterWeeklyPickOrigin, setTipsterWeeklyPickOrigin] = useState<
    "spacetime" | "bitacora"
  >("spacetime");
  const [selectedTipsterPickId, setSelectedTipsterPickId] = useState<string>(
    rawDataset.tipsterWeeklyPickId || rawDataset.dailyPromoPickId,
  );
  useEffect(() => {
    const nextTipsterId = rawDataset.tipsterWeeklyPickId || rawDataset.dailyPromoPickId;
    if (!selectedTipsterPickId && nextTipsterId) {
      setSelectedTipsterPickId(nextTipsterId);
    }
  }, [rawDataset.dailyPromoPickId, rawDataset.tipsterWeeklyPickId, selectedTipsterPickId]);

  const [composerPick, setComposerPick] = useState<MatchPick | null>(null);
  const [shareTicket, setShareTicket] = useState<ShareTicketPayload | null>(initialShareTicket);
  const [cmdkOpen, setCmdkOpen] = useState<boolean>(initialCmdkOpen);
  const [betaPinOpen, setBetaPinOpen] = useState<boolean>(false);
  const [betaPinNextPath, setBetaPinNextPath] = useState<string>("/app");
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [homeSport, setHomeSportState] = useState<SportFilter>("all");
  const [hasExplicitHomeSport, setHasExplicitHomeSport] = useState<boolean>(false);
  const [homeLeague, setHomeLeagueState] = useState<LeagueFilter>("all");
  const [homeChosenDay, setHomeChosenDayState] = useState<DaySelection | null>(null);
  const [homeTodayOverride, setHomeTodayOverride] = useState<string | null>(null);

  const defaultGame = useMemo(
    () => rawDataset.games.find((g) => g.status !== "FT") ?? rawDataset.games[0],
    [rawDataset.games],
  );

  const resolveColorsForGame = useCallback(
    (game: PlatformGame | undefined): readonly [string, string] => {
      if (!game) {
        return ["var(--pl-aura-default-home)", "var(--pl-aura-default-away)"];
      }
      const homePair = getTeamColors(game.league, game.home.slug);
      const awayPair = getTeamColors(game.league, game.away.slug);
      return [
        homePair?.[0] ?? "var(--pl-aura-default-home)",
        awayPair?.[0] ?? "var(--pl-aura-default-away)",
      ];
    },
    [],
  );

  const [auraStore] = useState(() => createAuraStore(resolveColorsForGame(defaultGame)));

  const setAuraFromGame = useCallback(
    (game: PlatformGame | undefined) => {
      auraStore.set(resolveColorsForGame(game));
    },
    [auraStore, resolveColorsForGame],
  );

  useEffect(() => {
    try {
      const savedFmt = window.localStorage.getItem("pl-odds-fmt");
      if (savedFmt === "decimal" || savedFmt === "american") {
        setOddsFormatState(savedFmt);
      }
      const savedRisk = window.localStorage.getItem("pl-risk-pref");
      if (
        savedRisk === "conservador" ||
        savedRisk === "medio" ||
        savedRisk === "arriesgado"
      ) {
        setRiskPreferenceState(savedRisk);
      }
      const rawFavLeagues = window.localStorage.getItem("pl-fav-leagues");
      if (rawFavLeagues) {
        try {
          const knownLeagueIds = new Set<string>([
            "liga-mx",
            "nfl",
            "nba",
            "nhl",
            "premier-league",
            "laliga",
            "bundesliga",
            "serie-a",
            "ligue-1",
            ...rawDataset.leagues.map((l) => l.league),
          ]);
          const parsedLeagues: unknown = JSON.parse(rawFavLeagues);
          if (Array.isArray(parsedLeagues)) {
            const validLeagues = parsedLeagues.filter(
              (id): id is LeagueId => typeof id === "string" && knownLeagueIds.has(id),
            );
            if (validLeagues.length > 0) {
              setFavoriteLeaguesState(Array.from(new Set(validLeagues)));
            }
          }
        } catch (err) {
          void err;
        }
      }
      const storedPrefs = readStoredPrefs();
      setUserTimezoneState(storedPrefs.timezone);
      setShowMxnBalanceState(storedPrefs.showMxnBalance);
      setUnitMxnState(storedPrefs.unitMxn);
      setPreferredBooksState(sanitizePreferredBooks(storedPrefs.preferredBooks));
      setSavedScreenerViewsState(readSavedScreenerViews());
      const savedNoCard = window.localStorage.getItem("pl-month1-nocard");
      if (serverMonth1NoCardMode === undefined && savedNoCard === "0") {
        setMonth1NoCardMode(false);
      }
      if (allowRoleSimulation) {
        const savedRole = window.localStorage.getItem("pl-sim-role");
        if (
          savedRole === "visitor" ||
          savedRole === "member" ||
          savedRole === "tipster" ||
          savedRole === "admin"
        ) {
          setViewerRoleState(savedRole);
        }
      } else {
        window.localStorage.removeItem("pl-sim-role");
      }
    } catch (err) {
      void err;
    }
  }, [allowRoleSimulation]);

  const [serverPreferences, setServerPreferences] = useState<ServerAccountPreferencesSnapshot | null>(null);
  const [serverPreferencesLoaded, setServerPreferencesLoaded] = useState<boolean>(false);
  const updateServerPreferences = useCallback((patch: Partial<ServerAccountPreferencesSnapshot>) => {
    setServerPreferences((prev) => ({ ...(prev ?? {}), ...patch }));
  }, []);
  const inFlightSealIdsRef = useRef<Set<string>>(new Set());
  const likeQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const likeSnapshotRef = useRef<Map<string, { likedByMe: boolean; likes: number }>>(new Map());
  const helpfulQueueRef = useRef<Map<string, Promise<void>>>(new Map());
  const helpfulSnapshotRef = useRef<Map<string, { helpfulByMe: boolean; helpfulCount: number }>>(new Map());
  const socialPostsRef = useRef<SocialPost[]>(socialPosts);
  socialPostsRef.current = socialPosts;

  const [userDataLoaded, setUserDataLoaded] = useState<boolean>(false);
  useEffect(() => {
    const savedJournal = readStoredArray<JournalEntry>(STORAGE_KEYS.journal, isJournalEntry);
    if (savedJournal.length > 0) setJournal(savedJournal);
    const savedWatch = readStoredArray<string>(STORAGE_KEYS.watchlist, (v): v is string => typeof v === "string");
    if (savedWatch.length > 0) setWatchlistGameIds(savedWatch);
    try {
      const rawAlerts = window.localStorage.getItem(STORAGE_KEYS.followAlerts);
      const parsedAlerts = rawAlerts ? (JSON.parse(rawAlerts) as unknown) : null;
      if (parsedAlerts && typeof parsedAlerts === "object") {
        setFollowAlertsState(sanitizeFollowAlerts(parsedAlerts as Record<string, unknown>));
      }
    } catch (err) {
      void err;
    }
    const ownPosts = readStoredArray<SocialPost>(STORAGE_KEYS.ownPosts, isOwnSocialPost);
    if (ownPosts.length > 0) {
      setSocialPosts((prev) => [...ownPosts, ...prev.filter((p) => !ownPosts.some((o) => o.id === p.id))]);
    }
    setUserDataLoaded(true);
  }, []);

  useEffect(() => {
    if (!hasAccountSessionAuth) {
      setMemberReferralsLoaded(true);
      setServerPreferencesLoaded(false);
      setServerPreferences(null);
      return;
    }
    let active = true;
    setMemberReferralsLoaded(false);
    setServerPreferencesLoaded(false);
    void (async () => {
      const [watch, journalRes, prefsRes, refs] = await Promise.all([
        getJson<{ gameIds?: string[]; follows?: { gameId: string; alerts: FollowAlerts }[] }>(
          "/api/me/watchlist",
        ).catch(() => null),
        getJson<{ entries?: ServerJournalRow[] }>("/api/me/journal").catch(() => null),
        getJson<{ preferences?: ServerAccountPreferencesSnapshot }>("/api/me/preferences").catch(
          () => null,
        ),
        getJson<
          ServerProfileSummary & {
            referralCode?: string | null;
            paidFriends?: number;
            pendingFriends?: number;
          }
        >("/api/me/referrals").catch(() => null),
      ]);
      if (!active) return;
      if (watch?.gameIds) setWatchlistGameIds(watch.gameIds);
      if (Array.isArray(watch?.follows)) {
        setFollowAlertsState(
          sanitizeFollowAlerts(Object.fromEntries(watch.follows.map((f) => [f.gameId, f.alerts]))),
        );
      }
      if (journalRes?.entries) setJournal(journalRes.entries.map(fromServerRow));
      if (prefsRes?.preferences) {
        setServerPreferences(prefsRes.preferences);
        if (Array.isArray(prefsRes.preferences.preferredBooks)) {
          const syncedBooks = sanitizePreferredBooks(prefsRes.preferences.preferredBooks);
          setPreferredBooksState(syncedBooks);
          writeStoredPrefs({ ...readStoredPrefs(), preferredBooks: syncedBooks });
        }
        if (Array.isArray(prefsRes.preferences.savedViews)) {
          const syncedViews = sanitizeSavedScreenerViews(prefsRes.preferences.savedViews);
          setSavedScreenerViewsState(syncedViews);
          writeSavedScreenerViews(syncedViews);
        }
      }
      setServerPreferencesLoaded(true);
      if (refs) {
        const paid = typeof refs.paidFriends === "number" ? refs.paidFriends : 0;
        const pending = typeof refs.pendingFriends === "number" ? refs.pendingFriends : 0;
        setReferralPaidFriends(paid);
        setMemberReferralsSnapshot({
          referralCode: refs.referralCode ?? null,
          paidFriends: paid,
          pendingFriends: pending,
          handle: refs.handle ?? null,
          displayName: refs.displayName ?? null,
          email: refs.email ?? null,
          isTipster: Boolean(refs.isTipster),
        });
      }
      setMemberReferralsLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [hasAccountSessionAuth]);
  useEffect(() => {
    if (!userDataLoaded) return;
    return scheduleIdleWrite(() => writeStored(STORAGE_KEYS.journal, journal.slice(0, 500)));
  }, [journal, userDataLoaded]);
  useEffect(() => {
    if (!userDataLoaded) return;
    return scheduleIdleWrite(() => writeStored(STORAGE_KEYS.watchlist, watchlistGameIds));
  }, [watchlistGameIds, userDataLoaded]);
  useEffect(() => {
    if (!userDataLoaded) return;
    return scheduleIdleWrite(() => {
      try {
        window.localStorage.setItem(STORAGE_KEYS.followAlerts, JSON.stringify(followAlerts));
      } catch (err) {
        void err;
      }
    });
  }, [followAlerts, userDataLoaded]);
  useEffect(() => {
    if (!userDataLoaded || socialOnServer) return;
    return scheduleIdleWrite(() =>
      writeStored(
        STORAGE_KEYS.ownPosts,
        socialPosts.filter((p) => !p.isExample).slice(0, 100),
      ),
    );
  }, [socialPosts, userDataLoaded, socialOnServer]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCmdkOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setCmdkOpen(false);
        setComposerPick(null);
        setShareTicket(null);
        setBetaPinOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const lastToastRef = useRef<{ text: string; tone: string; at: number }>({
    text: "",
    tone: "",
    at: 0,
  });

  const toastTimersRef = useRef<
    Map<string, { timerId: number | null; remainingMs: number; startedAt: number }>
  >(new Map());

  const dismissToast = useCallback((id: string) => {
    const entry = toastTimersRef.current.get(id);
    if (entry?.timerId !== null && entry?.timerId !== undefined) {
      window.clearTimeout(entry.timerId);
    }
    toastTimersRef.current.delete(id);
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setToastPaused = useCallback((id: string, paused: boolean) => {
    const entry = toastTimersRef.current.get(id);
    if (!entry) return;
    if (paused) {
      if (entry.timerId !== null) {
        window.clearTimeout(entry.timerId);
        const elapsed = Date.now() - entry.startedAt;
        entry.remainingMs = Math.max(800, entry.remainingMs - elapsed);
        entry.timerId = null;
      }
      return;
    }
    if (entry.timerId === null) {
      entry.startedAt = Date.now();
      entry.timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, entry.remainingMs);
    }
  }, []);

  const pushToast = useCallback(
    (text: string, tone: ToastMessage["tone"] = "default", options?: ToastOptions) => {
      const now = Date.now();
      if (
        !options?.actionLabel &&
        lastToastRef.current.text === text &&
        lastToastRef.current.tone === tone &&
        now - lastToastRef.current.at < 200
      ) {
        return;
      }
      lastToastRef.current = { text, tone, at: now };
      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      const durationMs = options?.durationMs ?? (options?.actionLabel ? 5000 : 3600);
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          tone,
          text,
          ...(options?.actionLabel ? { actionLabel: options.actionLabel } : {}),
          ...(options?.onAction ? { onAction: options.onAction } : {}),
        },
      ]);
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(id);
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      toastTimersRef.current.set(id, { timerId, remainingMs: durationMs, startedAt: now });
    },
    [],
  );

  const setViewerRole = useCallback(
    (role: ViewerRole) => {
      if (!allowRoleSimulation) return;
      setViewerRoleState(role);
      try {
        window.localStorage.setItem("pl-sim-role", role);
      } catch (err) {
        void err;
      }
    },
    [allowRoleSimulation],
  );

  const setOddsFormat = useCallback((fmt: OddsFormat) => {
    setOddsFormatState(fmt);
    try {
      window.localStorage.setItem("pl-odds-fmt", fmt);
    } catch (err) {
      void err;
    }
  }, []);

  const setFavoriteLeagues = useCallback(
    (leagues: LeagueId[]) => {
      const prevLeagues = favoriteLeagues;
      setFavoriteLeaguesState(leagues);
      try {
        window.localStorage.setItem("pl-fav-leagues", JSON.stringify(leagues));
      } catch (err) {
        void err;
      }
      if (leagues.length < prevLeagues.length) {
        pushToast("Liga quitada de tus favoritas.", "default", {
          actionLabel: "Deshacer",
          onAction: () => {
            setFavoriteLeaguesState(prevLeagues);
            try {
              window.localStorage.setItem("pl-fav-leagues", JSON.stringify(prevLeagues));
            } catch (err) {
              void err;
            }
          },
        });
      }
    },
    [favoriteLeagues, pushToast],
  );

  const setRiskPreference = useCallback((risk: RiskBand) => {
    setRiskPreferenceState(risk);
    try {
      window.localStorage.setItem("pl-risk-pref", risk);
    } catch (err) {
      void err;
    }
  }, []);

  const setUserTimezone = useCallback((tz: string) => {
    const trimmed = tz.trim() || DEFAULT_STORED_PREFS_V1.timezone;
    setUserTimezoneState(trimmed);
    writeStoredPrefs({ ...readStoredPrefs(), timezone: trimmed });
  }, []);

  const setShowMxnBalance = useCallback((show: boolean) => {
    setShowMxnBalanceState(show);
    writeStoredPrefs({ ...readStoredPrefs(), showMxnBalance: show });
  }, []);

  const setUnitMxn = useCallback((unit: number) => {
    if (!Number.isFinite(unit) || unit < 10) return;
    const clamped = Math.min(100_000, Math.round(unit));
    setUnitMxnState(clamped);
    writeStoredPrefs({ ...readStoredPrefs(), unitMxn: clamped });
  }, []);

  const setPreferredBooks = useCallback((books: string[]) => {
    const clean = sanitizePreferredBooks(books);
    setPreferredBooksState(clean);
    writeStoredPrefs({ ...readStoredPrefs(), preferredBooks: clean });
  }, []);

  const setSavedScreenerViews = useCallback(
    (views: SavedScreenerView[]) => {
      const clean = sanitizeSavedScreenerViews(views);
      setSavedScreenerViewsState(clean);
      writeSavedScreenerViews(clean);
      if (hasAccountSessionAuth) {
        void fetch("/api/me/preferences", {
          method: "PUT",
          credentials: "same-origin",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ savedViews: clean }),
        }).catch((err) => {
          void err;
        });
      }
    },
    [hasAccountSessionAuth],
  );

  const handleSetMonth1NoCard = useCallback(
    (v: boolean) => {
      setMonth1NoCardMode(v);
      if (hasAccountSessionAuth) {
        void postJson("/api/admin/flags", { key: "month1_no_card_mode", value: v }).then((res) => {
          if (!res || !res.ok) {
            setMonth1NoCardMode(!v);
            pushToast("Solo el equipo fundador puede cambiar la política de prueba.", "warning");
          }
        });
      } else {
        try {
          window.localStorage.setItem("pl-month1-nocard", v ? "1" : "0");
        } catch (err) {
          void err;
        }
      }
      pushToast(
        v
          ? "Modo Lanzamiento Mes 1 activo: registro gratis sin pedir tarjeta."
          : "Modo Mes 2 activo: prueba gratis con verificación de tarjeta $0 MXN.",
        "success",
      );
    },
    [pushToast, hasAccountSessionAuth],
  );

  const dataset = useMemo(() => {
    const base =
      viewerRole === "visitor"
        ? rawDataset.isServerRedactedForVisitor
          ? rawDataset
          : redactDatasetForVisitor(rawDataset)
        : rawDataset;
    if (!userTimezone || userTimezone === DEFAULT_STORED_PREFS_V1.timezone) {
      return base;
    }
    return {
      ...base,
      games: base.games.map((g) => {
        const ko = formatKickoffByTimezone(g.kickoffUtc, g.kickoffLocal, userTimezone);
        if (ko === g.kickoffLocal) return g;
        return {
          ...g,
          kickoffLocal: ko,
          picks: g.picks.map((p) => ({ ...p, kickoffLocal: ko })),
          ...(g.parlayCandidates
            ? { parlayCandidates: g.parlayCandidates.map((p) => ({ ...p, kickoffLocal: ko })) }
            : {}),
        };
      }),
    };
  }, [rawDataset, userTimezone, viewerRole]);

  const parlaySummary = useMemo(
    () => computeParlaySummary(parlayLegs, parlayStakeUnits),
    [parlayLegs, parlayStakeUnits],
  );

  const addPickToParlay = useCallback(
    (pick: MatchPick): boolean => {
      if (parlayLegs.some((l) => l.pick.id === pick.id)) {
        pushToast("Esa selección ya está en tu parlay.", "warning");
        return false;
      }
      if (parlayLegs.length >= MAX_PARLAY_LEGS) {
        pushToast(`El parlay admite máximo ${MAX_PARLAY_LEGS} selecciones.`, "warning");
        return false;
      }
      const check = checkParlayCompatibility(parlayLegs, pick, allowSgp);
      if (!check.allowed) {
        pushToast(check.reason ?? "Selección no compatible.", "warning");
        return false;
      }
      setParlayLegs((prev) => [...prev, { pick }]);
      triggerHaptic(8);
      pushToast(`Agregado al Parlay: ${pick.label}`, "success");
      return true;
    },
    [parlayLegs, allowSgp, pushToast],
  );

  const removePickFromParlay = useCallback(
    (pickId: string) => {
      const idx = parlayLegs.findIndex((l) => l.pick.id === pickId);
      if (idx === -1) return;
      const removed = parlayLegs[idx]!;
      setParlayLegs((prev) => prev.filter((l) => l.pick.id !== pickId));
      triggerHaptic(6);
      pushToast(`Quitaste «${removed.pick.label}» del parlay.`, "default", {
        actionLabel: "Deshacer",
        onAction: () => {
          setParlayLegs((prev) => {
            if (prev.length >= MAX_PARLAY_LEGS || prev.some((l) => l.pick.id === removed.pick.id)) {
              return prev;
            }
            const copy = [...prev];
            copy.splice(Math.min(idx, copy.length), 0, removed);
            return copy;
          });
        },
      });
    },
    [parlayLegs, pushToast],
  );

  const clearParlay = useCallback(() => {
    if (parlayLegs.length === 0) return;
    const snapshot = [...parlayLegs];
    setParlayLegs([]);
    triggerHaptic(8);
    pushToast(
      `Boleto vaciado (${snapshot.length} ${snapshot.length === 1 ? "selección" : "selecciones"}).`,
      "default",
      {
        actionLabel: "Deshacer",
        onAction: () => {
          setParlayLegs(snapshot.slice(0, MAX_PARLAY_LEGS));
        },
      },
    );
  }, [parlayLegs, pushToast]);

  const generateAutoParlay = useCallback(
    (opts: {
      leagues: readonly LeagueId[];
      risk: RiskBand;
      legCount: number;
      allowSgp: boolean;
      games?: readonly PlatformGame[];
    }): number => {
      setAllowSgp(opts.allowSgp);
      const { games, ...rest } = opts;
      const clampedLegCount = Math.max(2, Math.min(MAX_PARLAY_LEGS, rest.legCount));
      const built = buildSmartAutoParlay(games ?? dataset.games, {
        ...rest,
        legCount: clampedLegCount,
        viewerRole,
      }).slice(0, MAX_PARLAY_LEGS);
      setParlayLegs(built);
      if (built.length > 0) {
        pushToast(
          `Parlay ${opts.risk} generado con ${built.length} selecciones compatibles.`,
          "success",
        );
      } else {
        pushToast(
          "No hay suficientes partidos abiertos con esos filtros.",
          "warning",
        );
      }
      return built.length;
    },
    [dataset.games, viewerRole, pushToast],
  );

  const loadParlayPicks = useCallback(
    (
      picks: readonly MatchPick[],
      options?: { allowSgp?: boolean; label?: string },
    ): number => {
      const nextAllowSgp = options?.allowSgp ?? false;
      const accepted: ParlayLeg[] = [];
      let truncatedByCap = false;
      for (const pick of picks) {
        if (accepted.length >= MAX_PARLAY_LEGS) {
          truncatedByCap = true;
          break;
        }
        if (checkParlayCompatibility(accepted, pick, nextAllowSgp).allowed) {
          accepted.push({ pick });
        }
      }
      if (accepted.length > 0) {
        const replaced = parlayLegs.length > 0;
        setAllowSgp(nextAllowSgp);
        setParlayLegs(accepted);
        const skipped = picks.length - accepted.length;
        const skippedNote = truncatedByCap
          ? ` (máximo ${MAX_PARLAY_LEGS} selecciones por parlay)`
          : skipped > 0
            ? ` (${skipped} ya no se podían agregar)`
            : "";
        pushToast(
          `${options?.label ?? "Parlay"} cargado con ${accepted.length} ${accepted.length === 1 ? "selección" : "selecciones"}` +
            skippedNote +
            (replaced ? ". Reemplazó tu boleto anterior." : "."),
          "success",
        );
      } else {
        pushToast(
          "No hay selecciones compatibles disponibles para cargar al boleto.",
          "warning",
        );
      }
      return accepted.length;
    },
    [parlayLegs.length, pushToast],
  );

  const sealPickToJournal = useCallback(
    (pick: MatchPick, units: number, userDecimal: number, note?: string) => {
      const pFair = 1 / Math.max(1.04, pick.fairDecimal);
      const pUser = 1 / Math.max(1.04, userDecimal);
      const clvPct = Math.round((pFair - pUser) * 1000) / 10;
      const linkedGame = dataset.games.find((g) => g.id === pick.gameId);
      const normalizedPickLabel = normalizePickLabelWithUnit({
        pickLabel: pick.label,
        market: pick.market,
        leagueLabel: pick.leagueLabel,
        sport: linkedGame?.sport ?? null,
      });
      const entry: JournalEntry = {
        id: `j-${Date.now()}`,
        pickId: pick.id,
        gameId: pick.gameId,
        leagueLabel: pick.leagueLabel,
        matchLabel: pick.matchLabel,
        pickLabel: normalizedPickLabel,
        origin: "Spacetime Suite",
        units: Math.max(0.25, Math.min(5, units)),
        userDecimal,
        fairDecimal: pick.fairDecimal,
        clvPct,
        status:
          pick.gameStatus === "FT"
            ? pick.result === "miss"
              ? "lost"
              : "won"
            : "pending",
        sealedAt: "Sellado ahora",
        sealedAtIso: new Date().toISOString(),
        note: sanitizeJournalDisplayNote(note) ?? undefined,
      };
      const hadInParlay = parlayLegs.some((leg) => leg.pick.id === pick.id);
      const previousLegs = parlayLegs;
      if (hasAccountSessionAuth && entry.status === "pending") {
        if (inFlightSealIdsRef.current.has(pick.id)) {
          return;
        }
        inFlightSealIdsRef.current.add(pick.id);
      }
      setJournal((prev) => [entry, ...prev]);
      if (hadInParlay) {
        setParlayLegs((prev) => prev.filter((leg) => leg.pick.id !== pick.id));
      }
      setComposerPick(null);
      triggerHaptic(10);
      pushToast(`Pick registrado en tu bitácora (${entry.units}u).`, "success");
      if (hasAccountSessionAuth && entry.status === "pending") {
        void sealOnServer(entry)
          .then((res) => {
            if (res.ok && res.id) {
              setJournal((prev) => prev.map((j) => (j.id === entry.id ? { ...j, id: res.id! } : j)));
            } else if (res.reason === "ya_sellado") {
              pushToast(SEAL_ERRORS.ya_sellado, "default");
            } else if (res.reason && res.reason !== "sin_sesion") {
              if (res.reason === "pase_requerido") {
                notifyPlanUpdatedIfExpired(403, "pase_requerido");
              }
              setJournal((prev) => prev.filter((j) => j.id !== entry.id));
              if (hadInParlay) {
                setParlayLegs(previousLegs);
              }
              pushToast(SEAL_ERRORS[res.reason] ?? "No se pudo sellar el pick.", "warning");
            }
          })
          .finally(() => {
            inFlightSealIdsRef.current.delete(pick.id);
          });
      }
    },
    [dataset.games, pushToast, hasAccountSessionAuth, parlayLegs],
  );

  const sealParlayToJournal = useCallback(
    (note?: string, userDecimalOverride?: number | null) => {
      if (parlaySummary.legs.length < 2) {
        pushToast("Agrega al menos 2 selecciones para sellar un Parlay.", "warning");
        return;
      }
      if (parlaySummary.legs.length > MAX_PARLAY_LEGS) {
        pushToast(
          `Un parlay admite máximo ${MAX_PARLAY_LEGS} selecciones. Quita alguna antes de sellar.`,
          "warning",
        );
        return;
      }
      const gamesById = new Map(dataset.games.map((g) => [g.id, g]));
      let earliestGameId = parlaySummary.legs[0]!.pick.gameId;
      let earliestTs = Number.POSITIVE_INFINITY;
      for (const leg of parlaySummary.legs) {
        const game = gamesById.get(leg.pick.gameId);
        const ts = game ? Date.parse(game.kickoffUtc) : Number.NaN;
        if (Number.isFinite(ts) && ts < earliestTs) {
          earliestTs = ts;
          earliestGameId = leg.pick.gameId;
        }
      }
      const rawPickIds = parlaySummary.legs.map((l) => l.pick.id).sort();
      const canonicalPickId = `parlay:${rawPickIds.join("+")}`;
      const normalizedLegs = parlaySummary.legs.map((l) => {
        const game = gamesById.get(l.pick.gameId);
        const shortMatchLabel = game
          ? `${game.home.shortName} vs ${game.away.shortName}`
          : l.pick.matchLabel;
        const normalizedPickLabel = normalizePickLabelWithUnit({
          pickLabel: l.pick.label,
          market: l.pick.market,
          leagueLabel: l.pick.leagueLabel,
          sport: game?.sport ?? null,
        });
        return {
          pick: l.pick,
          sport: game?.sport ?? null,
          shortMatchLabel,
          normalizedPickLabel,
        };
      });
      const uniqueLeagues = new Set(
        normalizedLegs.map((l) => l.pick.leagueLabel.trim()).filter(Boolean),
      );
      const cleanNote = sanitizeJournalDisplayNote(note) ?? undefined;
      const resolvedUserDecimal =
        typeof userDecimalOverride === "number" &&
        Number.isFinite(userDecimalOverride) &&
        userDecimalOverride > 1.01
          ? userDecimalOverride
          : parlaySummary.bookDecimal;
      const resolvedClvPct =
        Number.isFinite(parlaySummary.fairDecimal) &&
        parlaySummary.fairDecimal > 1 &&
        Number.isFinite(resolvedUserDecimal) &&
        resolvedUserDecimal > 1
          ? Math.round((1 / parlaySummary.fairDecimal - 1 / resolvedUserDecimal) * 1000) / 10
          : parlaySummary.edgePts;
      const entry: JournalEntry = {
        id: `j-parlay-${Date.now()}`,
        pickId: canonicalPickId,
        gameId: earliestGameId,
        leagueLabel:
          uniqueLeagues.size === 1
            ? (Array.from(uniqueLeagues)[0] ?? "Combinada Multi-Liga")
            : "Combinada Multi-Liga",
        matchLabel: buildParlayMatchSummary(
          normalizedLegs.map((l) => ({
            matchLabel: l.pick.matchLabel,
            shortMatchLabel: l.shortMatchLabel,
          })),
          parlaySummary.hasSgpCorrelation,
        ),
        pickLabel: buildParlayPickSummary(
          normalizedLegs.map((l) => ({
            matchLabel: l.pick.matchLabel,
            shortMatchLabel: l.shortMatchLabel,
            pickLabel: l.normalizedPickLabel,
            market: l.pick.market,
            leagueLabel: l.pick.leagueLabel,
            sport: l.sport,
          })),
        ),
        origin: "Parlay Combinado",
        units: Math.max(0.25, Math.min(5, parlaySummary.stakeUnits)),
        userDecimal: resolvedUserDecimal,
        fairDecimal: parlaySummary.fairDecimal,
        clvPct: resolvedClvPct,
        status: "pending",
        pickKind: "parlay",
        parlayLegs: normalizedLegs.map((l) => ({
          pickId: l.pick.id,
          gameId: l.pick.gameId,
          leagueLabel: l.pick.leagueLabel,
          matchLabel: l.pick.matchLabel,
          pickLabel: l.normalizedPickLabel,
          market: l.pick.market,
          selection: l.pick.selectionKey,
          line: l.pick.line ?? null,
          p: l.pick.p,
          fairDecimal: l.pick.fairDecimal,
        })),
        sealedAt: "Sellado ahora",
        sealedAtIso: new Date().toISOString(),
        note: cleanNote,
      };
      const previousLegs = parlayLegs;
      const sealedLegsCount = previousLegs.length;
      if (hasAccountSessionAuth) {
        if (inFlightSealIdsRef.current.has(canonicalPickId)) {
          return;
        }
        inFlightSealIdsRef.current.add(canonicalPickId);
      }
      setJournal((prev) => [entry, ...prev]);
      setParlayLegs([]);
      triggerHaptic(10);
      pushToast(
        `Boleto combinado de ${sealedLegsCount} selecciones sellado en Mi récord.`,
        "success",
      );
      if (hasAccountSessionAuth) {
        void sealOnServer(entry)
          .then((res) => {
            if (res.ok && res.id) {
              setJournal((prev) => prev.map((j) => (j.id === entry.id ? { ...j, id: res.id! } : j)));
            } else if (res.reason === "ya_sellado") {
              pushToast(SEAL_ERRORS.ya_sellado, "default");
            } else if (res.reason && res.reason !== "sin_sesion") {
              if (res.reason === "pase_requerido") {
                notifyPlanUpdatedIfExpired(403, "pase_requerido");
              }
              setJournal((prev) => prev.filter((j) => j.id !== entry.id));
              setParlayLegs(previousLegs);
              pushToast(SEAL_ERRORS[res.reason] ?? "No se pudo sellar el parlay.", "warning");
            }
          })
          .finally(() => {
            inFlightSealIdsRef.current.delete(canonicalPickId);
          });
      }
    },
    [parlayLegs, parlaySummary, dataset.games, hasAccountSessionAuth, pushToast],
  );

  const exportJournalCsv = useCallback((): string => {
    const csv = buildJournalCsvContent(journal);
    try {
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "pitchlab-bitacora-verificada.csv";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
      pushToast("Bitácora exportada en CSV auditado.", "success");
    } catch (err) {
      void err;
    }
    return csv;
  }, [journal, pushToast]);

  const {
    publishSocialPost,
    addSocialComment,
    deleteSocialComment,
    toggleSocialCommentHelpful,
    loadAllPostComments,
    recordSocialPostCopy,
    toggleSocialLike,
    deleteSocialPost,
    blockSocialAuthor,
    refreshSocialFeed,
    loadFollowingSocialPosts,
    loadSocialPostsByAuthor,
    loadMatchSocialPosts,
    loadOlderSocialPosts,
    ensureSocialPostLoaded,
    reportSocialContent,
  } = usePlatformSocial({
    viewerRole,
    viewerIdentity,
    hasAccountSessionAuth,
    rawDataset,
    journal,
    setJournal,
    socialPosts,
    setSocialPosts,
    socialPostsRef,
    socialOnServer,
    setSocialOnServer,
    socialFeedPagesRef,
    updateFeedPage,
    setBlockedSpamAttempts,
    setComposerPick,
    likeQueueRef,
    likeSnapshotRef,
    helpfulQueueRef,
    helpfulSnapshotRef,
    pushToast,
  });

  const toggleWatchlistGame = useCallback(
    (gameId: string) => {
      const exists = watchlistGameIds.includes(gameId);
      triggerHaptic(8);
      setWatchlistGameIds((prev) =>
        prev.includes(gameId) ? prev.filter((id) => id !== gameId) : [...prev, gameId],
      );
      if (exists) {
        pushToast("Dejaste de seguir este partido.", "default", {
          actionLabel: "Deshacer",
          onAction: () => {
            setWatchlistGameIds((prev) => (prev.includes(gameId) ? prev : [...prev, gameId]));
            if (hasAccountSessionAuth) {
              void postJson("/api/me/watchlist", { gameId, watched: true });
            }
          },
        });
      } else {
        pushToast("Siguiendo: te avisamos del inicio, los goles y el final.", "default");
      }
      if (hasAccountSessionAuth) {
        void postJson("/api/me/watchlist", { gameId, watched: !exists }).then((res) => {
          if (!res || !res.ok) {
            setWatchlistGameIds((prev) =>
              exists
                ? prev.includes(gameId)
                  ? prev
                  : [...prev, gameId]
                : prev.filter((id) => id !== gameId),
            );
          }
        });
      }
    },
    [watchlistGameIds, pushToast, hasAccountSessionAuth],
  );

  const setFollowAlerts = useCallback(
    (gameId: string, alerts: FollowAlerts) => {
      setFollowAlertsState((prev) => ({ ...prev, [gameId]: alerts }));
      setWatchlistGameIds((prev) => (prev.includes(gameId) ? prev : [...prev, gameId]));
      if (hasAccountSessionAuth) void postJson("/api/me/watchlist", { gameId, watched: true, alerts });
    },
    [hasAccountSessionAuth],
  );

  const simulateFriendFirstPayment = useCallback(() => {
    setReferralPaidFriends((prev) => {
      const next = prev + 1;
      pushToast(
        next === 5
          ? "¡Insignia Embajador desbloqueada! +7 días por tu amigo y +30 días extra acumulados."
          : "¡Referido verificado! Ambos recibieron +7 días gratis en su Pase PitchLab Ultra.",
        "success",
      );
      return next;
    });
  }, [pushToast]);

  const navigateTo = useCallback(
    (href: string) => {
      const safeHref = sanitizeInternalHref(href);
      if (!safeHref) return;
      if (hasAccountSessionAuth && isSocialFeedRoutePath(safeHref)) {
        refreshSocialFeed();
      }
      if (onNavigate) {
        onNavigate(safeHref);
        return;
      }
      if (typeof window !== "undefined") {
        window.location.assign(safeHref);
      }
    },
    [hasAccountSessionAuth, onNavigate, refreshSocialFeed],
  );

  const prefetchRoute = useCallback(
    (href: string) => {
      const safeHref = sanitizeInternalHref(href);
      if (!safeHref) return;
      if (onPrefetchRoute) {
        onPrefetchRoute(safeHref);
      }
    },
    [onPrefetchRoute],
  );

  const requestFullShell = useCallback(() => {
    if (onRequestFullShell) {
      onRequestFullShell();
    }
  }, [onRequestFullShell]);

  const openBetaPin = useCallback((nextPath: string = "/app") => {
    setBetaPinNextPath(nextPath);
    setBetaPinOpen(true);
  }, []);

  const closeBetaPin = useCallback(() => {
    setBetaPinOpen(false);
  }, []);

  const submitBetaPin = useCallback(
    async (code: string, nextOverride?: string): Promise<PinUnlockResult> => {
      const targetNext = nextOverride ?? betaPinNextPath ?? "/app";
      if (onSubmitPinOverride) {
        return onSubmitPinOverride(code, targetNext);
      }
      try {
        const res = await fetch("/api/beta/unlock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code, next: targetNext }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          redirectTo?: string;
        };
        if (res.ok && data.ok) {
          const redirectTo = data.redirectTo ?? targetNext;
          setBetaPinOpen(false);
          navigateTo(redirectTo);
          return { ok: true, redirectTo };
        }
        return {
          ok: false,
          error:
            data.error ?? "Código incorrecto. Si tienes invitación, escríbenos.",
        };
      } catch (err) {
        void err;
        return {
          ok: false,
          error: "No pudimos verificar el código. Intenta de nuevo.",
        };
      }
    },
    [betaPinNextPath, navigateTo, onSubmitPinOverride],
  );

  const logoutSession = useCallback(async () => {
    if (onLogoutOverride) {
      clearClientSessionArtifacts();
      await onLogoutOverride();
      return;
    }
    const pushUnlinkTask = (async () => {
      if (typeof window === "undefined") return;
      let endpoint: string | null = null;
      if ("serviceWorker" in navigator && "PushManager" in window) {
        try {
          const reg = await navigator.serviceWorker.getRegistration?.();
          const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
          if (sub) {
            endpoint = sub.endpoint ?? null;
            await sub.unsubscribe().catch((err) => {
              void err;
            });
          }
        } catch (err) {
          void err;
        }
      }
      if (hasAccountSessionAuth && typeof fetch === "function") {
        try {
          await fetch("/api/me/push", {
            method: "DELETE",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(endpoint ? { endpoint } : {}),
            signal: AbortSignal.timeout(1_200),
          });
        } catch (err) {
          void err;
        }
      }
    })();

    await Promise.race([
      pushUnlinkTask,
      new Promise<void>((resolve) => setTimeout(resolve, 1_500)),
    ]);

    try {
      await fetch("/api/beta/logout", {
        method: "POST",
        signal: AbortSignal.timeout(1_500),
      });
    } catch (err) {
      void err;
    }
    if (hasAccountSessionAuth) {
      try {
        await fetch("/api/auth/sign-out", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: "{}",
          signal: AbortSignal.timeout(1_500),
        });
      } catch (err) {
        void err;
      }
    }
    clearClientSessionArtifacts();
    if (typeof window !== "undefined") {
      window.location.assign("/");
      return;
    }
    navigateTo("/");
  }, [hasAccountSessionAuth, navigateTo, onLogoutOverride]);

  const value = useMemo<PlatformContextValue>(
    () => ({
      rawDataset,
      dataset,
      viewerRole,
      setViewerRole,
      allowRoleSimulation,
      accountsEnabled,
      viewerVia: effectiveViewerVia,
      paymentMode,
      viewerIdentity,
      hasAccountSession,
      hasAccountSessionAuth,
      upgradeHref,
      updateViewerIdentity,
      oddsFormat,
      setOddsFormat,
      auraColors: auraStore.get(),
      setAuraFromGame,
      parlayLegs,
      allowSgp,
      setAllowSgp,
      parlayStakeUnits,
      setParlayStakeUnits,
      parlaySummary,
      addPickToParlay,
      removePickFromParlay,
      clearParlay,
      generateAutoParlay,
      loadParlayPicks,
      journal,
      sealPickToJournal,
      sealParlayToJournal,
      exportJournalCsv,
      socialPosts,
      publishSocialPost,
      addSocialComment,
      deleteSocialComment,
      toggleSocialCommentHelpful,
      loadAllPostComments,
      recordSocialPostCopy,
      toggleSocialLike,
      deleteSocialPost,
      blockSocialAuthor,
      refreshSocialFeed,
      loadFollowingSocialPosts,
      loadSocialPostsByAuthor,
      loadMatchSocialPosts,
      loadOlderSocialPosts,
      socialFeedPages,
      ensureSocialPostLoaded,
      reportSocialContent,
      socialOnServer,
      blockedSpamAttempts,
      watchlistGameIds,
      toggleWatchlistGame,
      followAlerts,
      setFollowAlerts,
      favoriteLeagues,
      setFavoriteLeagues,
      riskPreference,
      setRiskPreference,
      userTimezone,
      setUserTimezone,
      showMxnBalance,
      setShowMxnBalance,
      unitMxn,
      setUnitMxn,
      preferredBooks,
      setPreferredBooks,
      savedScreenerViews,
      setSavedScreenerViews,
      serverPreferences,
      serverPreferencesLoaded,
      updateServerPreferences,
      referralPaidFriends,
      memberReferralsSnapshot,
      memberReferralsLoaded,
      simulateFriendFirstPayment,
      month1NoCardMode,
      setMonth1NoCardMode: handleSetMonth1NoCard,
      tipsterWeeklyPickOrigin,
      setTipsterWeeklyPickOrigin,
      selectedTipsterPickId,
      setSelectedTipsterPickId,
      composerPick,
      openComposer: setComposerPick,
      closeComposer: () => setComposerPick(null),
      shareTicket,
      openShareTicket: setShareTicket,
      closeShareTicket: () => setShareTicket(null),
      cmdkOpen,
      setCmdkOpen,
      betaPinOpen,
      betaPinNextPath,
      openBetaPin,
      closeBetaPin,
      submitBetaPin,
      logoutSession,
      toasts,
      pushToast,
      dismissToast,
      setToastPaused,
      navigateTo,
      prefetchRoute,
      requestFullShell,
    }),
    [
      rawDataset,
      dataset,
      viewerRole,
      setViewerRole,
      allowRoleSimulation,
      accountsEnabled,
      effectiveViewerVia,
      paymentMode,
      viewerIdentity,
      hasAccountSession,
      hasAccountSessionAuth,
      upgradeHref,
      updateViewerIdentity,
      oddsFormat,
      setOddsFormat,
      auraStore,
      setAuraFromGame,
      parlayLegs,
      allowSgp,
      parlayStakeUnits,
      parlaySummary,
      addPickToParlay,
      removePickFromParlay,
      clearParlay,
      generateAutoParlay,
      loadParlayPicks,
      journal,
      sealPickToJournal,
      sealParlayToJournal,
      exportJournalCsv,
      socialPosts,
      publishSocialPost,
      addSocialComment,
      deleteSocialComment,
      toggleSocialCommentHelpful,
      loadAllPostComments,
      recordSocialPostCopy,
      toggleSocialLike,
      deleteSocialPost,
      blockSocialAuthor,
      refreshSocialFeed,
      loadFollowingSocialPosts,
      loadSocialPostsByAuthor,
      loadMatchSocialPosts,
      loadOlderSocialPosts,
      socialFeedPages,
      ensureSocialPostLoaded,
      reportSocialContent,
      socialOnServer,
      blockedSpamAttempts,
      watchlistGameIds,
      toggleWatchlistGame,
      followAlerts,
      setFollowAlerts,
      favoriteLeagues,
      setFavoriteLeagues,
      riskPreference,
      setRiskPreference,
      userTimezone,
      setUserTimezone,
      showMxnBalance,
      setShowMxnBalance,
      unitMxn,
      setUnitMxn,
      preferredBooks,
      setPreferredBooks,
      savedScreenerViews,
      setSavedScreenerViews,
      serverPreferences,
      serverPreferencesLoaded,
      updateServerPreferences,
      referralPaidFriends,
      memberReferralsSnapshot,
      memberReferralsLoaded,
      simulateFriendFirstPayment,
      month1NoCardMode,
      handleSetMonth1NoCard,
      tipsterWeeklyPickOrigin,
      selectedTipsterPickId,
      composerPick,
      shareTicket,
      cmdkOpen,
      betaPinOpen,
      betaPinNextPath,
      openBetaPin,
      closeBetaPin,
      submitBetaPin,
      logoutSession,
      toasts,
      pushToast,
      dismissToast,
      setToastPaused,
      navigateTo,
      prefetchRoute,
      requestFullShell,
    ],
  );

  const latestRef = useRef(value);
  latestRef.current = value;
  const actions = useMemo<PlatformActions>(
    () => ({
      setViewerRole: (...args) => latestRef.current.setViewerRole(...args),
      updateViewerIdentity: (...args) => latestRef.current.updateViewerIdentity(...args),
      setOddsFormat: (...args) => latestRef.current.setOddsFormat(...args),
      setAuraFromGame: (...args) => latestRef.current.setAuraFromGame(...args),
      setAllowSgp: (...args) => latestRef.current.setAllowSgp(...args),
      setParlayStakeUnits: (...args) => latestRef.current.setParlayStakeUnits(...args),
      addPickToParlay: (...args) => latestRef.current.addPickToParlay(...args),
      removePickFromParlay: (...args) => latestRef.current.removePickFromParlay(...args),
      clearParlay: (...args) => latestRef.current.clearParlay(...args),
      generateAutoParlay: (...args) => latestRef.current.generateAutoParlay(...args),
      loadParlayPicks: (...args) => latestRef.current.loadParlayPicks(...args),
      sealPickToJournal: (...args) => latestRef.current.sealPickToJournal(...args),
      sealParlayToJournal: (...args) => latestRef.current.sealParlayToJournal(...args),
      exportJournalCsv: (...args) => latestRef.current.exportJournalCsv(...args),
      publishSocialPost: (...args) => latestRef.current.publishSocialPost(...args),
      addSocialComment: (...args) => latestRef.current.addSocialComment(...args),
      deleteSocialComment: (...args) => latestRef.current.deleteSocialComment(...args),
      toggleSocialCommentHelpful: (...args) => latestRef.current.toggleSocialCommentHelpful(...args),
      loadAllPostComments: (...args) => latestRef.current.loadAllPostComments(...args),
      recordSocialPostCopy: (...args) => latestRef.current.recordSocialPostCopy(...args),
      toggleSocialLike: (...args) => latestRef.current.toggleSocialLike(...args),
      deleteSocialPost: (...args) => latestRef.current.deleteSocialPost(...args),
      blockSocialAuthor: (...args) => latestRef.current.blockSocialAuthor(...args),
      refreshSocialFeed: (...args) => latestRef.current.refreshSocialFeed(...args),
      loadFollowingSocialPosts: (...args) => latestRef.current.loadFollowingSocialPosts(...args),
      loadSocialPostsByAuthor: (...args) => latestRef.current.loadSocialPostsByAuthor(...args),
      loadMatchSocialPosts: (...args) => latestRef.current.loadMatchSocialPosts(...args),
      loadOlderSocialPosts: (...args) => latestRef.current.loadOlderSocialPosts(...args),
      ensureSocialPostLoaded: (...args) => latestRef.current.ensureSocialPostLoaded(...args),
      reportSocialContent: (...args) => latestRef.current.reportSocialContent(...args),
      toggleWatchlistGame: (...args) => latestRef.current.toggleWatchlistGame(...args),
      setFollowAlerts: (...args) => latestRef.current.setFollowAlerts(...args),
      setFavoriteLeagues: (...args) => latestRef.current.setFavoriteLeagues(...args),
      setRiskPreference: (...args) => latestRef.current.setRiskPreference(...args),
      setUserTimezone: (...args) => latestRef.current.setUserTimezone(...args),
      setShowMxnBalance: (...args) => latestRef.current.setShowMxnBalance(...args),
      setUnitMxn: (...args) => latestRef.current.setUnitMxn(...args),
      setPreferredBooks: (...args) => latestRef.current.setPreferredBooks(...args),
      setSavedScreenerViews: (...args) => latestRef.current.setSavedScreenerViews(...args),
      updateServerPreferences: (...args) => latestRef.current.updateServerPreferences(...args),
      simulateFriendFirstPayment: (...args) => latestRef.current.simulateFriendFirstPayment(...args),
      setMonth1NoCardMode: (...args) => latestRef.current.setMonth1NoCardMode(...args),
      setTipsterWeeklyPickOrigin: (...args) => latestRef.current.setTipsterWeeklyPickOrigin(...args),
      setSelectedTipsterPickId: (...args) => latestRef.current.setSelectedTipsterPickId(...args),
      openComposer: (...args) => latestRef.current.openComposer(...args),
      closeComposer: (...args) => latestRef.current.closeComposer(...args),
      openShareTicket: (...args) => latestRef.current.openShareTicket(...args),
      closeShareTicket: (...args) => latestRef.current.closeShareTicket(...args),
      setCmdkOpen: (...args) => latestRef.current.setCmdkOpen(...args),
      openBetaPin: (...args) => latestRef.current.openBetaPin(...args),
      closeBetaPin: (...args) => latestRef.current.closeBetaPin(...args),
      submitBetaPin: (...args) => latestRef.current.submitBetaPin(...args),
      logoutSession: (...args) => latestRef.current.logoutSession(...args),
      pushToast: (...args) => latestRef.current.pushToast(...args),
      dismissToast: (...args) => latestRef.current.dismissToast(...args),
      setToastPaused: (...args) => latestRef.current.setToastPaused(...args),
      navigateTo: (...args) => latestRef.current.navigateTo(...args),
      prefetchRoute: (...args) => latestRef.current.prefetchRoute(...args),
      requestFullShell: (...args) => latestRef.current.requestFullShell(...args),
    }),
    [],
  );

  const core = useMemo<PlatformCoreValue>(
    () => ({
      rawDataset,
      dataset,
      viewerRole,
      allowRoleSimulation,
      accountsEnabled,
      viewerVia: effectiveViewerVia,
      paymentMode,
      viewerIdentity,
      hasAccountSession,
      hasAccountSessionAuth,
      upgradeHref,
      oddsFormat,
      favoriteLeagues,
      riskPreference,
      userTimezone,
      showMxnBalance,
      unitMxn,
      preferredBooks,
      savedScreenerViews,
      serverPreferences,
      serverPreferencesLoaded,
      month1NoCardMode,
      referralPaidFriends,
      memberReferralsSnapshot,
      tipsterWeeklyPickOrigin,
      selectedTipsterPickId,
    }),
    [
      rawDataset,
      dataset,
      viewerRole,
      allowRoleSimulation,
      accountsEnabled,
      effectiveViewerVia,
      paymentMode,
      viewerIdentity,
      hasAccountSession,
      hasAccountSessionAuth,
      upgradeHref,
      oddsFormat,
      favoriteLeagues,
      riskPreference,
      userTimezone,
      showMxnBalance,
      unitMxn,
      preferredBooks,
      savedScreenerViews,
      serverPreferences,
      serverPreferencesLoaded,
      month1NoCardMode,
      referralPaidFriends,
      memberReferralsSnapshot,
      tipsterWeeklyPickOrigin,
      selectedTipsterPickId,
    ],
  );

  const pickHomeSport = useCallback((next: SportFilter) => {
    startTransition(() => {
      setHasExplicitHomeSport(true);
      setHomeSportState(next);
      setHomeLeagueState("all");
    });
  }, []);
  const pickHomeLeague = useCallback((next: LeagueFilter) => {
    startTransition(() => {
      setHomeLeagueState(next);
    });
  }, []);
  const pickHomeChosenDay = useCallback((next: string | null) => {
    startTransition(() => {
      setHomeChosenDayState(next);
    });
  }, []);
  const resetHomeFilters = useCallback((targetDay?: string) => {
    startTransition(() => {
      if (targetDay !== undefined) setHomeChosenDayState(targetDay);
      setHasExplicitHomeSport(true);
      setHomeSportState("all");
      setHomeLeagueState("all");
    });
  }, []);
  const homeNavFilter = useMemo<HomeNavFilterValue>(
    () => ({
      sport: homeSport,
      hasExplicitSport: hasExplicitHomeSport,
      league: homeLeague,
      chosenDay: homeChosenDay,
      todayOverride: homeTodayOverride,
      pickSport: pickHomeSport,
      setLeague: pickHomeLeague,
      setChosenDay: pickHomeChosenDay,
      setTodayOverride: setHomeTodayOverride,
      resetFilters: resetHomeFilters,
    }),
    [
      homeSport,
      hasExplicitHomeSport,
      homeLeague,
      homeChosenDay,
      homeTodayOverride,
      pickHomeSport,
      resetHomeFilters,
    ],
  );

  const parlayState = useMemo<ParlayStateValue>(
    () => ({
      parlayLegs,
      allowSgp,
      parlayStakeUnits,
      parlaySummary,
    }),
    [parlayLegs, allowSgp, parlayStakeUnits, parlaySummary],
  );

  const socialState = useMemo<SocialStateValue>(
    () => ({
      socialPosts,
      socialFeedPages,
      socialOnServer,
      blockedSpamAttempts,
    }),
    [socialPosts, socialFeedPages, socialOnServer, blockedSpamAttempts],
  );

  const overlayState = useMemo<OverlayStateValue>(
    () => ({
      composerPick,
      shareTicket,
      cmdkOpen,
      betaPinOpen,
      betaPinNextPath,
      toasts,
    }),
    [composerPick, shareTicket, cmdkOpen, betaPinOpen, betaPinNextPath, toasts],
  );

  const [parlayIdStore] = useState(createParlayIdStore);
  useLayoutEffect(() => {
    parlayIdStore.set(new Set(parlayLegs.map((l) => l.pick.id)));
  }, [parlayIdStore, parlayLegs]);

  const authRuntimeValue = useMemo<AuthRuntimeContextValue>(
    () => ({
      accountsEnabled,
      navigateTo,
      submitBetaPin,
    }),
    [accountsEnabled, navigateTo, submitBetaPin],
  );

  return (
    <AuthRuntimeProvider value={authRuntimeValue}>
      <PlatformSupplementSetterContext.Provider value={supplementContextValue}>
        <PlatformActionsContext.Provider value={actions}>
          <PlatformCoreContext.Provider value={core}>
            <ParlayIdStoreContext.Provider value={parlayIdStore}>
              <ParlayStateContext.Provider value={parlayState}>
                <SocialStateContext.Provider value={socialState}>
                  <OverlayStateContext.Provider value={overlayState}>
                    <JournalContext.Provider value={journal}>
                      <WatchlistContext.Provider value={watchlistGameIds}>
                        <FollowAlertsContext.Provider value={followAlerts}>
                          <AuraStoreContext.Provider value={auraStore}>
                            <HomeNavFilterContext.Provider value={homeNavFilter}>
                              <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>
                            </HomeNavFilterContext.Provider>
                          </AuraStoreContext.Provider>
                        </FollowAlertsContext.Provider>
                      </WatchlistContext.Provider>
                    </JournalContext.Provider>
                  </OverlayStateContext.Provider>
                </SocialStateContext.Provider>
              </ParlayStateContext.Provider>
            </ParlayIdStoreContext.Provider>
          </PlatformCoreContext.Provider>
        </PlatformActionsContext.Provider>
      </PlatformSupplementSetterContext.Provider>
    </AuthRuntimeProvider>
  );
}

export function usePlatform(): PlatformContextValue {
  const ctx = useContext(PlatformContext);
  if (!ctx) {
    throw new Error("usePlatform debe usarse dentro de <PlatformProvider>.");
  }
  return ctx;
}

export function PlatformGamesSupplement({
  games,
  leagues,
  teams,
  dailyPromoPickId,
  tipsterWeeklyPickId,
  tipsterWeeklySlug,
  children,
}: {
  games: readonly PlatformGame[];
  leagues?: PlatformDataset["leagues"];
  teams?: PlatformDataset["teams"];
  dailyPromoPickId?: string;
  tipsterWeeklyPickId?: string;
  tipsterWeeklySlug?: string;
  children: React.ReactNode;
}): React.JSX.Element {
  const full = usePlatform();
  const core = usePlatformCore();
  const supplementCtx = useContext(PlatformSupplementSetterContext);
  const registerSupplement = supplementCtx?.register;
  const activeSupplement = supplementCtx?.activeSupplement ?? null;

  const supplement = useMemo<PlatformSupplementData>(
    () => ({
      games,
      leagues,
      teams,
      dailyPromoPickId,
      tipsterWeeklyPickId,
      tipsterWeeklySlug,
    }),
    [dailyPromoPickId, games, leagues, teams, tipsterWeeklyPickId, tipsterWeeklySlug],
  );

  const scopeKey = `${core.viewerRole}:${core.viewerIdentity?.handle ?? "anon"}:${core.rawDataset.isServerRedactedForVisitor ? "1" : "0"}`;
  const alreadyMergedInRoot = Boolean(
    activeSupplement &&
      activeSupplement.scopeKey === scopeKey &&
      activeSupplement.games === games &&
      activeSupplement.leagues === leagues &&
      activeSupplement.teams === teams &&
      activeSupplement.dailyPromoPickId === dailyPromoPickId &&
      activeSupplement.tipsterWeeklyPickId === tipsterWeeklyPickId &&
      activeSupplement.tipsterWeeklySlug === tipsterWeeklySlug,
  );

  useEffect(() => {
    if (!registerSupplement) return;
    if (
      games.length === 0 &&
      (!leagues || leagues.length === 0) &&
      (!teams || teams.length === 0) &&
      !dailyPromoPickId &&
      !tipsterWeeklyPickId &&
      !tipsterWeeklySlug
    ) {
      return;
    }
    registerSupplement({ ...supplement, scopeKey });
  }, [
    dailyPromoPickId,
    games.length,
    leagues,
    registerSupplement,
    scopeKey,
    supplement,
    teams,
    tipsterWeeklyPickId,
    tipsterWeeklySlug,
  ]);

  const merge = useCallback(
    (base: PlatformDataset, applyTz: boolean): PlatformDataset =>
      mergeSupplementIntoDataset(base, supplement, applyTz, core.userTimezone),
    [core.userTimezone, supplement],
  );

  const patchedCore = useMemo<PlatformCoreValue>(
    () =>
      alreadyMergedInRoot
        ? core
        : { ...core, dataset: merge(core.dataset, true), rawDataset: merge(core.rawDataset, false) },
    [alreadyMergedInRoot, core, merge],
  );
  const patchedFull = useMemo<PlatformContextValue>(
    () =>
      alreadyMergedInRoot
        ? full
        : { ...full, dataset: patchedCore.dataset, rawDataset: patchedCore.rawDataset },
    [alreadyMergedInRoot, full, patchedCore],
  );

  return (
    <PlatformCoreContext.Provider value={patchedCore}>
      <PlatformContext.Provider value={patchedFull}>{children}</PlatformContext.Provider>
    </PlatformCoreContext.Provider>
  );
}


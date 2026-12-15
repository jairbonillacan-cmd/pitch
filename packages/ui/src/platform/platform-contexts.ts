"use client";

import { createContext, useContext, useMemo, useSyncExternalStore } from "react";
import type { LeagueId } from "@pitchlab/contracts/client";
import type { DaySelection, LeagueFilter, SportFilter } from "./club/home/home-model";
import type { ServerProfileSummary } from "./club/account/account-helpers";
import type { SavedScreenerView } from "./screener-views";
import {
  mergeSupplementalDataset,
  type FollowAlerts,
  type PinUnlockResult,
  type ShareTicketPayload,
  type SocialFeedPageState,
  type SocialFeedScope,
  type ToastMessage,
  type ToastOptions,
  type ViewerIdentity,
} from "./platform-storage";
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

export interface ServerAccountPreferencesSnapshot {
  readonly preferredBooks?: string[];
  readonly savedViews?: unknown;
  readonly unitMxnCentavos?: number;
  readonly showMxnBalance?: boolean;
  readonly publicRecordVisible?: boolean;
  readonly showInRanking?: boolean;
  readonly pauseCommunity?: boolean;
  readonly responsiblePauseKind?: "24h" | "7d" | "30d" | null;
  readonly responsiblePauseUntilIso?: string | null;
  readonly recordPrivacy?: unknown;
  readonly bankrollStartMxnCentavos?: number | null;
}

export function notifyPlanUpdatedIfExpired(status: number, errorCode?: string | null): void {
  if (status === 403 && errorCode === "pase_requerido" && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("pitchlab:plan-updated", { detail: { reason: "pase_requerido" } }),
    );
  }
}

export interface PlatformContextValue {
  rawDataset: PlatformDataset;
  dataset: PlatformDataset;
  viewerRole: ViewerRole;
  setViewerRole: (role: ViewerRole) => void;
  allowRoleSimulation: boolean;
  accountsEnabled: boolean;
  viewerVia: ViewerVia;
  paymentMode: PaymentMode;
  viewerIdentity: ViewerIdentity | null;
  hasAccountSession: boolean;
  hasAccountSessionAuth: boolean;
  upgradeHref: string;
  updateViewerIdentity: (
    profile: Pick<ViewerIdentity, "displayName" | "handle"> & { avatarUrl?: string | null },
  ) => void;
  oddsFormat: OddsFormat;
  setOddsFormat: (fmt: OddsFormat) => void;
  auraColors: readonly [string, string];
  setAuraFromGame: (game: PlatformGame | undefined) => void;

  parlayLegs: ParlayLeg[];
  allowSgp: boolean;
  setAllowSgp: (v: boolean) => void;
  parlayStakeUnits: number;
  setParlayStakeUnits: (u: number) => void;
  parlaySummary: ParlaySummary;
  addPickToParlay: (pick: MatchPick) => boolean;
  removePickFromParlay: (pickId: string) => void;
  clearParlay: () => void;
  generateAutoParlay: (opts: {
    leagues: readonly LeagueId[];
    risk: RiskBand;
    legCount: number;
    allowSgp: boolean;
    games?: readonly PlatformGame[];
  }) => number;
  loadParlayPicks: (
    picks: readonly MatchPick[],
    options?: { allowSgp?: boolean; label?: string },
  ) => number;

  journal: JournalEntry[];
  sealPickToJournal: (
    pick: MatchPick,
    units: number,
    userDecimal: number,
    note?: string,
  ) => void;
  sealParlayToJournal: (note?: string, userDecimalOverride?: number | null) => void;
  exportJournalCsv: () => string;

  socialPosts: SocialPost[];
  publishSocialPost: (payload: {
    leagueLabel: string;
    gameId?: string;
    matchLabel: string;
    pickBadge: string;
    originType: "Spacetime Suite" | "Bitácora Propia";
    body: string;
    pick?: { matchPick: MatchPick; units: number; userDecimal: number; sealedEntryId?: string };
  }) => { ok: boolean; error?: string };
  addSocialComment: (
    postId: string,
    body: string,
    parentCommentId?: string | null,
  ) => { ok: boolean; error?: string; pending?: boolean };
  deleteSocialComment: (postId: string, commentId: string) => void;
  toggleSocialCommentHelpful: (postId: string, commentId: string) => void;
  loadAllPostComments: (postId: string) => Promise<void>;
  recordSocialPostCopy: (postId: string) => void;
  toggleSocialLike: (postId: string) => void;
  deleteSocialPost: (postId: string) => void;
  blockSocialAuthor: (handle: string) => Promise<boolean>;
  refreshSocialFeed: (scope?: SocialFeedScope) => void;
  loadFollowingSocialPosts: () => void;
  loadSocialPostsByAuthor: (handle: string) => void;
  loadMatchSocialPosts: (gameId: string) => Promise<void>;
  loadOlderSocialPosts: (scope?: SocialFeedScope) => Promise<boolean>;
  socialFeedPages: Readonly<Record<string, SocialFeedPageState>>;
  ensureSocialPostLoaded: (postId: string) => void;
  reportSocialContent: (input: {
    postId?: string;
    commentId?: string;
    reason: SocialReportReason;
  }) => Promise<{ ok: boolean; autoHidden?: boolean; error?: string }>;
  socialOnServer: boolean;
  blockedSpamAttempts: number;

  watchlistGameIds: string[];
  toggleWatchlistGame: (gameId: string) => void;
  followAlerts: Record<string, FollowAlerts>;
  setFollowAlerts: (gameId: string, alerts: FollowAlerts) => void;
  favoriteLeagues: LeagueId[];
  setFavoriteLeagues: (leagues: LeagueId[]) => void;
  riskPreference: RiskBand;
  setRiskPreference: (risk: RiskBand) => void;
  userTimezone: string;
  setUserTimezone: (tz: string) => void;
  showMxnBalance: boolean;
  setShowMxnBalance: (show: boolean) => void;
  unitMxn: number;
  setUnitMxn: (unit: number) => void;
  preferredBooks: string[];
  setPreferredBooks: (books: string[]) => void;
  savedScreenerViews: SavedScreenerView[];
  setSavedScreenerViews: (views: SavedScreenerView[]) => void;
  serverPreferences: ServerAccountPreferencesSnapshot | null;
  serverPreferencesLoaded: boolean;
  updateServerPreferences: (patch: Partial<ServerAccountPreferencesSnapshot>) => void;

  referralPaidFriends: number;
  memberReferralsSnapshot: (ServerProfileSummary & {
    referralCode: string | null;
    paidFriends: number;
    pendingFriends: number;
  }) | null;
  memberReferralsLoaded: boolean;
  loadMemberReferrals: () => Promise<void>;
  simulateFriendFirstPayment: () => void;
  month1NoCardMode: boolean;
  setMonth1NoCardMode: (v: boolean) => void;
  tipsterWeeklyPickOrigin: "spacetime" | "bitacora";
  setTipsterWeeklyPickOrigin: (v: "spacetime" | "bitacora") => void;
  selectedTipsterPickId: string;
  setSelectedTipsterPickId: (id: string) => void;

  composerPick: MatchPick | null;
  openComposer: (pick: MatchPick) => void;
  closeComposer: () => void;

  shareTicket: ShareTicketPayload | null;
  openShareTicket: (payload: ShareTicketPayload) => void;
  closeShareTicket: () => void;

  cmdkOpen: boolean;
  setCmdkOpen: (v: boolean) => void;

  betaPinOpen: boolean;
  betaPinNextPath: string;
  openBetaPin: (nextPath?: string) => void;
  closeBetaPin: () => void;
  submitBetaPin: (code: string, nextOverride?: string) => Promise<PinUnlockResult>;
  logoutSession: () => Promise<void>;

  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage["tone"], options?: ToastOptions) => void;
  dismissToast: (id: string) => void;
  setToastPaused: (id: string, paused: boolean) => void;
  navigateTo: (href: string) => void;
  prefetchRoute: (href: string) => void;
  requestFullShell: () => void;
}

export interface PlatformDatasetValue {
  rawDataset: PlatformDataset;
  dataset: PlatformDataset;
}

export interface PlatformDisplayPrefsValue {
  oddsFormat: OddsFormat;
  favoriteLeagues: LeagueId[];
  riskPreference: RiskBand;
  userTimezone: string;
  showMxnBalance: boolean;
  unitMxn: number;
  preferredBooks: string[];
  savedScreenerViews: SavedScreenerView[];
  serverPreferences: ServerAccountPreferencesSnapshot | null;
  serverPreferencesLoaded: boolean;
}

export interface PlatformAccountMetaValue {
  viewerRole: ViewerRole;
  allowRoleSimulation: boolean;
  accountsEnabled: boolean;
  viewerVia: ViewerVia;
  paymentMode: PaymentMode;
  viewerIdentity: ViewerIdentity | null;
  hasAccountSession: boolean;
  hasAccountSessionAuth: boolean;
  upgradeHref: string;
  month1NoCardMode: boolean;
  referralPaidFriends: number;
  memberReferralsSnapshot: (ServerProfileSummary & {
    referralCode: string | null;
    paidFriends: number;
    pendingFriends: number;
  }) | null;
  memberReferralsLoaded: boolean;
  tipsterWeeklyPickOrigin: "spacetime" | "bitacora";
  selectedTipsterPickId: string;
}

export interface PlatformCoreValue {
  rawDataset: PlatformDataset;
  dataset: PlatformDataset;
  viewerRole: ViewerRole;
  allowRoleSimulation: boolean;
  accountsEnabled: boolean;
  viewerVia: ViewerVia;
  paymentMode: PaymentMode;
  viewerIdentity: ViewerIdentity | null;
  hasAccountSession: boolean;
  hasAccountSessionAuth: boolean;
  upgradeHref: string;
  oddsFormat: OddsFormat;
  favoriteLeagues: LeagueId[];
  riskPreference: RiskBand;
  userTimezone: string;
  showMxnBalance: boolean;
  unitMxn: number;
  preferredBooks: string[];
  savedScreenerViews: SavedScreenerView[];
  serverPreferences: ServerAccountPreferencesSnapshot | null;
  serverPreferencesLoaded: boolean;
  month1NoCardMode: boolean;
  referralPaidFriends: number;
  memberReferralsSnapshot: (ServerProfileSummary & {
    referralCode: string | null;
    paidFriends: number;
    pendingFriends: number;
  }) | null;
  tipsterWeeklyPickOrigin: "spacetime" | "bitacora";
  selectedTipsterPickId: string;
}

type AnyFn = (...args: never[]) => unknown;
type ActionKey = {
  [K in keyof PlatformContextValue]: PlatformContextValue[K] extends AnyFn ? K : never;
}[keyof PlatformContextValue];
export type PlatformActions = Pick<PlatformContextValue, ActionKey>;

const DEFAULT_AURA_COLORS: readonly [string, string] = [
  "var(--pl-aura-default-home)",
  "var(--pl-aura-default-away)",
];

export function createAuraStore(initial: readonly [string, string] = DEFAULT_AURA_COLORS) {
  let colors = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => colors,
    set(next: readonly [string, string]) {
      if (colors[0] === next[0] && colors[1] === next[1]) return;
      colors = next;
      for (const l of listeners) l();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export type AuraStore = ReturnType<typeof createAuraStore>;
const defaultAuraStore = createAuraStore();

export const PlatformCoreContext = createContext<PlatformCoreValue | null>(null);
export const PlatformDatasetContext = createContext<PlatformDatasetValue | null>(null);
export const PlatformDisplayPrefsContext = createContext<PlatformDisplayPrefsValue | null>(null);
export const PlatformAccountMetaContext = createContext<PlatformAccountMetaValue | null>(null);
export const PlatformActionsContext = createContext<PlatformActions | null>(null);
export const AuraStoreContext = createContext<AuraStore>(defaultAuraStore);
export const JournalContext = createContext<JournalEntry[]>([]);
export const WatchlistContext = createContext<string[]>([]);

export interface ParlayStateValue {
  parlayLegs: ParlayLeg[];
  allowSgp: boolean;
  parlayStakeUnits: number;
  parlaySummary: ParlaySummary;
}
export interface SocialStateValue {
  socialPosts: SocialPost[];
  socialFeedPages: Readonly<Record<string, SocialFeedPageState>>;
  socialOnServer: boolean;
  blockedSpamAttempts: number;
}
export interface OverlayStateValue {
  composerPick: MatchPick | null;
  shareTicket: ShareTicketPayload | null;
  cmdkOpen: boolean;
  betaPinOpen: boolean;
  betaPinNextPath: string;
  toasts: ToastMessage[];
}

export type ModalOverlayStateValue = Omit<OverlayStateValue, "toasts">;

export const EMPTY_TOASTS: ToastMessage[] = [];
export const ParlayStateContext = createContext<ParlayStateValue | null>(null);
export const SocialStateContext = createContext<SocialStateValue | null>(null);
export const OverlayStateContext = createContext<OverlayStateValue | null>(null);
export const ToastContext = createContext<ToastMessage[] | null>(null);
export const FollowAlertsContext = createContext<Record<string, FollowAlerts>>({});

export interface HomeNavFilterValue {
  sport: SportFilter;
  hasExplicitSport: boolean;
  league: LeagueFilter;
  chosenDay: DaySelection | null;
  todayOverride: string | null;
  pickSport: (next: SportFilter) => void;
  setLeague: (next: LeagueFilter) => void;
  setChosenDay: (next: DaySelection | null) => void;
  setTodayOverride: (next: string | null) => void;
  resetFilters: (targetDay?: string) => void;
}
export const HomeNavFilterContext = createContext<HomeNavFilterValue | null>(null);

export function createParlayIdStore() {
  let ids = new Set<string>();
  const listeners = new Set<() => void>();
  return {
    set(next: Set<string>) {
      ids = next;
      for (const l of listeners) l();
    },
    has: (id: string) => ids.has(id),
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
export type ParlayIdStore = ReturnType<typeof createParlayIdStore>;
export const ParlayIdStoreContext = createContext<ParlayIdStore | null>(null);

export interface PlatformSupplementData {
  readonly games: readonly PlatformGame[];
  readonly leagues?: PlatformDataset["leagues"];
  readonly teams?: PlatformDataset["teams"];
  readonly dailyPromoPickId?: string;
  readonly tipsterWeeklyPickId?: string;
  readonly tipsterWeeklySlug?: string;
}

export interface ScopedPlatformSupplement extends PlatformSupplementData {
  readonly scopeKey: string;
}

export interface PlatformSupplementContextValue {
  readonly register: (payload: ScopedPlatformSupplement) => void;
  readonly activeSupplement: ScopedPlatformSupplement | null;
}

export const PlatformSupplementSetterContext = createContext<PlatformSupplementContextValue | null>(null);

export function mergeSupplementIntoDataset(
  base: PlatformDataset,
  supplement: PlatformSupplementData,
  applyTz: boolean,
  userTimezone: string,
): PlatformDataset {
  let next = mergeSupplementalDataset(base, supplement.games, applyTz, userTimezone);

  if (supplement.leagues && supplement.leagues.length > 0) {
    const incomingById = new Map(supplement.leagues.map((lg) => [lg.league, lg]));
    let leaguesChanged = false;
    const seenLeagues = new Set<string>();
    const mergedLeagues = next.leagues.map((existing) => {
      seenLeagues.add(existing.league);
      const incoming = incomingById.get(existing.league);
      if (!incoming) return existing;
      const takeCounts =
        (incoming.totalGames > 0 || existing.totalGames === 0) &&
        (incoming.totalGames !== existing.totalGames ||
          incoming.upcomingCount !== existing.upcomingCount ||
          incoming.finishedCount !== existing.finishedCount ||
          (incoming.activeInWindow !== undefined &&
            incoming.activeInWindow !== existing.activeInWindow));
      const takeStandings = incoming.standings.length > 0 && existing.standings.length === 0;
      const takeLogo = Boolean(incoming.logoUrl && !existing.logoUrl);
      if (!takeCounts && !takeStandings && !takeLogo) return existing;
      leaguesChanged = true;
      return {
        ...existing,
        ...(takeCounts
          ? {
              totalGames: incoming.totalGames,
              upcomingCount: incoming.upcomingCount,
              finishedCount: incoming.finishedCount,
              ...(incoming.activeInWindow !== undefined
                ? { activeInWindow: incoming.activeInWindow }
                : {}),
              ...(incoming.leaderName ? { leaderName: incoming.leaderName } : {}),
              ...(incoming.leaderPoints !== undefined
                ? { leaderPoints: incoming.leaderPoints }
                : {}),
              season: incoming.season || existing.season,
              roundLabel: incoming.roundLabel || existing.roundLabel,
            }
          : {}),
        ...(takeStandings ? { standings: incoming.standings } : {}),
        ...(takeLogo ? { logoUrl: incoming.logoUrl } : {}),
      };
    });
    for (const incoming of supplement.leagues) {
      if (!seenLeagues.has(incoming.league)) {
        seenLeagues.add(incoming.league);
        mergedLeagues.push(incoming);
        leaguesChanged = true;
      }
    }
    if (leaguesChanged) {
      next = { ...next, leagues: mergedLeagues };
    }
  }

  if (supplement.teams && supplement.teams.length > 0) {
    const baseTeams = next.teams ?? [];
    const seenTeamKeys = new Set(baseTeams.map((t) => `${t.league}:${t.slug}`));
    const extraTeams = supplement.teams.filter((t) => {
      const key = `${t.league}:${t.slug}`;
      if (seenTeamKeys.has(key)) return false;
      seenTeamKeys.add(key);
      return true;
    });
    if (extraTeams.length > 0) {
      next = { ...next, teams: [...baseTeams, ...extraTeams] };
    }
  }

  const nextDaily =
    supplement.dailyPromoPickId && !next.dailyPromoPickId
      ? supplement.dailyPromoPickId
      : next.dailyPromoPickId;
  const nextWeekly =
    supplement.tipsterWeeklyPickId && !next.tipsterWeeklyPickId
      ? supplement.tipsterWeeklyPickId
      : next.tipsterWeeklyPickId;
  const nextSlug =
    supplement.tipsterWeeklySlug && !next.tipsterWeeklySlug
      ? supplement.tipsterWeeklySlug
      : next.tipsterWeeklySlug;
  if (
    nextDaily !== next.dailyPromoPickId ||
    nextWeekly !== next.tipsterWeeklyPickId ||
    nextSlug !== next.tipsterWeeklySlug
  ) {
    next = {
      ...next,
      dailyPromoPickId: nextDaily,
      tipsterWeeklyPickId: nextWeekly,
      tipsterWeeklySlug: nextSlug,
    };
  }

  return next;
}

function required<T>(value: T | null, hook: string): T {
  if (value === null) throw new Error(`${hook} debe usarse dentro de <PlatformProvider>.`);
  return value;
}

export function usePlatformCore(): PlatformCoreValue {
  return required(useContext(PlatformCoreContext), "usePlatformCore");
}
export function useOptionalPlatformCore(): PlatformCoreValue | null {
  return useContext(PlatformCoreContext);
}
export function usePlatformDataset(): PlatformDatasetValue {
  return required(useContext(PlatformDatasetContext), "usePlatformDataset");
}
export function useOptionalPlatformDataset(): PlatformDatasetValue | null {
  return useContext(PlatformDatasetContext);
}
export function usePlatformDisplayPrefs(): PlatformDisplayPrefsValue {
  return required(useContext(PlatformDisplayPrefsContext), "usePlatformDisplayPrefs");
}
export function useOptionalPlatformDisplayPrefs(): PlatformDisplayPrefsValue | null {
  return useContext(PlatformDisplayPrefsContext);
}
export function usePlatformAccountMeta(): PlatformAccountMetaValue {
  return required(useContext(PlatformAccountMetaContext), "usePlatformAccountMeta");
}
export function useOptionalPlatformAccountMeta(): PlatformAccountMetaValue | null {
  return useContext(PlatformAccountMetaContext);
}
export function usePlatformActions(): PlatformActions {
  return required(useContext(PlatformActionsContext), "usePlatformActions");
}
export function useOptionalPlatformActions(): PlatformActions | null {
  return useContext(PlatformActionsContext);
}
export function useAuraColors(): readonly [string, string] {
  const store = useContext(AuraStoreContext);
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}
export function useJournalEntries(): JournalEntry[] {
  return useContext(JournalContext);
}
export function useWatchlistGameIds(): string[] {
  return useContext(WatchlistContext);
}
export function useFollowAlerts(): Record<string, FollowAlerts> {
  return useContext(FollowAlertsContext);
}
export function useParlayState(): ParlayStateValue {
  return required(useContext(ParlayStateContext), "useParlayState");
}
export function useSocialState(): SocialStateValue {
  return required(useContext(SocialStateContext), "useSocialState");
}
export function useModalOverlayState(): ModalOverlayStateValue {
  return required(useContext(OverlayStateContext), "useModalOverlayState");
}
export function useToasts(): ToastMessage[] {
  return useContext(ToastContext) ?? EMPTY_TOASTS;
}
export function useOverlayState(): OverlayStateValue {
  const modal = required(useContext(OverlayStateContext), "useOverlayState");
  const toastCtx = useContext(ToastContext);
  return useMemo(
    () => (toastCtx === null ? modal : { ...modal, toasts: toastCtx }),
    [modal, toastCtx],
  );
}
export function useHomeNavFilter(): HomeNavFilterValue {
  return required(useContext(HomeNavFilterContext), "useHomeNavFilter");
}
export function useOptionalHomeNavFilter(): HomeNavFilterValue | null {
  return useContext(HomeNavFilterContext);
}
export function useIsPickInParlay(pickId: string | undefined): boolean {
  const store = required(useContext(ParlayIdStoreContext), "useIsPickInParlay");
  return useSyncExternalStore(
    store.subscribe,
    () => (pickId ? store.has(pickId) : false),
    () => false,
  );
}

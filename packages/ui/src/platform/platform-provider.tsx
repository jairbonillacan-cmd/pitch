"use client";

import React, {
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type SetStateAction,
} from "react";
import { type LeagueId } from "@pitchlab/contracts/client";
import { getCachedTeamColors, loadTeamColors } from "@pitchlab/sports-assets/client";
import { AuthRuntimeProvider, type AuthRuntimeContextValue } from "./auth-runtime-context";
import {
  decimalToAmericanInt,
  pickReferenceDecimal,
  redactDatasetForVisitor,
} from "./access-guard";
import { sanitizeInternalHref } from "./navigation-helpers";
import {
  buildJournalCsvContent,
  isJournalEntry,
  isOwnSocialPost,
  MAX_PARLAY_LEGS,
  readStoredArray,
  sanitizeFollowAlerts,
  STORAGE_KEYS,
  writeStored,
  type FollowAlerts,
  type PinUnlockResult,
  type ShareTicketPayload,
  type SocialFeedPageState,
  type ToastMessage,
  type ToastOptions,
  type ViewerIdentity,
} from "./platform-storage";
import {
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
  DEFAULT_STORED_PREFS_V1,
  formatKickoffByTimezone,
  readStoredPrefs,
  writeStoredPrefs,
  type ServerProfileSummary,
} from "./stored-prefs";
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
import { clearClientJsonCache, setClientJsonCacheScope } from "./hooks/useClientJsonCache";
import {
  resetNotificationInboxStore,
  setNotificationInboxScope,
} from "./notification-inbox-store";
import { isSocialFeedRoutePath, usePlatformSocial } from "./use-platform-social";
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
  EMPTY_TOASTS,
  FollowAlertsContext,
  HomeNavFilterContext,
  JournalContext,
  OverlayStateContext,
  ParlayIdStoreContext,
  ParlayStateContext,
  PlatformAccountMetaContext,
  PlatformActionsContext,
  PlatformCoreContext,
  PlatformDatasetContext,
  PlatformDisplayPrefsContext,
  PlatformSupplementSetterContext,
  SocialStateContext,
  ToastContext,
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
  useModalOverlayState,
  useOptionalHomeNavFilter,
  useOptionalPlatformAccountMeta,
  useOptionalPlatformActions,
  useOptionalPlatformCore,
  useOptionalPlatformDataset,
  useOptionalPlatformDisplayPrefs,
  useOverlayState,
  useParlayState,
  usePlatformAccountMeta,
  usePlatformActions,
  usePlatformCore,
  usePlatformDataset,
  usePlatformDisplayPrefs,
  useSocialState,
  useToasts,
  useWatchlistGameIds,
  type HomeNavFilterValue,
  type ModalOverlayStateValue,
  type OverlayStateValue,
  type ParlayStateValue,
  type PlatformAccountMetaValue,
  type PlatformActions,
  type PlatformContextValue,
  type PlatformCoreValue,
  type PlatformDatasetValue,
  type PlatformDisplayPrefsValue,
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
  useModalOverlayState,
  useOptionalHomeNavFilter,
  useOptionalPlatformAccountMeta,
  useOptionalPlatformActions,
  useOptionalPlatformCore,
  useOptionalPlatformDataset,
  useOptionalPlatformDisplayPrefs,
  useOverlayState,
  useParlayState,
  usePlatformAccountMeta,
  usePlatformActions,
  usePlatformCore,
  usePlatformDataset,
  usePlatformDisplayPrefs,
  useSocialState,
  useToasts,
  useWatchlistGameIds,
  type HomeNavFilterValue,
  type ModalOverlayStateValue,
  type OverlayStateValue,
  type ParlayStateValue,
  type PlatformAccountMetaValue,
  type PlatformActions,
  type PlatformContextValue,
  type PlatformCoreValue,
  type PlatformDatasetValue,
  type PlatformDisplayPrefsValue,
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
  "pl_preview_spei_v1",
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
      if (k.startsWith("pl-") || k.startsWith("pl_") || k.startsWith("pitchlab.")) {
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

function isReferralsRoutePath(pathname: string): boolean {
  const cleanPath = (pathname.split(/[?#]/, 1)[0] ?? "").replace(/\/+$/, "") || "/";
  return (
    cleanPath === "/app/account" ||
    cleanPath.startsWith("/app/account/") ||
    cleanPath === "/app/tipster" ||
    cleanPath.startsWith("/app/tipster/") ||
    cleanPath === "/app/admin" ||
    cleanPath.startsWith("/app/admin/")
  );
}

function stringArraysEqual<T extends string>(a: readonly T[], b: readonly T[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function savedViewsEqual(a: readonly SavedScreenerView[], b: readonly SavedScreenerView[]): boolean {
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  return JSON.stringify(a) === JSON.stringify(b);
}


const DEFAULT_AURA_PAIR: readonly [string, string] = [
  "var(--pl-aura-default-home)",
  "var(--pl-aura-default-away)",
];

const PARLAY_DRAFT_STORAGE_KEY = "pl-parlay-draft-v1";

type ParlayEngineModule = typeof import("./parlay-engine");

let cachedParlayEngine: ParlayEngineModule | null = null;
let parlayEnginePromise: Promise<ParlayEngineModule> | null = null;

function loadParlayEngine(): Promise<ParlayEngineModule> {
  if (cachedParlayEngine) return Promise.resolve(cachedParlayEngine);
  if (!parlayEnginePromise) {
    parlayEnginePromise = import("./parlay-engine").then((mod) => {
      cachedParlayEngine = mod;
      return mod;
    });
  }
  return parlayEnginePromise;
}

function buildEmptyParlaySummary(stakeUnits: number): ParlaySummary {
  const cleanStake = Math.max(0.25, Math.min(10, stakeUnits));
  return {
    legs: [],
    hasSgpCorrelation: false,
    sgpPairsCount: 0,
    combinedProbability: 0,
    fairDecimal: 0,
    fairAmerican: 0,
    bookDecimal: 0,
    bookAmerican: 0,
    edgePts: 0,
    stakeUnits: cleanStake,
    projectedReturnUnits: 0,
    projectedProfitUnits: 0,
  };
}

function computeBasicParlaySummary(
  legs: readonly ParlayLeg[],
  stakeUnits: number,
): ParlaySummary {
  const cleanStake = Math.max(0.25, Math.min(10, stakeUnits));
  if (legs.length === 0) return buildEmptyParlaySummary(cleanStake);
  let rawProb = 1;
  let bookDecimal = 1;
  const gameCounts = new Map<string, number>();
  for (const { pick } of legs) {
    rawProb *= pick.p;
    bookDecimal *= pickReferenceDecimal(pick);
    gameCounts.set(pick.gameId, (gameCounts.get(pick.gameId) ?? 0) + 1);
  }
  let sgpPairsCount = 0;
  for (const count of gameCounts.values()) {
    if (count >= 2) sgpPairsCount += 1;
  }
  const combinedProbability = Math.min(0.92, Math.max(0.0001, rawProb));
  const fairDecimal = Math.max(1.05, Math.round((1 / combinedProbability) * 100) / 100);
  const roundedBook = Math.max(1.08, Math.round(bookDecimal * (sgpPairsCount > 0 ? 0.94 : 1) * 100) / 100);
  const edgePts = Math.round((combinedProbability - 1 / roundedBook) * 1000) / 10;
  const projectedReturnUnits = Math.round(cleanStake * roundedBook * 100) / 100;
  const projectedProfitUnits = Math.round((projectedReturnUnits - cleanStake) * 100) / 100;
  return {
    legs: [...legs],
    hasSgpCorrelation: sgpPairsCount > 0,
    sgpPairsCount,
    combinedProbability,
    fairDecimal,
    fairAmerican: decimalToAmericanInt(fairDecimal),
    bookDecimal: roundedBook,
    bookAmerican: decimalToAmericanInt(roundedBook),
    edgePts,
    stakeUnits: cleanStake,
    projectedReturnUnits,
    projectedProfitUnits,
  };
}

function quickValidateParlayCandidate(
  existingLegs: readonly ParlayLeg[],
  candidate: MatchPick,
  allowSgp: boolean,
): { readonly ok: true; readonly needsSgpEngine: boolean } | { readonly ok: false; readonly reason: string } {
  if (candidate.isRedacted) {
    return { ok: false, reason: "Desbloquea Pase PitchLab Ultra para agregar este pick al boleto combinado." };
  }
  if (candidate.gameStatus === "FT") {
    return { ok: false, reason: "Este partido ya finalizó; el armador solo combina encuentros por jugarse." };
  }
  if (candidate.gameStatus === "LIVE") {
    return { ok: false, reason: "Este partido ya está en vivo; el parlay pre-partido solo admite encuentros antes del arranque." };
  }
  if (!Number.isFinite(candidate.p) || candidate.p <= 0.01 || candidate.p >= 0.99 || candidate.fairDecimal <= 1.01) {
    return { ok: false, reason: "Esta selección tiene una probabilidad extrema o línea cerrada y no es elegible para parlay." };
  }
  if (existingLegs.some((leg) => leg.pick.id === candidate.id)) {
    return { ok: false, reason: "Esa selección ya está en tu parlay." };
  }
  if (existingLegs.length >= MAX_PARLAY_LEGS) {
    return { ok: false, reason: `El parlay admite máximo ${MAX_PARLAY_LEGS} selecciones.` };
  }
  let sameGameCount = 0;
  for (const leg of existingLegs) {
    if (leg.pick.gameId === candidate.gameId) sameGameCount += 1;
  }
  if (!allowSgp && sameGameCount >= 1) {
    return {
      ok: false,
      reason: "Ya tienes 1 pick de este partido. Activa «Mismo Partido (SGP)» para combinar hasta 2 selecciones compatibles.",
    };
  }
  if (allowSgp && sameGameCount >= 2) {
    return { ok: false, reason: "Máximo 2 selecciones del mismo partido (SGP) por boleto." };
  }
  return { ok: true, needsSgpEngine: sameGameCount > 0 };
}

function useLazyParlayDraft(
  scope: string | null,
  games: readonly PlatformGame[] | null,
  requestCatalog?: () => void,
  onDiscard?: () => void,
) {
  const [legs, updateLegs] = useState<ParlayLeg[]>([]);
  const [allowSgp, setAllowSgpState] = useState(false);
  const [parlayStakeUnits, setParlayStakeUnits] = useState(1);
  const owner = useRef<string | null | undefined>(undefined);
  const restored = useRef<ParlayLeg[] | null>(null);
  const waiting = useRef(false);

  const setParlayLegs = useCallback(
    (action: SetStateAction<ParlayLeg[]>) => {
      if (owner.current !== scope) return;
      waiting.current = false;
      restored.current = null;
      updateLegs(action);
    },
    [scope],
  );

  const setAllowSgp = useCallback((next: boolean) => {
    setAllowSgpState(next);
    if (next) {
      void loadParlayEngine().catch(() => undefined);
    }
  }, []);

  const ready = owner.current === scope;

  useIsomorphicLayoutEffect(() => {
    const changing = scope !== owner.current;
    if (!changing && (!waiting.current || !games)) return;
    const mayRestore = owner.current === undefined || !changing;
    owner.current = scope;
    waiting.current = false;
    let raw: string | null = null;
    try {
      raw = mayRestore && scope ? window.sessionStorage.getItem(PARLAY_DRAFT_STORAGE_KEY) : null;
    } catch {
      raw = null;
    }
    if (!raw) {
      if (!scope) {
        try {
          window.sessionStorage.removeItem(PARLAY_DRAFT_STORAGE_KEY);
        } catch {
          void 0;
        }
      }
      restored.current = null;
      updateLegs([]);
      setAllowSgpState(false);
      setParlayStakeUnits(1);
      return;
    }
    let cancelled = false;
    const activeScope = scope;
    void import("./parlay-draft")
      .then(({ resolveDraft }) => {
        if (cancelled || typeof window === "undefined" || owner.current !== activeScope) return;
        const result = activeScope ? resolveDraft(raw, activeScope, games, Date.now()) : null;
        if (result === "pending") {
          waiting.current = true;
          requestCatalog?.();
          return;
        }
        if (!result || result === "discard") {
          try {
            window.sessionStorage.removeItem(PARLAY_DRAFT_STORAGE_KEY);
          } catch {
            void 0;
          }
          if (result === "discard") onDiscard?.();
          restored.current = null;
          updateLegs([]);
          setAllowSgpState(false);
          setParlayStakeUnits(1);
          return;
        }
        restored.current = result.legs;
        updateLegs(result.legs);
        setAllowSgpState(result.allowSgp);
        setParlayStakeUnits(1);
        void loadParlayEngine().catch(() => undefined);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [scope, games, requestCatalog, onDiscard]);

  useIsomorphicLayoutEffect(() => {
    if (!ready || !scope || waiting.current || restored.current === legs) return;
    if (legs.length > 0) {
      let cancelled = false;
      const savedAt = Date.now();
      const activeScope = scope;
      const snapshotLegs = legs;
      const snapshotSgp = allowSgp;
      void import("./parlay-draft")
        .then(({ encodeDraft }) => {
          if (cancelled || typeof window === "undefined") return;
          try {
            window.sessionStorage.setItem(
              PARLAY_DRAFT_STORAGE_KEY,
              encodeDraft(activeScope, snapshotLegs, snapshotSgp, savedAt),
            );
          } catch {
            return;
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }
    try {
      window.sessionStorage.removeItem(PARLAY_DRAFT_STORAGE_KEY);
    } catch {
      return;
    }
    return undefined;
  }, [ready, scope, legs, allowSgp]);

  return {
    parlayLegs: ready ? legs : [],
    setParlayLegs,
    allowSgp: ready && allowSgp,
    setAllowSgp,
    parlayStakeUnits: ready ? parlayStakeUnits : 1,
    setParlayStakeUnits,
  };
}

function isSameScopedSupplement(
  a: ScopedPlatformSupplement,
  b: ScopedPlatformSupplement,
): boolean {
  if (a === b) return true;
  if (
    a.scopeKey !== b.scopeKey ||
    a.dailyPromoPickId !== b.dailyPromoPickId ||
    a.tipsterWeeklyPickId !== b.tipsterWeeklyPickId ||
    a.tipsterWeeklySlug !== b.tipsterWeeklySlug ||
    a.games.length !== b.games.length ||
    (a.leagues?.length ?? 0) !== (b.leagues?.length ?? 0) ||
    (a.teams?.length ?? 0) !== (b.teams?.length ?? 0)
  ) {
    return false;
  }
  if (a.games !== b.games) {
    for (let i = 0; i < a.games.length; i += 1) {
      const ag = a.games[i];
      const bg = b.games[i];
      if (
        !ag ||
        !bg ||
        ag.id !== bg.id ||
        ag.status !== bg.status ||
        ag.picks.length !== bg.picks.length ||
        Boolean(ag.x12) !== Boolean(bg.x12) ||
        ag.picks.some((p) => p.isRedacted) !== bg.picks.some((p) => p.isRedacted)
      ) {
        return false;
      }
    }
  }
  if (a.leagues !== b.leagues && a.leagues && b.leagues) {
    for (let i = 0; i < a.leagues.length; i += 1) {
      if (a.leagues[i]?.league !== b.leagues[i]?.league) return false;
    }
  }
  if (a.teams !== b.teams && a.teams && b.teams) {
    for (let i = 0; i < a.teams.length; i += 1) {
      if (a.teams[i]?.slug !== b.teams[i]?.slug || a.teams[i]?.league !== b.teams[i]?.league) {
        return false;
      }
    }
  }
  return true;
}

export function isSupplementAlreadyInDataset(
  dataset: PlatformDataset,
  supplement: PlatformSupplementData,
): boolean {
  if (supplement.dailyPromoPickId && !dataset.dailyPromoPickId) return false;
  if (supplement.tipsterWeeklyPickId && !dataset.tipsterWeeklyPickId) return false;
  if (supplement.tipsterWeeklySlug && !dataset.tipsterWeeklySlug) return false;

  if (supplement.games.length > 0) {
    if (dataset.games.length < supplement.games.length) return false;
    const byId = new Map<string, PlatformGame>();
    for (const game of dataset.games) {
      byId.set(game.id, game);
    }
    for (const incoming of supplement.games) {
      const existing = byId.get(incoming.id);
      if (
        !existing ||
        existing.status !== incoming.status ||
        existing.picks.length < incoming.picks.length ||
        Boolean(existing.x12) !== Boolean(incoming.x12) ||
        existing.picks.some((p) => p.isRedacted) !== incoming.picks.some((p) => p.isRedacted) ||
        (incoming.spacetime && !existing.spacetime) ||
        (incoming.confidenceDetail && !existing.confidenceDetail) ||
        (incoming.picks.some((p) => p.rationale) && !existing.picks.some((p) => p.rationale)) ||
        ((!existing.home.form || existing.home.form.length === 0) &&
          Boolean(incoming.home.form && incoming.home.form.length > 0)) ||
        ((!existing.away.form || existing.away.form.length === 0) &&
          Boolean(incoming.away.form && incoming.away.form.length > 0)) ||
        Boolean(
          incoming.preGame &&
            ((incoming.preGame.absences?.length ?? 0) > (existing.preGame?.absences?.length ?? 0) ||
              (incoming.preGame.cortexSynthesis && !existing.preGame?.cortexSynthesis) ||
              (incoming.preGame.tacticalKeys?.length ?? 0) >
                (existing.preGame?.tacticalKeys?.length ?? 0) ||
              (incoming.preGame.probableLineups && !existing.preGame?.probableLineups) ||
              (incoming.preGame.matchContext?.weather &&
                !existing.preGame?.matchContext?.weather)),
        )
      ) {
        return false;
      }
    }
  }

  if (supplement.leagues && supplement.leagues.length > 0) {
    const existingLeagues = new Map(dataset.leagues.map((l) => [l.league, l]));
    for (const incoming of supplement.leagues) {
      const existing = existingLeagues.get(incoming.league);
      if (!existing) return false;
      const takeCounts =
        (incoming.totalGames > 0 || existing.totalGames === 0) &&
        (incoming.totalGames !== existing.totalGames ||
          incoming.upcomingCount !== existing.upcomingCount ||
          incoming.finishedCount !== existing.finishedCount ||
          (incoming.activeInWindow !== undefined &&
            incoming.activeInWindow !== existing.activeInWindow));
      const takeStandings = incoming.standings.length > 0 && existing.standings.length === 0;
      const takeLogo = Boolean(incoming.logoUrl && !existing.logoUrl);
      if (takeCounts || takeStandings || takeLogo) return false;
    }
  }

  if (supplement.teams && supplement.teams.length > 0) {
    const existingTeams = new Set((dataset.teams ?? []).map((t) => `${t.league}:${t.slug}`));
    for (const team of supplement.teams) {
      if (!existingTeams.has(`${team.league}:${team.slug}`)) return false;
    }
  }

  return true;
}

const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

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
  initialSocialPosts,
  initialShareTicket = null,
  initialCmdkOpen = false,
  onNavigate,
  onPrefetchRoute,
  onRequestFullShell,
  onRequestDraftCatalog,
  draftCatalog,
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
  initialSocialPosts?: readonly SocialPost[];
  initialShareTicket?: ShareTicketPayload | null;
  initialCmdkOpen?: boolean;
  onNavigate?: (href: string) => void;
  onPrefetchRoute?: (href: string) => void;
  onRequestFullShell?: () => void;
  onRequestDraftCatalog?: () => void;
  draftCatalog?: readonly PlatformGame[] | null;
  onSubmitPinOverride?: (code: string, nextPath: string) => Promise<PinUnlockResult>;
  onLogoutOverride?: () => Promise<void>;
  children: React.ReactNode;
}): React.JSX.Element {
  const [viewerRole, setViewerRoleState] = useState<ViewerRole>(initialRole);
  const [viewerIdentity, setViewerIdentity] = useState(initialViewerIdentity);
  const [clientSupplement, setClientSupplement] = useState<ScopedPlatformSupplement | null>(null);
  const currentScopeKey = `${viewerRole}:${viewerIdentity?.handle ?? "anon"}:${incomingRawDataset.isServerRedactedForVisitor ? "1" : "0"}`;
  const inboxScopeKey = viewerIdentity?.handle ? `${viewerRole}:${viewerIdentity.handle}` : null;
  useIsomorphicLayoutEffect(() => {
    setClientJsonCacheScope(currentScopeKey);
  }, [currentScopeKey]);
  useIsomorphicLayoutEffect(() => {
    setNotificationInboxScope(inboxScopeKey);
  }, [inboxScopeKey]);
  const registerClientSupplement = useCallback((payload: ScopedPlatformSupplement) => {
    startTransition(() => {
      setClientSupplement((prev) => {
        if (prev && isSameScopedSupplement(prev, payload)) {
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
  const [journal, setJournal] = useState<JournalEntry[]>([]);
  const [socialPosts, setSocialPosts] = useState<SocialPost[]>(() =>
    initialSocialPosts ? [...initialSocialPosts] : [],
  );
  const [socialActivated, setSocialActivated] = useState<boolean>(false);
  const ensureSocialActivated = useCallback(() => {
    setSocialActivated(true);
  }, []);
  const socialSeedLoadedRef = useRef<boolean>(Boolean(initialSocialPosts));
  const examplePicksAttachedRef = useRef<{ ns: boolean; ft: boolean }>({
    ns: false,
    ft: false,
  });
  useEffect(() => {
    if (!socialActivated) return;
    const needsSeed = !socialSeedLoadedRef.current;
    const hasNs = rawDataset.games.some((g) => g.status !== "FT");
    const hasFt = rawDataset.games.some((g) => g.status === "FT");
    const needsAttach =
      (hasNs && !examplePicksAttachedRef.current.ns) ||
      (hasFt && !examplePicksAttachedRef.current.ft);
    if (!needsSeed && !needsAttach) return;
    let cancelled = false;
    const snapshotGames = rawDataset.games;
    const run = async () => {
      const [seedMod, examplesMod] = await Promise.all([
        needsSeed ? import("./social-seed") : Promise.resolve(null),
        import("./community-examples"),
      ]);
      if (cancelled || typeof window === "undefined") return;
      if (seedMod) socialSeedLoadedRef.current = true;
      if (hasNs) examplePicksAttachedRef.current.ns = true;
      if (hasFt) examplePicksAttachedRef.current.ft = true;
      startTransition(() => {
        if (cancelled || typeof window === "undefined") return;
        setSocialPosts((prev) => {
          const withSeed = seedMod
            ? (() => {
                const seen = new Set(prev.map((p) => p.id));
                const missing = seedMod.INITIAL_SOCIAL_POSTS.filter((p) => !seen.has(p.id));
                return missing.length > 0 ? [...prev, ...missing] : prev;
              })()
            : prev;
          return hasNs || hasFt
            ? examplesMod.attachExamplePostPicks(withSeed, snapshotGames)
            : withSeed;
        });
      });
    };
    void run().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [rawDataset.games, socialActivated]);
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
        posts.length === 0
          ? posts
          : posts.map((post) =>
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

  const resolveCachedColorsForGame = useCallback(
    (game: PlatformGame | undefined): readonly [string, string] => {
      if (!game) {
        return DEFAULT_AURA_PAIR;
      }
      const homePair = getCachedTeamColors(game.league, game.home.slug);
      const awayPair = getCachedTeamColors(game.league, game.away.slug);
      return [
        homePair?.[0] ?? DEFAULT_AURA_PAIR[0],
        awayPair?.[0] ?? DEFAULT_AURA_PAIR[1],
      ];
    },
    [],
  );

  const [auraStore] = useState(() => createAuraStore(resolveCachedColorsForGame(defaultGame)));
  const auraRequestSeqRef = useRef<number>(0);

  const setAuraFromGame = useCallback(
    (game: PlatformGame | undefined) => {
      const seq = (auraRequestSeqRef.current += 1);
      if (!game) {
        auraStore.set(DEFAULT_AURA_PAIR);
        return;
      }
      const cachedHome = getCachedTeamColors(game.league, game.home.slug);
      const cachedAway = getCachedTeamColors(game.league, game.away.slug);
      if (cachedHome || cachedAway) {
        auraStore.set([
          cachedHome?.[0] ?? DEFAULT_AURA_PAIR[0],
          cachedAway?.[0] ?? DEFAULT_AURA_PAIR[1],
        ]);
        return;
      }
      auraStore.set(DEFAULT_AURA_PAIR);
      void Promise.all([
        loadTeamColors(game.league, game.home.slug),
        loadTeamColors(game.league, game.away.slug),
      ])
        .then(([homePair, awayPair]) => {
          if (auraRequestSeqRef.current !== seq) return;
          auraStore.set([
            homePair?.[0] ?? DEFAULT_AURA_PAIR[0],
            awayPair?.[0] ?? DEFAULT_AURA_PAIR[1],
          ]);
        })
        .catch(() => undefined);
    },
    [auraStore],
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
              const dedupedLeagues = Array.from(new Set(validLeagues));
              setFavoriteLeaguesState((prev) =>
                stringArraysEqual(prev, dedupedLeagues) ? prev : dedupedLeagues,
              );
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
      const nextBooks = sanitizePreferredBooks(storedPrefs.preferredBooks);
      setPreferredBooksState((prev) => (stringArraysEqual(prev, nextBooks) ? prev : nextBooks));
      const nextViews = readSavedScreenerViews();
      setSavedScreenerViewsState((prev) => (savedViewsEqual(prev, nextViews) ? prev : nextViews));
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

  const referralsInFlightRef = useRef<Promise<void> | null>(null);
  const referralsScopeRef = useRef<string | null>(null);
  const activeScopeRef = useRef<string>(currentScopeKey);
  activeScopeRef.current = currentScopeKey;

  const loadMemberReferrals = useCallback(async (): Promise<void> => {
    if (!hasAccountSessionAuth) return;
    const requestedScope = currentScopeKey;
    if (referralsScopeRef.current === requestedScope) return;
    if (referralsInFlightRef.current) return referralsInFlightRef.current;
    const task = (async () => {
      const refs = await getJson<
        ServerProfileSummary & {
          referralCode?: string | null;
          paidFriends?: number;
          pendingFriends?: number;
        }
      >("/api/me/referrals").catch(() => null);
      if (activeScopeRef.current !== requestedScope) return;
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
      referralsScopeRef.current = requestedScope;
      setMemberReferralsLoaded(true);
    })().finally(() => {
      if (referralsInFlightRef.current === task) {
        referralsInFlightRef.current = null;
      }
    });
    referralsInFlightRef.current = task;
    return task;
  }, [currentScopeKey, hasAccountSessionAuth]);

  useEffect(() => {
    referralsScopeRef.current = null;
    referralsInFlightRef.current = null;
    if (!hasAccountSessionAuth) {
      setReferralPaidFriends(0);
      setMemberReferralsSnapshot(null);
      setMemberReferralsLoaded(true);
      setServerPreferencesLoaded(false);
      setServerPreferences(null);
      return;
    }
    let active = true;
    setMemberReferralsLoaded(false);
    setServerPreferencesLoaded(false);
    void (async () => {
      const [watch, journalRes, prefsRes] = await Promise.all([
        getJson<{ gameIds?: string[]; follows?: { gameId: string; alerts: FollowAlerts }[] }>(
          "/api/me/watchlist",
        ).catch(() => null),
        getJson<{ entries?: ServerJournalRow[] }>("/api/me/journal").catch(() => null),
        getJson<{ preferences?: ServerAccountPreferencesSnapshot }>("/api/me/preferences").catch(
          () => null,
        ),
      ]);
      if (!active) return;
      if (watch?.gameIds) {
        const syncedWatch = watch.gameIds;
        setWatchlistGameIds((prev) => (stringArraysEqual(prev, syncedWatch) ? prev : syncedWatch));
      }
      if (Array.isArray(watch?.follows)) {
        const syncedAlerts = sanitizeFollowAlerts(
          Object.fromEntries(watch.follows.map((f) => [f.gameId, f.alerts])),
        );
        setFollowAlertsState((prev) =>
          Object.keys(prev).length === 0 && Object.keys(syncedAlerts).length === 0
            ? prev
            : syncedAlerts,
        );
      }
      if (journalRes?.entries) setJournal(journalRes.entries.map(fromServerRow));
      if (prefsRes?.preferences) {
        setServerPreferences(prefsRes.preferences);
        if (Array.isArray(prefsRes.preferences.preferredBooks)) {
          const syncedBooks = sanitizePreferredBooks(prefsRes.preferences.preferredBooks);
          setPreferredBooksState((prev) =>
            stringArraysEqual(prev, syncedBooks) ? prev : syncedBooks,
          );
          const currentStored = readStoredPrefs();
          if (
            !stringArraysEqual(sanitizePreferredBooks(currentStored.preferredBooks), syncedBooks)
          ) {
            writeStoredPrefs({ ...currentStored, preferredBooks: syncedBooks });
          }
        }
        if (Array.isArray(prefsRes.preferences.savedViews)) {
          const syncedViews = sanitizeSavedScreenerViews(prefsRes.preferences.savedViews);
          setSavedScreenerViewsState((prev) =>
            savedViewsEqual(prev, syncedViews) ? prev : syncedViews,
          );
          if (!savedViewsEqual(readSavedScreenerViews(), syncedViews)) {
            writeSavedScreenerViews(syncedViews);
          }
        }
      }
      setServerPreferencesLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, [currentScopeKey, hasAccountSessionAuth]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncForPath = (pathname: string) => {
      if (isSocialFeedRoutePath(pathname)) {
        ensureSocialActivated();
      }
      if (hasAccountSessionAuth && isReferralsRoutePath(pathname)) {
        void loadMemberReferrals();
      }
    };
    syncForPath(window.location.pathname);
    const onPopState = () => syncForPath(window.location.pathname);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [ensureSocialActivated, hasAccountSessionAuth, loadMemberReferrals]);

  const journalWriteArmedRef = useRef<boolean>(false);
  const watchlistWriteArmedRef = useRef<boolean>(false);
  const followAlertsWriteArmedRef = useRef<boolean>(false);
  const ownPostsWriteArmedRef = useRef<boolean>(false);
  const lastWrittenOwnPostsCountRef = useRef<number>(0);

  useEffect(() => {
    if (!userDataLoaded) return;
    if (!journalWriteArmedRef.current) {
      journalWriteArmedRef.current = true;
      return;
    }
    return scheduleIdleWrite(() => writeStored(STORAGE_KEYS.journal, journal.slice(0, 500)));
  }, [journal, userDataLoaded]);
  useEffect(() => {
    if (!userDataLoaded) return;
    if (!watchlistWriteArmedRef.current) {
      watchlistWriteArmedRef.current = true;
      return;
    }
    return scheduleIdleWrite(() => writeStored(STORAGE_KEYS.watchlist, watchlistGameIds));
  }, [watchlistGameIds, userDataLoaded]);
  useEffect(() => {
    if (!userDataLoaded) return;
    if (!followAlertsWriteArmedRef.current) {
      followAlertsWriteArmedRef.current = true;
      return;
    }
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
    const ownOnly = socialPosts.filter((p) => !p.isExample).slice(0, 100);
    if (!ownPostsWriteArmedRef.current) {
      ownPostsWriteArmedRef.current = true;
      lastWrittenOwnPostsCountRef.current = ownOnly.length;
      return;
    }
    if (ownOnly.length === 0 && lastWrittenOwnPostsCountRef.current === 0) return;
    lastWrittenOwnPostsCountRef.current = ownOnly.length;
    return scheduleIdleWrite(() => writeStored(STORAGE_KEYS.ownPosts, ownOnly));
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

  const onDraftDiscarded = useCallback(() => {
    pushToast("El borrador del parlay venció o sus selecciones cambiaron. Arma un boleto nuevo.");
  }, [pushToast]);
  const { parlayLegs, setParlayLegs, allowSgp, setAllowSgp, parlayStakeUnits, setParlayStakeUnits } = useLazyParlayDraft(
    hasAccountSessionAuth && viewerRole !== "visitor" && !rawDataset.isServerRedactedForVisitor ? inboxScopeKey : null,
    draftCatalog === undefined ? rawDataset.games : draftCatalog,
    onRequestDraftCatalog,
    onDraftDiscarded,
  );
  const [parlayEngineVersion, setParlayEngineVersion] = useState<number>(0);
  useEffect(() => {
    if (parlayLegs.length === 0 || cachedParlayEngine) return;
    let cancelled = false;
    void loadParlayEngine()
      .then(() => {
        if (!cancelled) setParlayEngineVersion((v) => v + 1);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [parlayLegs.length]);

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

  const parlaySummary = useMemo(() => {
    if (parlayLegs.length === 0) {
      return buildEmptyParlaySummary(parlayStakeUnits);
    }
    if (cachedParlayEngine) {
      return cachedParlayEngine.computeParlaySummary(parlayLegs, parlayStakeUnits);
    }
    return computeBasicParlaySummary(parlayLegs, parlayStakeUnits);
  }, [parlayLegs, parlayStakeUnits, parlayEngineVersion]);

  const addPickToParlay = useCallback(
    (pick: MatchPick): boolean => {
      if (cachedParlayEngine) {
        const check = cachedParlayEngine.checkParlayCompatibility(parlayLegs, pick, allowSgp);
        if (!check.allowed) {
          pushToast(check.reason ?? "Selección no compatible.", "warning");
          return false;
        }
        setParlayLegs((prev) => [...prev, { pick }]);
        triggerHaptic(8);
        pushToast(`Agregado al Parlay: ${pick.label}`, "success");
        return true;
      }
      const quick = quickValidateParlayCandidate(parlayLegs, pick, allowSgp);
      if (!quick.ok) {
        pushToast(quick.reason, "warning");
        return false;
      }
      if (!quick.needsSgpEngine) {
        setParlayLegs((prev) => [...prev, { pick }]);
        triggerHaptic(8);
        pushToast(`Agregado al Parlay: ${pick.label}`, "success");
        void loadParlayEngine()
          .then(() => setParlayEngineVersion((v) => v + 1))
          .catch(() => undefined);
        return true;
      }
      void loadParlayEngine()
        .then((mod) => {
          setParlayEngineVersion((v) => v + 1);
          const check = mod.checkParlayCompatibility(parlayLegs, pick, allowSgp);
          if (!check.allowed) {
            pushToast(check.reason ?? "Selección no compatible.", "warning");
            return;
          }
          setParlayLegs((prev) => {
            if (prev.some((l) => l.pick.id === pick.id) || prev.length >= MAX_PARLAY_LEGS) {
              return prev;
            }
            return [...prev, { pick }];
          });
          triggerHaptic(8);
          pushToast(`Agregado al Parlay: ${pick.label}`, "success");
        })
        .catch(() => undefined);
      return true;
    },
    [parlayLegs, allowSgp, pushToast, setParlayLegs],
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
      const applyBuilt = (mod: ParlayEngineModule): number => {
        const built = mod
          .buildSmartAutoParlay(games ?? dataset.games, {
            ...rest,
            legCount: clampedLegCount,
            viewerRole,
          })
          .slice(0, MAX_PARLAY_LEGS);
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
      };
      if (cachedParlayEngine) {
        return applyBuilt(cachedParlayEngine);
      }
      void loadParlayEngine()
        .then((mod) => {
          setParlayEngineVersion((v) => v + 1);
          applyBuilt(mod);
        })
        .catch(() => undefined);
      return 0;
    },
    [dataset.games, viewerRole, pushToast, setAllowSgp, setParlayLegs],
  );

  const loadParlayPicks = useCallback(
    (
      picks: readonly MatchPick[],
      options?: { allowSgp?: boolean; label?: string },
    ): number => {
      const nextAllowSgp = options?.allowSgp ?? false;
      const commitAccepted = (accepted: ParlayLeg[], truncatedByCap: boolean): number => {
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
      };
      if (cachedParlayEngine) {
        const accepted: ParlayLeg[] = [];
        let truncatedByCap = false;
        for (const pick of picks) {
          if (accepted.length >= MAX_PARLAY_LEGS) {
            truncatedByCap = true;
            break;
          }
          if (cachedParlayEngine.checkParlayCompatibility(accepted, pick, nextAllowSgp).allowed) {
            accepted.push({ pick });
          }
        }
        return commitAccepted(accepted, truncatedByCap);
      }
      if (!nextAllowSgp) {
        const accepted: ParlayLeg[] = [];
        let truncatedByCap = false;
        for (const pick of picks) {
          if (accepted.length >= MAX_PARLAY_LEGS) {
            truncatedByCap = true;
            break;
          }
          if (quickValidateParlayCandidate(accepted, pick, false).ok) {
            accepted.push({ pick });
          }
        }
        void loadParlayEngine()
          .then(() => setParlayEngineVersion((v) => v + 1))
          .catch(() => undefined);
        return commitAccepted(accepted, truncatedByCap);
      }
      void loadParlayEngine()
        .then((mod) => {
          setParlayEngineVersion((v) => v + 1);
          const accepted: ParlayLeg[] = [];
          let truncatedByCap = false;
          for (const pick of picks) {
            if (accepted.length >= MAX_PARLAY_LEGS) {
              truncatedByCap = true;
              break;
            }
            if (mod.checkParlayCompatibility(accepted, pick, true).allowed) {
              accepted.push({ pick });
            }
          }
          commitAccepted(accepted, truncatedByCap);
        })
        .catch(() => undefined);
      return 0;
    },
    [parlayLegs.length, pushToast, setAllowSgp, setParlayLegs],
  );

  const saveJournalEntry = useCallback(
    async (entry: JournalEntry, message: string, onSaved: () => void) => {
      let confirmed = entry;
      if (hasAccountSessionAuth && entry.status === "pending") {
        if (inFlightSealIdsRef.current.has(entry.pickId)) return;
        inFlightSealIdsRef.current.add(entry.pickId);
        try {
          const res = await sealOnServer(entry);
          if (!res.ok || !res.id) {
            if (res.reason === "pase_requerido") notifyPlanUpdatedIfExpired(403, "pase_requerido");
            const reason = res.reason ?? "no_confirmado";
            pushToast(SEAL_ERRORS[reason] ?? "No se pudo guardar.", res.reason === "ya_sellado" ? "default" : "warning");
            return;
          }
          confirmed = { ...entry, id: res.id };
        } finally {
          inFlightSealIdsRef.current.delete(entry.pickId);
        }
      }
      setJournal((prev) => [confirmed, ...prev.filter((item) => item.id !== confirmed.id)]);
      onSaved();
      triggerHaptic(10);
      pushToast(message, "success");
    },
    [hasAccountSessionAuth, pushToast],
  );

  const sealPickToJournal = useCallback(
    (pick: MatchPick, units: number, userDecimal: number, note?: string) => {
      void import("./club/record/record-audit-helpers")
        .then(({ normalizePickLabelWithUnit, sanitizeJournalDisplayNote }) => {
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
          void saveJournalEntry(entry, `Pick registrado en tu bitácora (${entry.units}u).`, () => {
            if (parlayLegs.some((leg) => leg.pick.id === pick.id)) {
              setParlayLegs((prev) =>
                prev === parlayLegs ? prev.filter((leg) => leg.pick.id !== pick.id) : prev,
              );
            }
            setComposerPick((prev) => (prev?.id === pick.id ? null : prev));
          });
        })
        .catch(() => undefined);
    },
    [dataset.games, saveJournalEntry, parlayLegs, setParlayLegs],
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
      void import("./club/record/record-audit-helpers")
        .then(
          ({
            buildParlayMatchSummary,
            buildParlayPickSummary,
            normalizePickLabelWithUnit,
            sanitizeJournalDisplayNote,
          }) => {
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
            void saveJournalEntry(
              entry,
              `Boleto combinado de ${parlayLegs.length} selecciones sellado en Mi récord.`,
              () => {
                setParlayLegs((prev) => (prev === parlayLegs ? [] : prev));
              },
            );
          },
        )
        .catch(() => undefined);
    },
    [parlayLegs, parlaySummary, dataset.games, saveJournalEntry, pushToast, setParlayLegs],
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
      pushToast("Bitácora exportada en CSV.", "success");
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
    onSocialRequested: ensureSocialActivated,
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
          ? "Insignia Embajador: +7 días por tu amigo y +30 días extra."
          : "Referido verificado: los dos reciben +7 días de Pase PitchLab Ultra.",
        "success",
      );
      return next;
    });
  }, [pushToast]);

  const navigateTo = useCallback(
    (href: string) => {
      const safeHref = sanitizeInternalHref(href);
      if (!safeHref) return;
      if (isSocialFeedRoutePath(safeHref)) {
        ensureSocialActivated();
        if (hasAccountSessionAuth) {
          refreshSocialFeed();
        }
      }
      if (hasAccountSessionAuth && isReferralsRoutePath(safeHref)) {
        void loadMemberReferrals();
      }
      if (onNavigate) {
        onNavigate(safeHref);
        return;
      }
      if (typeof window !== "undefined") {
        window.location.assign(safeHref);
      }
    },
    [ensureSocialActivated, hasAccountSessionAuth, loadMemberReferrals, onNavigate, refreshSocialFeed],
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

  const openShareTicket = useCallback(
    (payload: ShareTicketPayload) => {
      setShareTicket(payload);
      if (hasAccountSessionAuth) {
        void loadMemberReferrals();
      }
    },
    [hasAccountSessionAuth, loadMemberReferrals],
  );

  const currentActions: PlatformActions = {
    setViewerRole,
    updateViewerIdentity,
    setOddsFormat,
    setAuraFromGame,
    setAllowSgp,
    setParlayStakeUnits,
    addPickToParlay,
    removePickFromParlay,
    clearParlay,
    generateAutoParlay,
    loadParlayPicks,
    sealPickToJournal,
    sealParlayToJournal,
    exportJournalCsv,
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
    toggleWatchlistGame,
    setFollowAlerts,
    setFavoriteLeagues,
    setRiskPreference,
    setUserTimezone,
    setShowMxnBalance,
    setUnitMxn,
    setPreferredBooks,
    setSavedScreenerViews,
    updateServerPreferences,
    loadMemberReferrals,
    simulateFriendFirstPayment,
    setMonth1NoCardMode: handleSetMonth1NoCard,
    setTipsterWeeklyPickOrigin,
    setSelectedTipsterPickId,
    openComposer: setComposerPick,
    closeComposer: () => setComposerPick(null),
    openShareTicket,
    closeShareTicket: () => setShareTicket(null),
    setCmdkOpen,
    openBetaPin,
    closeBetaPin,
    submitBetaPin,
    logoutSession,
    pushToast,
    dismissToast,
    setToastPaused,
    navigateTo,
    prefetchRoute,
    requestFullShell,
  };
  const latestRef = useRef<PlatformActions>(currentActions);
  latestRef.current = currentActions;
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
      loadMemberReferrals: (...args) => latestRef.current.loadMemberReferrals(...args),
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

  const datasetValue = useMemo<PlatformDatasetValue>(
    () => ({ rawDataset, dataset }),
    [rawDataset, dataset],
  );

  const displayPrefsValue = useMemo<PlatformDisplayPrefsValue>(
    () => ({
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
    }),
    [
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
    ],
  );

  const accountMetaValue = useMemo<PlatformAccountMetaValue>(
    () => ({
      viewerRole,
      allowRoleSimulation,
      accountsEnabled,
      viewerVia: effectiveViewerVia,
      paymentMode,
      viewerIdentity,
      hasAccountSession,
      hasAccountSessionAuth,
      upgradeHref,
      month1NoCardMode,
      referralPaidFriends,
      memberReferralsSnapshot,
      memberReferralsLoaded,
      tipsterWeeklyPickOrigin,
      selectedTipsterPickId,
    }),
    [
      viewerRole,
      allowRoleSimulation,
      accountsEnabled,
      effectiveViewerVia,
      paymentMode,
      viewerIdentity,
      hasAccountSession,
      hasAccountSessionAuth,
      upgradeHref,
      month1NoCardMode,
      referralPaidFriends,
      memberReferralsSnapshot,
      memberReferralsLoaded,
      tipsterWeeklyPickOrigin,
      selectedTipsterPickId,
    ],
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
      toasts: EMPTY_TOASTS,
    }),
    [composerPick, shareTicket, cmdkOpen, betaPinOpen, betaPinNextPath],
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
          <PlatformDatasetContext.Provider value={datasetValue}>
            <PlatformDisplayPrefsContext.Provider value={displayPrefsValue}>
              <PlatformAccountMetaContext.Provider value={accountMetaValue}>
                <PlatformCoreContext.Provider value={core}>
                  <ParlayIdStoreContext.Provider value={parlayIdStore}>
                    <ParlayStateContext.Provider value={parlayState}>
                      <SocialStateContext.Provider value={socialState}>
                        <OverlayStateContext.Provider value={overlayState}>
                          <ToastContext.Provider value={toasts}>
                            <JournalContext.Provider value={journal}>
                              <WatchlistContext.Provider value={watchlistGameIds}>
                                <FollowAlertsContext.Provider value={followAlerts}>
                                  <AuraStoreContext.Provider value={auraStore}>
                                    <HomeNavFilterContext.Provider value={homeNavFilter}>
                                      {children}
                                    </HomeNavFilterContext.Provider>
                                  </AuraStoreContext.Provider>
                                </FollowAlertsContext.Provider>
                              </WatchlistContext.Provider>
                            </JournalContext.Provider>
                          </ToastContext.Provider>
                        </OverlayStateContext.Provider>
                      </SocialStateContext.Provider>
                    </ParlayStateContext.Provider>
                  </ParlayIdStoreContext.Provider>
                </PlatformCoreContext.Provider>
              </PlatformAccountMetaContext.Provider>
            </PlatformDisplayPrefsContext.Provider>
          </PlatformDatasetContext.Provider>
        </PlatformActionsContext.Provider>
      </PlatformSupplementSetterContext.Provider>
    </AuthRuntimeProvider>
  );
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
  const core = usePlatformCore();
  const baseDataset = usePlatformDataset();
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
  const scopedSupplement = useMemo<ScopedPlatformSupplement>(
    () => ({ ...supplement, scopeKey }),
    [scopeKey, supplement],
  );
  const alreadyCoveredByRootDataset = useMemo(
    () => isSupplementAlreadyInDataset(core.rawDataset, supplement),
    [core.rawDataset, supplement],
  );
  const hasSameRootSupplement = Boolean(
    activeSupplement && isSameScopedSupplement(activeSupplement, scopedSupplement),
  );
  const reuseRootContext = alreadyCoveredByRootDataset || hasSameRootSupplement;
  const hasSupplementPayload = Boolean(
    games.length > 0 ||
      (leagues && leagues.length > 0) ||
      (teams && teams.length > 0) ||
      dailyPromoPickId ||
      tipsterWeeklyPickId ||
      tipsterWeeklySlug,
  );
  const needsSupplementRegistration = !reuseRootContext && hasSupplementPayload;

  useIsomorphicLayoutEffect(() => {
    if (!registerSupplement || !needsSupplementRegistration) return;
    registerSupplement(scopedSupplement);
  }, [needsSupplementRegistration, registerSupplement, scopedSupplement]);

  const merge = useCallback(
    (base: PlatformDataset, applyTz: boolean): PlatformDataset =>
      mergeSupplementIntoDataset(base, supplement, applyTz, core.userTimezone),
    [core.userTimezone, supplement],
  );

  const patchedCore = useMemo<PlatformCoreValue>(
    () =>
      reuseRootContext
        ? core
        : { ...core, dataset: merge(core.dataset, true), rawDataset: merge(core.rawDataset, false) },
    [core, merge, reuseRootContext],
  );
  const patchedDataset = useMemo<PlatformDatasetValue>(
    () =>
      reuseRootContext
        ? baseDataset
        : { dataset: patchedCore.dataset, rawDataset: patchedCore.rawDataset },
    [baseDataset, patchedCore.dataset, patchedCore.rawDataset, reuseRootContext],
  );

  return (
    <PlatformDatasetContext.Provider value={patchedDataset}>
      <PlatformCoreContext.Provider value={patchedCore}>{children}</PlatformCoreContext.Provider>
    </PlatformDatasetContext.Provider>
  );
}


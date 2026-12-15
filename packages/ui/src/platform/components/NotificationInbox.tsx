"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type {
  LiveAlertRow,
  PlatformNotification,
  ServerSocialNotification,
} from "../notifications";
import { useLiveScoreboard } from "../live/live-store";
import {
  useFollowAlerts,
  useJournalEntries,
  usePlatformAccountMeta,
  usePlatformActions,
  usePlatformDataset,
  usePlatformDisplayPrefs,
  useWatchlistGameIds,
} from "../platform-provider";
import { MaestroIcon } from "./MaestroIcon";
import {
  getEmptyInboxLiveAlerts,
  getEmptyInboxServerRows,
  getEmptyNotificationReadIds,
  getInboxLiveAlerts,
  getInboxServerRows,
  loadNotificationReadIds,
  markInboxServerRead,
  markNotificationsRead,
  refreshInboxLiveAlerts,
  refreshInboxServerRows,
  subscribeInboxLiveAlerts,
  subscribeInboxServerRows,
  subscribeNotificationReadIds,
  unmarkNotificationsRead,
} from "../notification-inbox-store";
import { useSheetSwipeDismiss } from "./use-sheet-swipe-dismiss";
import { ensureLazyCss } from "../lazy-css-registry";

function useReadIds(): ReadonlySet<string> {
  return useSyncExternalStore(subscribeNotificationReadIds, loadNotificationReadIds, getEmptyNotificationReadIds);
}

function useSocialNotifications(enabled: boolean): readonly ServerSocialNotification[] {
  const rows = useSyncExternalStore(subscribeInboxServerRows, getInboxServerRows, getEmptyInboxServerRows);
  useEffect(() => {
    if (!enabled) return;
    void refreshInboxServerRows();
    const onVisible = (): void => {
      if (document.visibilityState === "visible") void refreshInboxServerRows();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [enabled]);
  return enabled ? rows : getEmptyInboxServerRows();
}
function useLiveAlerts(enabled: boolean, trigger: string | null): readonly LiveAlertRow[] | null {
  const rows = useSyncExternalStore(subscribeInboxLiveAlerts, getInboxLiveAlerts, getEmptyInboxLiveAlerts);
  useEffect(() => {
    if (enabled) void refreshInboxLiveAlerts();
  }, [enabled, trigger]);
  return enabled ? rows : null;
}

type NotificationsModule = typeof import("../notifications");

let cachedNotificationsModule: NotificationsModule | null = null;
let notificationsModulePromise: Promise<NotificationsModule> | null = null;

function loadNotificationsModule(): Promise<NotificationsModule> {
  if (cachedNotificationsModule) return Promise.resolve(cachedNotificationsModule);
  if (!notificationsModulePromise) {
    notificationsModulePromise = import("../notifications")
      .then((mod) => {
        cachedNotificationsModule = mod;
        return mod;
      })
      .catch((err) => {
        notificationsModulePromise = null;
        throw err;
      });
  }
  return notificationsModulePromise;
}

const EMPTY_NOTIFICATIONS: PlatformNotification[] = [];

function useMinuteClock(enabled: boolean): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (!enabled) return;
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, [enabled]);
  return now;
}

const loadNotificationInboxPanel = () =>
  import("./NotificationInboxPanel").then((m) => ({ default: m.NotificationInboxPanel }));

const LazyNotificationInboxPanel = React.lazy(loadNotificationInboxPanel);

export function NotificationBell(): React.JSX.Element {
  const { dataset } = usePlatformDataset();
  const { oddsFormat, favoriteLeagues } = usePlatformDisplayPrefs();
  const { hasAccountSessionAuth, viewerIdentity } = usePlatformAccountMeta();
  const { navigateTo, prefetchRoute, pushToast } = usePlatformActions();
  const journal = useJournalEntries();
  const watchlistGameIds = useWatchlistGameIds();
  const followAlerts = useFollowAlerts();
  const [ready, setReady] = useState<boolean>(false);
  const [notifMod, setNotifMod] = useState<NotificationsModule | null>(cachedNotificationsModule);

  const activate = useCallback(() => {
    setReady(true);
    if (!cachedNotificationsModule) {
      void loadNotificationsModule()
        .then((mod) => setNotifMod(mod))
        .catch(() => undefined);
    }
  }, []);

  const prewarmPanel = useCallback(() => {
    ensureLazyCss("profile-menu");
    ensureLazyCss("notif-inbox");
    activate();
    void loadNotificationInboxPanel().catch(() => undefined);
  }, [activate]);

  useEffect(() => {
    if (ready || typeof window === "undefined") return;
    let cancelled = false;
    const run = () => {
      if (!cancelled) activate();
    };
    if (typeof window.requestIdleCallback === "function") {
      const idleId = window.requestIdleCallback(run, { timeout: 1200 });
      return () => {
        cancelled = true;
        if (typeof window.cancelIdleCallback === "function") {
          window.cancelIdleCallback(idleId);
        }
      };
    }
    const timerId = window.setTimeout(run, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
    };
  }, [activate, ready]);

  const socialEnabled = Boolean(hasAccountSessionAuth && viewerIdentity);
  const liveAlertsEnabled = Boolean(
    ready && socialEnabled && !dataset.isServerRedactedForVisitor && watchlistGameIds.length > 0,
  );
  const now = useMinuteClock(ready);
  const localReadIds = useReadIds();
  const socialRows = useSocialNotifications(ready && socialEnabled);
  const board = useLiveScoreboard(ready && watchlistGameIds.length > 0);
  const followedLive = (board.data?.entries ?? []).some(
    (e) => watchlistGameIds.includes(e.gameId) && e.phase !== "scheduled",
  );
  const liveAlerts = useLiveAlerts(liveAlertsEnabled, followedLive ? board.data?.sourceFetchedAt ?? null : null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");
  const menuId = `pl-notif-menu${uid}`;
  const titleId = `${menuId}-title`;
  const [open, setOpen] = useState<boolean>(false);

  useEffect(() => {
    const menu = menuRef.current;
    if (!menu) return;
    const onBeforeToggle = (e: Event) => {
      const nextOpen = (e as ToggleEvent).newState === "open";
      if (nextOpen) prewarmPanel();
      setOpen(nextOpen);
    };
    const onToggle = (e: Event) => {
      const nextOpen = (e as ToggleEvent).newState === "open";
      if (nextOpen) prewarmPanel();
      setOpen(nextOpen);
      if (nextOpen && socialEnabled) {
        void markInboxServerRead();
      }
    };
    menu.addEventListener("beforetoggle", onBeforeToggle);
    menu.addEventListener("toggle", onToggle);
    return () => {
      menu.removeEventListener("beforetoggle", onBeforeToggle);
      menu.removeEventListener("toggle", onToggle);
    };
  }, [prewarmPanel, socialEnabled]);

  const { items, effectiveReadIds } = useMemo(() => {
    if (!now || !notifMod) return { items: EMPTY_NOTIFICATIONS, effectiveReadIds: localReadIds };
    const live = notifMod.buildLiveNotifications({
      alerts: liveAlerts,
      entries: board.data?.entries ?? [],
      games: dataset.games,
      watchlistGameIds,
      followAlerts,
      now,
      observedAtIso: board.data?.sourceFetchedAt ?? null,
    });
    const liveGames = new Set(live.map((n) => n.href));
    const derived = [
      ...live,
      ...notifMod.buildNotifications({
        games: dataset.games,
        watchlistGameIds,
        journal,
        favoriteLeagues,
        oddsFormat,
        now,
        generatedAtIso: dataset.generatedAt,
      }).filter((n) => !(n.id.startsWith("kickoff:") && liveGames.has(n.href))),
    ].sort((a, b) => Date.parse(b.atIso) - Date.parse(a.atIso));
    if (socialRows.length === 0) {
      return { items: derived, effectiveReadIds: localReadIds };
    }
    const merged = notifMod.mergePlatformNotifications(derived, socialRows, now, 50);
    const combinedRead = new Set(localReadIds);
    for (const id of merged.serverReadIds) combinedRead.add(id);
    return { items: merged.items, effectiveReadIds: combinedRead };
  }, [
    dataset.games,
    dataset.generatedAt,
    watchlistGameIds,
    journal,
    favoriteLeagues,
    oddsFormat,
    now,
    notifMod,
    socialRows,
    localReadIds,
    liveAlerts,
    board.data,
    followAlerts,
  ]);

  const count = notifMod ? notifMod.unreadCount(items, effectiveReadIds) : 0;

  useEffect(() => {
    if (!ready || typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      setAppBadge?: (contents?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };
    try {
      if (count > 0 && typeof nav.setAppBadge === "function") {
        void nav.setAppBadge(count).catch(() => undefined);
      } else if (count === 0 && typeof nav.clearAppBadge === "function") {
        void nav.clearAppBadge().catch(() => undefined);
      }
    } catch (err) {
      void err;
    }
  }, [count, ready]);

  const close = () => {
    try {
      menuRef.current?.hidePopover();
    } catch (err) {
      void err;
    }
  };

  const notifSwipe = useSheetSwipeDismiss({
    onDismiss: close,
    disabled: false,
    scrollContainerRef: listRef,
    dragHandleSelector: ".pl-sheet-drag-zone",
  });

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        popoverTarget={menuId}
        className="pl-btn-glass pl-bell-btn"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={count > 0 ? `Notificaciones, ${count} sin leer` : "Notificaciones"}
        onPointerEnter={prewarmPanel}
        onPointerDown={prewarmPanel}
        onFocus={prewarmPanel}
        onClick={() => {
          prewarmPanel();
          const rect = triggerRef.current?.getBoundingClientRect();
          const menu = menuRef.current;
          if (rect && menu) {
            menu.style.setProperty("--menu-top", `${rect.bottom + 8}px`);
            menu.style.setProperty(
              "--menu-right",
              `${Math.max(8, document.documentElement.clientWidth - rect.right)}px`,
            );
          }
        }}
      >
        <MaestroIcon name={count > 0 ? "notifications-unread" : "bell"} size={16} />
        {count > 0 && notifMod ? (
          <span className="pl-bell-count num" aria-hidden="true">
            {notifMod.formatBadgeCount(count)}
          </span>
        ) : null}
      </button>

      <div
        id={menuId}
        ref={menuRef}
        popover="auto"
        className="pl-profile-menu pl-notif-menu"
        role="dialog"
        aria-labelledby={titleId}
        style={notifSwipe.sheetStyle}
        {...notifSwipe.handleProps}
      >
        <div className="pl-profile-menu-sheet-top pl-sheet-drag-zone">
          <span className="pl-profile-menu-grab" aria-hidden="true" />
          <button
            type="button"
            className="pl-profile-menu-close"
            aria-label="Cerrar notificaciones"
            onClick={close}
          >
            <MaestroIcon name="x" size={16} />
          </button>
        </div>
        {open && now ? (
          <React.Suspense
            fallback={
              <h2 id={titleId} className="sr-only">
                Notificaciones
              </h2>
            }
          >
          <LazyNotificationInboxPanel
            items={items}
            readIds={effectiveReadIds}
            now={now}
            hasWatchlist={watchlistGameIds.length > 0}
            showCommunityFilter={socialEnabled}
            titleId={titleId}
            listRef={listRef}
            onOpenItem={(n) => {
              markNotificationsRead([n.id]);
              if (n.serverId) void markInboxServerRead([n.serverId]);
              close();
              navigateTo(n.href);
            }}
            onMarkAllRead={() => {
              const newlyReadLocal = items
                .filter((n) => !n.serverId && !effectiveReadIds.has(n.id))
                .map((n) => n.id);
              markNotificationsRead(items.map((n) => n.id));
              if (socialEnabled) void markInboxServerRead(undefined, { force: true });
              if (newlyReadLocal.length > 0) {
                pushToast(
                  "Notificaciones marcadas como leídas.",
                  "default",
                  {
                    actionLabel: "Deshacer",
                    onAction: () => {
                      unmarkNotificationsRead(newlyReadLocal);
                    },
                  },
                );
              }
            }}
            onBrowse={() => {
              close();
              navigateTo("/app");
            }}
            onViewAll={() => {
              close();
              navigateTo("/app/notifications");
            }}
            onOpenAlerts={() => {
              close();
              navigateTo("/app/alertas");
            }}
            onPrefetchHref={prefetchRoute}
          />
          </React.Suspense>
        ) : (
          <h2 id={titleId} className="sr-only">
            Notificaciones
          </h2>
        )}
      </div>
    </>
  );
}

"use client";

import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildLiveNotifications,
  buildNotifications,
  formatBadgeCount,
  mergePlatformNotifications,
  unreadCount,
  type PlatformNotification,
  type LiveAlertRow,
  type ServerSocialNotification,
} from "../notifications";
import { useLiveScoreboard } from "../live/live-store";
import {
  useFollowAlerts,
  useJournalEntries,
  usePlatformActions,
  usePlatformCore,
  useWatchlistGameIds,
} from "../platform-provider";
import { MaestroIcon } from "./MaestroPrimitives";
import {
  getEmptyInboxServerRows,
  getEmptyNotificationReadIds,
  getInboxServerRows,
  loadNotificationReadIds,
  markInboxServerRead,
  markNotificationsRead,
  refreshInboxServerRows,
  subscribeInboxServerRows,
  subscribeNotificationReadIds,
  unmarkNotificationsRead,
} from "../notification-inbox-store";
import { useSheetSwipeDismiss } from "./use-sheet-swipe-dismiss";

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
let liveAlertsSnapshot: readonly LiveAlertRow[] | null = null;
let liveAlertsPromise: Promise<void> | null = null;
const liveAlertsListeners = new Set<() => void>();

function fetchLiveAlerts(): void {
  if (liveAlertsPromise || typeof window === "undefined") return;
  liveAlertsPromise = (async () => {
    try {
      const res = await fetch("/api/live/alerts", { credentials: "same-origin", signal: AbortSignal.timeout(8_000) });
      if (!res.ok) return;
      const data = (await res.json().catch(() => null)) as { alerts?: LiveAlertRow[] } | null;
      if (data && Array.isArray(data.alerts)) {
        liveAlertsSnapshot = data.alerts;
        for (const fn of liveAlertsListeners) fn();
      }
    } catch (err) {
      void err;
    } finally {
      liveAlertsPromise = null;
    }
  })();
}

function subscribeLiveAlerts(fn: () => void): () => void {
  liveAlertsListeners.add(fn);
  return () => {
    liveAlertsListeners.delete(fn);
  };
}

function useLiveAlerts(enabled: boolean, trigger: string | null): readonly LiveAlertRow[] | null {
  const rows = useSyncExternalStore(subscribeLiveAlerts, () => liveAlertsSnapshot, () => null);
  useEffect(() => {
    if (enabled) fetchLiveAlerts();
  }, [enabled, trigger]);
  return enabled ? rows : null;
}

function useMinuteClock(): Date | null {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  return now;
}

const LazyNotificationInboxPanel = React.lazy(() =>
  import("./NotificationInboxPanel").then((m) => ({ default: m.NotificationInboxPanel })),
);

export function NotificationBell(): React.JSX.Element {
  const { dataset, oddsFormat, favoriteLeagues, hasAccountSessionAuth, viewerIdentity } = usePlatformCore();
  const { navigateTo, pushToast } = usePlatformActions();
  const journal = useJournalEntries();
  const watchlistGameIds = useWatchlistGameIds();
  const followAlerts = useFollowAlerts();
  const socialEnabled = Boolean(hasAccountSessionAuth && viewerIdentity);
  const now = useMinuteClock();
  const localReadIds = useReadIds();
  const socialRows = useSocialNotifications(socialEnabled);
  const board = useLiveScoreboard(watchlistGameIds.length > 0);
  const followedLive = (board.data?.entries ?? []).some(
    (e) => watchlistGameIds.includes(e.gameId) && e.phase !== "scheduled",
  );
  const liveAlerts = useLiveAlerts(socialEnabled && watchlistGameIds.length > 0, followedLive ? board.data?.sourceFetchedAt ?? null : null);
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
    const onToggle = (e: Event) => {
      const nextOpen = (e as ToggleEvent).newState === "open";
      setOpen(nextOpen);
      if (nextOpen && socialEnabled) {
        void markInboxServerRead();
      }
    };
    menu.addEventListener("beforetoggle", onToggle);
    menu.addEventListener("toggle", onToggle);
    return () => {
      menu.removeEventListener("beforetoggle", onToggle);
      menu.removeEventListener("toggle", onToggle);
    };
  }, [socialEnabled]);

  const { items, effectiveReadIds } = useMemo(() => {
    if (!now) return { items: [] as PlatformNotification[], effectiveReadIds: localReadIds };
    const live = buildLiveNotifications({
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
      ...buildNotifications({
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
    const merged = mergePlatformNotifications(derived, socialRows, now, 50);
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
    socialRows,
    localReadIds,
    liveAlerts,
    board.data,
    followAlerts,
  ]);

  const count = unreadCount(items, effectiveReadIds);

  useEffect(() => {
    if (typeof navigator === "undefined") return;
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
  }, [count]);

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
        onClick={() => {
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
        {count > 0 ? (
          <span className="pl-bell-count num" aria-hidden="true">
            {formatBadgeCount(count)}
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
              if (socialEnabled) void markInboxServerRead();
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
            {...(socialEnabled
              ? {
                  onViewAll: () => {
                    close();
                    navigateTo("/app/notifications");
                  },
                }
              : {})}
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

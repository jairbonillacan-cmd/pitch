"use client";

import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildLiveNotifications,
  buildNotifications,
  formatBadgeCount,
  formatNotificationTime,
  mergePlatformNotifications,
  notificationGroup,
  unreadCount,
  type NotificationGroup,
  type NotificationKind,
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
import { handleRovingTablistKeyDown } from "../navigation-helpers";
import { MaestroIcon, type MaestroIconName } from "./MaestroPrimitives";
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

const KIND_ICON: Record<NotificationKind, MaestroIconName> = {
  partidos: "calendar",
  cuotas: "activity",
  picks: "ticket",
  comunidad: "users",
  resumen: "chart",
};

const BASE_FILTERS: ReadonlyArray<{ id: NotificationKind | "todas"; label: string }> = [
  { id: "todas", label: "Todas" },
  { id: "partidos", label: "Partidos" },
  { id: "cuotas", label: "Cuotas" },
  { id: "picks", label: "Tus picks" },
];

const COMMUNITY_FILTERS: ReadonlyArray<{ id: NotificationKind | "todas"; label: string }> = [
  { id: "todas", label: "Todas" },
  { id: "comunidad", label: "Comunidad" },
  { id: "partidos", label: "Partidos" },
  { id: "cuotas", label: "Cuotas" },
  { id: "picks", label: "Tus picks" },
];

export interface NotificationInboxPanelProps {
  items: readonly PlatformNotification[];
  readIds: ReadonlySet<string>;
  now: Date;
  hasWatchlist: boolean;
  showCommunityFilter?: boolean;
  onOpenItem: (item: PlatformNotification) => void;
  onMarkAllRead: () => void;
  onBrowse: () => void;
  onViewAll?: () => void;
  titleId?: string;
  listRef?: React.RefObject<HTMLDivElement | null>;
}

export function NotificationInboxPanel({
  items,
  readIds,
  now,
  hasWatchlist,
  showCommunityFilter = false,
  onOpenItem,
  onMarkAllRead,
  onBrowse,
  onViewAll,
  titleId,
  listRef,
}: NotificationInboxPanelProps): React.JSX.Element {
  const [filter, setFilter] = useState<NotificationKind | "todas">("todas");
  const total = unreadCount(items, readIds);
  const allRead = items.every((n) => readIds.has(n.id));
  const hasSocial = showCommunityFilter || items.some((i) => i.kind === "comunidad");
  const filters = hasSocial ? COMMUNITY_FILTERS : BASE_FILTERS;
  const shown = filter === "todas" ? items : items.filter((n) => n.kind === filter);
  let lastGroup: NotificationGroup | null = null;

  return (
    <div className="pl-notif">
      <div className="pl-notif-head">
        <h2 id={titleId} className="pl-notif-title">
          Notificaciones
        </h2>
        {items.length > 0 ? (
          <button type="button" className="pl-notif-link inline-flex items-center gap-1.5" onClick={onMarkAllRead} disabled={allRead}>
            <MaestroIcon name="mark-read" size={14} />
            <span>Marcar todo leído</span>
          </button>
        ) : null}
      </div>

      {items.length > 0 ? (
        <div
          className="pl-notif-tabs"
          role="tablist"
          aria-label="Filtrar notificaciones por tipo"
          aria-orientation="horizontal"
          {...({ focusgroup: "tablist nomemory" } as React.HTMLAttributes<HTMLDivElement>)}
        >
          {filters.map((f) => {
            const n = f.id === "todas" ? total : unreadCount(items.filter((i) => i.kind === f.id), readIds);
            const selected = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                className="pl-notif-tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => setFilter(f.id)}
                onKeyDown={(e) =>
                  handleRovingTablistKeyDown(
                    e,
                    filters.map((item) => item.id),
                    f.id,
                    setFilter,
                  )
                }
                {...(selected
                  ? ({ focusgroupstart: "" } as React.ButtonHTMLAttributes<HTMLButtonElement>)
                  : {})}
              >
                <span>{f.label}</span>
                {n > 0 ? <span className="pl-notif-tab-count num">{n}</span> : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div ref={listRef} className="pl-notif-list">
        {items.length === 0 ? (
          <div className="pl-notif-empty">
            <MaestroIcon name="bell" size={20} />
            <strong>{hasWatchlist ? "Todo tranquilo" : "Sigue un partido para recibir avisos"}</strong>
            <p>
              {hasWatchlist
                ? "Te avisamos 1 hora antes de que empiecen tus partidos, cuando la casa pague más que la cuota justa y al final."
                : "Toca la campana en cualquier partido. Te avisamos antes de que empiece, si la casa paga más que la cuota justa y con el resultado."}
            </p>
            <button type="button" className="pl-notif-link" onClick={onBrowse}>
              Ver la jornada
            </button>
          </div>
        ) : shown.length === 0 ? (
          <div className="pl-notif-empty">
            <p>Nada de este tipo por ahora.</p>
          </div>
        ) : (
          shown.map((n) => {
            const group = notificationGroup(n.atIso, now);
            const header =
              group !== lastGroup ? (
                <div key={`g-${group}`} className="pl-notif-group" role="presentation">
                  {group}
                </div>
              ) : null;
            lastGroup = group;
            const unread = !readIds.has(n.id);
            const urgent = n.priority === "urgent";
            return (
              <React.Fragment key={n.id}>
                {header}
                <a
                  href={n.href}
                  className="pl-notif-row"
                  data-read={unread ? undefined : ""}
                  onClick={(e) => {
                    e.preventDefault();
                    onOpenItem(n);
                  }}
                >
                  <span className="pl-notif-ico" data-urgent={urgent ? "" : undefined} aria-hidden="true">
                    <MaestroIcon name={n.icon ?? KIND_ICON[n.kind]} size={16} />
                  </span>
                  <span className="pl-notif-body">
                    <span className="pl-notif-row-title num">
                      {unread ? <span className="sr-only">No leída. </span> : null}
                      {urgent ? <span className="sr-only">Urgente. </span> : null}
                      {n.title}
                    </span>
                    <span className="pl-notif-ctx num">
                      {n.context.lead ? <b>{n.context.lead}</b> : null}
                      {n.context.text}
                    </span>
                    <span className="pl-notif-foot">
                      <span>
                        {formatNotificationTime(n.atIso, now)}
                        {n.source ? ` · ${n.source}` : ""}
                      </span>
                      <span className="pl-notif-act">
                        {n.actionLabel}
                        <MaestroIcon name="arrowRight" size={12} />
                      </span>
                    </span>
                  </span>
                  <span className="pl-notif-side" aria-hidden="true">
                    {urgent ? <span className="pl-notif-urgent">Urgente</span> : null}
                    <span className="pl-notif-dot" />
                  </span>
                </a>
              </React.Fragment>
            );
          })
        )}
      </div>

      {items.length > 0 || onViewAll ? (
        <div className="pl-notif-bottom">
          <span className="num">{total > 0 ? `${total} sin leer` : "Todo al día"}</span>
          {onViewAll ? (
            <a
              href="/app/notifications"
              className="pl-notif-link pl-notif-view-all inline-flex items-center gap-1.5"
              onClick={(e) => {
                e.preventDefault();
                onViewAll();
              }}
            >
              <span>Ver todas</span>
              <MaestroIcon name="arrowRight" size={12} />
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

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
          <NotificationInboxPanel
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
        ) : (
          <h2 id={titleId} className="sr-only">
            Notificaciones
          </h2>
        )}
      </div>
    </>
  );
}

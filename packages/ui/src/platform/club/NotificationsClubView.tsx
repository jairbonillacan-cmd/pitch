"use client";

import React, { useMemo, useRef, useState, useTransition } from "react";
import { EditorialCard, EditorialEmptyState, EditorialTabs } from "../../components/ui/editorial-surface";
import { MaestroIcon, type MaestroIconName } from "../components/MaestroPrimitives";
import { sanitizeInternalHref } from "../navigation-helpers";
import {
  fetchInboxPage,
  markInboxServerRead,
  postNotificationsRead,
} from "../notification-inbox-store";
import {
  INBOX_FILTERS,
  formatNotificationTime,
  fromServerSocialNotification,
  notificationGroup,
  type InboxFilter,
  type NotificationGroup,
  type NotificationKind,
  type ServerSocialNotification,
} from "../notifications";
import { useOptionalPlatformActions } from "../platform-provider";

export interface NotificationsClubViewProps {
  readonly initialItems: readonly ServerSocialNotification[];
  readonly initialCursor: string | null;
  readonly initialFilter?: InboxFilter;
  readonly accountReady: boolean;
  readonly nowIso: string;
  readonly fetcher?: typeof fetch;
}

const KIND_ICON: Record<NotificationKind, MaestroIconName> = {
  partidos: "calendar",
  cuotas: "activity",
  picks: "ticket",
  comunidad: "users",
  resumen: "chart",
};

const EMPTY_COPY: Record<InboxFilter, { title: string; description: string }> = {
  all: {
    title: "Sin notificaciones por ahora",
    description: "Aquí verás tus picks calificados, alertas de mercado y la actividad de Comunidad.",
  },
  picks: {
    title: "Sin picks ni alertas recientes",
    description: "Cuando se califique un pick sellado o se dispare una alerta de mercado aparecerá aquí.",
  },
  community: {
    title: "Sin actividad en Comunidad",
    description: "Comentarios, menciones, seguidores y «me gusta» de tus publicaciones aparecerán aquí.",
  },
};

export function NotificationsClubView({
  initialItems,
  initialCursor,
  initialFilter = "all",
  accountReady,
  nowIso,
  fetcher,
}: NotificationsClubViewProps): React.JSX.Element {
  const actions = useOptionalPlatformActions();
  const [filter, setFilter] = useState<InboxFilter>(initialFilter);
  const [rows, setRows] = useState<readonly ServerSocialNotification[]>(initialItems);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [failed, setFailed] = useState(false);
  const [pending, startTransition] = useTransition();
  const requestSeqRef = useRef(0);
  const now = useMemo(() => new Date(nowIso), [nowIso]);
  const unread = rows.filter((row) => row.readAt === null).length;

  const loadPage = (nextFilter: InboxFilter, before: string | null): void => {
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    startTransition(async () => {
      const page = await fetchInboxPage(nextFilter, before, fetcher);
      if (seq !== requestSeqRef.current) return;
      if (!page) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setRows((prev) => {
        if (!before) return page.notifications;
        const seen = new Set(prev.map((item) => item.id));
        const merged = [...prev];
        for (const item of page.notifications) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            merged.push(item);
          }
        }
        return merged;
      });
      setCursor(page.nextCursor);
    });
  };

  const changeFilter = (next: string): void => {
    const nextFilter = INBOX_FILTERS.find((item) => item.id === next)?.id ?? "all";
    setFilter(nextFilter);
    setRows([]);
    setCursor(null);
    loadPage(nextFilter, null);
  };

  const markAllRead = (): void => {
    const readAt = new Date().toISOString();
    setRows((prev) => prev.map((row) => (row.readAt === null ? { ...row, readAt } : row)));
    const synced = markInboxServerRead(undefined, { force: true, ...(fetcher ? { fetcher } : {}) });
    if (!synced) void postNotificationsRead(undefined, fetcher);
    actions?.pushToast("Notificaciones marcadas como leídas.", "default");
  };

  const openRow = (row: ServerSocialNotification, href: string): void => {
    if (row.readAt === null) {
      const readAt = new Date().toISOString();
      setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, readAt } : item)));
      const synced = markInboxServerRead([row.id], { force: true, ...(fetcher ? { fetcher } : {}) });
      if (!synced) void postNotificationsRead([row.id], fetcher);
    }
    if (actions) actions.navigateTo(href);
    else if (typeof window !== "undefined") window.location.assign(href);
  };

  const handleAvisosNavClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    href: string,
  ): void => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const safeHref = sanitizeInternalHref(href);
    if (!safeHref) return;
    if (actions) {
      event.preventDefault();
      actions.navigateTo(safeHref);
    }
  };

  const avisosNav = (
    <nav
      aria-label="Centro de avisos"
      className="pl-avisos-bar flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--pl-border)]"
      data-avisos-nav="bandeja"
    >
      <div className="pl-avisos-tabs inline-flex items-center gap-1 p-[3px] rounded-[10px] border border-[var(--pl-border)] bg-[var(--pl-surface-elevated)] max-w-full overflow-x-auto">
        <a
          href="/app/notifications"
          aria-current="page"
          data-active="true"
          className="pl-avisos-tab inline-flex items-center justify-center gap-1.5 min-h-11 [@media(min-width:768px)_and_(pointer:fine)]:min-h-9 px-3.5 rounded-[7px] border border-[var(--pl-border-strong)] bg-[var(--pl-surface)] text-[var(--pl-text)] text-xs font-bold whitespace-nowrap no-underline"
          onPointerEnter={() => actions?.prefetchRoute("/app/notifications")}
          onFocus={() => actions?.prefetchRoute("/app/notifications")}
          onClick={(event) => handleAvisosNavClick(event, "/app/notifications")}
        >
          <MaestroIcon name="bell" size={14} />
          <span>Bandeja</span>
        </a>
        <a
          href="/app/alertas"
          className="pl-avisos-tab inline-flex items-center justify-center gap-1.5 min-h-11 [@media(min-width:768px)_and_(pointer:fine)]:min-h-9 px-3.5 rounded-[7px] border border-transparent bg-transparent text-[var(--pl-text-secondary)] text-xs font-semibold whitespace-nowrap no-underline hover:text-[var(--pl-text)] hover:bg-[var(--pl-surface-hover)]"
          onPointerEnter={() => actions?.prefetchRoute("/app/alertas")}
          onFocus={() => actions?.prefetchRoute("/app/alertas")}
          onClick={(event) => handleAvisosNavClick(event, "/app/alertas")}
        >
          <MaestroIcon name="alert-market" size={14} />
          <span>Mis alertas</span>
        </a>
      </div>
      <a
        href="/app/account?tab=prefs"
        className="pl-avisos-prefs-link inline-flex items-center gap-1.5 min-h-11 [@media(min-width:768px)_and_(pointer:fine)]:min-h-9 px-2.5 rounded-lg text-xs font-semibold text-[var(--pl-text-secondary)] hover:text-[var(--pl-text)] hover:bg-[var(--pl-surface-hover)] no-underline whitespace-nowrap"
        onPointerEnter={() => actions?.prefetchRoute("/app/account?tab=prefs")}
        onFocus={() => actions?.prefetchRoute("/app/account?tab=prefs")}
        onClick={(event) => handleAvisosNavClick(event, "/app/account?tab=prefs")}
      >
        <MaestroIcon name="settings" size={14} />
        <span>Canales push y correo</span>
      </a>
    </nav>
  );

  if (!accountReady) {
    return (
      <div className="pl-sf-notif-page">
        {avisosNav}
        <EditorialCard title="Notificaciones">
          <EditorialEmptyState
            title="Inicia sesión para ver tus notificaciones"
            description="Tu bandeja guarda picks calificados, alertas de mercado y actividad de Comunidad de tu cuenta."
          />
        </EditorialCard>
      </div>
    );
  }

  let lastGroup: NotificationGroup | null = null;

  return (
    <div className="pl-sf-notif-page" data-filter={filter}>
      {avisosNav}
      <header className="pl-sf-notif-head">
        <div className="pl-sf-notif-head-copy">
          <h1 className="pl-sf-notif-title">Notificaciones</h1>
          <p className="pl-sf-notif-sub num" role="status" aria-live="polite">
            {unread > 0 ? `${unread} sin leer en esta vista` : "Todo al día"}
          </p>
        </div>
        <button type="button" className="pl-sf-notif-mark" onClick={markAllRead} disabled={unread === 0}>
          <MaestroIcon name="mark-read" size={16} />
          <span>Marcar todo como leído</span>
        </button>
      </header>

      <EditorialTabs
        items={INBOX_FILTERS.map((item) => ({ id: item.id, label: item.label }))}
        value={filter}
        onChange={changeFilter}
        variant="segmented"
        ariaLabel="Filtrar notificaciones"
        className="pl-sf-notif-tabs"
      />

      <EditorialCard density="compact" className="pl-sf-notif-card">
        {failed ? (
          <p className="pl-sf-notif-error" role="alert">
            No pudimos cargar tus notificaciones. Intenta de nuevo en unos segundos.
          </p>
        ) : null}
        {rows.length === 0 && !pending ? (
          <EditorialEmptyState title={EMPTY_COPY[filter].title} description={EMPTY_COPY[filter].description} />
        ) : (
          <ol className="pl-sf-notif-list" aria-busy={pending}>
            {rows.map((row) => {
              const item = fromServerSocialNotification(row, now);
              const href = sanitizeInternalHref(item.href) ?? "/app";
              const group = notificationGroup(item.atIso, now);
              const showGroup = group !== lastGroup;
              lastGroup = group;
              const isUnread = row.readAt === null;
              return (
                <li key={row.id} className="pl-sf-notif-item">
                  {showGroup ? (
                    <p className="pl-sf-notif-group" aria-hidden="true">
                      {group}
                    </p>
                  ) : null}
                  <a
                    href={href}
                    className="pl-sf-notif-row"
                    data-unread={isUnread ? "" : undefined}
                    data-tone={row.tone ?? undefined}
                    onClick={(event) => {
                      event.preventDefault();
                      openRow(row, href);
                    }}
                  >
                    <span className="pl-sf-notif-ico" aria-hidden="true">
                      <MaestroIcon name={item.icon ?? KIND_ICON[item.kind]} size={16} />
                    </span>
                    <span className="pl-sf-notif-body">
                      <span className="pl-sf-notif-row-title">
                        {isUnread ? <span className="sr-only">No leída. </span> : null}
                        {item.title}
                      </span>
                      {item.context.text ? <span className="pl-sf-notif-ctx">{item.context.text}</span> : null}
                      <span className="pl-sf-notif-foot num">
                        <span>{formatNotificationTime(item.atIso, now)}</span>
                        <span className="pl-sf-notif-act">
                          {item.actionLabel}
                          <MaestroIcon name="arrowRight" size={12} />
                        </span>
                      </span>
                    </span>
                    <span className="pl-sf-notif-dot" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ol>
        )}
        {cursor ? (
          <div className="pl-sf-notif-more">
            <button
              type="button"
              className="pl-sf-notif-more-btn"
              disabled={pending}
              onClick={() => loadPage(filter, cursor)}
            >
              {pending ? "Cargando…" : "Cargar más"}
            </button>
          </div>
        ) : null}
      </EditorialCard>
    </div>
  );
}

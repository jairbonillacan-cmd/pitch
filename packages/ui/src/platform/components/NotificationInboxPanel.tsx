"use client";

import React, { useState } from "react";
import {
  formatNotificationTime,
  notificationGroup,
  unreadCount,
  type NotificationGroup,
  type NotificationKind,
  type PlatformNotification,
} from "../notifications";
import { handleRovingTablistKeyDown } from "../navigation-helpers";
import { MaestroIcon, type MaestroIconName } from "./MaestroPrimitives";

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
  onOpenAlerts?: () => void;
  onPrefetchHref?: (href: string) => void;
  titleId?: string;
  listRef?: React.RefObject<HTMLDivElement | null>;
}

function normalizeNotificationCopy(raw: string): string {
  return raw
    .replace(/\bla cuota justa\b/gi, (match) =>
      match[0] === "L" ? "El momio justo" : "el momio justo",
    )
    .replace(/\bcuota justa\b/gi, (match) =>
      match[0] === "C" ? "Momio justo" : "momio justo",
    );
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
  onOpenAlerts,
  onPrefetchHref,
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
                ? "Te avisamos 1 hora antes de que empiecen tus partidos, cuando la casa pague más que el momio justo y al final."
                : "Toca la campana en cualquier partido. Te avisamos antes de que empiece, si la casa paga más que el momio justo y con el resultado."}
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
                      {normalizeNotificationCopy(n.title)}
                    </span>
                    <span className="pl-notif-ctx num">
                      {n.context.lead ? <b>{normalizeNotificationCopy(n.context.lead)}</b> : null}
                      {normalizeNotificationCopy(n.context.text)}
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

      <div className="pl-notif-bottom" data-notif-footer="">
        <span className="num shrink-0">{total > 0 ? `${total} sin leer` : "Todo al día"}</span>
        <div className="inline-flex flex-wrap items-center justify-end gap-3">
          <a
            href="/app/notifications"
            className="pl-notif-link pl-notif-view-all inline-flex items-center gap-1"
            onPointerEnter={() => onPrefetchHref?.("/app/notifications")}
            onFocus={() => onPrefetchHref?.("/app/notifications")}
            onClick={(e) => {
              if (!onViewAll) return;
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onViewAll();
            }}
          >
            <span>Ver bandeja</span>
          </a>
          <a
            href="/app/alertas"
            className="pl-notif-link pl-notif-view-all inline-flex items-center gap-1"
            onPointerEnter={() => onPrefetchHref?.("/app/alertas")}
            onFocus={() => onPrefetchHref?.("/app/alertas")}
            onClick={(e) => {
              if (!onOpenAlerts) return;
              if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
              e.preventDefault();
              onOpenAlerts();
            }}
          >
            <span>Mis alertas</span>
            <MaestroIcon name="arrowRight" size={12} />
          </a>
        </div>
      </div>
    </div>
  );
}

"use client";

import React, { memo, useCallback } from "react";
import { MaestroIcon, type MaestroIconName } from "../../components/MaestroPrimitives";
import { usePlatformActions } from "../../platform-provider";

export type PicksWorkspaceSectionId = "mercados" | "jugadores" | "momios" | "resultados";

export interface PicksWorkspaceNavItem {
  readonly id: PicksWorkspaceSectionId;
  readonly label: string;
  readonly href: string;
  readonly icon: MaestroIconName;
}

export const PICKS_WORKSPACE_NAV_ITEMS: readonly PicksWorkspaceNavItem[] = [
  { id: "mercados", label: "Mercados", href: "/app/picks", icon: "target-picks" },
  { id: "jugadores", label: "Jugadores", href: "/app/props", icon: "player-props" },
  { id: "momios", label: "Momios", href: "/app/momios", icon: "chart" },
  {
    id: "resultados",
    label: "Resultados del modelo",
    href: "/app/historial",
    icon: "verified-seal",
  },
];

export interface PicksWorkspaceNavProps {
  readonly active: PicksWorkspaceSectionId;
  readonly className?: string;
}

export const PicksWorkspaceNav = memo(function PicksWorkspaceNav({
  active,
  className,
}: PicksWorkspaceNavProps): React.JSX.Element {
  const { navigateTo, prefetchRoute } = usePlatformActions();

  const handlePrefetch = useCallback(
    (item: PicksWorkspaceNavItem) => {
      if (item.id !== active) {
        prefetchRoute(item.href);
      }
    },
    [active, prefetchRoute],
  );

  const handleNavigate = useCallback(
    (event: React.MouseEvent<HTMLAnchorElement>, item: PicksWorkspaceNavItem) => {
      if (
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return;
      }
      event.preventDefault();
      if (item.id !== active) {
        navigateTo(item.href);
      }
    },
    [active, navigateTo],
  );

  return (
    <nav
      aria-label="Secciones de Picks"
      data-picks-workspace-nav=""
      className={[
        "pl-picks-ws-nav min-w-0 max-w-full border-b border-[var(--pl-border)]",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <ul className="pl-picks-ws-list pl-sf-tabs m-0 flex list-none flex-nowrap items-center gap-1 overflow-x-auto p-0 min-w-0 max-w-full">
        {PICKS_WORKSPACE_NAV_ITEMS.map((item) => {
          const isActive = item.id === active;
          return (
            <li key={item.id} className="pl-picks-ws-item shrink-0">
              <a
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                data-picks-workspace-tab={item.id}
                data-active={isActive ? "true" : undefined}
                onPointerEnter={() => handlePrefetch(item)}
                onTouchStart={() => handlePrefetch(item)}
                onFocus={() => handlePrefetch(item)}
                onClick={(event) => handleNavigate(event, item)}
                className={[
                  "pl-picks-ws-link relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap no-underline select-none",
                  "min-h-11 min-w-11 lg:min-h-9 rounded-t-md px-3 text-[0.8125rem] leading-none",
                  "transition-[background-color,color] duration-150 motion-reduce:transition-none",
                  "focus-visible:outline-2 focus-visible:outline-[var(--pl-brand)] focus-visible:-outline-offset-2",
                  isActive
                    ? "is-active bg-[var(--pl-surface-elevated)] font-bold text-[var(--pl-text)] after:content-[''] after:absolute after:inset-x-2 after:bottom-0 after:h-[2px] after:bg-[var(--pl-brand)]"
                    : "bg-transparent font-semibold text-[var(--pl-text-secondary)] hover:bg-[var(--pl-surface-hover)] hover:text-[var(--pl-text)]",
                ].join(" ")}
              >
                <MaestroIcon name={item.icon} size={14} className="pl-picks-ws-icon shrink-0" />
                <span>{item.label}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
});

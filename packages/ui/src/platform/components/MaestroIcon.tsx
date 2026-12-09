"use client";

import React from "react";
import { buildPackIconSources, usePackIconBase } from "../../pack-icon-theme";

export type MaestroNewInterfaceIconName =
  | "alert-market"
  | "alert-warning"
  | "bankroll-wallet"
  | "bracket-playoff"
  | "compare-h2h"
  | "expand-fullscreen"
  | "info-circle"
  | "live-pulse"
  | "player-props"
  | "push-void"
  | "refresh-sync"
  | "target-picks"
  | "verified-seal";

export const MAESTRO_NEW_INTERFACE_ICONS: readonly MaestroNewInterfaceIconName[] = Object.freeze([
  "alert-market",
  "alert-warning",
  "bankroll-wallet",
  "bracket-playoff",
  "compare-h2h",
  "expand-fullscreen",
  "info-circle",
  "live-pulse",
  "player-props",
  "push-void",
  "refresh-sync",
  "target-picks",
  "verified-seal",
]);

export type MaestroIconName =
  | "sparkles"
  | "lock"
  | "unlock"
  | "shield"
  | "layers"
  | "bolt"
  | "chart"
  | "users"
  | "gift"
  | "share"
  | "bell"
  | "search"
  | "check"
  | "x"
  | "trash"
  | "chevronRight"
  | "chevronLeft"
  | "grid"
  | "arrowRight"
  | "arrowLeft"
  | "calendar"
  | "flame"
  | "trophy"
  | "podium"
  | "sliders"
  | "filter"
  | "eye"
  | "copy"
  | "download"
  | "plus"
  | "minus"
  | "sun"
  | "moon"
  | "star"
  | "ticket"
  | "cpu"
  | "activity"
  | "crown"
  | "message"
  | "heart"
  | "link"
  | "users-plus"
  | "user"
  | "receipt"
  | "logout"
  | "chevronDown"
  | "dots"
  | "flag"
  | "pin"
  | "globe"
  | "stadium"
  | "command"
  | "whistle"
  | "coach"
  | "standings"
  | "all-leagues"
  | "attach-pick"
  | "notifications-unread"
  | "notifications-muted"
  | "mark-read"
  | "reply"
  | "repost"
  | "add-to-record"
  | "add-to-parlay"
  | "attach-file"
  | "bookmark"
  | "settings"
  | "responsible-play"
  | MaestroNewInterfaceIconName;

const MAESTRO_ICON_PACK_SLUGS: Readonly<Record<MaestroIconName, string>> = {
  sparkles: "sparkles",
  lock: "lock",
  unlock: "unlock",
  shield: "shield",
  layers: "layers",
  bolt: "bolt",
  chart: "chart",
  users: "users",
  gift: "gift",
  share: "share",
  bell: "bell",
  search: "search",
  check: "check",
  x: "x",
  trash: "trash",
  chevronRight: "chevron-right",
  chevronLeft: "chevron-left",
  grid: "grid",
  arrowRight: "arrow-right",
  arrowLeft: "arrow-left",
  calendar: "calendar",
  flame: "flame",
  trophy: "trophy",
  podium: "podium",
  sliders: "sliders",
  filter: "sliders",
  eye: "eye",
  copy: "copy",
  download: "download",
  plus: "plus",
  minus: "minus",
  sun: "sun",
  moon: "moon",
  star: "star",
  ticket: "ticket",
  cpu: "cpu",
  activity: "activity",
  crown: "crown",
  message: "message",
  heart: "heart",
  link: "link",
  "users-plus": "users-plus",
  user: "user",
  receipt: "receipt",
  logout: "logout",
  chevronDown: "chevron-down",
  dots: "dots",
  flag: "flag",
  pin: "pin",
  globe: "globe",
  stadium: "stadium",
  command: "command",
  whistle: "whistle",
  coach: "coach",
  standings: "standings",
  "all-leagues": "all-leagues",
  "attach-pick": "attach-pick",
  "notifications-unread": "notifications-unread",
  "notifications-muted": "notifications-muted",
  "mark-read": "mark-read",
  reply: "reply",
  repost: "repost",
  "add-to-record": "add-to-record",
  "add-to-parlay": "add-to-parlay",
  "attach-file": "attach-file",
  bookmark: "bookmark",
  settings: "settings",
  "responsible-play": "responsible-play",
  "alert-market": "alert-market",
  "alert-warning": "alert-warning",
  "bankroll-wallet": "bankroll-wallet",
  "bracket-playoff": "bracket-playoff",
  "compare-h2h": "compare-h2h",
  "expand-fullscreen": "expand-fullscreen",
  "info-circle": "info-circle",
  "live-pulse": "live-pulse",
  "player-props": "player-props",
  "push-void": "push-void",
  "refresh-sync": "refresh-sync",
  "target-picks": "target-picks",
  "verified-seal": "verified-seal",
};

export const MAESTRO_INTERFACE_PACK_SLUGS: readonly string[] = Object.freeze(
  Array.from(new Set(Object.values(MAESTRO_ICON_PACK_SLUGS))).sort(),
);

export function MaestroIcon({
  name,
  size = 16,
  className,
  style,
  label,
}: {
  readonly name: MaestroIconName;
  readonly size?: number;
  readonly className?: string;
  readonly style?: React.CSSProperties;
  readonly label?: string;
}): React.JSX.Element {
  const slug = MAESTRO_ICON_PACK_SLUGS[name];
  const iconBase = usePackIconBase();
  const sources = buildPackIconSources(iconBase, `interfaz/${slug}`);
  const accessibleLabel = label?.trim() ?? "";
  return (
    <img
      src={sources.src}
      srcSet={sources.srcSet}
      width={size}
      height={size}
      alt={accessibleLabel}
      aria-hidden={accessibleLabel ? undefined : true}
      loading="lazy"
      decoding="async"
      draggable={false}
      className={["pl-maestro-icon", "pl-pack-icon", "inline-block", "shrink-0", className].filter(Boolean).join(" ")}
      style={style}
    />
  );
}

export function LensGlowOrbs({
  primaryColor = "var(--pl-aura-1)",
  secondaryColor = "var(--pl-aura-2)",
  subtle = false,
}: {
  primaryColor?: string;
  secondaryColor?: string;
  subtle?: boolean;
}): React.JSX.Element {
  return (
    <div
      className="pl-lens-orbs pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]"
      data-subtle={subtle ? "true" : undefined}
      aria-hidden="true"
    >
      <span
        className="pl-lens-orb pl-lens-orb--primary"
        style={{ "--orb-color": primaryColor } as React.CSSProperties}
      />
      <span
        className="pl-lens-orb pl-lens-orb--secondary"
        style={{ "--orb-color": secondaryColor } as React.CSSProperties}
      />
    </div>
  );
}

"use client";

import React from "react";
import { buildPackIconSources, usePackIconBase } from "./pack-icon-theme";
import { applyThemeMode } from "./theme-controller";

export { BrandLogo } from "./brand-logo";

export type TagVariant = "default" | "ok" | "info" | "model" | "demo";

const TAG_VARIANT_ATTRS = {
  default: "pill",
  ok: "pill-success",
  info: "pill-info",
  model: "pill-model",
  demo: "pill-warning",
} as const satisfies Record<TagVariant, string>;

const TAG_VARIANT_CLASSES: Readonly<Record<TagVariant, string>> = {
  default: "border-transparent bg-secondary text-secondary-foreground",
  ok: "border-success/30 bg-success/15 text-success",
  info: "border-info/30 bg-info/15 text-info",
  model: "border-primary/30 bg-primary/15 text-primary",
  demo: "border-warning/30 bg-warning/15 text-warning",
};

export function Tag({
  variant = "default",
  dot = false,
  className = "",
  style,
  children,
}: {
  variant?: TagVariant;
  dot?: boolean;
  className?: string;
  style?: React.CSSProperties;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <span
      data-slot="badge"
      data-variant={TAG_VARIANT_ATTRS[variant]}
      className={`inline-flex w-fit shrink-0 items-center justify-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${TAG_VARIANT_CLASSES[variant]} ${className}`.trim()}
      style={style}
    >
      {dot ? <span className="dot" aria-hidden="true" /> : null}
      {children}
    </span>
  );
}

export function Panel({
  as: Component = "div",
  className = "",
  children,
  ...props
}: React.HTMLAttributes<HTMLElement> & {
  as?: "div" | "article" | "section" | "aside";
}): React.JSX.Element {
  return (
    <Component className={`panel ${className}`.trim()} {...props}>
      {children}
    </Component>
  );
}

const THEME_TOGGLE_BASE_CLASS =
  "group/button inline-flex shrink-0 cursor-pointer no-underline items-center justify-center border border-transparent bg-clip-border font-[number:var(--weight-button)] whitespace-nowrap transition-[background-color,color,border-color,transform] duration-150 outline-none select-none active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive min-h-11 min-w-11 size-11 bg-transparent text-muted-foreground hover:bg-secondary hover:text-foreground theme-btn !gap-0 p-0 text-sm focus-visible:ring-0 focus-visible:ring-offset-0";

export function ThemeToggle({ shape }: { shape?: "pill" } = {}): React.JSX.Element {
  const iconBase = usePackIconBase();
  const moonSources = buildPackIconSources(iconBase, "interfaz/moon");
  const sunSources = buildPackIconSources(iconBase, "interfaz/sun");
  const handleToggle = () => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const current = root.dataset.theme === "light" ? "light" : "dark";
    const next = current === "light" ? "dark" : "light";
    applyThemeMode(next, { persistStorage: true, syncServer: false });
  };
  const radiusClass = shape === "pill" ? "rounded-(--radius-pill)" : "rounded-md";

  return (
    <button
      data-slot="button"
      className={`${THEME_TOGGLE_BASE_CLASS} ${radiusClass}`}
      type="button"
      data-theme-toggle=""
      aria-label="Cambiar tema claro u oscuro"
      onClick={handleToggle}
    >
      <img
        src={moonSources.src}
        srcSet={moonSources.srcSet}
        width={18}
        height={18}
        alt=""
        aria-hidden={true}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="pl-maestro-icon inline-block shrink-0 icon size-5 moon"
      />
      <img
        src={sunSources.src}
        srcSet={sunSources.srcSet}
        width={18}
        height={18}
        alt=""
        aria-hidden={true}
        loading="lazy"
        decoding="async"
        draggable={false}
        className="pl-maestro-icon inline-block shrink-0 icon size-5 sun"
      />
    </button>
  );
}

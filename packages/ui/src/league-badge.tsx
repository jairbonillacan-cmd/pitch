"use client";

import React, { useRef, useState } from "react";
import { type LeagueId } from "@pitchlab/contracts/client";
import {
  getBzzoiroLeagueEmblemUrl,
  getLeagueEmblemPath,
  getOfficialEspnLeagueLogoUrl,
  hasLeagueAsset,
} from "@pitchlab/sports-assets/league-emblems";
import { useSafeEffect } from "./platform/hooks/useSafeEffect";

export function initialsFromName(name: string | undefined, fallback: string): string {
  const source = (name ?? "").trim() || fallback;
  const words = source.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (words.length === 0) return source.slice(0, 3).toUpperCase();
  if (words.length === 1) return words[0]!.slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((word) => word[0]!.toUpperCase())
    .join("");
}

const GENERIC_LEAGUE_CODES: Record<string, string> = {
  "liga-mx": "LMX",
  "premier-league": "PL",
  laliga: "LL",
  "la-liga": "LL",
  "champions-league": "UCL",
  "europa-league": "UEL",
  "conference-league": "UECL",
  mls: "MLS",
  bundesliga: "BL",
  "serie-a": "SA",
  "ligue-1": "L1",
  nfl: "NFL",
  ncaaf: "NCAA",
  nba: "NBA",
  nhl: "NHL",
  mlb: "MLB",
  "concacaf-nations": "CNL",
  "uefa-nations": "UNL",
  amistosos: "INT",
  "copa-del-mundo": "WC",
  eliminatorias: "WCQ",
  "copa-america": "CA",
  eurocopa: "EUR",
  "copa-oro": "GC",
  "copa-africana": "CAN",
  "copa-asiatica": "AFC",
};

const DARK_CONTRAST_LEAGUE_EMBLEMS: ReadonlySet<string> = new Set([
  "champions-league",
]);

export type EmblemSurface = "public" | "app";

const EmblemSurfaceContext = React.createContext<EmblemSurface>("public");

export function EmblemSurfaceProvider({
  surface,
  children,
}: {
  surface: EmblemSurface;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <EmblemSurfaceContext.Provider value={surface}>
      {children}
    </EmblemSurfaceContext.Provider>
  );
}

export function useEmblemSurface(): EmblemSurface {
  return React.useContext(EmblemSurfaceContext);
}

export interface EmblemSourceResolution {
  src: string | null;
  fallbackSrc: string | null;
  isExternal: boolean;
}

const emblemObserverCallbacks = new WeakMap<Element, () => void>();
let sharedEmblemObserver: IntersectionObserver | null = null;

function getSharedEmblemObserver(): IntersectionObserver | null {
  if (typeof IntersectionObserver === "undefined") return null;
  if (!sharedEmblemObserver) {
    sharedEmblemObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const callback = emblemObserverCallbacks.get(entry.target);
        emblemObserverCallbacks.delete(entry.target);
        sharedEmblemObserver?.unobserve(entry.target);
        callback?.();
      }
    });
  }
  return sharedEmblemObserver;
}

function unobserveEmblem(img: Element): void {
  if (emblemObserverCallbacks.delete(img)) {
    sharedEmblemObserver?.unobserve(img);
  }
}

function watchExternalEmblem(img: HTMLImageElement, fallback: () => void): () => void {
  let timer: number | undefined;
  let stopped = false;
  const stop = () => {
    stopped = true;
    unobserveEmblem(img);
    window.clearTimeout(timer);
    img.removeEventListener("load", stop);
    img.removeEventListener("error", stop);
  };
  const start = () => {
    unobserveEmblem(img);
    if (stopped || img.complete || timer !== undefined) return;
    timer = window.setTimeout(() => {
      stop();
      if (img.isConnected && !img.complete) fallback();
    }, 3000);
  };
  img.addEventListener("load", stop);
  img.addEventListener("error", stop);
  const observer = img.loading === "lazy" ? getSharedEmblemObserver() : null;
  if (observer) {
    emblemObserverCallbacks.set(img, start);
    observer.observe(img);
  } else {
    start();
  }
  return stop;
}

function markEmblemLoaded(img: HTMLImageElement): void {
  const parent = img.parentElement;
  if (parent && parent.getAttribute("data-emblem-loaded") !== "true") {
    parent.setAttribute("data-emblem-loaded", "true");
  }
}

export const EmblemGraphic = React.memo(function EmblemGraphic({
  src,
  fallbackSrc,
  kind,
  league,
  initials,
  title,
  alt,
  size,
  decorative,
  eager = false,
  lowPriority = false,
}: {
  src: string | null;
  fallbackSrc: string | null;
  kind: "team" | "league";
  league: string;
  initials: string;
  title?: string;
  alt: string;
  size: number;
  decorative: boolean;
  eager?: boolean;
  lowPriority?: boolean;
}): React.JSX.Element {
  const resolutionKey = `${src ?? ""}|${fallbackSrc ?? ""}`;
  const [failure, setFailure] = useState<{
    key: string;
    stage: "fallback" | "initials";
  } | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const stage: "primary" | "fallback" | "initials" = !src
    ? "initials"
    : failure && failure.key === resolutionKey
      ? failure.stage
      : "primary";

  const currentSrc =
    stage === "primary"
      ? src
      : stage === "fallback"
        ? fallbackSrc
        : null;

  const isCurrentExternal = Boolean(currentSrc && !currentSrc.startsWith("/"));

  const advanceFallback = () => {
    if (stage === "primary" && fallbackSrc && fallbackSrc !== src) {
      setFailure({ key: resolutionKey, stage: "fallback" });
      return;
    }
    setFailure({ key: resolutionKey, stage: "initials" });
  };

  useSafeEffect(() => {
    const img = imgRef.current;
    if (!img || !currentSrc) return;
    if (!img.complete) {
      if (isCurrentExternal) return watchExternalEmblem(img, advanceFallback);
      return;
    }
    if (
      img.naturalWidth === 0 ||
      (isCurrentExternal && (img.naturalWidth <= 1 || img.naturalHeight <= 1))
    ) {
      advanceFallback();
      return;
    }
    markEmblemLoaded(img);
  }, [currentSrc, eager, fallbackSrc, isCurrentExternal, resolutionKey, src, stage]);

  if (!currentSrc) {
    const fallbackFontSize =
      initials.length >= 3
        ? Math.max(7, Math.round(size * 0.31))
        : Math.max(8, Math.round(size * 0.38));
    return (
      <span
        className="badge badge-fallback"
        data-emblem-kind={kind}
        data-emblem-league={league}
        style={{ width: size, height: size, fontSize: fallbackFontSize, fontWeight: 700 }}
        aria-hidden={decorative ? "true" : undefined}
        role={decorative ? undefined : "img"}
        aria-label={decorative ? undefined : alt || initials}
        title={title}
      >
        {initials}
      </span>
    );
  }

  const needsDarkContrastPill =
    kind === "league" &&
    DARK_CONTRAST_LEAGUE_EMBLEMS.has(league) &&
    (isCurrentExternal || currentSrc.startsWith("/brand/official/"));
  const badgeClassName = needsDarkContrastPill
    ? [
        "badge",
        "dark:rounded-full",
        "dark:box-border",
        "dark:overflow-hidden",
        size >= 32 ? "dark:p-[4px]" : "dark:p-[2px]",
        "dark:bg-[color-mix(in_oklab,var(--canvas-light)_92%,var(--border-default))]",
        "dark:border",
        "dark:border-solid",
        "dark:border-[color-mix(in_oklab,var(--canvas-light)_45%,var(--border-default))]",
      ].join(" ")
    : "badge";

  return (
    <span
      key={currentSrc}
      className={badgeClassName}
      data-emblem-kind={kind}
      data-emblem-source={
        currentSrc.startsWith("/brand/official/")
          ? "official"
          : isCurrentExternal
            ? "external"
            : "editorial"
      }
      data-emblem-league={league}
      data-emblem-loaded={eager ? "true" : "false"}
      data-emblem-dark-pill={needsDarkContrastPill ? "true" : undefined}
      style={{ width: size, height: size }}
      aria-hidden={decorative ? "true" : undefined}
      title={title}
    >
      <img
        ref={imgRef}
        src={currentSrc}
        alt={decorative ? "" : alt}
        width={size}
        height={size}
        loading={eager ? undefined : "lazy"}
        fetchPriority={lowPriority ? "low" : undefined}
        decoding="async"
        referrerPolicy={isCurrentExternal ? "no-referrer" : undefined}
        className={needsDarkContrastPill ? "dark:w-full dark:h-full dark:[filter:none]" : undefined}
        onError={advanceFallback}
        onLoad={(event) => {
          if (
            isCurrentExternal &&
            (event.currentTarget.naturalWidth <= 1 ||
              event.currentTarget.naturalHeight <= 1)
          ) {
            advanceFallback();
            return;
          }
          markEmblemLoaded(event.currentTarget);
        }}
      />
    </span>
  );
});

function resolveLeagueEmblem(params: {
  league: string;
  logoUrl?: string | null;
  editorialOnly: boolean;
  surface: EmblemSurface;
}): EmblemSourceResolution {
  const { league, logoUrl, editorialOnly, surface } = params;
  const localSvg = hasLeagueAsset(league) ? getLeagueEmblemPath(league) : null;

  if (editorialOnly || surface !== "app") {
    return {
      src: localSvg,
      fallbackSrc: null,
      isExternal: false,
    };
  }

  if (logoUrl === null) {
    return {
      src: null,
      fallbackSrc: null,
      isExternal: false,
    };
  }

  const hasLocalSvgFallback = league === "nfl" || league === "nhl" || league === "mlb";
  const localOfficialFallback = getOfficialEspnLeagueLogoUrl(league);
  const bzzoiroUrl = getBzzoiroLeagueEmblemUrl(league);

  const cleanUrl = typeof logoUrl === "string" ? logoUrl.trim() : "";
  if (cleanUrl) {
    const resolvedFallback =
      localOfficialFallback && localOfficialFallback !== cleanUrl
        ? localOfficialFallback
        : hasLocalSvgFallback && localSvg && localSvg !== cleanUrl
          ? localSvg
          : bzzoiroUrl && bzzoiroUrl !== cleanUrl
            ? bzzoiroUrl
            : localSvg && localSvg !== cleanUrl
              ? localSvg
              : null;
    return {
      src: cleanUrl,
      fallbackSrc: resolvedFallback,
      isExternal: !cleanUrl.startsWith("/"),
    };
  }

  const officialUrl = localOfficialFallback ?? bzzoiroUrl;
  if (officialUrl) {
    const secondaryFallback =
      officialUrl === bzzoiroUrl ? (localOfficialFallback ?? localSvg) : localSvg;
    return {
      src: officialUrl,
      fallbackSrc:
        secondaryFallback && secondaryFallback !== officialUrl ? secondaryFallback : null,
      isExternal: !officialUrl.startsWith("/"),
    };
  }

  return {
    src: localSvg,
    fallbackSrc: null,
    isExternal: false,
  };
}

export const LeagueBadge = React.memo(function LeagueBadge({
  league,
  label,
  logoUrl,
  size = 24,
  decorative = false,
  editorialOnly = false,
  eager = false,
  lowPriority = false,
}: {
  league: LeagueId | string;
  label?: string;
  logoUrl?: string | null;
  size?: number;
  decorative?: boolean;
  editorialOnly?: boolean;
  eager?: boolean;
  lowPriority?: boolean;
}): React.JSX.Element {
  const surface = useEmblemSurface();
  const resolved = resolveLeagueEmblem({
    league,
    logoUrl,
    editorialOnly,
    surface,
  });
  return (
    <EmblemGraphic
      src={resolved.src}
      fallbackSrc={resolved.fallbackSrc}
      kind="league"
      league={league}
      initials={GENERIC_LEAGUE_CODES[league] ?? initialsFromName(label, league)}
      title={label}
      alt={label ?? ""}
      size={size}
      decorative={decorative}
      eager={eager}
      lowPriority={lowPriority}
    />
  );
});

"use client";

import React, { useRef, useState } from "react";
import {
  formatPercent,
  parseStrictFiniteNumber,
  type LeagueId,
  type OutcomeMarket,
} from "@pitchlab/contracts/client";
import {
  getBzzoiroLeagueEmblemUrl,
  getBzzoiroTeamEmblemUrl,
  getLeagueEmblemPath,
  getOfficialEspnLeagueLogoUrl,
  getOfficialEspnTeamLogoUrl,
  getResolvedTeamEmblem,
  hasLeagueAsset,
} from "@pitchlab/sports-assets";
import { useSafeEffect } from "./platform/hooks/useSafeEffect";

function initialsFromName(name: string | undefined, fallback: string): string {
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

export function leadIndex(ps: readonly number[]): number {
  return ps.reduce((bi, p, i) => (p > (ps[bi] ?? -1) ? i : bi), 0);
}

export function parseUserOdds(raw: string): number | null {
  const s = String(raw).trim().replace(",", ".");
  if (!s) return null;
  const v = parseStrictFiniteNumber(s);
  if (v === null) return null;
  if (/^[+-]/.test(s) && Math.abs(v) >= 100) {
    return v > 0 ? 1 + v / 100 : 1 + 100 / Math.abs(v);
  }
  return v > 1 ? v : null;
}

interface EmblemSourceResolution {
  src: string | null;
  fallbackSrc: string | null;
  isExternal: boolean;
}

function resolveBadgeEmblem(params: {
  kind: "team" | "league";
  league: string;
  slug?: string;
  logoUrl?: string | null;
  editorialOnly: boolean;
  surface: EmblemSurface;
}): EmblemSourceResolution {
  const { kind, league, slug = "", logoUrl, editorialOnly, surface } = params;
  const localSvg =
    kind === "team"
      ? getResolvedTeamEmblem(league, slug, { editorialOnly: true }).src
      : hasLeagueAsset(league)
        ? getLeagueEmblemPath(league)
        : null;

  if (editorialOnly || surface !== "app") {
    return {
      src: localSvg,
      fallbackSrc: null,
      isExternal: false,
    };
  }

  const hasLocalSvgFallback =
    league === "nfl" ||
    league === "nhl" ||
    league === "mlb";

  if (logoUrl === null) {
    return {
      src: null,
      fallbackSrc: null,
      isExternal: false,
    };
  }

  const localOfficialFallback =
    kind === "team"
      ? getOfficialEspnTeamLogoUrl(league, slug)
      : getOfficialEspnLeagueLogoUrl(league);
  const bzzoiroUrl =
    kind === "team"
      ? getBzzoiroTeamEmblemUrl(league, slug)
      : getBzzoiroLeagueEmblemUrl(league);

  const cleanUrl = typeof logoUrl === "string" ? logoUrl.trim() : "";
  if (cleanUrl) {
    const resolvedFallback =
      localOfficialFallback && localOfficialFallback !== cleanUrl
        ? localOfficialFallback
        : hasLocalSvgFallback && localSvg && localSvg !== cleanUrl
          ? localSvg
          : kind === "league" && bzzoiroUrl && bzzoiroUrl !== cleanUrl
            ? bzzoiroUrl
            : kind === "league" && localSvg && localSvg !== cleanUrl
              ? localSvg
              : null;
    return {
      src: cleanUrl,
      fallbackSrc: resolvedFallback,
      isExternal: !cleanUrl.startsWith("/"),
    };
  }

  const officialUrl =
    kind === "team"
      ? (bzzoiroUrl ?? localOfficialFallback)
      : (localOfficialFallback ?? bzzoiroUrl);

  if (officialUrl) {
    const secondaryFallback =
      officialUrl === bzzoiroUrl
        ? (localOfficialFallback ?? (hasLocalSvgFallback || kind === "league" ? localSvg : null))
        : (hasLocalSvgFallback || kind === "league" ? localSvg : null);
    return {
      src: officialUrl,
      fallbackSrc:
        secondaryFallback && secondaryFallback !== officialUrl ? secondaryFallback : null,
      isExternal: !officialUrl.startsWith("/"),
    };
  }

  return {
    src: hasLocalSvgFallback || kind === "league" ? localSvg : null,
    fallbackSrc: null,
    isExternal: false,
  };
}

function EmblemGraphic({
  resolved,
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
  resolved: EmblemSourceResolution;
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
  const resolutionKey = `${resolved.src ?? ""}|${resolved.fallbackSrc ?? ""}`;
  const [failure, setFailure] = useState<{
    key: string;
    stage: "fallback" | "initials";
  } | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const stage: "primary" | "fallback" | "initials" = !resolved.src
    ? "initials"
    : failure && failure.key === resolutionKey
      ? failure.stage
      : "primary";

  const currentSrc =
    stage === "primary"
      ? resolved.src
      : stage === "fallback"
        ? resolved.fallbackSrc
        : null;

  const isCurrentExternal = Boolean(currentSrc && !currentSrc.startsWith("/"));
  const isEmblemLoaded = Boolean(eager || (currentSrc && loadedSrc === currentSrc));

  const advanceFallback = () => {
    if (
      stage === "primary" &&
      resolved.fallbackSrc &&
      resolved.fallbackSrc !== resolved.src
    ) {
      setFailure({ key: resolutionKey, stage: "fallback" });
      return;
    }
    setFailure({ key: resolutionKey, stage: "initials" });
  };

  useSafeEffect(() => {
    const img = imgRef.current;
    if (!img || !currentSrc || !img.complete) return;
    if (
      img.naturalWidth === 0 ||
      (isCurrentExternal && (img.naturalWidth <= 1 || img.naturalHeight <= 1))
    ) {
      advanceFallback();
      return;
    }
    setLoadedSrc((prev) => (prev === currentSrc ? prev : currentSrc));
  }, [
    currentSrc,
    isCurrentExternal,
    resolutionKey,
    resolved.fallbackSrc,
    resolved.src,
    stage,
  ]);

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
        aria-hidden="true"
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
      data-emblem-loaded={isEmblemLoaded ? "true" : "false"}
      data-emblem-dark-pill={needsDarkContrastPill ? "true" : undefined}
      style={{ width: size, height: size }}
      aria-hidden={decorative ? "true" : undefined}
      title={title}
    >
      <img
        key={currentSrc}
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
          setLoadedSrc(currentSrc);
        }}
      />
    </span>
  );
}

export function TeamBadge({
  league,
  slug,
  name,
  logoUrl,
  size = 24,
  decorative = true,
  editorialOnly = false,
  eager = false,
}: {
  league: LeagueId | string;
  slug: string;
  name?: string;
  logoUrl?: string | null;
  size?: number;
  decorative?: boolean;
  editorialOnly?: boolean;
  eager?: boolean;
}): React.JSX.Element {
  const surface = useEmblemSurface();
  const resolved = resolveBadgeEmblem({
    kind: "team",
    league,
    slug,
    logoUrl,
    editorialOnly,
    surface,
  });
  return (
    <EmblemGraphic
      resolved={resolved}
      kind="team"
      league={league}
      initials={initialsFromName(name, slug)}
      title={name}
      alt={name ?? ""}
      size={size}
      decorative={decorative}
      eager={eager}
    />
  );
}

export function LeagueBadge({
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
  const resolved = resolveBadgeEmblem({
    kind: "league",
    league,
    logoUrl,
    editorialOnly,
    surface,
  });
  return (
    <EmblemGraphic
      resolved={resolved}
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
}

export function PBar({
  p,
  lead = false,
  grow = false,
}: {
  p: number;
  lead?: boolean;
  grow?: boolean;
}): React.JSX.Element {
  return (
    <div
      className={`pbar ${lead ? "lead" : ""} ${grow ? "grow" : ""}`.trim()}
      style={{ "--w": `${(p * 100).toFixed(1)}%` } as React.CSSProperties}
    >
      <span />
    </div>
  );
}

export function ProbBar({
  outcomes,
  p,
  lead = false,
}: {
  outcomes?: readonly OutcomeMarket[];
  p?: number;
  lead?: boolean;
}): React.JSX.Element {
  if (typeof p === "number") {
    return <PBar p={p} lead={lead} />;
  }
  const list = outcomes ?? [];
  return (
    <ProbSplit
      probabilities={list.map((o) => o.probability)}
      labels={list.map((o) => o.label)}
    />
  );
}

export function ProbSplit({
  outcomes,
  probabilities,
  labels,
  showLabels = false,
}: {
  outcomes?: readonly OutcomeMarket[];
  probabilities?: readonly number[];
  labels?: readonly string[];
  showLabels?: boolean;
}): React.JSX.Element {
  const ps =
    probabilities ?? (outcomes ? outcomes.map((o) => o.probability) : [0.5, 0.5]);
  const lbs =
    labels ?? (outcomes ? outcomes.map((o) => o.label) : ps.map((_, i) => `${i + 1}`));
  const li = leadIndex(ps);

  const bar = (
    <div
      className="psplit"
      role="img"
      aria-label={ps.map((p, i) => `${lbs[i] ?? ""} ${formatPercent(p, 1)}`).join(", ")}
    >
      {ps.map((p, i) => (
        <span
          key={`${lbs[i] ?? i}-${i}`}
          className={i === li ? "lead" : ""}
          style={{ flex: p }}
        />
      ))}
    </div>
  );

  if (!showLabels) return bar;

  return (
    <div className="psplit-wrap">
      {bar}
      <div className="psplit-legend" data-cols={ps.length} aria-hidden="true">
        {ps.map((p, i) => (
          <span
            key={`${lbs[i] ?? i}-legend-${i}`}
            className={i === li ? "lead" : ""}
          >
            <span className="psplit-legend-label">{lbs[i]}</span>
            <strong className="psplit-legend-value num">{formatPercent(p, 0)}</strong>
          </span>
        ))}
      </div>
    </div>
  );
}

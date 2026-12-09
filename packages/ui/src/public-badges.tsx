import React from "react";
import {
  formatPercent,
  parseStrictFiniteNumber,
  type LeagueId,
  type OutcomeMarket,
} from "@pitchlab/contracts/client";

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

function StaticEmblem({
  src,
  kind,
  league,
  initials,
  title,
  alt,
  size,
  decorative,
  eager = false,
}: {
  src: string | null | undefined;
  kind: "team" | "league";
  league: string;
  initials: string;
  title?: string;
  alt: string;
  size: number;
  decorative: boolean;
  eager?: boolean;
}): React.JSX.Element {
  const cleanSrc = typeof src === "string" ? src.trim() : "";
  if (!cleanSrc) {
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

  return (
    <span
      className="badge"
      data-emblem-kind={kind}
      data-emblem-source={cleanSrc.startsWith("/brand/official/") ? "official" : "editorial"}
      data-emblem-league={league}
      data-emblem-loaded="true"
      style={{ width: size, height: size }}
      aria-hidden={decorative ? "true" : undefined}
      title={title}
    >
      <img
        src={cleanSrc}
        alt={decorative ? "" : alt}
        width={size}
        height={size}
        loading={eager ? undefined : "lazy"}
        decoding="async"
      />
    </span>
  );
}

export function PublicTeamBadge({
  league,
  slug,
  name,
  emblemSrc,
  size = 24,
  decorative = true,
  eager = false,
}: {
  league: LeagueId | string;
  slug: string;
  name?: string;
  emblemSrc?: string | null;
  size?: number;
  decorative?: boolean;
  eager?: boolean;
}): React.JSX.Element {
  return (
    <StaticEmblem
      src={emblemSrc}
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

export function PublicLeagueBadge({
  league,
  label,
  emblemSrc,
  size = 24,
  decorative = false,
  eager = false,
}: {
  league: LeagueId | string;
  label?: string;
  emblemSrc?: string | null;
  size?: number;
  decorative?: boolean;
  eager?: boolean;
}): React.JSX.Element {
  return (
    <StaticEmblem
      src={emblemSrc}
      kind="league"
      league={league}
      initials={GENERIC_LEAGUE_CODES[league] ?? initialsFromName(label, league)}
      title={label}
      alt={label ?? ""}
      size={size}
      decorative={decorative}
      eager={eager}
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

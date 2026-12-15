"use client";

import React from "react";
import { type LeagueId } from "@pitchlab/contracts/client";
import {
  getBzzoiroTeamEmblemUrl,
  getOfficialEspnTeamLogoUrl,
  getResolvedTeamEmblem,
} from "@pitchlab/sports-assets/client";
import {
  EmblemGraphic,
  initialsFromName,
  useEmblemSurface,
  type EmblemSourceResolution,
  type EmblemSurface,
} from "./league-badge";

export {
  EmblemSurfaceProvider,
  LeagueBadge,
  useEmblemSurface,
  type EmblemSurface,
} from "./league-badge";

export {
  PBar,
  ProbBar,
  ProbSplit,
  leadIndex,
  parseUserOdds,
} from "./public-badges";

function resolveTeamEmblem(params: {
  league: string;
  slug: string;
  logoUrl?: string | null;
  editorialOnly: boolean;
  surface: EmblemSurface;
}): EmblemSourceResolution {
  const { league, slug, logoUrl, editorialOnly, surface } = params;

  if (editorialOnly || surface !== "app") {
    return {
      src: getResolvedTeamEmblem(league, slug, { editorialOnly: true }).src,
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
  const localOfficialFallback = getOfficialEspnTeamLogoUrl(league, slug);
  const localSvg = hasLocalSvgFallback
    ? getResolvedTeamEmblem(league, slug, { editorialOnly: true }).src
    : null;

  const cleanUrl = typeof logoUrl === "string" ? logoUrl.trim() : "";
  if (cleanUrl) {
    const resolvedFallback =
      localOfficialFallback && localOfficialFallback !== cleanUrl
        ? localOfficialFallback
        : localSvg && localSvg !== cleanUrl
          ? localSvg
          : null;
    return {
      src: cleanUrl,
      fallbackSrc: resolvedFallback,
      isExternal: !cleanUrl.startsWith("/"),
    };
  }

  const bzzoiroUrl = getBzzoiroTeamEmblemUrl(league, slug);
  const officialUrl = bzzoiroUrl ?? localOfficialFallback;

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

export const TeamBadge = React.memo(function TeamBadge({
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
  const resolved = resolveTeamEmblem({
    league,
    slug,
    logoUrl,
    editorialOnly,
    surface,
  });
  return (
    <EmblemGraphic
      src={resolved.src}
      fallbackSrc={resolved.fallbackSrc}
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
});

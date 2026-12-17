import "../../../club-sports-pages.css";
import "../../../editorial-primitives.css";
import "../../../referees.css";
import React, { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { COMPETITION_BY_ID, getLeagueCapability } from "@pitchlab/contracts";
import {
  RefereesClubView,
  RefereesDirectoryClubView,
} from "@pitchlab/ui/referees";
import { GenericSubpageSkeleton } from "@pitchlab/ui/route-skeletons";
import { yieldForStreamFlush } from "../../../../src/server/club-shell-viewer";
import {
  listAvailableRefereeLeaguesCached,
  loadLeagueRefereeRanking,
} from "../../../../src/server/referees";
import { PRODUCT_LEAGUES, type ProductLeague } from "../../../../src/server/snapshots";
import { getViewerAccess } from "../../../../src/server/viewer-access";

export const dynamic = "force-dynamic";

function isProductLeague(value: string): value is ProductLeague {
  return PRODUCT_LEAGUES.some((item) => item === value);
}

function isSupportedRefereeLeague(league: string): league is ProductLeague {
  if (!isProductLeague(league)) return false;
  const capability = getLeagueCapability(league);
  return capability?.sport === "football" && capability.providers.referees === true;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ league: string }>;
}): Promise<Metadata> {
  const [{ league }, access] = await Promise.all([params, getViewerAccess()]);
  const normalized = league.trim().toLowerCase();
  if (!isSupportedRefereeLeague(normalized)) {
    return { title: "Árbitros no disponibles | PitchLab" };
  }
  const leagueLabel =
    COMPETITION_BY_ID[normalized]?.label ??
    (access.fullAccess ? loadLeagueRefereeRanking(normalized)?.leagueLabel : undefined) ??
    normalized;
  return {
    title: `Árbitros · ${leagueLabel} | PitchLab`,
    description: `Árbitros de ${leagueLabel}: tarjetas amarillas y rojas, penales y faltas por partido, y qué tan estrictos son.`,
  };
}

async function LeagueRefereesStreamContent({
  league,
}: {
  league: ProductLeague;
}): Promise<React.JSX.Element> {
  await yieldForStreamFlush({ force: true, warm: false });
  const ranking = loadLeagueRefereeRanking(league);
  const availableLeagues = [...listAvailableRefereeLeaguesCached()];

  if (!ranking) {
    const leagueLabel = COMPETITION_BY_ID[league]?.label ?? league;
    return (
      <RefereesClubView
        league={league}
        title={`Árbitros · ${leagueLabel}`}
        availableLeagues={availableLeagues}
      />
    );
  }

  return (
    <RefereesDirectoryClubView
      ranking={ranking}
      availableLeagues={availableLeagues}
    />
  );
}

export default async function LeagueRefereesDirectoryPage({
  params,
}: {
  params: Promise<{ league: string }>;
}): Promise<React.JSX.Element> {
  const [{ league }, access] = await Promise.all([params, getViewerAccess()]);
  const normalized = league.trim().toLowerCase();
  if (!isSupportedRefereeLeague(normalized)) {
    notFound();
  }

  if (!access.fullAccess) {
    const leagueLabel = COMPETITION_BY_ID[normalized]?.label ?? normalized;
    return (
      <RefereesClubView
        league={normalized}
        title={`Árbitros · ${leagueLabel}`}
        availableLeagues={[]}
      />
    );
  }

  return (
    <Suspense fallback={<GenericSubpageSkeleton />}>
      <LeagueRefereesStreamContent league={normalized} />
    </Suspense>
  );
}

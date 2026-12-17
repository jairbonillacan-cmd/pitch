import "../../../../club-sports-pages.css";
import "../../../../editorial-primitives.css";
import "../../../../referees.css";
import React from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { COMPETITION_BY_ID, getLeagueCapability, parseCanonicalPublicSlug } from "@pitchlab/contracts";
import { RefereeProfileClubView, RefereesClubView } from "@pitchlab/ui/referees";
import { loadRefereeProfile } from "../../../../../src/server/referees";
import { PRODUCT_LEAGUES, type ProductLeague } from "../../../../../src/server/snapshots";
import { getViewerAccess } from "../../../../../src/server/viewer-access";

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
  params: Promise<{ league: string; refereeSlug: string }>;
}): Promise<Metadata> {
  const [{ league, refereeSlug }, access] = await Promise.all([params, getViewerAccess()]);
  const normalizedLeague = league.trim().toLowerCase();
  const normalizedSlug = refereeSlug.trim().toLowerCase();
  if (
    !isSupportedRefereeLeague(normalizedLeague) ||
    parseCanonicalPublicSlug(normalizedSlug) === null
  ) {
    return { title: "Árbitro no encontrado | PitchLab" };
  }
  if (!access.fullAccess) {
    const leagueLabel = COMPETITION_BY_ID[normalizedLeague]?.label ?? normalizedLeague;
    return {
      title: `Árbitros · ${leagueLabel} | PitchLab`,
      description: `Tarjetas y faltas por partido de los árbitros de ${leagueLabel}, con el Pase PitchLab Ultra.`,
    };
  }
  const profile = loadRefereeProfile(normalizedSlug, normalizedLeague);
  if (!profile || profile.primaryLeague !== normalizedLeague) {
    return { title: "Árbitro no encontrado | PitchLab" };
  }
  return {
    title: `${profile.name} · Árbitro ${profile.primaryLeagueLabel} | PitchLab`,
    description: `${profile.name} en ${profile.primaryLeagueLabel}: tarjetas por partido, qué tan estricto es, sus partidos recientes y los jugadores que más amonesta.`,
  };
}

export default async function RefereeDetailProfilePage({
  params,
}: {
  params: Promise<{ league: string; refereeSlug: string }>;
}): Promise<React.JSX.Element> {
  const [{ league, refereeSlug }, access] = await Promise.all([params, getViewerAccess()]);
  const normalizedLeague = league.trim().toLowerCase();
  const normalizedSlug = refereeSlug.trim().toLowerCase();

  if (
    !isSupportedRefereeLeague(normalizedLeague) ||
    parseCanonicalPublicSlug(normalizedSlug) === null
  ) {
    notFound();
  }

  if (!access.fullAccess) {
    const leagueLabel = COMPETITION_BY_ID[normalizedLeague]?.label ?? normalizedLeague;
    return (
      <RefereesClubView
        league={normalizedLeague}
        title={`Árbitros · ${leagueLabel}`}
        availableLeagues={[]}
      />
    );
  }

  const profile = loadRefereeProfile(normalizedSlug, normalizedLeague);
  if (!profile || profile.primaryLeague !== normalizedLeague) {
    notFound();
  }

  return <RefereeProfileClubView profile={profile} />;
}

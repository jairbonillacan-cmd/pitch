import "../public-surfaces.css";
import "../auth-surfaces.css";
import "../native-controls.css";
import "../login-motion.css";
import React from "react";
import type { Metadata } from "next";
import { OnboardingSurfaceV4 } from "@pitchlab/ui/auth";
import { PlatformClientBridge } from "../../src/client/platform-client-bridge";
import { loadPublicPlatformState } from "../../src/server/platform-data";
import { hasPublicSessionCookie } from "../../src/server/public-session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Configura tu perfil · PitchLab",
  description:
    "Elige tus ligas prioritarias, perfil de riesgo y formato de momios en PitchLab.",
  robots: { index: false, follow: false },
};

export default async function OnboardingPage(): Promise<React.JSX.Element> {
  const [state, hasSession] = await Promise.all([
    loadPublicPlatformState(),
    hasPublicSessionCookie(),
  ]);

  const onboardingLeagues = state.dataset.leagues.map((lg) => ({
    league: lg.league,
    label: lg.label,
    logoUrl: lg.logoUrl,
    sport: lg.sport,
    season: lg.season,
    roundLabel: lg.roundLabel,
    generatedAt: lg.generatedAt,
    totalGames: lg.totalGames,
    upcomingCount: lg.upcomingCount,
    finishedCount: lg.finishedCount,
    activeInWindow: lg.activeInWindow,
    standings: [],
  }));

  return (
    <PlatformClientBridge
      dataset={{
        ...state.dataset,
        leagues: onboardingLeagues,
        games: [],
        teams: [],
        playerProps: [],
      }}
      initialRole={state.initialRole}
      allowRoleSimulation={state.allowRoleSimulation}
      accountsEnabled={state.accountsEnabled}
      viewerVia={state.viewerVia}
      paymentMode={state.paymentMode}
      serverMonth1NoCardMode={state.serverMonth1NoCardMode}
      viewerIdentity={state.viewerIdentity}
    >
      <OnboardingSurfaceV4 hasSession={hasSession} />
    </PlatformClientBridge>
  );
}

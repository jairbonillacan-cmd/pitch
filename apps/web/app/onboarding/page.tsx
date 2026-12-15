import "../public-surfaces.css";
import "../auth-surfaces.css";
import "../native-controls.css";
import "../login-motion.css";
import React from "react";
import type { Metadata } from "next";
import { OnboardingSurfaceV4 } from "@pitchlab/ui/onboarding";
import { AuthNavBridge } from "../../src/client/auth-nav-bridge";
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
  }));

  return (
    <AuthNavBridge accountsEnabled={state.accountsEnabled}>
      <OnboardingSurfaceV4
        hasSession={hasSession}
        leagues={onboardingLeagues}
        accountsEnabled={state.accountsEnabled}
        hasAccountSession={Boolean(state.viewerIdentity)}
        isServerRedactedForVisitor={Boolean(state.dataset.isServerRedactedForVisitor)}
        viewerRole={state.initialRole}
      />
    </AuthNavBridge>
  );
}

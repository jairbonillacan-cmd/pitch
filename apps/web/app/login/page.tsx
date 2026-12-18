import "../auth-surfaces.css";
import "../login-motion.css";
import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LoginSurfaceV4 } from "@pitchlab/ui/login";
import { LoginPreviewPanel } from "@pitchlab/ui/login-preview";
import { AuthNavBridge } from "../../src/client/auth-nav-bridge";
import { authPageRedirect } from "../../src/server/auth-page";
import { sanitizeNextPath } from "../../src/server/beta-auth";
import { accountsEnabled } from "../../src/server/runtime-flags";
import { getViewerAccess } from "../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Entra a PitchLab",
  description: "Lo más probable de cada partido, con su momio justo.",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{
    next?: string;
    paso?: string;
    ref?: string;
    invite?: string;
    code?: string;
  }>;
}): Promise<React.JSX.Element> {
  const { next, ref, invite, code, paso } = await searchParams;
  const destination = authPageRedirect("login", paso, next, await getViewerAccess());
  if (destination) redirect(destination);
  const nextPath = sanitizeNextPath(next);
  const initialPromoCode = (ref ?? invite ?? code ?? "").trim();
  const isAccountsEnabled = accountsEnabled();
  const { loadLoginPreviewData } = await import("../../src/server/public-site-data");
  const previewData = await loadLoginPreviewData();

  const previewSlot = previewData.primaryCard ? (
    <LoginPreviewPanel
      primaryCard={previewData.primaryCard}
      secondaryCard={previewData.secondaryCard}
    />
  ) : null;

  return (
    <AuthNavBridge accountsEnabled={isAccountsEnabled}>
      <LoginSurfaceV4
        accountsEnabled={isAccountsEnabled}
        initialStep={paso === "confirmado" ? "confirmed" : paso === "vencido" ? "expired" : undefined}
        nextPath={nextPath}
        initialPromoCode={initialPromoCode}
        previewSlot={previewSlot}
      />
    </AuthNavBridge>
  );
}

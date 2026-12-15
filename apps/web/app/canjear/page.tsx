import "../public-surfaces.css";
import "../auth-surfaces.css";
import React from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { normalizeCouponCode, validateCouponPreview } from "@pitchlab/db";
import { CanjearCouponView, type CouponPreviewState } from "@pitchlab/ui/canjear";
import { AuthNavBridge } from "../../src/client/auth-nav-bridge";
import { accountsEnabled } from "../../src/server/platform-data";
import { serverDb } from "../../src/server/session-user";
import { COUPON_ERROR_COPY } from "../../src/server/transfer-helpers";
import { getViewerAccess } from "../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canjear cupón · PitchLab",
  description: "Activa tu suscripción de Pase PitchLab Ultra con tu código de cupón.",
  robots: { index: false, follow: false },
};

export default async function PublicCanjearPage({
  searchParams,
}: {
  searchParams: Promise<{ codigo?: string | string[]; code?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const sp = await searchParams;
  const raw = Array.isArray(sp.codigo)
    ? sp.codigo[0]
    : sp.codigo ?? (Array.isArray(sp.code) ? sp.code[0] : sp.code) ?? "";
  const cleanCode = raw.trim() ? normalizeCouponCode(raw) : "";

  const access = await getViewerAccess();
  const nextClubUrl = cleanCode
    ? `/app/canjear?codigo=${encodeURIComponent(cleanCode)}`
    : "/app/canjear";

  if (access.via === "account") {
    if (!access.signupComplete) {
      redirect(`/signup?paso=2&via=cuenta&next=${encodeURIComponent(nextClubUrl)}`);
    }
    redirect(nextClubUrl);
  }

  const isAccountsEnabled = accountsEnabled();
  let initialPreview: CouponPreviewState | null = null;
  if (cleanCode) {
    try {
      const db = serverDb();
      if (db) {
        const res = await validateCouponPreview(db, { code: cleanCode, userId: null });
        initialPreview = res.valid
          ? {
              valid: true,
              coupon: {
                code: res.coupon.code,
                days: res.coupon.days,
                maxRedemptions: res.coupon.maxRedemptions,
                expiresAtIso: res.coupon.expiresAt ? res.coupon.expiresAt.toISOString() : null,
                isTransferCoupon: res.coupon.isTransferCoupon,
                isPersonal: res.coupon.isPersonal,
              },
            }
          : {
              valid: false,
              reason: res.reason,
              error: COUPON_ERROR_COPY[res.reason]?.message ?? "Cupón no disponible.",
              coupon: res.coupon
                ? {
                    code: res.coupon.code,
                    days: res.coupon.days,
                    maxRedemptions: res.coupon.maxRedemptions,
                    expiresAtIso: res.coupon.expiresAt ? res.coupon.expiresAt.toISOString() : null,
                    isTransferCoupon: res.coupon.isTransferCoupon,
                    isPersonal: res.coupon.isPersonal,
                  }
                : null,
            };
      }
    } catch (err) {
      void err;
    }
  }

  return (
    <AuthNavBridge accountsEnabled={isAccountsEnabled}>
      <CanjearCouponView
        mode="public"
        initialCode={cleanCode}
        initialPreview={initialPreview}
        accountsEnabled={isAccountsEnabled}
        hasAccountSession={false}
        hasSession={access.fullAccess}
      />
    </AuthNavBridge>
  );
}

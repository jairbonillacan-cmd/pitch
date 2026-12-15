import React from "react";
import type { Metadata } from "next";
import { normalizeCouponCode, validateCouponPreview } from "@pitchlab/db";
import { CanjearCouponView, type CouponPreviewState } from "@pitchlab/ui/canjear";
import { serverDb } from "../../../src/server/session-user";
import { COUPON_ERROR_COPY } from "../../../src/server/transfer-helpers";
import { getViewerAccountUserId } from "../../../src/server/viewer-access";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Canjear cupón · PitchLab",
  description: "Activa tu suscripción o suma días de Pase PitchLab Ultra con tu código de cupón.",
};

export default async function ClubCanjearPage({
  searchParams,
}: {
  searchParams: Promise<{ codigo?: string | string[]; code?: string | string[] }>;
}): Promise<React.JSX.Element> {
  const sp = await searchParams;
  const raw = Array.isArray(sp.codigo)
    ? sp.codigo[0]
    : sp.codigo ?? (Array.isArray(sp.code) ? sp.code[0] : sp.code) ?? "";
  const cleanCode = raw.trim() ? normalizeCouponCode(raw) : "";

  let initialPreview: CouponPreviewState | null = null;
  if (cleanCode && process.env.DATABASE_URL) {
    try {
      const db = serverDb(process.env.DATABASE_URL);
      if (db) {
        const accountUserId = await getViewerAccountUserId();
        const res = await validateCouponPreview(db, {
        code: cleanCode,
        userId: accountUserId,
      });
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
            coupon:
              res.reason === "cuenta_distinta" || !res.coupon
                ? null
                : {
                    code: res.coupon.code,
                    days: res.coupon.days,
                    maxRedemptions: res.coupon.maxRedemptions,
                    expiresAtIso: res.coupon.expiresAt ? res.coupon.expiresAt.toISOString() : null,
                    isTransferCoupon: res.coupon.isTransferCoupon,
                    isPersonal: res.coupon.isPersonal,
                  },
          };
      }
    } catch (err) {
      void err;
    }
  }

  return (
    <CanjearCouponView
      mode="club"
      initialCode={cleanCode}
      initialPreview={initialPreview}
    />
  );
}

import type { CouponErrorReason } from "@pitchlab/db";
import type { AdminTransferRequestItem } from "@pitchlab/db";
import { serializeTransferRequest } from "./member-plan";
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ParsedReceiptFields {
  originBank?: string | null;
  reportedAmountCentavosMxn?: number | null;
  receiptReference?: string | null;
  payerName?: string | null;
  transferDate?: string | null;
  userNote?: string | null;
}
export function serializeAdminTransferRequest(row: AdminTransferRequestItem) {
  return {
    ...serializeTransferRequest(row),
    userId: row.userId,
    userEmail: row.userEmail,
    userHandle: row.userHandle,
    userDisplayName: row.userDisplayName,
    adminNotes: row.adminNotes ?? null,
    entitlementGrantId: row.entitlementGrantId ?? null,
    issuedCouponCode: row.issuedCouponCode ?? null,
  };
}
export const COUPON_ERROR_COPY: Record<CouponErrorReason, { status: number; message: string }> = {
  no_existe: {
    status: 404,
    message: "No encontramos ese código. Revisa que esté bien escrito (sin espacios ni caracteres extra).",
  },
  inactivo: {
    status: 410,
    message: "Este cupón fue desactivado por el equipo de PitchLab.",
  },
  vencido: {
    status: 410,
    message: "La vigencia de este cupón ya terminó.",
  },
  agotado: {
    status: 409,
    message: "Este cupón es de un solo uso y ya fue canjeado (o alcanzó su límite máximo de canjes).",
  },
  ya_canjeado: {
    status: 409,
    message: "Ya canjeaste este cupón en tu cuenta.",
  },
  cuenta_distinta: {
    status: 403,
    message:
      "Este cupón personal está ligado a otra cuenta. Inicia sesión con el correo que realizó la transferencia.",
  },
};

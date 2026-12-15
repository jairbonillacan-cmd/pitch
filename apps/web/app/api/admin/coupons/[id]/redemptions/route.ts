import { NextResponse } from "next/server";
import { z } from "zod";
import { listCouponRedemptionsAdmin } from "@pitchlab/db";
import {
  invalidInputResponse,
  parseBoundedLimit,
  withAdminMutation,
  type AdminMutationContext,
} from "../../../../../../src/server/api-guards";
import { UUID_RE } from "../../../../../../src/server/transfer-helpers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ADMIN_LIST_LIMIT = 40;
const couponIdSchema = z.string().trim().regex(UUID_RE);

export const GET = withAdminMutation(
  { bucket: "admin-coupons-redemptions", allowGet: true, limit: 60 },
  async ({ request, params, user }: AdminMutationContext<{ id: string }>) => {
    const parsedId = couponIdSchema.safeParse(params.id);
    if (!parsedId.success) {
      return invalidInputResponse("INVALID_COUPON_ID", "Cupón inválido.");
    }

    const limit = parseBoundedLimit(request, MAX_ADMIN_LIST_LIMIT, MAX_ADMIN_LIST_LIMIT, {
      requireInteger: true,
    });
    const rows = await listCouponRedemptionsAdmin(user.db, parsedId.data, limit);
    const boundedRows = rows.slice(0, limit);

    return NextResponse.json({
      redemptions: boundedRows.map((r) => ({
        ...r,
        createdAtIso: r.createdAt.toISOString(),
      })),
    });
  },
);

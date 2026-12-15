import { NextResponse } from "next/server";
import {
  adminOverview,
  FLAG_MONTH1_NO_CARD,
  getAdminFunnelSummary,
  getBoolFlag,
  listTipsterCodes,
} from "@pitchlab/db";
import { parseBoundedLimit, withAdminMutation } from "../../../../src/server/api-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ADMIN_LIST_LIMIT = 40;

export const GET = withAdminMutation(
  { bucket: "admin-overview", allowGet: true, limit: 60 },
  async ({ request, user }) => {
    const now = new Date();
    const limit = parseBoundedLimit(request, MAX_ADMIN_LIST_LIMIT, MAX_ADMIN_LIST_LIMIT, {
      requireInteger: true,
    });
    const [overview, tipsters, month1NoCardMode, funnel] = await Promise.all([
      adminOverview(user.db),
      listTipsterCodes(user.db),
      getBoolFlag(user.db, FLAG_MONTH1_NO_CARD, true),
      getAdminFunnelSummary(user.db, now, 30),
    ]);
    return NextResponse.json({
      overview,
      tipsters: tipsters.slice(0, limit),
      month1NoCardMode,
      funnel,
    });
  },
);

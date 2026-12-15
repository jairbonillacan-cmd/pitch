import { NextResponse } from "next/server";
import { listAdminAuditLogs } from "@pitchlab/db";
import { parseBoundedLimit, withAdminMutation } from "../../../../src/server/api-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ADMIN_LIST_LIMIT = 40;

export const GET = withAdminMutation(
  { bucket: "admin-audit", allowGet: true, limit: 60 },
  async ({ request, user }) => {
    const limit = parseBoundedLimit(request, MAX_ADMIN_LIST_LIMIT, MAX_ADMIN_LIST_LIMIT, {
      requireInteger: true,
    });
    const entries = await listAdminAuditLogs(user.db, limit);
    return NextResponse.json({ entries });
  },
);

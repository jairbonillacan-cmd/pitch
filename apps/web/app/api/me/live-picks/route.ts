import { NextResponse } from "next/server";
import { parseBoundedLimit, withSessionRead } from "../../../../src/server/api-guards";
import {
  loadUserLiveTrackedPicks,
  MAX_LIVE_TRACKED_PICKS,
} from "../../../../src/server/live-pick-tracker";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withSessionRead(
  {
    bucket: "me-live-picks",
    allowBeta: false,
    watermark: true,
    cacheControl: "private, no-store",
  },
  async ({ request, user, access }) => {
    const url = new URL(request.url);
    const limit = parseBoundedLimit(
      url.searchParams.get("limit"),
      MAX_LIVE_TRACKED_PICKS,
      MAX_LIVE_TRACKED_PICKS,
    );
    const payload = await loadUserLiveTrackedPicks(user.db, user.userId, {
      limit,
      fullAccess: access.fullAccess,
    });
    return NextResponse.json(payload);
  },
);

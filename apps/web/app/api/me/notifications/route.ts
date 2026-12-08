import { NextResponse } from "next/server";
import { parseStrictFiniteNumber } from "@pitchlab/contracts";
import { isInboxNotificationFilter, listSocialNotifications } from "@pitchlab/db";
import { withSessionRead } from "../../../../src/server/api-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOTIFICATIONS_LIMIT_MAX = 40;
const ISO_CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;

function parseBeforeCursor(raw: string | null): Date | null {
  if (raw === null || !ISO_CURSOR.test(raw)) return null;
  const parsed = new Date(raw);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

export const GET = withSessionRead(
  {
    bucket: "me-notifications-read",
    limit: 60,
    windowMs: 60_000,
    allowBeta: false,
  },
  async ({ request, user }) => {
    const params = new URL(request.url).searchParams;
    const rawLimit = params.get("limit");
    const parsedLimit = rawLimit === null ? null : parseStrictFiniteNumber(rawLimit);
    const limit =
      parsedLimit !== null && parsedLimit >= 1
        ? Math.min(Math.trunc(parsedLimit), NOTIFICATIONS_LIMIT_MAX)
        : NOTIFICATIONS_LIMIT_MAX;
    const rawFilter = params.get("filter");
    const filter = isInboxNotificationFilter(rawFilter) ? rawFilter : "all";
    const before = parseBeforeCursor(params.get("before"));
    const notifications = await listSocialNotifications(user.db, user.userId, limit, { filter, before });
    const last = notifications.length === limit ? notifications[notifications.length - 1] : undefined;
    return NextResponse.json({ notifications, nextCursor: last ? last.createdAt : null });
  },
);

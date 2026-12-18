import { NextResponse } from "next/server";
import { parseStrictFiniteNumber } from "@pitchlab/contracts";
import { isInboxNotificationFilter, listSocialNotifications } from "@pitchlab/db";
import { withSessionRead } from "../../../../src/server/api-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NOTIFICATIONS_LIMIT_MAX = 40;
const ISO_CURSOR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/;
const SUB_MS_CURSOR = /\.\d{4,6}Z$/;
const UUID_CURSOR = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseBeforeCursor(raw: string | null): { before: Date | string | null; beforeId: string | null } {
  if (raw === null) return { before: null, beforeId: null };
  const [isoPart, idPart, extra] = raw.split("|");
  if (extra !== undefined || !isoPart || !ISO_CURSOR.test(isoPart)) return { before: null, beforeId: null };
  const secondPrefix = isoPart.slice(0, 19);
  const parsedSecond = new Date(`${secondPrefix}Z`);
  if (!Number.isFinite(parsedSecond.getTime()) || parsedSecond.toISOString() !== `${secondPrefix}.000Z`) {
    return { before: null, beforeId: null };
  }
  const parsed = new Date(isoPart);
  if (!Number.isFinite(parsed.getTime())) return { before: null, beforeId: null };
  const beforeValue: Date | string = SUB_MS_CURSOR.test(isoPart) ? isoPart : parsed;
  if (idPart !== undefined) {
    if (!UUID_CURSOR.test(idPart)) return { before: null, beforeId: null };
    return { before: beforeValue, beforeId: idPart };
  }
  return { before: beforeValue, beforeId: null };
}

export const GET = withSessionRead(
  {
    bucket: "me-notifications-read",
    limit: 60,
    windowMs: 60_000,
    allowBeta: false,
  },
  async ({ request, user, access }) => {
    const params = new URL(request.url).searchParams;
    const rawLimit = params.get("limit");
    const parsedLimit = rawLimit === null ? null : parseStrictFiniteNumber(rawLimit);
    const limit =
      parsedLimit !== null && parsedLimit >= 1
        ? Math.min(Math.trunc(parsedLimit), NOTIFICATIONS_LIMIT_MAX)
        : NOTIFICATIONS_LIMIT_MAX;
    const rawFilter = params.get("filter");
    const filter = isInboxNotificationFilter(rawFilter) ? rawFilter : "all";
    const { before, beforeId } = parseBeforeCursor(params.get("before"));
    const notifications = await listSocialNotifications(user.db, user.userId, limit, {
      filter,
      before,
      beforeId,
      includeMarketAlerts: access.fullAccess,
    });
    const last = notifications.length === limit ? notifications[notifications.length - 1] : undefined;
    const nextCursor = last ? `${last.cursorCreatedAt ?? last.createdAt}|${last.id}` : null;
    return NextResponse.json({ notifications, nextCursor });
  },
);

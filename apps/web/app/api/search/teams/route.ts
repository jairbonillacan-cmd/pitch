import { NextResponse } from "next/server";
import { parseBoundedLimit, withSessionRead } from "../../../../src/server/api-guards";
import { searchTeamsDirectory } from "../../../../src/server/player-search";
import { sanitizeQueryText } from "../../../../src/server/query-params";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 24;

export const GET = withSessionRead(
  {
    bucket: "search-teams",
    allowBetaPin: true,
    watermark: true,
    resourceKey: ({ request }) =>
      sanitizeQueryText(new URL(request.url).searchParams.get("q"), 80).toLowerCase() || null,
    cacheControl: "private, no-store",
  },
  ({ request }) => {
    const url = new URL(request.url);
    const q = sanitizeQueryText(url.searchParams.get("q"), 80);
    const limit = parseBoundedLimit(url.searchParams.get("limit"), DEFAULT_LIMIT, MAX_LIMIT, {
      rounding: "round",
    });
    if (q.length < 2) {
      return NextResponse.json({ items: [] });
    }
    return NextResponse.json({ items: searchTeamsDirectory(q, limit) });
  },
);

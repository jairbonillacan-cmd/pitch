import { NextResponse } from "next/server";
import { parseBoundedLimit, withSessionRead } from "../../../../src/server/api-guards";
import { searchPlayersDirectory } from "../../../../src/server/player-search";
import { sanitizeQueryText } from "../../../../src/server/query-params";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 40;

export const GET = withSessionRead(
  {
    bucket: "search-players",
    allowBetaPin: true,
    watermark: true,
    resourceKey: ({ request }) =>
      sanitizeQueryText(new URL(request.url).searchParams.get("q"), 80).toLowerCase() || null,
    cacheControl: "private, no-store",
  },
  ({ request }) => {
    const url = new URL(request.url);
    const q = sanitizeQueryText(url.searchParams.get("q"), 80);
    const league = sanitizeQueryText(url.searchParams.get("league"), 64) || null;
    const team = sanitizeQueryText(url.searchParams.get("team"), 120) || null;
    const limit = parseBoundedLimit(url.searchParams.get("limit"), DEFAULT_LIMIT, MAX_LIMIT, {
      rounding: "round",
    });

    if (q.length < 2) {
      return NextResponse.json({ items: [] });
    }

    const items = searchPlayersDirectory(q, { league, teamSlug: team, limit });
    return NextResponse.json({ items });
  },
);

import { NextResponse } from "next/server";
import {
  validateSafeId,
  withSessionRead,
  type SessionReadContext,
} from "../../../../../src/server/api-guards";
import { loadPickEvidenceLabData } from "../../../../../src/server/platform-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type PickLabParams = { pickId: string };

export const GET = withSessionRead(
  {
    bucket: "picks-lab",
    limit: 60,
    allowBetaPin: true,
    watermark: true,
    cacheControl: "private, no-store",
    resourceKey: ({ params }: { request: Request; params: PickLabParams }) =>
      validateSafeId(params.pickId, 220) ?? "invalid",
  },
  async ({ params, access }: SessionReadContext<PickLabParams>) => {
    const pickId = validateSafeId(params.pickId, 220);
    if (!pickId) {
      return NextResponse.json(
        { ok: false, error: "not_found" },
        {
          status: 404,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    }

    const payload = await loadPickEvidenceLabData(pickId, access.fullAccess);
    if (!payload) {
      return NextResponse.json(
        { ok: false, error: "not_found" },
        {
          status: 404,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    }

    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "private, no-store",
      },
    });
  },
);

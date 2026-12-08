import { NextResponse } from "next/server";
import { createSanitizedErrorPayload } from "@pitchlab/contracts";
import { blockSocialUser, listBlockedSocialUsers, SOCIAL_BLOCK_LIMITS } from "@pitchlab/db";
import { z } from "zod";
import { readBoundedJson, withMemberMutation, withSessionRead } from "../../../../src/server/api-guards";
import { reasonResponse } from "../../../../src/server/social";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2_048;

const BlockPayloadSchema = z
  .object({
    handle: z
      .string()
      .max(40)
      .transform((value) => value.replace(/^@/, "").trim().toLowerCase())
      .refine((value) => /^[a-z][a-z0-9_]{2,19}$/.test(value), "invalid_handle"),
  })
  .strict();

export const GET = withSessionRead(
  {
    bucket: "social-blocks-read",
    limit: 60,
    windowMs: 60_000,
    allowBeta: false,
  },
  async ({ user }) => {
    const blocked = await listBlockedSocialUsers(user.db, user.userId, SOCIAL_BLOCK_LIMITS.pageMax);
    return NextResponse.json({ blocked });
  },
);

export const POST = withMemberMutation(
  {
    bucket: "social-blocks-write",
    limit: 20,
    windowMs: 60_000,
    requireJson: true,
  },
  async ({ request, user }) => {
    const raw = await readBoundedJson(request, MAX_BODY_BYTES);
    const parsed = BlockPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      const err = createSanitizedErrorPayload("INVALID_INPUT", "Usuario inválido.");
      return NextResponse.json({ ok: false, error: err.message, code: err.code }, { status: 400 });
    }
    const result = await blockSocialUser(user.db, user.userId, parsed.data.handle);
    if (!result.ok) {
      return reasonResponse(
        result.reason === "propio" ? "propio_bloqueo" : result.reason === "limite" ? "limite_bloqueos" : result.reason,
      );
    }
    return NextResponse.json({ ok: true, blocked: result.user }, { status: result.created ? 201 : 200 });
  },
);

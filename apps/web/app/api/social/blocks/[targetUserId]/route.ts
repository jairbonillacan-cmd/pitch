import { NextResponse } from "next/server";
import { createSanitizedErrorPayload } from "@pitchlab/contracts";
import { unblockSocialUser } from "@pitchlab/db";
import { z } from "zod";
import { withMemberMutation, type MemberMutationContext } from "../../../../../src/server/api-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type BlockTargetParams = { targetUserId: string };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const BlockTargetParamSchema = z
  .object({
    targetUserId: z.string().regex(UUID_RE),
  })
  .strict();

export const DELETE = withMemberMutation(
  {
    bucket: "social-blocks-delete",
    limit: 30,
    windowMs: 60_000,
    requireJson: false,
  },
  async ({ params, user }: MemberMutationContext<BlockTargetParams>) => {
    const parsedParams = BlockTargetParamSchema.safeParse(params);
    if (!parsedParams.success) {
      const err = createSanitizedErrorPayload("INVALID_INPUT", "Usuario inválido.");
      return NextResponse.json({ ok: false, error: err.message, code: err.code }, { status: 400 });
    }
    const result = await unblockSocialUser(user.db, user.userId, parsedParams.data.targetUserId);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: "Ese usuario no está bloqueado." }, { status: 404 });
    }
    return result.removed
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ ok: false, error: "Ese usuario no está bloqueado." }, { status: 404 });
  },
);

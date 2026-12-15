import { NextResponse } from "next/server";
import { z } from "zod";
import {
  FLAG_AI_ENABLED,
  FLAG_MONTH1_NO_CARD,
  FLAG_TIPSTER_PAYOUTS,
  recordAdminAudit,
  setBoolFlag,
} from "@pitchlab/db";
import {
  invalidInputResponse,
  readJsonBody,
  withAdminMutation,
} from "../../../../src/server/api-guards";
import { invalidateMonth1FlagCache } from "../../../../src/server/platform-data";
import { trialHashes } from "../../../../src/server/signup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const EDITABLE_FLAG_KEYS = [FLAG_MONTH1_NO_CARD, FLAG_TIPSTER_PAYOUTS, FLAG_AI_ENABLED] as const;

const updateFlagBodySchema = z
  .object({
    key: z.enum(EDITABLE_FLAG_KEYS),
    value: z.boolean(),
  })
  .strict();

export const POST = withAdminMutation(
  { bucket: "admin-flags", limit: 30 },
  async ({ request, user }) => {
    const rawBody = await readJsonBody(request);
    const parsed = updateFlagBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return invalidInputResponse("INVALID_FLAG", "Bandera no editable");
    }

    await setBoolFlag(user.db, parsed.data.key, parsed.data.value, user.userId);
    if (parsed.data.key === FLAG_MONTH1_NO_CARD) {
      invalidateMonth1FlagCache();
    }
    const { ipSubnetHash } = trialHashes(request.headers, process.env.BETTER_AUTH_SECRET ?? "");
    await recordAdminAudit(user.db, {
      actorUserId: user.userId,
      actorEmail: user.email,
      action: "flag.set",
      targetKey: parsed.data.key,
      payloadJson: { value: parsed.data.value },
      ipSubnetHash,
    });
    return NextResponse.json({ key: parsed.data.key, value: parsed.data.value });
  },
);

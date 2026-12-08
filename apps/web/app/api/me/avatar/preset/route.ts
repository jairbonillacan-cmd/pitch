import { NextResponse } from "next/server";
import { AVATAR_PRESET_IDS, isAvatarPresetRef } from "@pitchlab/contracts";
import { setMemberAvatarPreset } from "@pitchlab/db";
import { z } from "zod";
import { readBoundedJson, withMemberMutation } from "../../../../../src/server/api-guards";
import { getAvatarUploader, isAvatarStorageEnabled } from "../../../../../src/server/avatar-storage";
import { logSecurityEvent } from "../../../../../src/server/safe-logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_024;

const AvatarPresetPayloadSchema = z
  .object({
    presetId: z.enum(AVATAR_PRESET_IDS),
  })
  .strict();

export const PUT = withMemberMutation(
  { bucket: "me-avatar-preset", limit: 20, windowMs: 60_000, requireJson: true },
  async ({ request, user }) => {
    const raw = await readBoundedJson(request, MAX_BODY_BYTES);
    const parsed = AvatarPresetPayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json({ error: "preset_invalido" }, { status: 400 });
    }
    const saved = await setMemberAvatarPreset(user.db, user.userId, parsed.data.presetId);
    if (saved.status === "invalid") {
      return NextResponse.json({ error: "preset_invalido" }, { status: 400 });
    }
    if (saved.status === "missing") {
      return NextResponse.json({ error: "perfil_no_encontrado" }, { status: 404 });
    }
    if (saved.previousAvatarUrl && !isAvatarPresetRef(saved.previousAvatarUrl) && isAvatarStorageEnabled()) {
      const uploader = getAvatarUploader();
      if (uploader.remove) {
        try {
          await uploader.remove(saved.previousAvatarUrl);
        } catch (err) {
          logSecurityEvent("warn", "avatar_previous_remove_failed", { userId: user.userId, error: err });
        }
      }
    }
    return NextResponse.json({ avatarUrl: saved.avatarUrl, avatarPreset: saved.avatarPreset });
  },
);

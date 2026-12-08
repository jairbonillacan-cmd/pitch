import type { DbExecutor } from "./client";
import { notifications, type PlatformNotificationMeta } from "./schema";
import type { PlatformNotificationKind } from "./social";

export const PLATFORM_NOTIFICATION_LIMITS = {
  titleMax: 90,
  bodyMax: 180,
  hrefMax: 160,
  dedupeKeyMin: 4,
  dedupeKeyMax: 160,
} as const;

const CONTROL_CHARS = new RegExp("[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069]", "g");
const SAFE_HREF = /^\/app(?:\/[A-Za-z0-9._~\-/]*)?(?:\?[A-Za-z0-9._~\-=&%]*)?$/;
const TONES: readonly NonNullable<PlatformNotificationMeta["tone"]>[] = ["won", "lost", "void", "alert"];

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const clean = value.replace(CONTROL_CHARS, " ").replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export function sanitizePlatformNotificationHref(value: unknown): string {
  if (typeof value !== "string") return "/app";
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > PLATFORM_NOTIFICATION_LIMITS.hrefMax) return "/app";
  if (trimmed.includes("//") || trimmed.includes("..")) return "/app";
  return SAFE_HREF.test(trimmed) ? trimmed : "/app";
}

export function sanitizePlatformNotificationMeta(input: PlatformNotificationMeta): PlatformNotificationMeta | null {
  const title = cleanText(input.title, PLATFORM_NOTIFICATION_LIMITS.titleMax);
  const body = cleanText(input.body, PLATFORM_NOTIFICATION_LIMITS.bodyMax);
  if (!title) return null;
  const href = sanitizePlatformNotificationHref(input.href);
  const tone = input.tone && TONES.includes(input.tone) ? input.tone : undefined;
  return tone ? { title, body, href, tone } : { title, body, href };
}

export function normalizeNotificationDedupeKey(value: string): string | null {
  const clean = value.replace(CONTROL_CHARS, "").trim();
  if (clean.length < PLATFORM_NOTIFICATION_LIMITS.dedupeKeyMin) return null;
  return clean.slice(0, PLATFORM_NOTIFICATION_LIMITS.dedupeKeyMax);
}

export interface CreatePlatformNotificationInput {
  readonly userId: string;
  readonly kind: PlatformNotificationKind;
  readonly dedupeKey: string;
  readonly meta: PlatformNotificationMeta;
  readonly now?: Date;
}

export type CreatePlatformNotificationResult =
  | { readonly ok: true; readonly created: boolean }
  | { readonly ok: false; readonly reason: "invalid_meta" | "invalid_dedupe_key" };

export async function createPlatformNotification(
  db: DbExecutor,
  input: CreatePlatformNotificationInput,
): Promise<CreatePlatformNotificationResult> {
  const meta = sanitizePlatformNotificationMeta(input.meta);
  if (!meta) return { ok: false, reason: "invalid_meta" };
  const dedupeKey = normalizeNotificationDedupeKey(input.dedupeKey);
  if (!dedupeKey) return { ok: false, reason: "invalid_dedupe_key" };
  const inserted = await db
    .insert(notifications)
    .values({
      userId: input.userId,
      kind: input.kind,
      actorUserId: null,
      meta,
      dedupeKey,
      ...(input.now ? { createdAt: input.now } : {}),
    })
    .onConflictDoNothing()
    .returning({ id: notifications.id });
  return { ok: true, created: inserted.length > 0 };
}

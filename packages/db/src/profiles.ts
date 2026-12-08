import { and, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "./billing";
import { authAccount, tipsterProfiles, userPreferences, users } from "./schema";
import { checkHandleFormat, isHandleAvailable, isHandleConflict } from "./signup";

const publicFields = {
  displayName: users.displayName,
  handle: users.handle,
  bio: users.bio,
  avatarUrl: users.avatarUrl,
  xUsername: users.xUsername,
  joinedAt: users.createdAt,
};

const memberFields = { ...publicFields, xLinkedAt: users.xLinkedAt, publicProfile: users.publicProfile };

export async function publicProfileByHandle(db: Db, rawHandle: string) {
  const check = checkHandleFormat(rawHandle);
  if (!check.ok) return null;
  const [profile] = await db
    .select({ ...publicFields, isTipster: sql<boolean>`${tipsterProfiles.userId} is not null` })
    .from(users)
    .leftJoin(tipsterProfiles, and(eq(tipsterProfiles.userId, users.id), eq(tipsterProfiles.isActive, true)))
    .where(
      and(
        eq(users.handle, check.handle),
        isNotNull(users.authUserId),
        eq(users.isAdult, true),
        eq(users.publicProfile, true),
      ),
    );
  return profile ?? null;
}

export async function memberProfile(db: Db, userId: string) {
  const [profile] = await db.select(memberFields).from(users).where(eq(users.id, userId));
  return profile ?? null;
}

interface ProfileChanges {
  displayName?: string;
  handle?: string;
  bio?: string | null;
  publicProfile?: boolean;
}

export async function updateMemberProfile(db: Db, userId: string, changes: ProfileChanges) {
  if (changes.handle && !(await isHandleAvailable(db, changes.handle, userId))) {
    return { status: "taken" } as const;
  }
  try {
    return await db.transaction(async (tx) => {
      const [profile] = await tx.update(users).set(changes).where(eq(users.id, userId)).returning(memberFields);
      if (!profile) return { status: "missing" } as const;
      if (changes.publicProfile !== undefined) {
        await tx
          .insert(userPreferences)
          .values({
            userId,
            showInRanking: changes.publicProfile,
            publicRecordVisible: changes.publicProfile,
            updatedAt: new Date(),
          })
          .onConflictDoUpdate({
            target: userPreferences.userId,
            set: {
              showInRanking: changes.publicProfile,
              publicRecordVisible: changes.publicProfile,
              updatedAt: new Date(),
            },
          });
      }
      return { status: "saved", profile } as const;
    });
  } catch (error) {
    if (isHandleConflict(error)) return { status: "taken" } as const;
    throw error;
  }
}

export async function disconnectX(db: Db, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const [profile] = await tx.update(users)
      .set({ xUsername: null, xLinkedAt: null })
      .where(eq(users.id, userId))
      .returning({ authUserId: users.authUserId });
    if (!profile?.authUserId) return;
    await tx.delete(authAccount).where(and(eq(authAccount.userId, profile.authUserId), eq(authAccount.providerId, "twitter")));
  });
}

export async function setMemberAvatarUrl(
  db: Db,
  userId: string,
  avatarUrl: string | null,
): Promise<{ status: "saved"; previousAvatarUrl: string | null; avatarUrl: string | null } | { status: "missing" }> {
  return db.transaction(async (tx) => {
    const [prev] = await tx.select({ avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, userId));
    if (!prev) return { status: "missing" } as const;
    const [updated] = await tx
      .update(users)
      .set({ avatarUrl, avatarPreset: null })
      .where(eq(users.id, userId))
      .returning({ avatarUrl: users.avatarUrl });
    if (!updated) return { status: "missing" } as const;
    return {
      status: "saved",
      previousAvatarUrl: prev.avatarUrl,
      avatarUrl: updated.avatarUrl,
    } as const;
  });
}

const AVATAR_PRESET_ID_PATTERN = /^pl-(0[1-9]|1[0-2])$/;

export function isStoredAvatarPresetRef(value: string | null | undefined): boolean {
  return typeof value === "string" && value.startsWith("preset:") && AVATAR_PRESET_ID_PATTERN.test(value.slice(7));
}

export async function setMemberAvatarPreset(
  db: Db,
  userId: string,
  presetId: string,
): Promise<
  | { status: "saved"; previousAvatarUrl: string | null; avatarUrl: string; avatarPreset: string }
  | { status: "missing" }
  | { status: "invalid" }
> {
  if (!AVATAR_PRESET_ID_PATTERN.test(presetId)) return { status: "invalid" };
  const ref = `preset:${presetId}`;
  return db.transaction(async (tx) => {
    const [prev] = await tx.select({ avatarUrl: users.avatarUrl }).from(users).where(eq(users.id, userId));
    if (!prev) return { status: "missing" } as const;
    const [updated] = await tx
      .update(users)
      .set({ avatarUrl: ref, avatarPreset: presetId })
      .where(eq(users.id, userId))
      .returning({ avatarUrl: users.avatarUrl });
    if (!updated) return { status: "missing" } as const;
    return {
      status: "saved",
      previousAvatarUrl: prev.avatarUrl,
      avatarUrl: ref,
      avatarPreset: presetId,
    } as const;
  });
}

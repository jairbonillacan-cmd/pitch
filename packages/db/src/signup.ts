import { createHash } from "node:crypto";
import { and, countDistinct, eq, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { grantDays, type Db } from "./billing";
import { withDbTransaction } from "./client";
import { entitlementGrants, referralGrants, subscriptions, tipsterAttributions, tipsterProfiles, trialFingerprints, users } from "./schema";
import { ensureUserSpeiReference } from "./transfers";
const STRICT_CANONICAL_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;
function parseStrictDbNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? (raw === 0 ? 0 : raw) : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!STRICT_CANONICAL_NUMBER_RE.test(trimmed)) return null;
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? (parsed === 0 ? 0 : parsed) : null;
  }
  return null;
}
export const TRIAL_M1_DAYS = 7;
export const MIN_SIGNUP_AGE = 18;
export const SIGNUP_CONSENT_VERSION = "2026-11-11";
export const MAX_TRIALS_PER_DEVICE = 2;
export const MAX_TRIALS_PER_SUBNET_24H = 3;
export const HANDLE_PATTERN = /^[a-z][a-z0-9_]{2,19}$/;

export const RESERVED_HANDLES: ReadonlySet<string> = new Set([
  "admin", "administrador", "api", "app", "ayuda", "cuenta", "entrar", "help", "login",
  "me", "mod", "moderador", "null", "pitchlab", "pitch_lab", "precio", "registro", "root",
  "signup", "soporte", "staff", "support", "system", "tipstar", "tipster", "undefined", "yo",
  "andres_l", "carlos_quant", "diego_tactico", "jair_founder", "luis_f", "mariana_t",
  "paola_c", "rodrigo_p", "socio_pl", "sofia_nfl", "valeria_g",
]);
export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}
export type HandleCheck = { ok: true; handle: string } | { ok: false; reason: "formato" | "reservado" };
export function checkHandleFormat(raw: string): HandleCheck {
  const handle = normalizeHandle(raw);
  if (!HANDLE_PATTERN.test(handle)) return { ok: false, reason: "formato" };
  if (RESERVED_HANDLES.has(handle)) return { ok: false, reason: "reservado" };
  return { ok: true, handle };
}
export async function isHandleAvailable(db: Db, handle: string, exceptUserId?: string): Promise<boolean> {
  const where = exceptUserId
    ? and(sql`lower(${users.handle}) = ${handle}`, ne(users.id, exceptUserId))
    : sql`lower(${users.handle}) = ${handle}`;
  const [row] = await db.select({ id: users.id }).from(users).where(where);
  return !row;
}
export function isHandleConflict(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const databaseError = "cause" in error ? error.cause : error;
  if (!databaseError || typeof databaseError !== "object" || !("code" in databaseError)) return false;
  if (databaseError.code !== "23505") return false;
  const constraint = "constraint_name" in databaseError ? databaseError.constraint_name :
    "constraint" in databaseError ? databaseError.constraint : null;
  return constraint === "users_handle_unique";
}
export async function suggestHandle(db: Db, base: string): Promise<string> {
  const ascii = base
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split("@")[0]!
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .replace(/_+$/, "")
    .slice(0, 16);
  const stem = ascii.length >= 3 ? ascii : `socio${ascii}`;
  for (let i = 0; i < 20; i += 1) {
    const candidate = i === 0 ? stem : `${stem.slice(0, 16)}${i + 1}`;
    if (checkHandleFormat(candidate).ok && (await isHandleAvailable(db, candidate))) return candidate;
  }
  return `${stem.slice(0, 12)}${Math.floor(1000 + Math.random() * 9000)}`;
}
function cleanHandleToken(raw: string): string {
  return raw.replace(/[^a-z0-9]/g, "");
}
function addCandidate(list: string[], seen: Set<string>, raw: string): void {
  const clean = raw
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^[^a-z]+/, "")
    .replace(/_+/g, "_")
    .replace(/_+$/, "")
    .slice(0, 20);
  if (!clean || seen.has(clean)) return;
  if (!checkHandleFormat(clean).ok) return;
  seen.add(clean);
  list.push(clean);
}
export function buildHandleCandidates(bases: readonly string[], limit = 24): string[] {
  const max = Math.max(1, Math.min(60, Math.floor(limit)));
  const primary: string[] = [];
  const seen = new Set<string>();
  const fallbackStems: string[] = [];
  for (const rawBase of bases) {
    const trimmed = rawBase.trim();
    if (!trimmed) continue;
    const local = trimmed.includes("@") ? (trimmed.split("@")[0] ?? "").split("+")[0] ?? "" : trimmed;
    const ascii = local.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const tokens = ascii.split(/[^a-z0-9]+/).map(cleanHandleToken).filter(Boolean);
    if (tokens.length === 0) continue;

    const first = tokens[0] ?? "";
    const last = tokens[tokens.length - 1] ?? "";
    const letterFirst = first.replace(/^[^a-z]+/, "");
    const letterLast = last.replace(/^[^a-z]+/, "");
    if (tokens.length >= 2 && letterFirst.length > 0 && letterLast.length > 0) {
      addCandidate(primary, seen, `${letterFirst}_${letterLast}`);
      if (letterFirst.length >= 3) addCandidate(primary, seen, letterFirst);
      addCandidate(primary, seen, `${letterFirst[0]}_${letterLast}`);
      addCandidate(primary, seen, `${letterFirst}${letterLast}`);
      addCandidate(primary, seen, `${letterFirst[0]}${letterLast}`);
      addCandidate(primary, seen, `${letterFirst}_${letterLast[0]}`);
    } else if (tokens.length === 1) {
      if (letterFirst.length >= 3) {
        addCandidate(primary, seen, letterFirst);
      } else {
        fallbackStems.push(`socio${tokens[0] ?? ""}`);
      }
    } else {
      const joined = tokens.join("_").replace(/^[^a-z]+/, "");
      fallbackStems.push(joined.length >= 3 ? joined : `socio${tokens.join("")}`);
    }
    if (primary.length >= max) break;
  }
  if (primary.length === 0) {
    for (const stem of fallbackStems) {
      if (primary.length >= max) break;
      addCandidate(primary, seen, stem);
    }
  }
  if (primary.length === 0) {
    addCandidate(primary, seen, "socio");
  }
  const result = [...primary];
  const suffixBases = primary.slice(0, 4);
  for (let num = 2; num <= 25 && result.length < max; num += 1) {
    const suffix = String(num);
    for (const stem of suffixBases) {
      if (result.length >= max) break;
      const head = stem.slice(0, 20 - suffix.length).replace(/_+$/, "");
      addCandidate(result, seen, `${head}${suffix}`);
    }
  }
  return result.slice(0, max);
}
export async function suggestHandles(
  db: Db,
  bases: readonly string[],
  count = 3,
  options?: { exceptUserId?: string },
): Promise<string[]> {
  const target = Math.floor(count);
  if (target <= 0) return [];
  const capped = Math.min(10, target);
  const candidates = buildHandleCandidates(bases, Math.max(24, capped * 8));
  const takenRows =
    candidates.length > 0
      ? await db
          .select({ handle: users.handle })
          .from(users)
          .where(
            options?.exceptUserId
              ? and(inArray(sql`lower(${users.handle})`, candidates), ne(users.id, options.exceptUserId))
              : inArray(sql`lower(${users.handle})`, candidates),
          )
      : [];
  const taken = new Set(
    takenRows.map((row) => row.handle?.toLowerCase()).filter((h): h is string => Boolean(h)),
  );
  const chosen: string[] = [];
  const pickedSet = new Set<string>();
  for (const candidate of candidates) {
    if (!taken.has(candidate) && !pickedSet.has(candidate)) {
      chosen.push(candidate);
      pickedSet.add(candidate);
      if (chosen.length >= capped) return chosen;
    }
  }

  const baseStem = (candidates[0] ?? "socio").slice(0, 12).replace(/_+$/, "") || "socio";
  for (let attempt = 0; attempt < 24 && chosen.length < capped; attempt += 1) {
    const candidate = `${baseStem}${Math.floor(1000 + Math.random() * 9000)}`;
    if (
      !pickedSet.has(candidate) &&
      checkHandleFormat(candidate).ok &&
      (await isHandleAvailable(db, candidate, options?.exceptUserId))
    ) {
      chosen.push(candidate);
      pickedSet.add(candidate);
    }
  }
  return chosen;
}
export function cleanDisplayName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 40 ? name : null;
}
export const sha256Hex = (value: string): string => createHash("sha256").update(value).digest("hex");
export function ageFromIsoDate(iso: string, today: Date): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const [y, mo, d] = [Number.parseInt(m[1], 10), Number.parseInt(m[2], 10), Number.parseInt(m[3], 10)];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  let age = today.getUTCFullYear() - y;
  const beforeBirthday =
    today.getUTCMonth() < mo - 1 || (today.getUTCMonth() === mo - 1 && today.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}
export interface CompleteSignupInput {
  userId: string;
  displayName: string;
  handle: string;
  birthDate: string;
  termsVersion: string;
  analyticsConsent: boolean;
  marketingConsent: boolean;
  referralCode?: string | null;
  trial: null | {
    canonicalEmail: string;
    provider: "google" | "email" | null;
    deviceFpHash: string;
    ipSubnetHash: string;
    unknownDevice?: boolean;
    unknownSubnet?: boolean;
    turnstileRayId?: string | null;
  };
  now: Date;
}
export type CompleteSignupResult =
  | { ok: true; trial: "concedida" | "ya_usada" | "apagada"; referral: "registrado" | "ninguno" }
  | {
      ok: false;
      reason:
        | "fecha_invalida"
        | "menor_de_edad"
        | "sin_terminos"
        | "nombre_invalido"
        | "usuario_invalido"
        | "usuario_reservado"
        | "usuario_ocupado";
    };
export async function completeSignup(db: Db, input: CompleteSignupInput): Promise<CompleteSignupResult> {
  const age = ageFromIsoDate(input.birthDate, input.now);
  if (age === null || age > 120) return { ok: false, reason: "fecha_invalida" };
  if (age < MIN_SIGNUP_AGE) return { ok: false, reason: "menor_de_edad" };
  if (!input.termsVersion.trim()) return { ok: false, reason: "sin_terminos" };
  const displayName = cleanDisplayName(input.displayName);
  if (!displayName) return { ok: false, reason: "nombre_invalido" };
  const handleCheck = checkHandleFormat(input.handle);
  if (!handleCheck.ok) {
    return { ok: false, reason: handleCheck.reason === "reservado" ? "usuario_reservado" : "usuario_invalido" };
  }
  try {
    return await withDbTransaction(db, async (tx): Promise<CompleteSignupResult> => {
      const [current] = await tx
        .select({
          birthDate: users.birthDate,
          referralCode: users.referralCode,
          isAdult: users.isAdult,
          handle: users.handle,
          termsAcceptedAt: users.termsAcceptedAt,
        })
        .from(users)
        .where(eq(users.id, input.userId))
        .for("update");
      if (!current) return { ok: false, reason: "fecha_invalida" };
      if (current.isAdult && current.handle && current.termsAcceptedAt) {
        const [fingerprint] = input.trial
          ? await tx
              .select({ userId: trialFingerprints.userId, decision: trialFingerprints.decision })
              .from(trialFingerprints)
              .where(eq(trialFingerprints.canonicalEmailSha256, sha256Hex(input.trial.canonicalEmail)))
          : [];
        const trial = fingerprint
          ? fingerprint.userId === input.userId && fingerprint.decision === "granted"
            ? "concedida"
            : "ya_usada"
          : "apagada";
        return { ok: true, trial, referral: "ninguno" };
      }
      if (!(await isHandleAvailable(tx, handleCheck.handle, input.userId))) {
        return { ok: false, reason: "usuario_ocupado" };
      }
      await tx.update(users)
        .set({
          displayName,
          handle: handleCheck.handle,
          birthDate: current.birthDate ?? input.birthDate,
          isAdult: true,
          termsVersion: input.termsVersion,
          termsAcceptedAt: input.now,
          analyticsConsent: input.analyticsConsent,
          marketingConsent: input.marketingConsent,
        })
        .where(eq(users.id, input.userId));
      await ensureUserSpeiReference(tx, input.userId);
      const referral = await attributeReferral(tx, input.userId, input.referralCode, current.referralCode);
      return grantSignupTrial(tx, input, referral);
    });
  } catch (error) {
    if (isHandleConflict(error)) return { ok: false, reason: "usuario_ocupado" };
    throw error;
  }
}

async function grantSignupTrial(
  db: Db,
  input: CompleteSignupInput,
  referral: "registrado" | "ninguno",
): Promise<CompleteSignupResult> {
  if (!input.trial) return { ok: true, trial: "apagada", referral };
  const emailSha = sha256Hex(input.trial.canonicalEmail);
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`trial:${emailSha}`})::bigint)`);
  if (!input.trial.unknownDevice && input.trial.deviceFpHash) {
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`trial_dev:${input.trial.deviceFpHash}`})::bigint)`);
  }
  const [seen] = await db
    .select({ userId: trialFingerprints.userId, decision: trialFingerprints.decision })
    .from(trialFingerprints)
    .where(eq(trialFingerprints.canonicalEmailSha256, emailSha));
  if (seen) {
    if (seen.userId !== input.userId || seen.decision !== "granted") {
      return { ok: true, trial: "ya_usada", referral };
    }
  } else {
    if (!input.trial.unknownDevice && input.trial.deviceFpHash) {
      const [devRow] = await db
        .select({ n: countDistinct(trialFingerprints.userId) })
        .from(trialFingerprints)
        .where(
          and(
            eq(trialFingerprints.deviceFpHash, input.trial.deviceFpHash),
            eq(trialFingerprints.decision, "granted"),
            ne(trialFingerprints.userId, input.userId),
          ),
        );
      if ((parseStrictDbNumber(devRow?.n) ?? 0) >= MAX_TRIALS_PER_DEVICE) {
        await db
          .insert(trialFingerprints)
          .values({
            userId: input.userId,
            canonicalEmail: input.trial.canonicalEmail,
            canonicalEmailSha256: emailSha,
            oauthProvider: input.trial.provider,
            deviceFpHash: input.trial.deviceFpHash,
            ipSubnetHash: input.trial.ipSubnetHash,
            turnstileRayId: input.trial.turnstileRayId ?? null,
            trialPhase: "month1_no_card",
            decision: "denied_duplicate_device",
            createdAt: input.now,
          })
          .onConflictDoNothing({ target: trialFingerprints.canonicalEmailSha256 });
        return { ok: true, trial: "ya_usada", referral };
      }
    }
    if (!input.trial.unknownSubnet && input.trial.ipSubnetHash) {
      const since24h = new Date(input.now.getTime() - 24 * 3_600_000);
      const [subRow] = await db
        .select({ n: countDistinct(trialFingerprints.userId) })
        .from(trialFingerprints)
        .where(
          and(
            eq(trialFingerprints.ipSubnetHash, input.trial.ipSubnetHash),
            eq(trialFingerprints.decision, "granted"),
            gte(trialFingerprints.createdAt, since24h),
            ne(trialFingerprints.userId, input.userId),
          ),
        );
      if ((parseStrictDbNumber(subRow?.n) ?? 0) >= MAX_TRIALS_PER_SUBNET_24H) {
        await db
          .insert(trialFingerprints)
          .values({
            userId: input.userId,
            canonicalEmail: input.trial.canonicalEmail,
            canonicalEmailSha256: emailSha,
            oauthProvider: input.trial.provider,
            deviceFpHash: input.trial.deviceFpHash,
            ipSubnetHash: input.trial.ipSubnetHash,
            turnstileRayId: input.trial.turnstileRayId ?? null,
            trialPhase: "month1_no_card",
            decision: "denied_subnet_rate",
            createdAt: input.now,
          })
          .onConflictDoNothing({ target: trialFingerprints.canonicalEmailSha256 });
        return { ok: true, trial: "ya_usada", referral };
      }
    }
    const inserted = await db
      .insert(trialFingerprints)
      .values({
        userId: input.userId,
        canonicalEmail: input.trial.canonicalEmail,
        canonicalEmailSha256: emailSha,
        oauthProvider: input.trial.provider,
        deviceFpHash: input.trial.deviceFpHash,
        ipSubnetHash: input.trial.ipSubnetHash,
        turnstileRayId: input.trial.turnstileRayId ?? null,
        trialPhase: "month1_no_card",
        decision: "granted",
        createdAt: input.now,
      })
      .onConflictDoNothing({ target: trialFingerprints.canonicalEmailSha256 })
      .returning({ id: trialFingerprints.id });
    if (!inserted.length) return { ok: true, trial: "ya_usada", referral };
  }
  await grantDays(db, {
    userId: input.userId,
    sourceKind: "trial_m1_nocard",
    days: TRIAL_M1_DAYS,
    idempotencyKey: `trial_m1:${input.userId}`,
    now: input.now,
  });
  return { ok: true, trial: "concedida", referral };
}
async function attributeReferral(
  db: Db,
  userId: string,
  rawCode: string | null | undefined,
  ownCode: string | null,
): Promise<"registrado" | "ninguno"> {
  const code = (rawCode ?? "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,24}$/.test(code) || code === ownCode) return "ninguno";
  const [host] = await db.select({ id: users.id }).from(users).where(eq(users.referralCode, code));
  if (!host) return attributeTipster(db, userId, code);
  if (host.id === userId) return "ninguno";
  const inserted = await db
    .insert(referralGrants)
    .values({ referrerUserId: host.id, referredUserId: userId, referralCodeUsed: code, status: "trial_started" })
    .onConflictDoNothing({ target: referralGrants.referredUserId })
    .returning({ id: referralGrants.id });
  return inserted.length ? "registrado" : "ninguno";
}
async function attributeTipster(db: Db, userId: string, code: string): Promise<"registrado" | "ninguno"> {
  const [tipster] = await db
    .select({ userId: tipsterProfiles.userId, isActive: tipsterProfiles.isActive })
    .from(tipsterProfiles)
    .where(eq(sql`upper(${tipsterProfiles.promoCode})`, code));
  if (!tipster || !tipster.isActive || tipster.userId === userId) return "ninguno";
  const inserted = await db
    .insert(tipsterAttributions)
    .values({ tipsterUserId: tipster.userId, referredUserId: userId, promoCodeUsed: code, status: "trial_5d" })
    .onConflictDoNothing({ target: tipsterAttributions.referredUserId })
    .returning({ id: tipsterAttributions.id });
  return inserted.length ? "registrado" : "ninguno";
}
export async function signupCompleted(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.isAdult, true),
        isNotNull(users.handle),
        isNotNull(users.termsAcceptedAt),
      ),
    );
  return Boolean(row);
}
export interface ViewerProfile {
  handle: string | null;
  displayName: string | null;
  email: string;
  referralCode: string | null;
  avatarUrl: string | null;
}
export async function viewerProfile(db: Db, userId: string): Promise<ViewerProfile | null> {
  const [row] = await db
    .select({
      handle: users.handle,
      displayName: users.displayName,
      email: users.email,
      referralCode: users.referralCode,
      avatarUrl: users.avatarUrl,
    })
    .from(users)
    .where(eq(users.id, userId));
  return row ?? null;
}

export interface ViewerAccessSnapshot {
  readonly userId: string;
  readonly signupComplete: boolean;
  readonly hasActivePass: boolean;
  readonly isTipster: boolean;
  readonly profile: ViewerProfile;
}

const ACTIVE_SUB_STATUSES: ReadonlySet<string> = new Set([
  "active",
  "trialing_card",
  "trialing_no_card",
]);

export async function loadViewerAccessByAuthUserId(
  db: Db,
  authUserId: string,
  now: Date = new Date(),
): Promise<ViewerAccessSnapshot | null> {
  const [row] = await db
    .select({
      id: users.id,
      handle: users.handle,
      displayName: users.displayName,
      email: users.email,
      referralCode: users.referralCode,
      avatarUrl: users.avatarUrl,
      isAdult: users.isAdult,
      termsAcceptedAt: users.termsAcceptedAt,
      grantEndsAt: sql<Date | string | null>`(SELECT max(${entitlementGrants.endsAt}) FROM ${entitlementGrants} WHERE ${entitlementGrants.userId} = ${users.id} AND ${entitlementGrants.revokedAt} IS NULL)`,
      subStatus: subscriptions.status,
      subPeriodEnd: subscriptions.currentPeriodEnd,
      subGraceUntil: subscriptions.graceUntil,
      tipsterActive: tipsterProfiles.isActive,
    })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(tipsterProfiles, eq(tipsterProfiles.userId, users.id))
    .where(eq(users.authUserId, authUserId))
    .limit(1);

  if (!row) return null;

  const candidates: number[] = [];
  if (row.grantEndsAt) {
    const t = new Date(row.grantEndsAt).getTime();
    if (Number.isFinite(t)) candidates.push(t);
  }
  if (row.subStatus && ACTIVE_SUB_STATUSES.has(row.subStatus) && row.subPeriodEnd) {
    const t = new Date(row.subPeriodEnd).getTime();
    if (Number.isFinite(t)) candidates.push(t);
  }
  if (row.subStatus === "past_due_grace" && row.subGraceUntil) {
    const t = new Date(row.subGraceUntil).getTime();
    if (Number.isFinite(t)) candidates.push(t);
  }
  const bestMs = candidates.length > 0 ? Math.max(...candidates) : null;
  const hasActivePass = bestMs !== null && bestMs > now.getTime();
  const signupComplete = Boolean(
    row.isAdult === true && row.handle !== null && row.termsAcceptedAt !== null,
  );

  return {
    userId: row.id,
    signupComplete,
    hasActivePass,
    isTipster: row.tipsterActive === true,
    profile: {
      handle: row.handle,
      displayName: row.displayName,
      email: row.email,
      referralCode: row.referralCode,
      avatarUrl: row.avatarUrl,
    },
  };
}

export interface ReferralHostInfo {
  referrerUserId: string;
  referrerEmail: string;
  referrerDisplayName: string | null;
}
export async function findFriendReferrerForUser(
  db: Db,
  referredUserId: string,
): Promise<ReferralHostInfo | null> {
  const [row] = await db
    .select({
      referrerUserId: users.id,
      referrerEmail: users.email,
      referrerDisplayName: users.displayName,
    })
    .from(referralGrants)
    .innerJoin(users, eq(users.id, referralGrants.referrerUserId))
    .where(eq(referralGrants.referredUserId, referredUserId))
    .limit(1);
  return row ?? null;
}

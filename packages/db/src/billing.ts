import { and, count, eq, gt, gte, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import {
  entitlementGrants,
  referralGrants,
  subscriptions,
  tipsterAttributions,
  tipsterCommissionLedger,
  tipsterProfiles,
  users,
} from "./schema";
export type Db = PgDatabase<PgQueryResultHKT, any, any>;
const STRICT_NON_NEGATIVE_INT_RE = /^\d+$/;
function parseCountResult(raw: unknown): number {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : 0;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!STRICT_NON_NEGATIVE_INT_RE.test(trimmed)) return 0;
    const parsed = Number.parseInt(trimmed, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  }
  return 0;
}
export type GrantSourceKind =
  | "trial_m1_nocard"
  | "trial_tipster_5d"
  | "referral_host_15d"
  | "referral_friend_15d"
  | "ambassador_bonus_30d"
  | "tipster_comp_pass"
  | "admin_grant"
  | "transfer_payment"
  | "coupon";
const DAY_MS = 86_400_000;
export const REFERRAL_REWARD_DAYS = 7;
export const AMBASSADOR_BONUS_DAYS = 30;
export const AMBASSADOR_THRESHOLD = 5;
export const MIN_QUALIFYING_PAID_CENTAVOS = 15_000;
export const COMMISSION_CLEARANCE_DAYS = 14;
export const REFERRAL_CLAWBACK_DAYS = 14;
export const REWARD_GRANT_KINDS = ["referral_host_15d", "referral_friend_15d", "ambassador_bonus_30d", "admin_grant"] as const;
export function computeCommission(input: {
  grossCentavos: number;
  vatCentavos: number;
  gatewayFeeCentavos: number;
  commissionBps: number;
}): { netCentavos: number; commissionCentavos: number } {
  const netCentavos = Math.max(0, input.grossCentavos - input.vatCentavos - input.gatewayFeeCentavos);
  return { netCentavos, commissionCentavos: Math.round((netCentavos * input.commissionBps) / 10_000) };
}
export async function grantDays(
  db: Db,
  input: {
    userId: string;
    sourceKind: GrantSourceKind;
    days: number;
    idempotencyKey: string;
    now: Date;
    note?: string | null;
  },
): Promise<string> {
  const existing = await db
    .select({ id: entitlementGrants.id })
    .from(entitlementGrants)
    .where(eq(entitlementGrants.idempotencyKey, input.idempotencyKey));
  if (existing[0]) return existing[0].id;
  const startsAt = new Date(Math.max(input.now.getTime(), (await accessUntil(db, input.userId, input.now))?.getTime() ?? 0));
  const [row] = await db
    .insert(entitlementGrants)
    .values({
      userId: input.userId,
      sourceKind: input.sourceKind,
      daysGranted: input.days,
      startsAt,
      endsAt: new Date(startsAt.getTime() + input.days * DAY_MS),
      idempotencyKey: input.idempotencyKey,
      note: input.note ?? null,
    })
    .onConflictDoNothing({ target: entitlementGrants.idempotencyKey })
    .returning({ id: entitlementGrants.id });
  if (row) return row.id;
  const again = await db
    .select({ id: entitlementGrants.id })
    .from(entitlementGrants)
    .where(eq(entitlementGrants.idempotencyKey, input.idempotencyKey));
  return again[0]!.id;
}
export async function accessUntil(db: Db, userId: string, now: Date): Promise<Date | null> {
  const [grant] = await db
    .select({ endsAt: sql<Date | null>`max(${entitlementGrants.endsAt})` })
    .from(entitlementGrants)
    .where(and(eq(entitlementGrants.userId, userId), isNull(entitlementGrants.revokedAt)));
  const [sub] = await db
    .select({ end: subscriptions.currentPeriodEnd, grace: subscriptions.graceUntil, status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId));
  const candidates: number[] = [];
  if (grant?.endsAt) candidates.push(new Date(grant.endsAt).getTime());
  if (sub && ["active", "trialing_card", "trialing_no_card"].includes(sub.status)) {
    candidates.push(new Date(sub.end).getTime());
  }
  if (sub?.status === "past_due_grace" && sub.grace) candidates.push(new Date(sub.grace).getTime());
  const best = candidates.length ? Math.max(...candidates) : null;
  return best !== null && best > now.getTime() ? new Date(best) : null;
}
export async function hasActivePaseTotal(db: Db, userId: string, now: Date): Promise<boolean> {
  return (await accessUntil(db, userId, now)) !== null;
}
export interface InvoicePaidInput {
  userId: string;
  stripeInvoiceId: string;
  grossCentavos: number;
  vatCentavos: number;
  gatewayFeeCentavos: number;
  paidAt: Date;
}
export interface InvoicePaidResult {
  referralRewarded: boolean;
  ambassadorBonus: boolean;
  commissionCentavos: number | null;
}
export async function applyInvoicePaidEffects(t: Db, input: InvoicePaidInput): Promise<InvoicePaidResult> {
  const result: InvoicePaidResult = { referralRewarded: false, ambassadorBonus: false, commissionCentavos: null };
  const [referral] = await t
    .select()
    .from(referralGrants)
    .where(eq(referralGrants.referredUserId, input.userId))
    .for("update");
  if (
    referral &&
    referral.status === "trial_started" &&
    input.grossCentavos >= MIN_QUALIFYING_PAID_CENTAVOS
  ) {
    const hostGrant = await grantDays(t, {
      userId: referral.referrerUserId,
      sourceKind: "referral_host_15d",
      days: REFERRAL_REWARD_DAYS,
      idempotencyKey: `ref_host_15d:${referral.id}`,
      now: input.paidAt,
    });
    const friendGrant = await grantDays(t, {
      userId: referral.referredUserId,
      sourceKind: "referral_friend_15d",
      days: REFERRAL_REWARD_DAYS,
      idempotencyKey: `ref_friend_15d:${referral.id}`,
      now: input.paidAt,
    });
    const transitioned = await t
      .update(referralGrants)
      .set({
        status: "rewarded_bilateral",
        qualifyingStripeInvoiceId: input.stripeInvoiceId,
        qualifyingPaidCentavosMxn: input.grossCentavos,
        referrerGrantId: hostGrant,
        referredGrantId: friendGrant,
        qualifiedAt: input.paidAt,
        rewardedAt: input.paidAt,
      })
      .where(and(eq(referralGrants.id, referral.id), eq(referralGrants.status, "trial_started")))
      .returning({ id: referralGrants.id });
    if (transitioned.length > 0) {
      result.referralRewarded = true;
      const [host] = await t
        .select()
        .from(users)
        .where(eq(users.id, referral.referrerUserId))
        .for("update");
      const [{ n } = { n: 0 }] = await t
        .select({ n: count() })
        .from(referralGrants)
        .where(
          and(
            eq(referralGrants.referrerUserId, referral.referrerUserId),
            eq(referralGrants.status, "rewarded_bilateral"),
          ),
        );
      if (parseCountResult(n) >= AMBASSADOR_THRESHOLD && host && !host.isAmbassador) {
        const promoted = await t
          .update(users)
          .set({ isAmbassador: true })
          .where(and(eq(users.id, referral.referrerUserId), eq(users.isAmbassador, false)))
          .returning({ id: users.id });
        if (promoted.length > 0) {
          const bonus = await grantDays(t, {
            userId: referral.referrerUserId,
            sourceKind: "ambassador_bonus_30d",
            days: AMBASSADOR_BONUS_DAYS,
            idempotencyKey: `ambassador_30d:${referral.referrerUserId}`,
            now: input.paidAt,
          });
          await t
            .update(referralGrants)
            .set({ triggeredAmbassadorBonusGrantId: bonus })
            .where(eq(referralGrants.id, referral.id));
          result.ambassadorBonus = true;
        }
      }
    }
  }
  const [attribution] = await t
    .select({ attr: tipsterAttributions, bps: tipsterProfiles.commissionBps })
    .from(tipsterAttributions)
    .innerJoin(tipsterProfiles, eq(tipsterProfiles.userId, tipsterAttributions.tipsterUserId))
    .where(
      and(
        eq(tipsterAttributions.referredUserId, input.userId),
        eq(tipsterProfiles.isActive, true),
        gt(tipsterProfiles.commissionBps, 0),
      ),
    );
  if (attribution && attribution.attr.status !== "fraud_blocked") {
    const { netCentavos, commissionCentavos } = computeCommission({
      grossCentavos: input.grossCentavos,
      vatCentavos: input.vatCentavos,
      gatewayFeeCentavos: input.gatewayFeeCentavos,
      commissionBps: attribution.bps,
    });
    const insertedLedger = await t
      .insert(tipsterCommissionLedger)
      .values({
        attributionId: attribution.attr.id,
        tipsterUserId: attribution.attr.tipsterUserId,
        stripeInvoiceId: input.stripeInvoiceId,
        grossPaidCentavosMxn: input.grossCentavos,
        vatCentavosMxn: input.vatCentavos,
        gatewayFeeCentavosMxn: input.gatewayFeeCentavos,
        netCommissionableCentavosMxn: netCentavos,
        commissionBps: attribution.bps,
        commissionCentavosMxn: commissionCentavos,
        status: "pending_clearance",
        clearsAt: new Date(input.paidAt.getTime() + COMMISSION_CLEARANCE_DAYS * DAY_MS),
      })
      .onConflictDoNothing({ target: tipsterCommissionLedger.stripeInvoiceId })
      .returning({ id: tipsterCommissionLedger.id });
    if (insertedLedger.length > 0) {
      await t
        .update(tipsterAttributions)
        .set({
          status: "active_paying",
          firstPaidAt: attribution.attr.firstPaidAt ?? input.paidAt,
          lastPaidAt: input.paidAt,
        })
        .where(eq(tipsterAttributions.id, attribution.attr.id));
      result.commissionCentavos = commissionCentavos;
    }
  }
  return result;
}
export async function handleInvoicePaid(db: Db, input: InvoicePaidInput): Promise<InvoicePaidResult> {
  return db.transaction(async (tx) => applyInvoicePaidEffects(tx, input));
}
export async function handleInvoiceRefunded(db: Db, stripeInvoiceId: string): Promise<boolean> {
  const rows = await db
    .update(tipsterCommissionLedger)
    .set({ status: "reversed_refund" })
    .where(
      and(
        eq(tipsterCommissionLedger.stripeInvoiceId, stripeInvoiceId),
        sql`${tipsterCommissionLedger.status} IN ('pending_clearance', 'payable')`,
      ),
    )
    .returning({ id: tipsterCommissionLedger.id });
  return rows.length > 0;
}
export async function grantsUntil(db: Db, userId: string): Promise<Date | null> {
  const [row] = await db
    .select({ endsAt: sql<Date | null>`max(${entitlementGrants.endsAt})` })
    .from(entitlementGrants)
    .where(and(eq(entitlementGrants.userId, userId), isNull(entitlementGrants.revokedAt)));
  return row?.endsAt ? new Date(row.endsAt) : null;
}

export function remainingGrantMs(grant: { startsAt: Date; endsAt: Date }, now: Date): number {
  const start = Math.max(now.getTime(), new Date(grant.startsAt).getTime());
  return Math.max(0, new Date(grant.endsAt).getTime() - start);
}
export async function markGrantsAppliedToStripe(db: Db, userId: string, stripePeriodEnd: Date, now: Date): Promise<void> {
  await db
    .update(entitlementGrants)
    .set({ appliedToStripeSubAt: now })
    .where(
      and(
        eq(entitlementGrants.userId, userId),
        isNull(entitlementGrants.revokedAt),
        isNull(entitlementGrants.appliedToStripeSubAt),
        gt(entitlementGrants.endsAt, now),
        lte(entitlementGrants.endsAt, new Date(stripePeriodEnd.getTime() + 60_000)),
      ),
    );
}
export async function hasAppliedRewardGrant(db: Db, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ n: count() })
    .from(entitlementGrants)
    .where(
      and(
        eq(entitlementGrants.userId, userId),
        isNull(entitlementGrants.revokedAt),
        sql`${entitlementGrants.appliedToStripeSubAt} IS NOT NULL`,
        inArray(entitlementGrants.sourceKind, [...REWARD_GRANT_KINDS]),
      ),
    );
  return parseCountResult(row?.n) > 0;
}

export async function revokeGrant(
  db: Db,
  grantId: string,
  reason: string,
  now: Date,
): Promise<{ userId: string; removedMs: number; appliedToStripe: boolean } | null> {
  const [g] = await db.select().from(entitlementGrants).where(eq(entitlementGrants.id, grantId));
  if (!g || g.revokedAt) return null;
  const removedMs = remainingGrantMs(g, now);
  await db
    .update(entitlementGrants)
    .set({ revokedAt: now, revokeReason: reason, idempotencyKey: `${g.idempotencyKey}:revocada:${g.id}` })
    .where(eq(entitlementGrants.id, g.id));
  if (removedMs > 0) {
    const shift = sql`(${removedMs})::double precision * interval '1 millisecond'`;
    await db
      .update(entitlementGrants)
      .set({
        startsAt: sql`${entitlementGrants.startsAt} - ${shift}`,
        endsAt: sql`${entitlementGrants.endsAt} - ${shift}`,
      })
      .where(
        and(
          eq(entitlementGrants.userId, g.userId),
          isNull(entitlementGrants.revokedAt),
          ne(entitlementGrants.id, g.id),
          gte(entitlementGrants.startsAt, g.endsAt),
        ),
      );
  }
  return { userId: g.userId, removedMs, appliedToStripe: g.appliedToStripeSubAt !== null };
}
export interface ReferralClawbackPlan {
  referralId: string;
  hostUserId: string;
  friendUserId: string;
  grantIds: string[];
  revokeAmbassador: boolean;
  stripeShiftMs: Record<string, number>;
}
export async function planReferralClawback(
  db: Db,
  input: { stripeInvoiceId: string; remainingPaidCentavos: number; now: Date },
): Promise<ReferralClawbackPlan | null> {
  if (input.remainingPaidCentavos >= MIN_QUALIFYING_PAID_CENTAVOS) return null;
  const [ref] = await db
    .select()
    .from(referralGrants)
    .where(eq(referralGrants.qualifyingStripeInvoiceId, input.stripeInvoiceId));
  if (!ref || ref.status !== "rewarded_bilateral") return null;
  const rewardedAt = ref.rewardedAt ? new Date(ref.rewardedAt).getTime() : input.now.getTime();
  if (input.now.getTime() - rewardedAt > REFERRAL_CLAWBACK_DAYS * DAY_MS) return null;
  const grantIds = [ref.referrerGrantId, ref.referredGrantId].filter((id): id is string => Boolean(id));
  let revokeAmbassador = false;
  const [host] = await db.select().from(users).where(eq(users.id, ref.referrerUserId));
  if (host?.isAmbassador) {
    const [{ n } = { n: 0 }] = await db
      .select({ n: count() })
      .from(referralGrants)
      .where(
        and(
          eq(referralGrants.referrerUserId, ref.referrerUserId),
          eq(referralGrants.status, "rewarded_bilateral"),
          ne(referralGrants.id, ref.id),
        ),
      );
    if (parseCountResult(n) < AMBASSADOR_THRESHOLD) {
      revokeAmbassador = true;
      const bonus = await db
        .select({ id: entitlementGrants.id })
        .from(entitlementGrants)
        .where(
          and(
            eq(entitlementGrants.userId, ref.referrerUserId),
            eq(entitlementGrants.sourceKind, "ambassador_bonus_30d"),
            isNull(entitlementGrants.revokedAt),
          ),
        );
      grantIds.push(...bonus.map((b) => b.id));
    }
  }
  const stripeShiftMs: Record<string, number> = {};
  if (grantIds.length) {
    const grants = await db
      .select()
      .from(entitlementGrants)
      .where(and(inArray(entitlementGrants.id, grantIds), isNull(entitlementGrants.revokedAt)));
    for (const g of grants) {
      if (!g.appliedToStripeSubAt) continue;
      stripeShiftMs[g.userId] = (stripeShiftMs[g.userId] ?? 0) + remainingGrantMs(g, input.now);
    }
  }
  return {
    referralId: ref.id,
    hostUserId: ref.referrerUserId,
    friendUserId: ref.referredUserId,
    grantIds,
    revokeAmbassador,
    stripeShiftMs,
  };
}
export async function applyReferralClawback(db: Db, plan: ReferralClawbackPlan, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    for (const id of plan.grantIds) await revokeGrant(tx, id, "reembolso del referido", now);
    await tx
      .update(referralGrants)
      .set({ status: "clawed_back", clawedBackAt: now })
      .where(eq(referralGrants.id, plan.referralId));
    if (plan.revokeAmbassador) {
      await tx.update(users).set({ isAmbassador: false }).where(eq(users.id, plan.hostUserId));
    }
  });
}

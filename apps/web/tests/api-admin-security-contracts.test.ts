import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  authUser,
  completeSignup,
  eq,
  recordSecurityAbuseEvent,
  SIGNUP_CONSENT_VERSION,
  users,
  type Db,
} from "@pitchlab/db";
import { GET as getAdminAudit } from "../app/api/admin/audit/route";
import { GET as getAdminCouponRedemptions } from "../app/api/admin/coupons/[id]/redemptions/route";
import { POST as postAdminCouponsBatch } from "../app/api/admin/coupons/batch/route";
import { GET as getAdminInbox, PATCH as patchAdminInbox } from "../app/api/admin/inbox/route";
import { GET as getAdminSecurityAbuse } from "../app/api/admin/security-abuse/route";
import { POST as postAdminMarkPaid } from "../app/api/admin/tipster-payouts/[id]/mark-paid/route";
import { POST as postAdminApproveTransfer } from "../app/api/admin/transfers/[id]/approve/route";
import { POST as postAdminRejectTransfer } from "../app/api/admin/transfers/[id]/reject/route";
import { POST as postMeFeedback } from "../app/api/me/feedback/route";
import { DELETE as deleteMeProfileX, POST as postMeProfileX } from "../app/api/me/profile/x/route";
import { GET as getMeReferrals } from "../app/api/me/referrals/route";
import { resetScrapingVelocityForTests } from "../src/server/api-guards";
import { createAuth, resetAuthForTests } from "../src/server/auth";
import { setMailerForTests, type OutgoingEmail } from "../src/server/mailer";
import { resetRateLimitsForTests } from "../src/server/request-security";
import { setSessionDbForTests } from "../src/server/session-user";

const ORIGIN = "http://localhost:3000";
const SECRET = "secreto-prueba-admin-contracts-al-menos-32-chars!!";
const BASE_NOW = new Date("2026-11-12T12:00:00Z");
const MISSING_UUID = "11111111-1111-4111-8111-111111111111";

let pgClient: PGlite;
let sharedDb: Db;
const sentEmails: OutgoingEmail[] = [];
const ENV_BACKUP = { ...process.env };

function captureCookies(headers: Headers): string {
  const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  if (typeof getSetCookie === "function") {
    return getSetCookie
      .call(headers)
      .map((c) => c.split(";")[0])
      .filter(Boolean)
      .join("; ");
  }
  const single = headers.get("set-cookie");
  return single ? (single.split(";")[0] ?? "") : "";
}

async function signInUser(
  db: Db,
  email: string,
  options?: { handle?: string; displayName?: string; emailVerified?: boolean },
): Promise<{ userId: string; authUserId: string; email: string; cookieHeader: string }> {
  const sent: Array<{ html: string }> = [];
  const auth = createAuth({
    db,
    secret: SECRET,
    baseURL: ORIGIN,
    sendEmail: async (_to, _subject, html) => {
      sent.push({ html });
    },
  });
  resetAuthForTests(auth);

  const init = await auth.handler(
    new Request(`${ORIGIN}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ email, callbackURL: "/app" }),
    }),
  );
  if (init.status !== 200) throw new Error(`magic-link init failed: ${init.status}`);

  const link = sent[0]!.html.match(/href="([^"]+)"/)![1]!.replace(/&amp;/g, "&");
  const verify = await auth.handler(new Request(link, { headers: { origin: ORIGIN } }));
  const cookieHeader = captureCookies(verify.headers);
  if (!cookieHeader) throw new Error("missing auth cookie");

  const [row] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
  if (!row || !row.authUserId) throw new Error("missing user row");

  if (options?.emailVerified !== undefined) {
    await db
      .update(authUser)
      .set({ emailVerified: options.emailVerified })
      .where(eq(authUser.id, row.authUserId));
  }

  const res = await completeSignup(db, {
    userId: row.id,
    displayName: options?.displayName ?? "Socio Contrato",
    handle: options?.handle ?? `socio_${row.id.slice(0, 6)}`,
    birthDate: "1992-05-10",
    termsVersion: SIGNUP_CONSENT_VERSION,
    analyticsConsent: false,
    marketingConsent: false,
    referralCode: null,
    trial: null,
    now: BASE_NOW,
  });
  if (!res.ok) throw new Error(`completeSignup failed: ${res.reason}`);

  return {
    userId: row.id,
    authUserId: row.authUserId,
    email: row.email,
    cookieHeader,
  };
}

function makeReq(
  path: string,
  method: string,
  cookieHeader?: string,
  body?: unknown,
  origin: string | null = ORIGIN,
): Request {
  const headers: Record<string, string> = {};
  if (cookieHeader) headers.cookie = cookieHeader;
  if (origin !== null) headers.origin = origin;
  if (body !== undefined) headers["content-type"] = "application/json";
  return new Request(`${ORIGIN}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

beforeAll(async () => {
  pgClient = new PGlite();
  await applyMigrations((sqlText) => pgClient.exec(sqlText));
  sharedDb = drizzle(pgClient) as unknown as Db;
});

afterAll(async () => {
  setSessionDbForTests(null);
  resetAuthForTests(null);
  setMailerForTests(null);
  await pgClient.close();
});

beforeEach(async () => {
  await pgClient.exec(
    "TRUNCATE TABLE users, auth_user, auth_verification, access_coupons, tipster_profiles, scheduled_emails, platform_runtime_flags, admin_audit_logs, security_rate_buckets, security_abuse_events CASCADE",
  );
  process.env = {
    ...ENV_BACKUP,
    DATABASE_URL: "postgresql://localhost/test",
    BETTER_AUTH_SECRET: SECRET,
    BETTER_AUTH_URL: ORIGIN,
    PITCHLAB_ADMIN_EMAILS: "admin@pitchlab.mx",
  };
  delete process.env.TWITTER_CLIENT_ID;
  delete process.env.TWITTER_CLIENT_SECRET;
  sentEmails.length = 0;
  resetAuthForTests();
  setSessionDbForTests(sharedDb);
  setMailerForTests({
    async send(msg) {
      sentEmails.push(msg);
      return { id: `mail-${sentEmails.length}` };
    },
    async cancel() {},
  });
  resetRateLimitsForTests();
  resetScrapingVelocityForTests();
});

afterEach(() => {
  process.env = { ...ENV_BACKUP };
  resetRateLimitsForTests();
  resetScrapingVelocityForTests();
});

describe("Contratos de seguridad · rutas admin y /api/me/*", () => {
  it("bloquea acceso anonimo y de socio comun en las 8 rutas admin (401/403)", async () => {
    const member = await signInUser(sharedDb, "miembro@example.com", {
      handle: "miembro_uno",
      emailVerified: true,
    });

    const anonChecks = [
      await getAdminAudit(makeReq("/api/admin/audit", "GET")),
      await getAdminInbox(makeReq("/api/admin/inbox", "GET")),
      await patchAdminInbox(makeReq("/api/admin/inbox", "PATCH", undefined, { itemId: MISSING_UUID })),
      await getAdminSecurityAbuse(makeReq("/api/admin/security-abuse", "GET")),
      await postAdminCouponsBatch(makeReq("/api/admin/coupons/batch", "POST", undefined, { count: 2, days: 7 })),
      await getAdminCouponRedemptions(makeReq(`/api/admin/coupons/${MISSING_UUID}/redemptions`, "GET"), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
      await postAdminMarkPaid(makeReq(`/api/admin/tipster-payouts/${MISSING_UUID}/mark-paid`, "POST", undefined, {}), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
      await postAdminApproveTransfer(makeReq(`/api/admin/transfers/${MISSING_UUID}/approve`, "POST", undefined, {}), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
      await postAdminRejectTransfer(makeReq(`/api/admin/transfers/${MISSING_UUID}/reject`, "POST", undefined, {}), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
    ];
    for (const res of anonChecks) {
      expect(res.status).toBe(401);
    }

    const memberChecks = [
      await getAdminAudit(makeReq("/api/admin/audit", "GET", member.cookieHeader)),
      await getAdminInbox(makeReq("/api/admin/inbox", "GET", member.cookieHeader)),
      await patchAdminInbox(makeReq("/api/admin/inbox", "PATCH", member.cookieHeader, { itemId: MISSING_UUID })),
      await getAdminSecurityAbuse(makeReq("/api/admin/security-abuse", "GET", member.cookieHeader)),
      await postAdminCouponsBatch(makeReq("/api/admin/coupons/batch", "POST", member.cookieHeader, { count: 2, days: 7 })),
      await getAdminCouponRedemptions(makeReq(`/api/admin/coupons/${MISSING_UUID}/redemptions`, "GET", member.cookieHeader), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
      await postAdminMarkPaid(makeReq(`/api/admin/tipster-payouts/${MISSING_UUID}/mark-paid`, "POST", member.cookieHeader, {}), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
      await postAdminApproveTransfer(makeReq(`/api/admin/transfers/${MISSING_UUID}/approve`, "POST", member.cookieHeader, {}), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
      await postAdminRejectTransfer(makeReq(`/api/admin/transfers/${MISSING_UUID}/reject`, "POST", member.cookieHeader, {}), {
        params: Promise.resolve({ id: MISSING_UUID }),
      }),
    ];
    for (const res of memberChecks) {
      expect(res.status).toBe(403);
    }
  });

  it("rechaza CSRF cross-origin y payload estricto en /api/admin/coupons/batch, payouts y transfers", async () => {
    const admin = await signInUser(sharedDb, "admin@pitchlab.mx", {
      handle: "admin_pl",
      emailVerified: true,
    });

    const csrfBatch = await postAdminCouponsBatch(
      makeReq("/api/admin/coupons/batch", "POST", admin.cookieHeader, { count: 2, days: 7 }, "https://evil.example"),
    );
    expect(csrfBatch.status).toBe(403);

    const extraFieldBatch = await postAdminCouponsBatch(
      makeReq("/api/admin/coupons/batch", "POST", admin.cookieHeader, { count: 2, days: 7, admin: true }),
    );
    expect(extraFieldBatch.status).toBe(400);

    const overLimitBatch = await postAdminCouponsBatch(
      makeReq("/api/admin/coupons/batch", "POST", admin.cookieHeader, { count: 99, days: 7 }),
    );
    expect(overLimitBatch.status).toBe(400);

    const okBatch = await postAdminCouponsBatch(
      makeReq("/api/admin/coupons/batch", "POST", admin.cookieHeader, {
        count: 3,
        days: 14,
        prefix: "PROMO",
        note: "Lote de prueba",
      }),
    );
    expect(okBatch.status).toBe(201);
    const batchJson = (await okBatch.json()) as { ok: boolean; coupons: Array<{ id: string; code: string }> };
    expect(batchJson.ok).toBe(true);
    expect(batchJson.coupons).toHaveLength(3);

    const couponId = batchJson.coupons[0]!.id;
    const redemptionsRes = await getAdminCouponRedemptions(
      makeReq(`/api/admin/coupons/${couponId}/redemptions`, "GET", admin.cookieHeader),
      { params: Promise.resolve({ id: couponId }) },
    );
    expect(redemptionsRes.status).toBe(200);

    const badRedemptions = await getAdminCouponRedemptions(
      makeReq("/api/admin/coupons/no-es-uuid/redemptions", "GET", admin.cookieHeader),
      { params: Promise.resolve({ id: "no-es-uuid" }) },
    );
    expect(badRedemptions.status).toBe(400);

    const badApprove = await postAdminApproveTransfer(
      makeReq("/api/admin/transfers/malo/approve", "POST", admin.cookieHeader, {}),
      { params: Promise.resolve({ id: "malo" }) },
    );
    expect(badApprove.status).toBe(400);

    const badReject = await postAdminRejectTransfer(
      makeReq("/api/admin/transfers/malo/reject", "POST", admin.cookieHeader, { reason: "test" }),
      { params: Promise.resolve({ id: "malo" }) },
    );
    expect(badReject.status).toBe(400);

    const badMarkPaid = await postAdminMarkPaid(
      makeReq("/api/admin/tipster-payouts/malo/mark-paid", "POST", admin.cookieHeader, {}),
      { params: Promise.resolve({ id: "malo" }) },
    );
    expect(badMarkPaid.status).toBe(400);

    const auditRes = await getAdminAudit(
      makeReq("/api/admin/audit?limit=999", "GET", admin.cookieHeader),
    );
    expect(auditRes.status).toBe(200);
    expect(auditRes.headers.get("cache-control")).toContain("no-store");
    const auditJson = (await auditRes.json()) as { entries: unknown[] };
    expect(auditJson.entries.length).toBeGreaterThanOrEqual(1);
    expect(auditJson.entries.length).toBeLessThanOrEqual(40);
  });

  it("flujo completo /api/me/feedback -> /api/admin/inbox (GET/PATCH) y sanitizacion de /api/admin/security-abuse", async () => {
    const member = await signInUser(sharedDb, "feedback@example.com", {
      handle: "feedback_user",
      emailVerified: true,
    });
    const admin = await signInUser(sharedDb, "admin@pitchlab.mx", {
      handle: "admin_inbox",
      emailVerified: true,
    });

    const anonFeedback = await postMeFeedback(
      makeReq("/api/me/feedback", "POST", undefined, { message: "Mensaje sin sesion" }),
    );
    expect(anonFeedback.status).toBe(401);

    const csrfFeedback = await postMeFeedback(
      makeReq("/api/me/feedback", "POST", member.cookieHeader, { message: "Origen invalido" }, "https://attacker.test"),
    );
    expect(csrfFeedback.status).toBe(403);

    const shortFeedback = await postMeFeedback(
      makeReq("/api/me/feedback", "POST", member.cookieHeader, { message: "hola" }),
    );
    expect(shortFeedback.status).toBe(400);

    const extraFeedback = await postMeFeedback(
      makeReq("/api/me/feedback", "POST", member.cookieHeader, {
        message: "Sugerencia legitima de producto",
        userId: "spoofed",
      }),
    );
    expect(extraFeedback.status).toBe(400);

    const okFeedback = await postMeFeedback(
      makeReq("/api/me/feedback", "POST", member.cookieHeader, {
        kind: "feedback",
        category: "ui",
        subject: "Filtro de momios",
        message: "Seria util guardar filtros favoritos en el buscador.",
      }),
    );
    expect(okFeedback.status).toBe(200);
    const fbJson = (await okFeedback.json()) as { ok: boolean; id: string };
    expect(fbJson.ok).toBe(true);
    expect(sentEmails).toHaveLength(1);

    const inboxList = await getAdminInbox(
      makeReq("/api/admin/inbox?limit=100", "GET", admin.cookieHeader),
    );
    expect(inboxList.status).toBe(200);
    const inboxJson = (await inboxList.json()) as { items: Array<{ id: string }> };
    expect(inboxJson.items.some((i) => i.id === fbJson.id)).toBe(true);

    const badResolve = await patchAdminInbox(
      makeReq("/api/admin/inbox", "PATCH", admin.cookieHeader, { itemId: fbJson.id, extra: 1 }),
    );
    expect(badResolve.status).toBe(400);

    const okResolve = await patchAdminInbox(
      makeReq("/api/admin/inbox", "PATCH", admin.cookieHeader, {
        itemId: fbJson.id,
        note: "Revisado por producto",
      }),
    );
    expect(okResolve.status).toBe(200);

    await recordSecurityAbuseEvent(sharedDb, {
      userId: member.userId,
      ipHash: "abcdef1234567890secret",
      route: "/api/picks/screener",
      kind: "scraping_velocity",
      severity: "high",
      details: {
        bucket: "picks-screener",
        distinctResources: 45,
        token: "DEBE_OCULTARSE",
      },
    });

    const abuseRes = await getAdminSecurityAbuse(
      makeReq("/api/admin/security-abuse?kind=scraping_velocity&severity=high&limit=100", "GET", admin.cookieHeader),
    );
    expect(abuseRes.status).toBe(200);
    const abuseText = await abuseRes.text();
    expect(abuseText).not.toContain("DEBE_OCULTARSE");
    const abuseJson = JSON.parse(abuseText) as {
      summary: { total24h: number; high24h: number; scraping24h: number };
      events: Array<{ ipHashPrefix: string; userRef: string | null; summaryDetail: string }>;
    };
    expect(abuseJson.summary.scraping24h).toBe(1);
    expect(abuseJson.events).toHaveLength(1);
    expect(abuseJson.events[0]!.ipHashPrefix).toBe("abcdef123456");
    expect(abuseJson.events[0]!.summaryDetail).toContain("45 recursos");
  });

  it("protege /api/me/referrals y /api/me/profile/x (auth, CSRF y fail-closed sin credenciales X)", async () => {
    const member = await signInUser(sharedDb, "ref@example.com", {
      handle: "socio_ref",
      emailVerified: true,
    });

    expect((await getMeReferrals(makeReq("/api/me/referrals", "GET"))).status).toBe(401);
    const okRef = await getMeReferrals(makeReq("/api/me/referrals", "GET", member.cookieHeader));
    expect(okRef.status).toBe(200);
    const refJson = (await okRef.json()) as { handle: string | null; isTipster: boolean };
    expect(refJson.handle).toBe("socio_ref");
    expect(refJson.isTipster).toBe(false);

    expect((await postMeProfileX(makeReq("/api/me/profile/x", "POST"))).status).toBe(401);
    expect(
      (await postMeProfileX(makeReq("/api/me/profile/x", "POST", member.cookieHeader, undefined, "https://evil.test"))).status,
    ).toBe(403);
    expect(
      (await postMeProfileX(makeReq("/api/me/profile/x", "POST", member.cookieHeader))).status,
    ).toBe(503);

    expect((await deleteMeProfileX(makeReq("/api/me/profile/x", "DELETE"))).status).toBe(401);
    expect(
      (await deleteMeProfileX(makeReq("/api/me/profile/x", "DELETE", member.cookieHeader))).status,
    ).toBe(204);
  });
});

import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getCronPushAlerts, POST as postCronPushAlerts } from "../app/api/cron/push-alerts/route";
import { GET as getGamePreview } from "../app/api/games/[gameId]/preview/route";
import { GET as getPublicSession } from "../app/api/public/session/route";
import { DELETE as deleteSocialComment } from "../app/api/social/posts/[id]/comments/[commentId]/route";
import { PUT as putSocialCommentLike } from "../app/api/social/posts/[id]/comments/[commentId]/like/route";
import { GET as getSocialComments, POST as postSocialComment } from "../app/api/social/posts/[id]/comments/route";
import { POST as postSocialCopy } from "../app/api/social/posts/[id]/copy/route";
import { PUT as putSocialLike } from "../app/api/social/posts/[id]/like/route";
import { GET as getPublicRecord } from "../app/api/u/[handle]/record/route";
import { resetScrapingVelocityForTests } from "../src/server/api-guards";
import { resetRateLimitsForTests } from "../src/server/request-security";

const mocks = vi.hoisted(() => ({
  serverDb: vi.fn(),
  requireMember: vi.fn(),
  requireSocialMember: vi.fn(),
  getViewerAccess: vi.fn(),
  runScheduledPushAlerts: vi.fn(),
  loadGamePreviewSerializedJson: vi.fn(),
  getPublicSessionStatus: vi.fn(),
  loadPublicRecord: vi.fn(),
  listPostComments: vi.fn(),
  addSocialComment: vi.fn(),
  deleteSocialComment: vi.fn(),
  setSocialCommentHelpful: vi.fn(),
  recordSocialPostPickCopy: vi.fn(),
  setSocialLike: vi.fn(),
  hasActivePaseTotal: vi.fn(),
}));

vi.mock("../src/server/session-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/session-user")>()),
  serverDb: mocks.serverDb,
  requireMember: mocks.requireMember,
}));

vi.mock("../src/server/social", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/social")>()),
  requireSocialMember: mocks.requireSocialMember,
}));

vi.mock("../src/server/viewer-access", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/viewer-access")>()),
  getViewerAccess: mocks.getViewerAccess,
}));

vi.mock("../src/server/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/auth")>()),
  getAuth: () => ({}),
}));

vi.mock("../src/server/push-alerts", () => ({
  runScheduledPushAlerts: mocks.runScheduledPushAlerts,
}));

vi.mock("../src/server/platform-data", () => ({
  loadGamePreviewSerializedJson: mocks.loadGamePreviewSerializedJson,
}));

vi.mock("../src/server/public-session", () => ({
  getPublicSessionStatus: mocks.getPublicSessionStatus,
}));

vi.mock("../src/server/public-record", () => ({
  loadPublicRecord: mocks.loadPublicRecord,
}));

vi.mock("../src/server/web-push", () => ({
  isWebPushConfigured: () => false,
  sendPushToUsers: vi.fn(),
}));

vi.mock("@pitchlab/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@pitchlab/db")>()),
  listPostComments: mocks.listPostComments,
  addSocialComment: mocks.addSocialComment,
  deleteSocialComment: mocks.deleteSocialComment,
  setSocialCommentHelpful: mocks.setSocialCommentHelpful,
  recordSocialPostPickCopy: mocks.recordSocialPostPickCopy,
  setSocialLike: mocks.setSocialLike,
  hasActivePaseTotal: mocks.hasActivePaseTotal,
}));

const ORIGIN = "http://localhost:9990";
const POST_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const COMMENT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ENV_BACKUP = { ...process.env };

function memberSession(userId = "u-socio-1") {
  return {
    db: {},
    userId,
    email: `${userId}@example.com`,
    emailVerified: true,
    authUserId: `auth-${userId}`,
  };
}

function unauthError() {
  return { error: NextResponse.json({ error: "Inicia sesión." }, { status: 401 }) };
}

beforeEach(() => {
  vi.resetAllMocks();
  process.env = { ...ENV_BACKUP, CRON_SECRET: "cron-secret-seguro-32-caracteres!!" };
  resetRateLimitsForTests();
  resetScrapingVelocityForTests();
  mocks.hasActivePaseTotal.mockResolvedValue(true);
});

afterEach(() => {
  process.env = { ...ENV_BACKUP };
  resetRateLimitsForTests();
  resetScrapingVelocityForTests();
});

describe("Contratos de seguridad · cron push-alerts, preview, public y social", () => {
  it("/api/cron/push-alerts exige Bearer CRON_SECRET, maneja DB nula (503) y ejecuta en GET/POST", async () => {
    const noAuth = await getCronPushAlerts(new Request(`${ORIGIN}/api/cron/push-alerts`));
    expect(noAuth.status).toBe(401);

    const wrongAuth = await postCronPushAlerts(
      new Request(`${ORIGIN}/api/cron/push-alerts`, {
        method: "POST",
        headers: { authorization: "Bearer incorrecto" },
      }),
    );
    expect(wrongAuth.status).toBe(401);

    mocks.serverDb.mockReturnValue(null);
    const noDb = await getCronPushAlerts(
      new Request(`${ORIGIN}/api/cron/push-alerts`, {
        headers: { authorization: "Bearer cron-secret-seguro-32-caracteres!!" },
      }),
    );
    expect(noDb.status).toBe(503);

    mocks.serverDb.mockReturnValue({});
    mocks.runScheduledPushAlerts.mockResolvedValue({ evaluated: 4, sent: 1 });
    const ok = await postCronPushAlerts(
      new Request(`${ORIGIN}/api/cron/push-alerts`, {
        method: "POST",
        headers: { authorization: "Bearer cron-secret-seguro-32-caracteres!!" },
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ ok: true, evaluated: 4, sent: 1 });
  });

  it("/api/games/[gameId]/preview aplica sesion, rechaza path traversal (404) y agrega watermark + no-store", async () => {
    mocks.getViewerAccess.mockResolvedValue({
      via: "none",
      signupComplete: false,
      fullAccess: false,
      isAdmin: false,
      isTipster: false,
      profile: null,
    });
    const anon = await getGamePreview(new Request(`${ORIGIN}/api/games/epl-1/preview`), {
      params: Promise.resolve({ gameId: "epl-1" }),
    });
    expect(anon.status).toBe(401);

    mocks.getViewerAccess.mockResolvedValue({
      via: "account",
      signupComplete: true,
      fullAccess: true,
      isAdmin: false,
      isTipster: false,
      profile: { handle: "socio1", displayName: "Socio", initials: "SO", avatarUrl: null, referralCode: null, suggestedHandle: null },
    });
    mocks.requireMember.mockResolvedValue(memberSession("u-preview-1"));

    const traversal = await getGamePreview(new Request(`${ORIGIN}/api/games/..%2Fsecret/preview`), {
      params: Promise.resolve({ gameId: "../secret" }),
    });
    expect(traversal.status).toBe(404);
    expect(mocks.loadGamePreviewSerializedJson).not.toHaveBeenCalled();

    mocks.loadGamePreviewSerializedJson.mockResolvedValue(JSON.stringify({ ok: true, gameId: "epl-2026-ars-che" }));
    const ok = await getGamePreview(
      new Request(`${ORIGIN}/api/games/epl-2026-ars-che/preview`, {
        headers: { cookie: "better-auth.session_token=mock" },
      }),
      { params: Promise.resolve({ gameId: "epl-2026-ars-che" }) },
    );
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    expect(ok.headers.get("x-pitchlab-trace")).toMatch(/^[0-9a-f]{32}$/);
    expect(mocks.loadGamePreviewSerializedJson).toHaveBeenCalledWith("epl-2026-ars-che", true);
  });

  it("/api/public/session y /api/u/[handle]/record respetan cache-control, validacion de handle y limite 40", async () => {
    mocks.getPublicSessionStatus.mockResolvedValue({ signedIn: false, handle: null });
    const pubRes = await getPublicSession(new Request(`${ORIGIN}/api/public/session`));
    expect(pubRes.status).toBe(200);
    expect(pubRes.headers.get("cache-control")).toBe("private, no-store, max-age=0");
    expect(await pubRes.json()).toEqual({ signedIn: false, handle: null });

    const badHandle = await getPublicRecord(new Request(`${ORIGIN}/api/u/..bad/record`), {
      params: Promise.resolve({ handle: "../admin" }),
    });
    expect(badHandle.status).toBe(404);
    expect(mocks.loadPublicRecord).not.toHaveBeenCalled();

    mocks.loadPublicRecord.mockResolvedValue({
      hidden: false,
      view: {
        settledPicks: Array.from({ length: 65 }, (_, i) => ({ id: `p-${i}` })),
      },
    });
    const bounded = await getPublicRecord(new Request(`${ORIGIN}/api/u/tipster_mx/record?limit=999`), {
      params: Promise.resolve({ handle: "tipster_mx" }),
    });
    expect(bounded.status).toBe(200);
    const recJson = (await bounded.json()) as { view: { settledPicks: unknown[] } };
    expect(recJson.view.settledPicks).toHaveLength(40);
  });

  it("cubre las 5 rutas de /api/social/posts/[id]/* (auth, CSRF, Zod estricto, anti-IDOR y tope 40)", async () => {
    mocks.requireSocialMember.mockResolvedValue(unauthError());
    mocks.requireMember.mockResolvedValue(unauthError());

    expect(
      (await getSocialComments(new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments`), {
        params: Promise.resolve({ id: POST_ID }),
      })).status,
    ).toBe(401);
    expect(
      (await postSocialComment(
        new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments`, {
          method: "POST",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ body: "Buen pick" }),
        }),
        { params: Promise.resolve({ id: POST_ID }) },
      )).status,
    ).toBe(401);
    expect(
      (await deleteSocialComment(
        new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments/${COMMENT_ID}`, {
          method: "DELETE",
          headers: { origin: ORIGIN },
        }),
        { params: Promise.resolve({ id: POST_ID, commentId: COMMENT_ID }) },
      )).status,
    ).toBe(401);
    expect(
      (await putSocialCommentLike(
        new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments/${COMMENT_ID}/like`, {
          method: "PUT",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ helpful: true }),
        }),
        { params: Promise.resolve({ id: POST_ID, commentId: COMMENT_ID }) },
      )).status,
    ).toBe(401);
    expect(
      (await postSocialCopy(
        new Request(`${ORIGIN}/api/social/posts/${POST_ID}/copy`, {
          method: "POST",
          headers: { origin: ORIGIN },
        }),
        { params: Promise.resolve({ id: POST_ID }) },
      )).status,
    ).toBe(401);
    expect(
      (await putSocialLike(
        new Request(`${ORIGIN}/api/social/posts/${POST_ID}/like`, {
          method: "PUT",
          headers: { "content-type": "application/json", origin: ORIGIN },
          body: JSON.stringify({ liked: true }),
        }),
        { params: Promise.resolve({ id: POST_ID }) },
      )).status,
    ).toBe(401);

    const session = memberSession("u-social-1");
    mocks.requireSocialMember.mockResolvedValue(session);
    mocks.requireMember.mockResolvedValue(session);

    mocks.listPostComments.mockResolvedValue({ ok: true, comments: [], commentsCount: 0 });
    const commentsOk = await getSocialComments(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments?limit=999`),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(commentsOk.status).toBe(200);
    expect(mocks.listPostComments).toHaveBeenCalledWith({}, "u-social-1", POST_ID, 40);

    const csrfPost = await postSocialComment(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.test" },
        body: JSON.stringify({ body: "Bloqueado por CSRF" }),
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(csrfPost.status).toBe(403);

    const badBodyComment = await postSocialComment(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ body: "Hola", authorId: "spoof" }),
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(badBodyComment.status).toBe(400);

    mocks.addSocialComment.mockResolvedValue({
      ok: true,
      comment: { id: COMMENT_ID, authorName: "Socio", body: "Gran lectura del xG" },
      notifiedUserIds: [],
    });
    const createdComment = await postSocialComment(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ body: "Gran lectura del xG" }),
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(createdComment.status).toBe(201);

    mocks.deleteSocialComment.mockResolvedValue(false);
    const idorDelete = await deleteSocialComment(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments/${COMMENT_ID}`, {
        method: "DELETE",
        headers: { origin: ORIGIN },
      }),
      { params: Promise.resolve({ id: POST_ID, commentId: COMMENT_ID }) },
    );
    expect(idorDelete.status).toBe(404);

    mocks.deleteSocialComment.mockResolvedValue(true);
    const ownDelete = await deleteSocialComment(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments/${COMMENT_ID}`, {
        method: "DELETE",
        headers: { origin: ORIGIN },
      }),
      { params: Promise.resolve({ id: POST_ID, commentId: COMMENT_ID }) },
    );
    expect(ownDelete.status).toBe(200);

    const badHelpful = await putSocialCommentLike(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments/${COMMENT_ID}/like`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ helpful: true, extra: 1 }),
      }),
      { params: Promise.resolve({ id: POST_ID, commentId: COMMENT_ID }) },
    );
    expect(badHelpful.status).toBe(400);

    mocks.setSocialCommentHelpful.mockResolvedValue({ ok: true, helpfulCount: 3, helpfulByMe: true });
    const okHelpful = await putSocialCommentLike(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/comments/${COMMENT_ID}/like`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ helpful: true }),
      }),
      { params: Promise.resolve({ id: POST_ID, commentId: COMMENT_ID }) },
    );
    expect(okHelpful.status).toBe(200);
    expect(await okHelpful.json()).toEqual({ helpfulCount: 3, helpfulByMe: true });

    const badCopy = await postSocialCopy(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/copy`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ count: 99 }),
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(badCopy.status).toBe(400);

    mocks.recordSocialPostPickCopy.mockResolvedValue({ ok: true, copiesCount: 7 });
    const okCopy = await postSocialCopy(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/copy`, {
        method: "POST",
        headers: { origin: ORIGIN },
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(okCopy.status).toBe(200);
    expect(await okCopy.json()).toEqual({ copiesCount: 7 });

    const badLike = await putSocialLike(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/like`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ liked: "yes" }),
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(badLike.status).toBe(400);

    mocks.setSocialLike.mockResolvedValue({ ok: true, likes: 12 });
    const okLike = await putSocialLike(
      new Request(`${ORIGIN}/api/social/posts/${POST_ID}/like`, {
        method: "PUT",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ liked: true }),
      }),
      { params: Promise.resolve({ id: POST_ID }) },
    );
    expect(okLike.status).toBe(200);
    expect(await okLike.json()).toEqual({ likes: 12, liked: true });
  });
});

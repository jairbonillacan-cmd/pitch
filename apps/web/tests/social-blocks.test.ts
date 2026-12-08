import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE as deleteBlockRoute } from "../app/api/social/blocks/[targetUserId]/route";
import { GET as getBlocksRoute, POST as postBlockRoute } from "../app/api/social/blocks/route";
import { resetScrapingVelocityForTests } from "../src/server/api-guards";
import { resetRateLimitsForTests } from "../src/server/request-security";

const mocks = vi.hoisted(() => ({
  requireMember: vi.fn(),
  blockSocialUser: vi.fn(),
  unblockSocialUser: vi.fn(),
  listBlockedSocialUsers: vi.fn(),
}));

vi.mock("../src/server/session-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/session-user")>()),
  requireMember: mocks.requireMember,
}));

vi.mock("@pitchlab/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@pitchlab/db")>()),
  blockSocialUser: mocks.blockSocialUser,
  unblockSocialUser: mocks.unblockSocialUser,
  listBlockedSocialUsers: mocks.listBlockedSocialUsers,
}));

const ORIGIN = "http://localhost:9990";
const BETO_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function memberSession(userId: string) {
  return { db: {}, userId, email: `${userId}@example.com`, emailVerified: true, authUserId: `auth-${userId}` };
}

function jsonPost(body: unknown): Request {
  return new Request(`${ORIGIN}/api/social/blocks`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.resetAllMocks();
  resetRateLimitsForTests();
  resetScrapingVelocityForTests();
});

describe("API de bloqueos en Comunidad", () => {
  it("GET lista bloqueados del socio en sesión con tope 40 y no-store", async () => {
    mocks.requireMember.mockResolvedValue(memberSession("u1"));
    mocks.listBlockedSocialUsers.mockResolvedValue([
      { userId: BETO_ID, handle: "beto_nfl", displayName: "Beto", avatarUrl: null, blockedAt: "2026-12-01T12:00:00.000Z" },
    ]);
    const res = await getBlocksRoute(new Request(`${ORIGIN}/api/social/blocks`));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toMatchObject({ blocked: [{ handle: "beto_nfl" }] });
    expect(mocks.listBlockedSocialUsers).toHaveBeenCalledWith({}, "u1", 40);
  });

  it("POST valida con Zod estricto, normaliza @handle y mapea auto-bloqueo", async () => {
    mocks.requireMember.mockResolvedValue(memberSession("u1"));
    mocks.blockSocialUser.mockResolvedValue({
      ok: true,
      blocked: true,
      created: true,
      user: { userId: BETO_ID, handle: "beto_nfl", displayName: "Beto", avatarUrl: null, blockedAt: "2026-12-01T12:00:00.000Z" },
    });
    const created = await postBlockRoute(jsonPost({ handle: "@Beto_NFL" }));
    expect(created.status).toBe(201);
    expect(mocks.blockSocialUser).toHaveBeenCalledWith({}, "u1", "beto_nfl");

    const extra = await postBlockRoute(jsonPost({ handle: "beto_nfl", blockerUserId: "otro" }));
    expect(extra.status).toBe(400);
    const bad = await postBlockRoute(jsonPost({ handle: "../admin" }));
    expect(bad.status).toBe(400);

    mocks.blockSocialUser.mockResolvedValue({ ok: false, reason: "propio" });
    const self = await postBlockRoute(jsonPost({ handle: "yo_mismo" }));
    expect(self.status).toBe(400);
    expect(await self.json()).toMatchObject({ reason: "propio_bloqueo" });
    const huge = await postBlockRoute(
      new Request(`${ORIGIN}/api/social/blocks`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: ORIGIN },
        body: JSON.stringify({ handle: "a".repeat(3_000) }),
      }),
    );
    expect(huge.status).toBe(413);
    expect(mocks.blockSocialUser).toHaveBeenCalledTimes(2);
  });

  it("DELETE solo desbloquea dentro del socio en sesión (anti-IDOR) y rechaza ids inválidos", async () => {
    mocks.requireMember.mockResolvedValue(memberSession("u1"));
    mocks.unblockSocialUser.mockResolvedValue({ ok: true, removed: true });
    const req = (id: string) =>
      new Request(`${ORIGIN}/api/social/blocks/${id}`, { method: "DELETE", headers: { origin: ORIGIN } });
    const ok = await deleteBlockRoute(req(BETO_ID), { params: Promise.resolve({ targetUserId: BETO_ID }) });
    expect(ok.status).toBe(200);
    expect(mocks.unblockSocialUser).toHaveBeenCalledWith({}, "u1", BETO_ID);

    const invalid = await deleteBlockRoute(req("x"), { params: Promise.resolve({ targetUserId: "x" }) });
    expect(invalid.status).toBe(400);

    mocks.unblockSocialUser.mockResolvedValue({ ok: true, removed: false });
    const missing = await deleteBlockRoute(req(BETO_ID), { params: Promise.resolve({ targetUserId: BETO_ID }) });
    expect(missing.status).toBe(404);
  });

  it("sin sesión de socio responde 401 y no toca la base", async () => {
    const { NextResponse } = await import("next/server");
    mocks.requireMember.mockResolvedValue({ error: NextResponse.json({ error: "Inicia sesión." }, { status: 401 }) });
    const res = await postBlockRoute(jsonPost({ handle: "beto_nfl" }));
    expect(res.status).toBe(401);
    expect(mocks.blockSocialUser).not.toHaveBeenCalled();
  });
});

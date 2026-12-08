import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE } from "../app/api/me/avatar/route";
import { PUT } from "../app/api/me/avatar/preset/route";
import { setAvatarUploaderForTests } from "../src/server/avatar-storage";
import { resetRateLimitsForTests } from "../src/server/request-security";

const mocks = vi.hoisted(() => ({
  requireMember: vi.fn(),
  setMemberAvatarPreset: vi.fn(),
  setMemberAvatarUrl: vi.fn(),
}));

vi.mock("../src/server/session-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/session-user")>()),
  requireMember: mocks.requireMember,
}));
vi.mock("@pitchlab/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@pitchlab/db")>()),
  setMemberAvatarPreset: mocks.setMemberAvatarPreset,
  setMemberAvatarUrl: mocks.setMemberAvatarUrl,
}));

const fakeMember = {
  db: {},
  userId: "u-ana",
  email: "ana@example.com",
  emailVerified: true,
  authUserId: "auth_ana",
};

function presetRequest(body: unknown, origin = "http://localhost:9990"): Request {
  return new Request("http://localhost:9990/api/me/avatar/preset", {
    method: "PUT",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  setAvatarUploaderForTests(null);
  resetRateLimitsForTests();
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

describe("avatar editorial (/api/me/avatar/preset)", () => {
  it("funciona sin almacenamiento configurado y devuelve la referencia del preset", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    mocks.requireMember.mockResolvedValue(fakeMember);
    mocks.setMemberAvatarPreset.mockResolvedValue({
      status: "saved",
      previousAvatarUrl: null,
      avatarUrl: "preset:pl-04",
      avatarPreset: "pl-04",
    });

    const res = await PUT(presetRequest({ presetId: "pl-04" }));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ avatarUrl: "preset:pl-04", avatarPreset: "pl-04" });
    expect(mocks.setMemberAvatarPreset).toHaveBeenCalledWith({}, "u-ana", "pl-04");
  });

  it("rechaza ids fuera del catálogo, campos extra y origen inválido", async () => {
    mocks.requireMember.mockResolvedValue(fakeMember);
    const bad = await PUT(presetRequest({ presetId: "pl-99" }));
    expect(bad.status).toBe(400);
    expect(await bad.json()).toEqual({ error: "preset_invalido" });
    const extra = await PUT(presetRequest({ presetId: "pl-01", avatarUrl: "https://evil.example/x.png" }));
    expect(extra.status).toBe(400);
    const csrf = await PUT(presetRequest({ presetId: "pl-01" }, "https://evil.example"));
    expect(csrf.status).toBe(403);
    const huge = await PUT(
      new Request("http://localhost:9990/api/me/avatar/preset", {
        method: "PUT",
        headers: { origin: "http://localhost:9990", "content-type": "application/json" },
        body: JSON.stringify({ presetId: "pl-01", pad: "x".repeat(2_000) }),
      }),
    );
    expect(huge.status).toBe(413);
    expect(mocks.setMemberAvatarPreset).not.toHaveBeenCalled();
  });

  it("limpia la foto subida anterior solo cuando hay almacenamiento y nunca borra presets", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "stub-token-solo-prueba");
    mocks.requireMember.mockResolvedValue(fakeMember);
    const removed: string[] = [];
    setAvatarUploaderForTests({
      async upload() {
        throw new Error("no se sube nada al elegir preset");
      },
      async remove(url) {
        removed.push(url);
      },
    });
    mocks.setMemberAvatarPreset.mockResolvedValueOnce({
      status: "saved",
      previousAvatarUrl: "https://ejemplo.blob.vercel-storage.com/avatars/u-ana.webp",
      avatarUrl: "preset:pl-02",
      avatarPreset: "pl-02",
    });
    expect((await PUT(presetRequest({ presetId: "pl-02" }))).status).toBe(200);
    mocks.setMemberAvatarPreset.mockResolvedValueOnce({
      status: "saved",
      previousAvatarUrl: "preset:pl-02",
      avatarUrl: "preset:pl-05",
      avatarPreset: "pl-05",
    });
    expect((await PUT(presetRequest({ presetId: "pl-05" }))).status).toBe(200);
    expect(removed).toEqual(["https://ejemplo.blob.vercel-storage.com/avatars/u-ana.webp"]);
  });

  it("DELETE quita un preset sin tocar almacenamiento externo", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    mocks.requireMember.mockResolvedValue(fakeMember);
    mocks.setMemberAvatarUrl.mockResolvedValue({ status: "saved", previousAvatarUrl: "preset:pl-03", avatarUrl: null });
    const res = await DELETE(
      new Request("http://localhost:9990/api/me/avatar", { method: "DELETE", headers: { origin: "http://localhost:9990" } }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ avatarUrl: null });
  });
});

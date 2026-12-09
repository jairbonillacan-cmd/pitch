import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  headers: vi.fn(),
  cookies: vi.fn(),
  getAuth: vi.fn(),
  isBetaPinEnabled: vi.fn(),
  verifyBetaCookieToken: vi.fn(),
}));

vi.mock("next/headers", () => ({
  headers: mocks.headers,
  cookies: mocks.cookies,
}));

vi.mock("../src/server/auth", () => ({
  getAuth: mocks.getAuth,
}));

vi.mock("../src/server/beta-auth", () => ({
  getBetaCookieName: () => "pitchlab_beta",
  isBetaPinEnabled: mocks.isBetaPinEnabled,
  verifyBetaCookieToken: mocks.verifyBetaCookieToken,
}));

import { getViewerAccess, getViewerAccountUserId } from "../src/server/viewer-access";

describe("viewer-access anonymous fast path", () => {
  const originalDbUrl = process.env.DATABASE_URL;

  afterEach(() => {
    vi.clearAllMocks();
    if (originalDbUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDbUrl;
    }
  });

  it("omite getAuth() y cookies() cuando la solicitud anónima no trae cookies de sesión ni beta", async () => {
    process.env.DATABASE_URL = "postgres://local:local@127.0.0.1:5432/pitchlab";
    mocks.headers.mockResolvedValue(new Headers());
    mocks.isBetaPinEnabled.mockReturnValue(true);

    const access = await getViewerAccess();
    const userId = await getViewerAccountUserId();

    expect(access).toEqual({
      via: "none",
      signupComplete: false,
      fullAccess: false,
      isAdmin: false,
      isTipster: false,
      profile: null,
    });
    expect(userId).toBeNull();
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.cookies).not.toHaveBeenCalled();
  });

  it("consulta getAuth() cuando llega la cookie __Secure-better-auth.session_token", async () => {
    process.env.DATABASE_URL = "postgres://local:local@127.0.0.1:5432/pitchlab";
    mocks.headers.mockResolvedValue(
      new Headers({ cookie: "__Secure-better-auth.session_token=tok_123" }),
    );
    mocks.isBetaPinEnabled.mockReturnValue(false);
    const getSession = vi.fn().mockResolvedValue(null);
    mocks.getAuth.mockReturnValue({ api: { getSession } });

    const access = await getViewerAccess();

    expect(access.via).toBe("none");
    expect(mocks.getAuth).toHaveBeenCalledTimes(1);
    expect(getSession).toHaveBeenCalledTimes(1);
  });

  it("verifica la cookie beta cuando pitchlab_beta está presente sin inicializar getAuth()", async () => {
    process.env.DATABASE_URL = "postgres://local:local@127.0.0.1:5432/pitchlab";
    mocks.headers.mockResolvedValue(new Headers({ cookie: "pitchlab_beta=valid_hmac" }));
    mocks.isBetaPinEnabled.mockReturnValue(true);
    mocks.cookies.mockResolvedValue({
      get: (name: string) => (name === "pitchlab_beta" ? { value: "valid_hmac" } : undefined),
    });
    mocks.verifyBetaCookieToken.mockResolvedValue(true);

    const access = await getViewerAccess();

    expect(access.via).toBe("beta");
    expect(access.fullAccess).toBe(true);
    expect(mocks.getAuth).not.toHaveBeenCalled();
    expect(mocks.verifyBetaCookieToken).toHaveBeenCalledWith("valid_hmac");
  });
});

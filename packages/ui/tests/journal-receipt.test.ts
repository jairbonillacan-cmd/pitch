import { afterEach, describe, expect, it, vi } from "vitest";
import { sealOnServer } from "../src/platform/platform-sync-client";
import type { JournalEntry } from "../src/platform/types";

const entry: JournalEntry = {
  id: "local", gameId: "game", pickId: "pick", leagueLabel: "Liga", matchLabel: "A vs B", pickLabel: "A",
  origin: "Propio", units: 1, userDecimal: 2, fairDecimal: 1.9, status: "pending", sealedAt: "Ahora",
};

afterEach(() => vi.unstubAllGlobals());

describe("acuse de la bitácora", () => {
  it.each([
    [401, "sin_sesion"], [503, "no_confirmado"], [500, "no_confirmado"],
  ])("no confirma un HTTP %i aunque incluya un ID", async (status, reason) => {
    vi.stubGlobal("fetch", async () => Response.json({ ok: true, id: "wrong" }, { status }));
    expect(await sealOnServer(entry)).toEqual({ ok: false, reason });
  });
  it.each([{ ok: true }, { ok: "false", id: "wrong" }, { ok: true, id: "  " }])("exige éxito explícito e ID", async (body) => {
    vi.stubGlobal("fetch", async () => Response.json(body));
    expect(await sealOnServer(entry)).toEqual({ ok: false, reason: "no_confirmado" });
  });
  it("conserva el error de duplicado y reconoce solo el acuse completo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ ok: false, reason: "ya_sellado" }, { status: 409 }))
      .mockResolvedValueOnce(Response.json({ ok: true, id: "sealed" }, { status: 201 })));
    expect(await sealOnServer(entry)).toEqual({ ok: false, reason: "no_confirmado" });
    expect(await sealOnServer(entry)).toEqual({ ok: false, reason: "ya_sellado" });
    expect(await sealOnServer(entry)).toEqual({ ok: true, id: "sealed" });
  });
});

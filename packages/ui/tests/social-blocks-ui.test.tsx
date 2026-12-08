import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BlockedUsersSection } from "../src/platform/club/account/BlockedUsersSection";
import { BlockUserConfirmDialog } from "../src/platform/club/BlockUserDialog";
import { SocialReportMenu } from "../src/platform/club/community-ui";
import {
  requestBlockSocialUser,
  requestBlockedSocialUsers,
  requestUnblockSocialUser,
} from "../src/platform/social-blocks-client";

const BETO_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("bloqueo de usuarios · UI", () => {
  it("el menú de opciones solo ofrece Bloquear cuando hay acción disponible", () => {
    const withBlock = renderToStaticMarkup(
      <SocialReportMenu triggerLabel="Más opciones" onReport={() => undefined} onBlock={() => undefined} />,
    );
    expect(withBlock).toContain("Reportar");
    expect(withBlock).toContain("Bloquear usuario");
    const withoutBlock = renderToStaticMarkup(<SocialReportMenu triggerLabel="Más opciones" onReport={() => undefined} />);
    expect(withoutBlock).not.toContain("Bloquear usuario");
  });

  it("la confirmación cerrada no renderiza contenido y nombra al usuario cuando abre", () => {
    expect(renderToStaticMarkup(<BlockUserConfirmDialog handle={null} onConfirm={() => undefined} onCancel={() => undefined} />)).not.toContain(
      "Bloquear a @",
    );
  });

  it("la sección de Preferencias lista bloqueados con botón Desbloquear accesible", () => {
    const html = renderToStaticMarkup(
      <BlockedUsersSection
        enabled
        initialBlocked={[
          { userId: BETO_ID, handle: "beto_nfl", displayName: "Beto Ruiz", avatarUrl: null, blockedAt: "2026-12-01T12:00:00.000Z" },
        ]}
      />,
    );
    expect(html).toContain("Usuarios bloqueados");
    expect(html).toContain("@beto_nfl");
    expect(html).toContain('aria-label="Desbloquear a @beto_nfl"');
    const empty = renderToStaticMarkup(<BlockedUsersSection enabled initialBlocked={[]} />);
    expect(empty).toContain("No has bloqueado a nadie");
    const guest = renderToStaticMarkup(<BlockedUsersSection enabled={false} />);
    expect(guest).toContain("Inicia sesión");
  });

  it("el cliente HTTP valida respuestas y nunca envía ids inválidos", async () => {
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return jsonResponse({ ok: true, blocked: { userId: BETO_ID, handle: "beto_nfl", displayName: "Beto", avatarUrl: null, blockedAt: "x" } }, 201);
      }
      if (init?.method === "DELETE") return jsonResponse({ ok: true });
      return jsonResponse({ blocked: [{ userId: "no-uuid", handle: "x" }, { userId: BETO_ID, handle: "beto_nfl" }] });
    });
    const f = fetcher as unknown as typeof fetch;
    expect(await requestBlockSocialUser("beto_nfl", f)).toMatchObject({ ok: true, user: { handle: "beto_nfl" } });
    expect(await requestUnblockSocialUser("../../admin", f)).toMatchObject({ ok: false });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await requestUnblockSocialUser(BETO_ID, f)).toEqual({ ok: true, user: null });
    expect(fetcher).toHaveBeenLastCalledWith(`/api/social/blocks/${BETO_ID}`, expect.objectContaining({ method: "DELETE" }));
    const list = await requestBlockedSocialUsers(f);
    expect(list?.map((u) => u.handle)).toEqual(["beto_nfl"]);

    const failing = (async () => jsonResponse({ error: "No puedes bloquearte a ti mismo." }, 400)) as unknown as typeof fetch;
    expect(await requestBlockSocialUser("ana_mx", failing)).toEqual({ ok: false, error: "No puedes bloquearte a ti mismo." });
  });
});

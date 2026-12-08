import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsClubView } from "../src/platform/club/NotificationsClubView";
import {
  NOTIFICATION_READ_KEY,
  buildInboxUrl,
  fetchInboxPage,
  getInboxLiveAlerts,
  getInboxServerRows,
  getNotificationInboxScope,
  loadNotificationReadIds,
  markInboxServerRead,
  markNotificationsRead,
  refreshInboxLiveAlerts,
  refreshInboxServerRows,
  resetNotificationInboxStore,
  setNotificationInboxScope,
} from "../src/platform/notification-inbox-store";
import { fromServerSocialNotification, safeInboxHref, type ServerSocialNotification } from "../src/platform/notifications";

function memoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

function row(id: string, extra: Partial<ServerSocialNotification> = {}): ServerSocialNotification {
  return {
    id,
    kind: "comment",
    actorHandle: "ana_mx",
    actorName: "Ana",
    postId: null,
    postExcerpt: "Monterrey",
    likeCount: 0,
    createdAt: "2026-12-01T12:00:00.000Z",
    readAt: null,
    ...extra,
  };
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

let storage: Storage;

beforeEach(() => {
  storage = memoryStorage();
  vi.stubGlobal("window", {
    localStorage: storage,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  });
  resetNotificationInboxStore();
});

afterEach(() => {
  resetNotificationInboxStore();
  vi.unstubAllGlobals();
});

describe("bandeja de notificaciones aislada por socio", () => {
  it("no filtra avisos ni leídos del socio A al socio B tras cambiar de sesión", async () => {
    setNotificationInboxScope("member:ana_mx");
    const fetchA = vi.fn(async () => jsonResponse({ notifications: [row("n-ana")], nextCursor: null }));
    await refreshInboxServerRows(fetchA as unknown as typeof fetch);
    markNotificationsRead(["kickoff:g1"]);
    expect(getInboxServerRows().map((r) => r.id)).toEqual(["n-ana"]);
    expect(loadNotificationReadIds().has("kickoff:g1")).toBe(true);

    setNotificationInboxScope("member:beto_nfl");
    expect(getNotificationInboxScope()).toBe("member:beto_nfl");
    expect(getInboxServerRows()).toEqual([]);
    expect(loadNotificationReadIds().has("kickoff:g1")).toBe(false);

    markNotificationsRead(["kickoff:g2"]);
    expect(JSON.parse(storage.getItem(NOTIFICATION_READ_KEY) ?? "{}")).toEqual({ scope: "member:beto_nfl", ids: ["kickoff:g2"] });
    setNotificationInboxScope("member:ana_mx");
    expect(loadNotificationReadIds().size).toBe(0);
  });

  it("descarta respuestas tardías de una sesión anterior (logout a mitad de fetch)", async () => {
    setNotificationInboxScope("member:ana_mx");
    let release: (value: Response) => void = () => undefined;
    const slowFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = resolve;
        }),
    );
    const pending = refreshInboxServerRows(slowFetch as unknown as typeof fetch);
    resetNotificationInboxStore();
    setNotificationInboxScope("member:beto_nfl");
    release(jsonResponse({ notifications: [row("n-ana-privado")], nextCursor: null }));
    await pending;
    expect(getInboxServerRows()).toEqual([]);
  });

  it("aísla alertas en vivo por socio y descarta respuestas tardías al cambiar de cuenta", async () => {
    setNotificationInboxScope("member:ana_mx");
    const fetchLiveA = vi.fn(async () =>
      jsonResponse({
        alerts: [{ id: "la-1", gameId: "g1", kind: "goal", minute: 42, title: "Gol", body: "1-0", createdAt: "2026-12-01T12:00:00.000Z" }],
      }),
    );
    await refreshInboxLiveAlerts(fetchLiveA as unknown as typeof fetch);
    expect(getInboxLiveAlerts()?.map((a) => a.id)).toEqual(["la-1"]);

    setNotificationInboxScope("member:beto_nfl");
    expect(getInboxLiveAlerts()).toBeNull();

    let releaseLive: (value: Response) => void = () => undefined;
    const slowLive = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          releaseLive = resolve;
        }),
    );
    const pendingLive = refreshInboxLiveAlerts(slowLive as unknown as typeof fetch);
    resetNotificationInboxStore();
    releaseLive(jsonResponse({ alerts: [{ id: "la-stale", gameId: "g2", kind: "goal", minute: 80, title: "Gol", body: "2-0", createdAt: "2026-12-01T12:10:00.000Z" }] }));
    await pendingLive;
    expect(getInboxLiveAlerts()).toBeNull();
  });

  it("sin sesión no consulta el servidor ni persiste leídos", () => {
    const spy = vi.fn();
    expect(refreshInboxServerRows(spy as unknown as typeof fetch)).toBeNull();
    markNotificationsRead(["x"]);
    expect(storage.getItem(NOTIFICATION_READ_KEY)).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it("marca todo como leído en servidor aunque la página cargada ya esté leída", async () => {
    setNotificationInboxScope("member:ana_mx");
    const post = vi.fn(async () => jsonResponse({ ok: true }));
    expect(markInboxServerRead(undefined, { fetcher: post as unknown as typeof fetch })).toBeNull();
    await markInboxServerRead(undefined, { force: true, fetcher: post as unknown as typeof fetch });
    expect(post).toHaveBeenCalledWith("/api/me/notifications/read", expect.objectContaining({ method: "POST", body: "{}" }));
  });

  it("construye URLs paginadas con tope de 40 y lee nextCursor", async () => {
    expect(buildInboxUrl("picks", "2026-12-01T12:00:00.000Z", 999)).toBe(
      "/api/me/notifications?limit=40&filter=picks&before=2026-12-01T12%3A00%3A00.000Z",
    );
    expect(buildInboxUrl("all", null)).toBe("/api/me/notifications?limit=40");
    const page = await fetchInboxPage(
      "community",
      null,
      (async () => jsonResponse({ notifications: [row("a")], nextCursor: "2026-12-01T11:00:00.000Z" })) as unknown as typeof fetch,
    );
    expect(page?.nextCursor).toBe("2026-12-01T11:00:00.000Z");
  });

  it("renderiza la bandeja /app/notifications con filtros, marcar todo y cargar más", () => {
    const html = renderToStaticMarkup(
      React.createElement(NotificationsClubView, {
        initialItems: [
          row("p1", { kind: "pick_settled", actorHandle: null, actorName: null, title: "Pick ganado", body: "Over 2.5", href: "/app/lab", tone: "won" }),
          row("c1", { readAt: "2026-12-01T12:30:00.000Z" }),
        ],
        initialCursor: "2026-12-01T12:00:00.000Z",
        accountReady: true,
        nowIso: "2026-12-01T13:00:00.000Z",
      }),
    );
    expect(html).toContain("Todas");
    expect(html).toContain("Picks y alertas");
    expect(html).toContain("Comunidad");
    expect(html).toContain("Marcar todo como leído");
    expect(html).toContain("Cargar más");
    expect(html).toContain('href="/app/lab"');
    expect(html).toContain("1 sin leer en esta vista");
    const guest = renderToStaticMarkup(
      React.createElement(NotificationsClubView, { initialItems: [], initialCursor: null, accountReady: false, nowIso: "2026-12-01T13:00:00.000Z" }),
    );
    expect(guest).toContain("Inicia sesión para ver tus notificaciones");
  });

  it("mapea pick_settled y market_alert con href interno seguro", () => {
    const now = new Date("2026-12-01T13:00:00.000Z");
    const pick = fromServerSocialNotification(
      row("p1", { kind: "pick_settled", actorHandle: null, actorName: null, title: "Pick ganado", body: "Over 2.5", href: "/app/lab", tone: "won" }),
      now,
    );
    expect(pick).toMatchObject({ kind: "picks", icon: "trophy", title: "Pick ganado", href: "/app/lab" });
    const alert = fromServerSocialNotification(
      row("m1", { kind: "market_alert", actorHandle: null, actorName: null, title: "Línea", body: "EV", href: "https://evil.example" }),
      now,
    );
    expect(alert).toMatchObject({ kind: "cuotas", icon: "bell", href: "/app", priority: "urgent" });
    expect(safeInboxHref("/app/alertas")).toBe("/app/alertas");
    expect(safeInboxHref("//evil")).toBe("/app");
  });
});

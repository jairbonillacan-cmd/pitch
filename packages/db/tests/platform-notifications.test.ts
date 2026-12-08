import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  createPlatformNotification,
  listSocialNotifications,
  markSocialNotificationsRead,
  notifications,
  sanitizePlatformNotificationHref,
  setSocialFollow,
  socialBlocks,
  users,
  type Db,
} from "../src/index";
import { createMarketAlert, recordMarketAlertFired } from "../src/market-alerts";

let client: PGlite;
let db: Db;
const T0 = new Date("2026-12-01T18:00:00Z");

async function member(handle: string) {
  const [u] = await db
    .insert(users)
    .values({ email: `${handle}@example.com`, handle, displayName: handle, authUserId: `auth-${handle}`, isAdult: true })
    .returning();
  return u!;
}

beforeAll(async () => {
  client = new PGlite();
  await applyMigrations((sqlText) => client.exec(sqlText));
  db = drizzle(client) as unknown as Db;
}, 120_000);

beforeEach(async () => {
  await client.exec("TRUNCATE TABLE market_alerts, notifications, social_blocks, users CASCADE");
});

afterAll(async () => {
  await client.close();
});

describe("avisos de plataforma pick_settled y market_alert (0028)", () => {
  it("deduplica pick_settled por usuario y clave, sanea meta y rechaza href externo", async () => {
    const ana = await member("ana_mx");
    const meta = { title: "Pick ganado\u0007", body: "América vs Chivas · Over 2.5", href: "https://evil.example/x", tone: "won" as const };
    const first = await createPlatformNotification(db, { userId: ana.id, kind: "pick_settled", dedupeKey: "pick:p1:won", meta, now: T0 });
    const second = await createPlatformNotification(db, { userId: ana.id, kind: "pick_settled", dedupeKey: "pick:p1:won", meta, now: T0 });
    expect(first).toEqual({ ok: true, created: true });
    expect(second).toEqual({ ok: true, created: false });
    const rows = await db.select().from(notifications);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.meta).toEqual({ title: "Pick ganado", body: "América vs Chivas · Over 2.5", href: "/app", tone: "won" });
    expect(await createPlatformNotification(db, { userId: ana.id, kind: "pick_settled", dedupeKey: "x", meta })).toEqual({
      ok: false,
      reason: "invalid_dedupe_key",
    });
    expect(sanitizePlatformNotificationHref("/app/lab?tab=picks")).toBe("/app/lab?tab=picks");
    expect(sanitizePlatformNotificationHref("//evil.example")).toBe("/app");
    expect(sanitizePlatformNotificationHref("/app/../admin")).toBe("/app");
  });

  it("rechaza en SQL avisos de plataforma sin meta ni clave de deduplicación", async () => {
    const ana = await member("ana_mx");
    await expect(
      client.query(`INSERT INTO notifications (user_id, kind) VALUES ($1, 'market_alert')`, [ana.id]),
    ).rejects.toThrow(/notifications_platform_payload_ck/);
    await expect(
      client.query(`INSERT INTO notifications (user_id, kind) VALUES ($1, 'comment')`, [ana.id]),
    ).rejects.toThrow(/notifications_actor_required_ck/);
  });

  it("market_alert se crea dentro de la transacción del disparo y no se duplica con el mismo hash", async () => {
    const ana = await member("ana_mx");
    const created = await createMarketAlert(
      db,
      ana.id,
      { name: "EV Liga MX", trigger: "stale_line_ev", league: "liga-mx", thresholdEvPct: 4, cooldownMinutes: 5, channel: "in_app" },
      T0,
    );
    expect(created.ok).toBe(true);
    const alertId = created.ok ? created.alert.id : "";
    const notification = { title: "Línea atrasada en Liga MX", body: "EV +5.1 % en América vs Chivas", href: "/app/alertas" };
    const fired = await recordMarketAlertFired(db, { alertId, eventHash: "hash-0001", now: T0, notification });
    expect(fired.ok).toBe(true);
    const dup = await recordMarketAlertFired(db, { alertId, eventHash: "hash-0001", now: new Date(T0.getTime() + 600_000), notification });
    expect(dup).toMatchObject({ ok: false, reason: "duplicate_hash" });
    const inbox = await listSocialNotifications(db, ana.id, 40, { filter: "picks" });
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({ kind: "market_alert", title: notification.title, href: "/app/alertas", tone: "alert", actorHandle: null });
  });

  it("filtra por categoría, pagina con cursor before y oculta actores bloqueados", async () => {
    const ana = await member("ana_mx");
    const beto = await member("beto_nfl");
    const carla = await member("carla_mlb");
    await setSocialFollow(db, beto.id, "ana_mx", true, T0);
    await setSocialFollow(db, carla.id, "ana_mx", true, new Date(T0.getTime() + 1_000));
    for (let i = 0; i < 3; i += 1) {
      await createPlatformNotification(db, {
        userId: ana.id,
        kind: "pick_settled",
        dedupeKey: `pick:p${i}:lost`,
        meta: { title: `Pick ${i}`, body: "Liquidado", href: "/app/lab", tone: "lost" },
        now: new Date(T0.getTime() + (i + 2) * 60_000),
      });
    }
    const all = await listSocialNotifications(db, ana.id, 40, { filter: "all" });
    expect(all.map((n) => n.kind)).toEqual(["pick_settled", "pick_settled", "pick_settled", "follow", "follow"]);
    expect((await listSocialNotifications(db, ana.id, 40, { filter: "community" })).every((n) => n.kind === "follow")).toBe(true);

    const page1 = await listSocialNotifications(db, ana.id, 2, { filter: "all" });
    expect(page1).toHaveLength(2);
    const cursor = new Date(page1[1]!.createdAt);
    const page2 = await listSocialNotifications(db, ana.id, 40, { filter: "all", before: cursor });
    expect(page2.map((n) => n.id)).not.toContain(page1[0]!.id);
    expect(page2).toHaveLength(3);

    await db.insert(socialBlocks).values({ blockerUserId: ana.id, blockedUserId: beto.id });
    const community = await listSocialNotifications(db, ana.id, 40, { filter: "community" });
    expect(community.map((n) => n.actorHandle)).toEqual(["carla_mlb"]);

    expect(await markSocialNotificationsRead(db, ana.id, null, T0)).toBe(5);
    expect((await listSocialNotifications(db, ana.id)).every((n) => n.readAt !== null)).toBe(true);
  });

  it("pagina sin saltar empates de timestamp con cursor compuesto y oculta market_alert sin pase activo (Cero-Fuga)", async () => {
    const ana = await member("ana_mx");
    for (let i = 0; i < 4; i += 1) {
      await createPlatformNotification(db, {
        userId: ana.id,
        kind: i === 0 ? "market_alert" : "pick_settled",
        dedupeKey: `same-ts:${i}`,
        meta: { title: `Evento ${i}`, body: "Mismo instante", href: "/app/lab", tone: i === 0 ? "alert" : "won" },
        now: T0,
      });
    }

    const page1 = await listSocialNotifications(db, ana.id, 2, { filter: "all" });
    expect(page1).toHaveLength(2);
    const page2 = await listSocialNotifications(db, ana.id, 2, {
      filter: "all",
      before: new Date(page1[1]!.createdAt),
      beforeId: page1[1]!.id,
    });
    expect(page2).toHaveLength(2);
    const seen = new Set([...page1, ...page2].map((n) => n.id));
    expect(seen.size).toBe(4);

    const expiredInbox = await listSocialNotifications(db, ana.id, 40, { filter: "all", includeMarketAlerts: false });
    expect(expiredInbox).toHaveLength(3);
    expect(expiredInbox.some((n) => n.kind === "market_alert")).toBe(false);
    const expiredPicks = await listSocialNotifications(db, ana.id, 40, { filter: "picks", includeMarketAlerts: false });
    expect(expiredPicks).toHaveLength(3);
    expect(expiredPicks.every((n) => n.kind === "pick_settled")).toBe(true);
  });
});

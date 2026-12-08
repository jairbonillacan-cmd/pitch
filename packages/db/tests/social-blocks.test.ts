import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  addSocialComment,
  applyMigrations,
  blockSocialUser,
  castMatchVote,
  createSocialPost,
  isSocialBlockBetween,
  listBlockedSocialUsers,
  listPostComments,
  listSocialFeed,
  listSocialNotifications,
  notifications,
  setSocialFollow,
  setSocialLike,
  SOCIAL_BLOCK_LIMITS,
  socialFollows,
  unblockSocialUser,
  users,
  winnerVoteTallies,
  type Db,
  type NewSocialPost,
} from "../src/index";

let client: PGlite;
let db: Db;
const T0 = new Date("2026-12-01T18:00:00Z");
const MIN = 60_000;

async function member(handle: string) {
  const [u] = await db
    .insert(users)
    .values({ email: `${handle}@example.com`, handle, displayName: handle, authUserId: `auth-${handle}`, isAdult: true })
    .returning();
  return u!;
}

const post = (body: string): NewSocialPost => ({
  body,
  leagueLabel: "Comunidad",
  matchLabel: "",
  pickBadge: "",
  originType: "Bitácora Propia",
});

beforeAll(async () => {
  client = new PGlite();
  await applyMigrations((sqlText) => client.exec(sqlText));
  db = drizzle(client) as unknown as Db;
}, 120_000);

beforeEach(async () => {
  await client.exec("TRUNCATE TABLE social_moderation_logs, users CASCADE");
});

afterAll(async () => {
  await client.close();
});

describe("bloqueo de usuarios en Comunidad", () => {
  it("bloquea por handle, impide auto-bloqueo, es idempotente, lista con tope 40 y desbloquea con anti-IDOR", async () => {
    const ana = await member("ana_mx");
    const beto = await member("beto_nfl");
    const carla = await member("carla_mlb");

    expect(await blockSocialUser(db, ana.id, "ana_mx", T0)).toEqual({ ok: false, reason: "propio" });
    expect(await blockSocialUser(db, ana.id, "nadie_aqui", T0)).toEqual({ ok: false, reason: "no_existe" });
    expect(await blockSocialUser(db, ana.id, "<script>", T0)).toEqual({ ok: false, reason: "no_existe" });

    const first = await blockSocialUser(db, ana.id, "@Beto_NFL", T0);
    expect(first).toMatchObject({ ok: true, created: true, user: { userId: beto.id, handle: "beto_nfl" } });
    const again = await blockSocialUser(db, ana.id, "beto_nfl", new Date(T0.getTime() + MIN));
    expect(again).toMatchObject({ ok: true, created: false });
    expect(await isSocialBlockBetween(db, beto.id, ana.id)).toBe(true);

    const listed = await listBlockedSocialUsers(db, ana.id, 999);
    expect(listed.map((u) => u.handle)).toEqual(["beto_nfl"]);
    expect(SOCIAL_BLOCK_LIMITS.pageMax).toBeLessThanOrEqual(40);

    expect(await unblockSocialUser(db, carla.id, beto.id)).toEqual({ ok: true, removed: false });
    expect(await isSocialBlockBetween(db, ana.id, beto.id)).toBe(true);
    expect(await unblockSocialUser(db, ana.id, "no-es-uuid")).toEqual({ ok: false, reason: "no_existe" });
    expect(await unblockSocialUser(db, ana.id, beto.id)).toEqual({ ok: true, removed: true });
    expect(await listBlockedSocialUsers(db, ana.id)).toEqual([]);
  });

  it("filtra posts, comentarios, consenso y notificaciones del bloqueado solo para quien bloquea", async () => {
    const ana = await member("ana_mx");
    const beto = await member("beto_nfl");
    const carla = await member("carla_mlb");

    const anaPost = await createSocialPost(db, ana.id, post("Monterrey llega con mejor xG en casa."), T0);
    const betoPost = await createSocialPost(db, beto.id, post("Tigres saca el empate como visitante."), new Date(T0.getTime() + MIN));
    expect(anaPost.ok && betoPost.ok).toBe(true);
    const anaPostId = anaPost.ok ? anaPost.id : "";

    await addSocialComment(db, beto.id, anaPostId, "No coincido, el xG engaña.", new Date(T0.getTime() + 2 * MIN));
    await addSocialComment(db, carla.id, anaPostId, "Buen punto sobre el xG.", new Date(T0.getTime() + 3 * MIN));
    await setSocialFollow(db, beto.id, "ana_mx", true, new Date(T0.getTime() + 4 * MIN));
    await castMatchVote(db, beto.id, { gameId: "lmx-mty-tig", question: "ganador", choice: "away" }, T0);
    await castMatchVote(db, carla.id, { gameId: "lmx-mty-tig", question: "ganador", choice: "home" }, T0);

    expect((await listSocialNotifications(db, ana.id)).some((n) => n.actorHandle === "beto_nfl")).toBe(true);

    await blockSocialUser(db, ana.id, "beto_nfl", new Date(T0.getTime() + 5 * MIN));

    const feedForAna = await listSocialFeed(db, ana.id, { limit: 40 });
    expect(feedForAna.map((p) => p.authorHandle)).toEqual(["ana_mx"]);
    expect(feedForAna[0]?.comments.map((c) => c.authorHandle)).toEqual(["carla_mlb"]);
    const commentsForAna = await listPostComments(db, ana.id, anaPostId);
    expect(commentsForAna.ok && commentsForAna.comments.map((c) => c.authorHandle)).toEqual(["carla_mlb"]);
    expect(commentsForAna.ok && commentsForAna.commentsCount).toBe(1);

    const feedForCarla = await listSocialFeed(db, carla.id, { limit: 40 });
    expect(feedForCarla.map((p) => p.authorHandle).sort()).toEqual(["ana_mx", "beto_nfl"]);

    expect((await listSocialNotifications(db, ana.id)).some((n) => n.actorHandle === "beto_nfl")).toBe(false);
    expect(await db.select().from(socialFollows)).toEqual([]);

    const [anaTally] = await winnerVoteTallies(db, ["lmx-mty-tig"], ana.id);
    expect(anaTally).toMatchObject({ home: 1, away: 0 });
    const [publicTally] = await winnerVoteTallies(db, ["lmx-mty-tig"]);
    expect(publicTally).toMatchObject({ home: 1, away: 1 });
  });

  it("el bloqueado no puede generar avisos sociales ni volver a seguir a quien lo bloqueó", async () => {
    const ana = await member("ana_mx");
    const beto = await member("beto_nfl");
    const anaPost = await createSocialPost(db, ana.id, post("Previa del Clásico Regio con datos."), T0);
    const anaPostId = anaPost.ok ? anaPost.id : "";
    await blockSocialUser(db, ana.id, "beto_nfl", T0);

    const comment = await addSocialComment(db, beto.id, anaPostId, "Hola @ana_mx, mira esto.", new Date(T0.getTime() + MIN));
    expect(comment.ok && comment.notifiedUserIds).toEqual([]);
    await setSocialLike(db, beto.id, anaPostId, true, new Date(T0.getTime() + 2 * MIN));
    expect(await setSocialFollow(db, beto.id, "ana_mx", true, new Date(T0.getTime() + 3 * MIN))).toEqual({
      ok: false,
      reason: "bloqueado",
    });

    const rows = await db.select().from(notifications);
    expect(rows.filter((r) => r.userId === ana.id)).toEqual([]);
  });
});

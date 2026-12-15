import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import fc from "fast-check";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  listSocialFeed,
  listSocialNotifications,
  socialBlocks,
  socialLikes,
  socialPosts,
  users,
} from "../src/index";

const NUM_RUNS = 10;
const BASE_MS = Date.parse("2026-12-15T12:00:00.000Z");
const CURSOR_US_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

let client: PGlite;
let db: ReturnType<typeof drizzle>;

function pad(value: number, width: number): string {
  return String(value).padStart(width, "0");
}

function formatUtcIsoMicros(sec: number, ms: number, us: number): string {
  const totalMicros = ms * 1_000 + us;
  return `2026-12-15T12:00:${pad(sec, 2)}.${pad(totalMicros, 6)}Z`;
}

function compareDescAscii(a: string, b: string): number {
  if (a === b) return 0;
  return a > b ? -1 : 1;
}

async function createMember(handle: string): Promise<string> {
  const [row] = await db
    .insert(users)
    .values({
      email: `${handle}@example.com`,
      handle,
      displayName: handle,
      authUserId: `auth-${handle}`,
      isAdult: true,
    })
    .returning({ id: users.id });
  return row!.id;
}

async function createPost(authorUserId: string, body: string, createdAt: Date): Promise<string> {
  const [row] = await db
    .insert(socialPosts)
    .values({
      authorUserId,
      leagueLabel: "Liga MX",
      matchLabel: "Local vs Visita",
      originType: "Bitácora Propia",
      pickBadge: "",
      authorRoleBadgeSnapshot: "Socio Pase PitchLab Ultra",
      authorRecordSnapshot: "Sin picks liquidados",
      authorClvSnapshot: "Ventaja —",
      body,
      createdAt,
    })
    .returning({ id: socialPosts.id });
  return row!.id;
}

async function resetTables(): Promise<void> {
  await client.exec("TRUNCATE TABLE notifications, social_likes, social_posts, social_blocks, users CASCADE");
}

async function paginateAllNotifications(
  userId: string,
  pageLimit: number,
): Promise<readonly string[]> {
  const collected: string[] = [];
  let before: string | null = null;
  let beforeId: string | null = null;
  for (let pageIdx = 0; pageIdx < 120; pageIdx += 1) {
    const page = await listSocialNotifications(db, userId, pageLimit, {
      filter: "all",
      before,
      beforeId,
      includeMarketAlerts: true,
    });
    expect(page.length).toBeLessThanOrEqual(pageLimit);
    for (const row of page) {
      if (row.cursorCreatedAt !== undefined) {
        expect(row.cursorCreatedAt).toMatch(CURSOR_US_RE);
      }
      collected.push(row.id);
    }
    if (page.length < pageLimit) break;
    const last = page[page.length - 1]!;
    before = last.cursorCreatedAt ?? last.createdAt;
    beforeId = last.id;
  }
  return collected;
}

async function paginateAllFeed(
  viewerUserId: string,
  pageLimit: number,
): Promise<readonly string[]> {
  const collected: string[] = [];
  let before: Date | undefined;
  let beforeId: string | null = null;
  for (let pageIdx = 0; pageIdx < 120; pageIdx += 1) {
    const page = await listSocialFeed(db, viewerUserId, {
      limit: pageLimit,
      before,
      beforeId,
    });
    expect(page.length).toBeLessThanOrEqual(pageLimit);
    for (const row of page) {
      collected.push(row.id);
    }
    if (page.length < pageLimit) break;
    const last = page[page.length - 1]!;
    before = new Date(last.createdAt);
    beforeId = last.id;
  }
  return collected;
}

beforeAll(async () => {
  client = new PGlite();
  await applyMigrations((sqlText) => client.exec(sqlText));
  db = drizzle(client);
}, 120_000);

beforeEach(async () => {
  await resetTables();
});

afterAll(async () => {
  await client?.close();
});

describe("@pitchlab/db · social pagination fast-check properties", () => {
  it("paginates notifications with equal timestamps, microsecond ties, and blocked likers with 0 duplicates and 0 skipped rows", async () => {
    const arbNotificationSpec = fc.record({
      kind: fc.constantFrom<"pick_settled" | "like_blocked_only" | "like_mixed" | "like_visible">(
        "pick_settled",
        "like_blocked_only",
        "like_mixed",
        "like_visible",
      ),
      actorBlocked: fc.boolean(),
      sec: fc.integer({ min: 0, max: 2 }),
      ms: fc.integer({ min: 0, max: 1 }),
      us: fc.constantFrom(0, 100, 100, 250, 400, 999),
    });

    await fc.assert(
      fc.asyncProperty(
        fc.array(arbNotificationSpec, { minLength: 0, maxLength: 18 }),
        fc.integer({ min: 1, max: 6 }),
        async (specs, pageLimit) => {
          await resetTables();
          const viewerId = await createMember("viewer_mx");
          const visibleActorId = await createMember("carla_mx");
          const blockedActorId = await createMember("beto_mx");
          await db.insert(socialBlocks).values({
            blockerUserId: viewerId,
            blockedUserId: blockedActorId,
          });

          const expected: Array<{ id: string; iso: string }> = [];

          for (let i = 0; i < specs.length; i += 1) {
            const spec = specs[i]!;
            const iso = formatUtcIsoMicros(spec.sec, spec.ms, spec.us);
            if (spec.kind === "pick_settled") {
              const metaJson = JSON.stringify({
                title: `Pick ${i}`,
                body: "Liquidado",
                href: "/app/lab",
                tone: "won",
              });
              const res = await client.query<{ id: string }>(
                `INSERT INTO notifications (user_id, kind, meta, dedupe_key, created_at)
                 VALUES ($1, 'pick_settled', $2::jsonb, $3, $4::timestamptz)
                 RETURNING id`,
                [viewerId, metaJson, `pick:prop:${i}:settled`, iso],
              );
              expected.push({ id: res.rows[0]!.id, iso });
              continue;
            }

            const postId = await createPost(viewerId, `Post ${i}`, new Date(BASE_MS + i * 1_000));
            const actorId = spec.actorBlocked ? blockedActorId : visibleActorId;
            if (spec.kind === "like_blocked_only") {
              await db.insert(socialLikes).values({ postId, userId: blockedActorId });
            } else if (spec.kind === "like_visible") {
              await db.insert(socialLikes).values({ postId, userId: visibleActorId });
            } else {
              await db.insert(socialLikes).values([
                { postId, userId: blockedActorId },
                { postId, userId: visibleActorId },
              ]);
            }
            const res = await client.query<{ id: string }>(
              `INSERT INTO notifications (user_id, kind, actor_user_id, post_id, created_at)
               VALUES ($1, 'like', $2, $3, $4::timestamptz)
               RETURNING id`,
              [viewerId, actorId, postId, iso],
            );
            const hasVisibleLike = spec.kind !== "like_blocked_only";
            if (!spec.actorBlocked && hasVisibleLike) {
              expected.push({ id: res.rows[0]!.id, iso });
            }
          }

          expected.sort((a, b) => compareDescAscii(a.iso, b.iso) || compareDescAscii(a.id, b.id));
          const expectedIds = expected.map((row) => row.id);
          const actualIds = await paginateAllNotifications(viewerId, pageLimit);

          expect(actualIds).toEqual(expectedIds);
          expect(new Set(actualIds).size).toBe(actualIds.length);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("handles exact R-03 (blocked like inside full page) and R-08 (sub-millisecond cursor) counterexamples", async () => {
    const viewerId = await createMember("ana_r03");
    const visibleActorId = await createMember("carla_r03");
    const blockedActorId = await createMember("beto_r03");
    await db.insert(socialBlocks).values({
      blockerUserId: viewerId,
      blockedUserId: blockedActorId,
    });

    const postId = await createPost(viewerId, "Post bloqueado", new Date(BASE_MS));
    await db.insert(socialLikes).values({ postId, userId: blockedActorId });
    await client.query(
      `INSERT INTO notifications (user_id, kind, actor_user_id, post_id, created_at)
       VALUES ($1, 'like', $2, $3, $4::timestamptz)`,
      [viewerId, visibleActorId, postId, "2026-12-15T12:00:35.000000Z"],
    );

    for (let i = 0; i < 44; i += 1) {
      const iso = `2026-12-15T12:00:${pad(i, 2)}.000000Z`;
      await client.query(
        `INSERT INTO notifications (user_id, kind, meta, dedupe_key, created_at)
         VALUES ($1, 'pick_settled', $2::jsonb, $3, $4::timestamptz)`,
        [
          viewerId,
          JSON.stringify({ title: `Pick ${i}`, body: "Ok", href: "/app", tone: "won" }),
          `pick:r03:${i}:full`,
          iso,
        ],
      );
    }

    const firstPage = await listSocialNotifications(db, viewerId, 40, { filter: "all" });
    expect(firstPage).toHaveLength(40);
    const allR03 = await paginateAllNotifications(viewerId, 40);
    expect(allR03).toHaveLength(44);
    expect(new Set(allR03).size).toBe(44);

    await resetTables();
    const viewerUs = await createMember("ana_r08");
    const older = await client.query<{ id: string }>(
      `INSERT INTO notifications (user_id, kind, meta, dedupe_key, created_at)
       VALUES ($1, 'pick_settled', $2::jsonb, $3, $4::timestamptz)
       RETURNING id`,
      [
        viewerUs,
        JSON.stringify({ title: "Older", body: "Ok", href: "/app", tone: "won" }),
        "pick:r08:older",
        "2026-12-15T12:00:00.123100Z",
      ],
    );
    const newer = await client.query<{ id: string }>(
      `INSERT INTO notifications (user_id, kind, meta, dedupe_key, created_at)
       VALUES ($1, 'pick_settled', $2::jsonb, $3, $4::timestamptz)
       RETURNING id`,
      [
        viewerUs,
        JSON.stringify({ title: "Newer", body: "Ok", href: "/app", tone: "won" }),
        "pick:r08:newer",
        "2026-12-15T12:00:00.123400Z",
      ],
    );
    const allR08 = await paginateAllNotifications(viewerUs, 1);
    expect(allR08).toEqual([newer.rows[0]!.id, older.rows[0]!.id]);
  });

  it("paginates social feed with equal-timestamp ties and blocked authors without duplicates or skipped rows", async () => {
    const arbPostSpec = fc.record({
      authorIdx: fc.constantFrom(0, 1, 2),
      bucketMs: fc.constantFrom(0, 0, 1_000, 1_000, 2_000),
    });

    await fc.assert(
      fc.asyncProperty(
        fc.array(arbPostSpec, { minLength: 0, maxLength: 18 }),
        fc.integer({ min: 1, max: 6 }),
        async (specs, pageLimit) => {
          await resetTables();
          const viewerId = await createMember("viewer_feed");
          const visibleId = await createMember("carla_feed");
          const blockedId = await createMember("beto_feed");
          const authors = [viewerId, visibleId, blockedId] as const;

          await db.insert(socialBlocks).values({
            blockerUserId: viewerId,
            blockedUserId: blockedId,
          });

          const expected: Array<{ id: string; iso: string }> = [];
          for (let i = 0; i < specs.length; i += 1) {
            const spec = specs[i]!;
            const createdAt = new Date(BASE_MS + spec.bucketMs);
            const authorId = authors[spec.authorIdx]!;
            const postId = await createPost(authorId, `Feed item ${i}`, createdAt);
            if (authorId !== blockedId) {
              expected.push({ id: postId, iso: createdAt.toISOString() });
            }
          }

          expected.sort((a, b) => compareDescAscii(a.iso, b.iso) || compareDescAscii(a.id, b.id));
          const actualIds = await paginateAllFeed(viewerId, pageLimit);
          expect(actualIds).toEqual(expected.map((row) => row.id));
          expect(new Set(actualIds).size).toBe(actualIds.length);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

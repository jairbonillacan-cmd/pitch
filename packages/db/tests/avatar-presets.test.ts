import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applyMigrations,
  isStoredAvatarPresetRef,
  setMemberAvatarPreset,
  setMemberAvatarUrl,
  users,
} from "../src";

let client: PGlite;
let db: ReturnType<typeof drizzle>;

beforeAll(async () => {
  client = new PGlite();
  await applyMigrations((sql) => client.exec(sql));
  db = drizzle(client);
});

afterAll(async () => {
  await client.close();
});

beforeEach(async () => {
  await client.exec("TRUNCATE TABLE users CASCADE");
});

describe("avatares editoriales sin almacenamiento", () => {
  it("guarda el preset como referencia interna y lo limpia al subir foto", async () => {
    const [ana] = await db.insert(users).values({ email: "ana@example.com" }).returning();
    await setMemberAvatarUrl(db, ana!.id, "https://ejemplo.blob.vercel-storage.com/avatars/ana.webp");

    expect(await setMemberAvatarPreset(db, ana!.id, "pl-07")).toEqual({
      status: "saved",
      previousAvatarUrl: "https://ejemplo.blob.vercel-storage.com/avatars/ana.webp",
      avatarUrl: "preset:pl-07",
      avatarPreset: "pl-07",
    });
    const [stored] = await db.select({ avatarUrl: users.avatarUrl, avatarPreset: users.avatarPreset }).from(users).where(eq(users.id, ana!.id));
    expect(stored).toEqual({ avatarUrl: "preset:pl-07", avatarPreset: "pl-07" });

    await setMemberAvatarUrl(db, ana!.id, null);
    const [cleared] = await db.select({ avatarUrl: users.avatarUrl, avatarPreset: users.avatarPreset }).from(users).where(eq(users.id, ana!.id));
    expect(cleared).toEqual({ avatarUrl: null, avatarPreset: null });
  });

  it("rechaza ids fuera del catálogo y usuarios inexistentes", async () => {
    const [ana] = await db.insert(users).values({ email: "ana@example.com" }).returning();
    expect(await setMemberAvatarPreset(db, ana!.id, "pl-13")).toEqual({ status: "invalid" });
    expect(await setMemberAvatarPreset(db, ana!.id, "https://evil.example/x.png")).toEqual({ status: "invalid" });
    expect(await setMemberAvatarPreset(db, "00000000-0000-4000-8000-000000000000", "pl-01")).toEqual({ status: "missing" });
    await expect(client.exec(`UPDATE users SET avatar_preset = 'pl-99' WHERE id = '${ana!.id}'`)).rejects.toThrow();
  });

  it("detecta referencias de preset almacenadas", () => {
    expect(isStoredAvatarPresetRef("preset:pl-12")).toBe(true);
    expect(isStoredAvatarPresetRef("preset:pl-00")).toBe(false);
    expect(isStoredAvatarPresetRef("https://ejemplo.com/preset:pl-01")).toBe(false);
    expect(isStoredAvatarPresetRef(null)).toBe(false);
  });
});

import { expect, test } from "./fixtures";

test("mantiene el tamaño y muestra el escudo local si el proveedor no responde", async ({ page }, testInfo) => {
  const origin = "http://127.0.0.1:3100";
  const testClient = `198.51.100.${212 + testInfo.repeatEachIndex}`;
  const unlock = await page.request.post("/api/beta/unlock", {
    headers: { origin, "x-forwarded-for": testClient },
    data: { code: "2026", next: "/app/liga-mx" },
  });
  expect(unlock.ok()).toBe(true);
  let release = () => {};
  const delay = new Promise<void>((resolve) => { release = resolve; });
  let requested = false;
  await page.route("https://sports.bzzoiro.com/img/league/**", async (route) => {
    requested = true;
    await delay;
    await route.abort();
  });
  try {
    await page.goto("/app/liga-mx", { waitUntil: "domcontentloaded" });
    const crest = page.locator('[data-league-hero] [data-emblem-league="liga-mx"]').first();
    await expect(crest).toBeVisible();
    await expect.poll(() => requested).toBe(true);
    const before = await crest.boundingBox();
    expect(before).not.toBeNull();
    const img = crest.locator("img");
    await expect(img).toHaveAttribute("src", /^\/brand\/sports\/liga-mx\//, { timeout: 6000 });
    await expect.poll(() => img.evaluate((node) => node instanceof HTMLImageElement && node.naturalWidth > 0)).toBe(true);
    const after = await crest.boundingBox();
    expect(after).not.toBeNull();
    expect(after!.width).toBeCloseTo(before!.width, 3);
    expect(after!.height).toBeCloseTo(before!.height, 3);
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
});

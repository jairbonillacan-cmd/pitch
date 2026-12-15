import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

async function unlockBeta(page: Page, ipSuffix: number): Promise<void> {
  const res = await page.request.post("/api/beta/unlock", {
    headers: {
      "x-forwarded-for": `198.51.100.${ipSuffix}`,
      origin: "http://127.0.0.1:3100",
    },
    data: { code: "2026", next: "/app" },
  });
  expect(res.ok()).toBe(true);
}

async function assertNoOverflow(page: Page, label: string): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overflow, `Desborde horizontal en ${label}`).toBe(false);
}

test.describe("ADR-042/043/044 · URLs cortas 308, expansión fútbol, insignias, preferencias y tablas", () => {
  test("redirecciones 308 legadas -> /t/ y /g/, y nuevas ligas (Champions, MLS, Brasileirão) cargan limpias", async ({
    page,
  }, testInfo) => {
    await unlockBeta(page, testInfo.project.name === "mobile" ? 151 : 141);

    const teamRedirect = await page.request.get("/app/liga-mx/teams/monterrey", {
      maxRedirects: 0,
    });
    expect(teamRedirect.status()).toBe(308);
    expect(teamRedirect.headers()["location"]).toContain("/app/liga-mx/t/monterrey");

    for (const league of ["champions-league", "mls", "brasileirao"] as const) {
      const resp = await page.goto(`/app/${league}`);
      expect(resp?.status()).toBe(200);
      await expect(page.locator("#main")).toBeVisible();
      await assertNoOverflow(page, `/app/${league}`);
    }

    await page.goto("/app/liga-mx");
    await expect(page.locator(".pl-st-table [data-form-squares]")).toHaveCount(18);
    if (testInfo.project.name === "desktop") {
      await expect(page.locator(".pl-st-table [data-form-squares]").first()).toBeVisible();
    }
    await expect(page.locator(".pl-st-table .pl-st-form-pill")).toHaveCount(0);
    await expect(page.locator("#pl-league-tab-equipos")).toHaveCount(0);
  });

  test("Insignias en modal de perfil, Preferencias agrupadas (Soporte/Telegram/Baja) y menú limpio en móvil y escritorio", async ({
    page,
  }, testInfo) => {
    await unlockBeta(page, testInfo.project.name === "mobile" ? 152 : 142);

    await page.goto("/app/u/jair");
    const badgesBtn = page.locator("[data-open-badges-modal]").first();
    await expect(badgesBtn).toBeVisible();
    await badgesBtn.click();
    const badgesDialog = page.locator("dialog[data-badge-picker-dialog]");
    await expect(badgesDialog).toBeVisible();
    await badgesDialog.getByRole("button", { name: /Cerrar|Listo/i }).first().click();
    await expect(badgesDialog).not.toBeVisible();

    const profileTrigger = page.locator("[data-profile-menu-trigger]").first();
    await profileTrigger.click();
    const profileMenu = page.locator('[aria-label="Menú de tu cuenta"]');
    await expect(profileMenu).toBeVisible();
    await expect(profileMenu).toContainText("Invitar amigos");
    await expect(profileMenu).not.toContainText("Facturación");
    await expect(profileMenu).not.toContainText("0.0.1-alpha");

    await page.goto("/app/account?tab=prefs");
    const preferences = page.locator("#main").getByRole("tabpanel", { name: /Preferencias/i });
    await expect(preferences).toBeVisible();
    const feedback = preferences.locator("[data-prefs-feedback-row]");
    await expect(feedback).toBeVisible();
    await expect(preferences.locator("[data-prefs-support-row]")).toBeVisible();
    await expect(preferences.locator("[data-prefs-telegram-row]")).toBeVisible();
    await expect(preferences.locator("[data-prefs-delete-account-row]")).toBeVisible();

    await feedback.click();
    const supportDialog = page.locator('dialog[data-support-dialog="feedback"]');
    await expect(supportDialog).toBeVisible();
    await supportDialog.getByRole("button", { name: /Cerrar|Cancelar/i }).first().click();
    await expect(supportDialog).not.toBeVisible();

    await assertNoOverflow(page, "/app/account?tab=prefs");
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa"])
      .analyze();
    expect(violations).toEqual([]);

    for (const [route, content] of [
      ["/app/momios", "[data-odds-spacetime-anchored]"],
      ["/app/historial", "[data-hist-daily-parlays]"],
    ] as const) {
      await page.goto(route);
      await expect(page.locator(content)).toBeVisible();
      await assertNoOverflow(page, route);
    }
  });
});

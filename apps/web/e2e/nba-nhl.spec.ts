import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import AxeBuilder from "@axe-core/playwright";
import { isOverdueEvent } from "@pitchlab/contracts";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";

interface RawSnapshot {
  games: Array<{
    id: string;
    status: string;
    startTime: string;
    home: { name: string; shortName: string };
    away: { name: string; shortName: string };
  }>;
  analyses: Record<
    string,
    {
      projection?: { home: number; away: number; total: number };
      x12?: [number, number, number];
      marketGroups?: Array<{ group: string }>;
      factors?: Array<{ label: string; detail?: string }>;
    }
  >;
}

const E2E_DIR = path.dirname(fileURLToPath(import.meta.url));

function readRealSnapshot(league: "nba" | "nhl"): RawSnapshot {
  const file = path.resolve(E2E_DIR, `../../../data/snapshots/${league}/latest.json`);
  return JSON.parse(fs.readFileSync(file, "utf8")) as RawSnapshot;
}

const NBA_SNAP = readRealSnapshot("nba");
const NHL_SNAP = readRealSnapshot("nhl");

function upcoming(snapshot: RawSnapshot) {
  const now = Date.now();
  return snapshot.games.filter((game) => game.status === "scheduled" && Date.parse(game.startTime) > now);
}

function forecastGame(league: "nba" | "nhl", snapshot: RawSnapshot) {
  const games = upcoming(snapshot).filter((game) => snapshot.analyses[game.id]);
  const game = games.find((g) => snapshot.analyses[g.id]?.factors?.some((f) => /tiempo extra/i.test(f.label))) ?? games[0];
  if (!game) throw new Error(`Falta un partido futuro con pronóstico en el corte de ${league}`);
  return game;
}

function emptyForecast() {
  for (const [league, snapshot] of [["nba", NBA_SNAP], ["nhl", NHL_SNAP]] as const) {
    const game = upcoming(snapshot).find((g) => !snapshot.analyses[g.id]);
    if (game) return { league, game };
  }
  return null;
}

const SCREENSHOTS_DIR = path.resolve(E2E_DIR, "../test-results/screenshots");

async function unlockClub(page: Page): Promise<void> {
  const uniqueIp = `198.51.${Math.floor(Math.random() * 200) + 10}.${Math.floor(Math.random() * 200) + 10}`;
  const unlock = await page.request.post("/api/beta/unlock", {
    headers: { "x-forwarded-for": uniqueIp, origin: "http://127.0.0.1:3100" },
    data: { code: "2026", next: "/app" },
  });
  expect(unlock.ok()).toBe(true);
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

async function assertAxeClean(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(results.violations).toEqual([]);
}

async function toggleTheme(page: Page): Promise<string> {
  const before = await page.evaluate(() => document.documentElement.dataset.theme ?? "dark");
  await page.locator("[data-profile-menu-trigger]:visible").click();
  await page.locator('.pl-profile-menu:popover-open [data-theme-option][aria-pressed="false"]').click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".pl-profile-menu:popover-open")).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset.theme ?? "dark"))
    .not.toBe(before);
  await page.waitForTimeout(300);
  return page.evaluate(() => document.documentElement.dataset.theme ?? "dark");
}

async function saveShot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SCREENSHOTS_DIR, name), fullPage: false });
}

test.describe("Fase 2 NBA y NHL en rutas reales", () => {
  test.beforeEach(async ({ page }, testInfo) => {
    if (testInfo.project.name === "mobile") {
      await page.setViewportSize({ width: 375, height: 812 });
    }
    await unlockClub(page);
  });

  test("muestra NBA y NHL en el selector de /app y carga /app/nba y su ficha sin empate", async ({
    page,
  }, testInfo) => {
    const vp = testInfo.project.name === "mobile" ? "375px" : "desktop";
    const nbaGame = forecastGame("nba", NBA_SNAP);
    const nbaAnalysis = NBA_SNAP.analyses[nbaGame.id]!;

    await page.goto("/app");
    const sportGroup = page.getByRole("group", { name: "Elegir deporte" });
    await expect(sportGroup.getByRole("button", { name: /Basquetbol/i })).toBeVisible();
    await expect(sportGroup.getByRole("button", { name: /Hockey/i })).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.goto("/app/nba");
    await expect(page.getByRole("heading", { name: /NBA/i }).first()).toBeVisible();
    const nbaGamesTab = page.getByRole("tab", { name: /^Partidos/i });
    if ((await nbaGamesTab.count()) > 0) {
      await nbaGamesTab.click();
    }
    const firstNbaCard = page.locator("#main [data-game-card]:visible").first();
    await expect(firstNbaCard).toBeVisible();
    await expect(firstNbaCard.getByLabel("Empate")).toHaveCount(0);
    await expect(firstNbaCard).not.toContainText("Tachyon");
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page);
    await saveShot(page, `nba-hub-dark-${vp}.png`);

    await page.goto(`/app/nba/games/${nbaGame.id}`);
    const main = page.locator("#main");
    const studio = page.locator("#main [data-match-studio]:visible");
    await expect(studio).toBeVisible();
    await expect(studio).toContainText(nbaGame.home.name);
    await expect(studio).toContainText(nbaGame.away.name);
    await expect(studio).toContainText("Puntos esperados");
    if (nbaAnalysis.projection) {
      await expect(studio).toContainText(nbaAnalysis.projection.home.toFixed(1));
      await expect(studio).toContainText(nbaAnalysis.projection.away.toFixed(1));
    }
    await expect(studio.getByLabel("Empate")).toHaveCount(0);

    const tabs = main.locator('[role="tab"]:visible');
    expect(await tabs.count()).toBeGreaterThanOrEqual(3);
    if (vp === "375px") {
      const tabHeights = await tabs.evaluateAll((els) =>
        els.map((el) => Math.round(el.getBoundingClientRect().height)),
      );
      for (const h of tabHeights) {
        expect(h).toBeGreaterThanOrEqual(44);
      }
    }

    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page);
    await saveShot(page, `nba-ficha-dark-${vp}.png`);

    await main.locator('[role="tab"][data-section-tab="numeros"]:visible').click();
    const expectedGroup = nbaAnalysis.marketGroups?.[0]?.group;
    if (expectedGroup) {
      await expect(main).toContainText(expectedGroup);
    }
    await expect(main).not.toContainText("Ambos equipos anotan");

    const nextTheme = await toggleTheme(page);
    expect(nextTheme).toBe("light");
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page);
    await saveShot(page, `nba-ficha-light-${vp}.png`);
  });

  test("carga /app/nhl y su ficha con factor de tiempo extra o penales", async ({ page }, testInfo) => {
    const vp = testInfo.project.name === "mobile" ? "375px" : "desktop";
    const nhlGame = forecastGame("nhl", NHL_SNAP);
    const nhlAnalysis = NHL_SNAP.analyses[nhlGame.id]!;

    await page.goto("/app/nhl");
    await expect(page.getByRole("heading", { name: /NHL/i }).first()).toBeVisible();
    const nhlGamesTab = page.getByRole("tab", { name: /^Partidos/i });
    if ((await nhlGamesTab.count()) > 0) {
      await nhlGamesTab.click();
    }
    const firstNhlCard = page.locator("#main [data-game-card]:visible").first();
    await expect(firstNhlCard).toBeVisible();
    await expect(firstNhlCard.getByLabel("Empate")).toHaveCount(0);
    await expect(firstNhlCard).not.toContainText("Tachyon");
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page);
    await saveShot(page, `nhl-hub-dark-${vp}.png`);

    await page.goto(`/app/nhl/games/${nhlGame.id}`);
    const main = page.locator("#main");
    const studio = page.locator("#main [data-match-studio]:visible");
    await expect(studio).toBeVisible();
    await expect(studio).toContainText(nhlGame.home.name);
    await expect(studio).toContainText(nhlGame.away.name);
    if (nhlAnalysis.projection) {
      await expect(studio).toContainText(nhlAnalysis.projection.home.toFixed(2));
      await expect(studio).toContainText(nhlAnalysis.projection.away.toFixed(2));
    }
    const otPill = studio.locator("[data-overtime-pill]");
    await expect(otPill).toBeVisible();
    await expect(otPill).toContainText("Tiempo extra");
    await expect(otPill).toContainText("se define en tiempo extra o penales");

    const [studioBox, otBox] = await Promise.all([studio.boundingBox(), otPill.boundingBox()]);
    expect(studioBox).not.toBeNull();
    expect(otBox).not.toBeNull();
    expect(otBox!.x + otBox!.width).toBeLessThanOrEqual(studioBox!.x + studioBox!.width + 1);

    await expect(studio.getByLabel("Empate")).toHaveCount(0);
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page);
    await saveShot(page, `nhl-ficha-dark-${vp}.png`);

    await main.locator('[role="tab"][data-section-tab="numeros"]:visible').click();
    const expectedGroup = nhlAnalysis.marketGroups?.[0]?.group;
    if (expectedGroup) {
      await expect(main).toContainText(expectedGroup);
    }
  });

  test("un enlace vencido de NHL regresa a la liga sin mostrar otro partido", async ({ page }) => {
    const now = Date.now();
    const expired = NHL_SNAP.games.find((g) => isOverdueEvent("nhl", g.status, g.startTime, now));
    test.skip(!expired, "El corte no contiene partidos de NHL vencidos sin resultado.");
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/app/nhl/games/${expired!.id}`);
    await expect(page).toHaveURL(/\/app\/nhl\/?$/);
    await expect(page.getByRole("heading", { name: /NHL/i }).first()).toBeVisible();
    await expect(page.locator("[data-match-studio]")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("muestra estado vacío honesto cuando el snapshot omite pronóstico y confianza", async ({
    page,
  }, testInfo) => {
    const empty = emptyForecast();
    test.skip(!empty, "El corte no contiene un encuentro futuro sin pronóstico.");
    const vp = testInfo.project.name === "mobile" ? "375px" : "desktop";

    await page.goto(`/app/${empty!.league}/games/${empty!.game.id}`);
    const main = page.locator("#main");
    const studio = page.locator("#main [data-match-studio]:visible");
    await expect(studio).toBeVisible();
    await expect(studio.locator("[data-empty-forecast]")).toBeVisible();
    await expect(studio).toContainText("Sin pronóstico");
    await expect(main).toContainText(/Aún no hay (picks|selecciones) publicad[ao]s/i);
    await main.locator('[role="tab"][data-section-tab="ia"]:visible').click();
    await expect(main).toContainText("Sin lectura publicada");
    await expect(main).not.toContainText("Simulador del partido");
    await assertNoHorizontalOverflow(page);
    await assertAxeClean(page);
    await saveShot(page, `empty-forecast-${vp}.png`);
  });
});

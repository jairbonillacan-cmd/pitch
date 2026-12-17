import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const APP = path.resolve(__dirname, "../app");
const read = (rel: string): string => fs.readFileSync(path.join(APP, rel), "utf8");

describe("CSS dividido por ruta", () => {
  it("Inicio carga su hoja solo en su página y el club recibe la parte compartida", () => {
    expect(read("app/loading.tsx")).not.toContain("club-home");
    expect(read("app/layout.tsx")).toContain('import "../club-home-shared.css";');
    expect(read("app/page.tsx")).toContain('import "../club-home.css";');
  });

  it("la ficha de partido no carga el panorama del hub de liga", () => {
    const ficha = read("app/[league]/g/[gameSlug]/page.tsx");
    expect(ficha).toContain('import "../../../../sport-outlook.css";');
    expect(ficha).not.toContain("sport-outlook-panorama.css");
  });

  it("el hub de liga carga la hoja base y el panorama en ese orden", () => {
    const src = read("app/[league]/page.tsx");
    const base = src.indexOf("sport-outlook.css");
    const panorama = src.indexOf("sport-outlook-panorama.css");
    expect(base).toBeGreaterThanOrEqual(0);
    expect(panorama).toBeGreaterThan(base);
    expect(read("app/[league]/games/[gameId]/page.tsx")).not.toContain(".css");
  });

  it("las reglas del club que solo usan algunas páginas salen del layout", () => {
    const layout = read("app/layout.tsx");
    for (const sheet of ["club-sports-pages.css", "club-account-pages.css", "club-home-rail.css"]) {
      expect(layout).not.toContain(sheet);
    }
    const imports: Array<[string, string]> = [
      ["app/page.tsx", "club-sports-pages.css"],
      ["app/page.tsx", "club-home-rail.css"],
      ["app/[league]/page.tsx", "club-sports-pages.css"],
      ["app/[league]/g/[gameSlug]/page.tsx", "club-sports-pages.css"],
      ["app/[league]/t/[teamSlug]/page.tsx", "club-sports-pages.css"],
      ["app/[league]/t/[teamSlug]/p/[playerSlug]/page.tsx", "club-sports-pages.css"],
      ["app/[league]/arbitros/page.tsx", "club-sports-pages.css"],
      ["app/[league]/r/[refereeSlug]/page.tsx", "club-sports-pages.css"],
      ["app/account/page.tsx", "club-account-pages.css"],
      ["app/lab/page.tsx", "club-account-pages.css"],
      ["app/u/[handle]/page.tsx", "club-account-pages.css"],
      ["app/juego-responsable/page.tsx", "club-account-pages.css"],
    ];
    for (const [rel, sheet] of imports) {
      const src = read(rel);
      const first = src.match(/^import "[^"]+\.css";$/m);
      expect(first?.[0] ?? "", rel).toContain(rel === "app/page.tsx" ? "club-sports-pages.css" : sheet);
      expect(src, rel).toContain(sheet);
    }
    const home = read("app/page.tsx");
    expect(home.indexOf("club-home-rail.css")).toBeLessThan(home.indexOf("club-home.css"));
  });

  it("las hojas nuevas viven en @layer components", () => {
    for (const rel of [
      "club-home-shared.css",
      "sport-outlook-panorama.css",
      "club-sports-pages.css",
      "club-account-pages.css",
      "club-home-rail.css",
    ]) {
      expect(read(rel).trimStart().startsWith("@layer components")).toBe(true);
    }
  });

  it("public-mobile-nav.css y badges.css salen de los layouts globales y viven en sus superficies", () => {
    expect(read("layout.tsx")).not.toContain("public-mobile-nav.css");
    expect(read("public-surfaces.css")).toContain('@import "./public-mobile-nav.css";');

    const clubLayout = read("app/layout.tsx");
    expect(clubLayout).not.toContain("badges.css");
    expect(clubLayout).not.toMatch(/^import\s+\{[^}]*ExpiredPassGate/m);

    for (const rel of [
      "app/account/page.tsx",
      "app/u/[handle]/page.tsx",
      "app/lab/page.tsx",
      "app/social/page.tsx",
    ]) {
      expect(read(rel), rel).toContain("badges.css");
    }

    const labPage = read("app/lab/page.tsx");
    expect(labPage).not.toContain("live.css");
    expect(labPage).not.toContain("account-v2.css");

    const clubLegacy = read("club-legacy.css");
    expect(clubLegacy).not.toContain(".pl-header-overlay-link");
    expect(clubLegacy).not.toContain(".pl-more-sheet-dialog");
    expect(clubLegacy).not.toContain(".pl-more-sheet-inner");
  });

  it("launch-screen.css, account-v2.css, atomic-* y alerts/referees/standings se cargan por subconjunto exacto", () => {
    expect(read("globals.css")).not.toContain("launch-screen.css");
    expect(read("app/u/[handle]/page.tsx")).not.toContain("account-v2.css");
    expect(fs.existsSync(path.join(APP, "atomic-kit.css"))).toBe(false);

    for (const rel of [
      "atomic-core.css",
      "atomic-table.css",
      "atomic-pitch.css",
      "atomic-betlab.css",
      "atomic-livebar.css",
      "alerts.css",
      "referees.css",
      "standings-brackets.css",
      "editorial-primitives.css",
      "launch-screen.css",
    ]) {
      expect(read(rel).trimStart().startsWith("@layer components"), rel).toBe(true);
    }

    const home = read("app/page.tsx");
    expect(home).toContain("atomic-core.css");
    expect(home).not.toMatch(/atomic-(?:kit|table|pitch|betlab|livebar)\.css/);

    for (const rel of ["app/comparar/page.tsx", "app/momios/page.tsx", "app/[league]/page.tsx"]) {
      const src = read(rel);
      expect(src, rel).toContain("atomic-core.css");
      expect(src, rel).not.toMatch(/atomic-(?:kit|table|pitch|betlab|livebar)\.css/);
    }

    const lab = read("app/lab/page.tsx");
    expect(lab).toContain("atomic-livebar.css");
    expect(lab).not.toMatch(/atomic-(?:kit|core|table|pitch|betlab)\.css/);

    const picks = read("app/picks/page.tsx");
    expect(picks).not.toMatch(/atomic-(?:kit|core|table|pitch|betlab|livebar)\.css/);

    for (const rel of [
      "app/props/page.tsx",
      "app/[league]/t/[teamSlug]/page.tsx",
      "app/[league]/t/[teamSlug]/p/[playerSlug]/page.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).toContain("atomic-core.css");
      expect(src, rel).toContain("atomic-table.css");
      expect(src, rel).toContain("atomic-betlab.css");
      expect(src, rel).not.toMatch(/atomic-(?:kit|pitch|livebar)\.css/);
    }

    const match = read("app/[league]/g/[gameSlug]/page.tsx");
    expect(match).toContain("atomic-core.css");
    expect(match).toContain("atomic-table.css");
    expect(match).toContain("atomic-pitch.css");
    expect(match).not.toMatch(/atomic-(?:kit|betlab|livebar)\.css/);

    const precio = read("precio/page.tsx");
    expect(precio).not.toContain("sofascore-kit.css");
    expect(precio).not.toContain("editorial-primitives.css");
    expect(read("app/layout.tsx")).not.toContain("editorial-primitives.css");
    expect(read("sofascore-kit.css")).not.toContain(".pl-sf-pill");
    expect(read("sofascore-kit.css")).not.toContain(".pl-sf-settings-row");

    const previewPath = path.resolve(APP, "../../../packages/ui/.storybook/preview.ts");
    const previewSrc = fs.readFileSync(previewPath, "utf8");
    const sfIdx = previewSrc.indexOf("sofascore-kit.css");
    const epIdx = previewSrc.indexOf("editorial-primitives.css");
    expect(sfIdx).toBeGreaterThanOrEqual(0);
    expect(epIdx).toBeGreaterThan(sfIdx);

    const standingsChunk = fs.readFileSync(
      path.resolve(APP, "../src/client/css-chunks/standings-brackets.ts"),
      "utf8",
    );
    expect(standingsChunk.indexOf("editorial-primitives.css")).toBeGreaterThanOrEqual(0);
    expect(standingsChunk.indexOf("editorial-primitives.css")).toBeLessThan(
      standingsChunk.indexOf("standings-brackets.css"),
    );

    const alertas = read("app/alertas/page.tsx");
    expect(alertas).toContain("alerts.css");
    expect(alertas).not.toMatch(/(?:alerts-referees|referees|standings-brackets)\.css/);

    for (const rel of ["app/[league]/arbitros/page.tsx", "app/[league]/r/[refereeSlug]/page.tsx"]) {
      const src = read(rel);
      expect(src, rel).toContain("referees.css");
      expect(src, rel).not.toMatch(/(?:alerts-referees|alerts|standings-brackets)\.css/);
    }

    for (const rel of ["app/[league]/page.tsx", "app/[league]/t/[teamSlug]/page.tsx"]) {
      const src = read(rel);
      expect(src, rel).toContain("standings-brackets.css");
      expect(src, rel).not.toMatch(/(?:alerts-referees|alerts|referees)\.css/);
    }
  });

  it("las hojas secundarias del club se cargan de forma diferida sin @import bloqueante", () => {
    expect(read("club-home.css")).not.toContain("club-home-detail.css");
    expect(read("picks-screener.css")).not.toContain("picks-secondary.css");
    const clubLegacy = read("club-legacy.css");
    expect(clubLegacy).not.toContain("cmd-palette.css");
    expect(clubLegacy).not.toContain("profile-menu.css");
    expect(clubLegacy).not.toContain("notif-inbox.css");
    expect(clubLegacy).toContain(".pl-bell-btn");
    expect(clubLegacy).toContain(".pl-bell-count");

    const clientRoot = path.resolve(APP, "../src/client");
    const lazyCss = fs.readFileSync(path.join(clientRoot, "lazy-css.ts"), "utf8");
    const bridge = fs.readFileSync(path.join(clientRoot, "platform-client-bridge.tsx"), "utf8");
    expect(bridge).toContain("registerAllLazyCss()");
    for (const [key, sheet] of [
      ["home-detail", "club-home-detail.css"],
      ["standings-brackets", "standings-brackets.css"],
      ["atomic-table", "atomic-table.css"],
      ["atomic-pitch", "atomic-pitch.css"],
      ["atomic-livebar", "atomic-livebar.css"],
      ["picks-secondary", "picks-secondary.css"],
      ["cmd-palette", "cmd-palette.css"],
      ["profile-menu", "profile-menu.css"],
      ["notif-inbox", "notif-inbox.css"],
    ] as const) {
      expect(lazyCss, key).toContain(`"./css-chunks/${key}"`);
      const wrapper = fs.readFileSync(path.join(clientRoot, `css-chunks/${key}.ts`), "utf8");
      expect(wrapper, key).toContain(`"../../../app/${sheet}"`);
      expect(fs.existsSync(path.join(APP, sheet)), sheet).toBe(true);
    }

    const picksUiRoot = path.resolve(APP, "../../../packages/ui/src/platform/club");
    const picksFinder = fs.readFileSync(path.join(picksUiRoot, "PicksFinderView.tsx"), "utf8");
    const picksWidgets = fs.readFileSync(
      path.join(picksUiRoot, "picks/PicksScreenerWidgets.tsx"),
      "utf8",
    );
    expect(picksFinder).toContain('ensureLazyCss("atomic-livebar")');
    expect(picksWidgets).toContain('ensureLazyCss("atomic-livebar")');
  });
});

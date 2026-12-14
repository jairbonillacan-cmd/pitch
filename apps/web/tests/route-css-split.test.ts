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
    for (const rel of ["app/[league]/page.tsx", "app/[league]/games/[gameId]/page.tsx"]) {
      const src = read(rel);
      const base = src.indexOf("sport-outlook.css");
      const panorama = src.indexOf("sport-outlook-panorama.css");
      expect(base).toBeGreaterThanOrEqual(0);
      expect(panorama).toBeGreaterThan(base);
    }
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
});

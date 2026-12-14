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

  it("las hojas nuevas viven en @layer components", () => {
    for (const rel of ["club-home-shared.css", "sport-outlook-panorama.css"]) {
      expect(read(rel).trimStart().startsWith("@layer components")).toBe(true);
    }
  });
});

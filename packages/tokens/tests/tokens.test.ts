import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BRAND_TOKENS, LIGHT_THEME_TOKENS, DERIVED_DARK_TOKENS } from "../src/index";

describe("@pitchlab/tokens", () => {
  it("expone los tokens oficiales de pitchlab-brand sin alterarlos", () => {
    expect(BRAND_TOKENS["--brand-primary"]).toBe("#B49AFF");
    expect(BRAND_TOKENS["--background-primary"]).toBe("#0B1020");
    expect(BRAND_TOKENS["--surface-default"]).toBe("#151E34");
  });

  it("expone las 3 curvas canónicas de ADR-065 en BRAND_TOKENS y dist/tokens.css", () => {
    expect(BRAND_TOKENS["--ease-out"]).toBe("cubic-bezier(0.23, 1, 0.32, 1)");
    expect(BRAND_TOKENS["--ease-in-out"]).toBe("cubic-bezier(0.77, 0, 0.175, 1)");
    expect(BRAND_TOKENS["--ease-drawer"]).toBe("cubic-bezier(0.32, 0.72, 0, 1)");
    const css = readFileSync(resolve(import.meta.dirname, "../dist/tokens.css"), "utf8");
    expect(css).toContain("--ease-out: cubic-bezier(0.23, 1, 0.32, 1);");
    expect(css).toContain("--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);");
    expect(css).toContain("--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);");
  });

  it("incluye los tokens derivados del tema claro y oscuro según DESIGN_SYSTEM.md §1.1-1.2", () => {
    expect(LIGHT_THEME_TOKENS["--brand-primary"]).toBe("#5940B2");
    expect(LIGHT_THEME_TOKENS["--on-primary"]).toBe("#FFFFFF");
    expect(LIGHT_THEME_TOKENS["--glow"]).toBe("#5940B21f");
    expect(DERIVED_DARK_TOKENS["--on-primary"]).toBe("var(--background-primary)");
    expect(DERIVED_DARK_TOKENS["--glow"]).toBe("#B49AFF26");
  });

  it("genera dist/theme.css con el bloque @theme de Tailwind v4", () => {
    const css = readFileSync(resolve(import.meta.dirname, "../dist/theme.css"), "utf8");
    expect(css).toContain("@theme");
    expect(css).toContain("--color-brand-primary: var(--brand-primary)");
    expect(css).toContain(':root[data-theme="light"]');
    expect(css).toContain("--pl-orb-rose: #EC4899;");
    expect(css).toContain("--pl-orb-rose: #DB2777;");
  });

  it("todos los presets de avatar --pl-avatar-preset-01..12 cumplen contraste WCAG AA (>= 4.5:1) sobre blanco", () => {
    const css = readFileSync(resolve(import.meta.dirname, "../dist/tokens.css"), "utf8");
    const parseRgb = (hex: string): [number, number, number] => [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
    const luminance = ([r, g, b]: readonly [number, number, number]): number => {
      const channel = (v: number): number => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
    };
    const contrastWithWhite = (rgb: readonly [number, number, number]): number => 1.05 / (luminance(rgb) + 0.05);

    for (let i = 1; i <= 12; i += 1) {
      const key = `--pl-avatar-preset-${String(i).padStart(2, "0")}`;
      const match = new RegExp(`${key}:\\s*([^;]+);`).exec(css);
      expect(match?.[1], `falta ${key}`).toBeTruthy();
      const hexes = match![1]!.match(/#[0-9A-Fa-f]{6}/g) ?? [];
      expect(hexes.length, `${key} debe tener 2 paradas hex`).toBe(2);
      const a = parseRgb(hexes[0]!);
      const b = parseRgb(hexes[1]!);
      const mid: [number, number, number] = [
        Math.round((a[0] + b[0]) / 2),
        Math.round((a[1] + b[1]) / 2),
        Math.round((a[2] + b[2]) / 2),
      ];
      expect(contrastWithWhite(a), `${key} parada 1`).toBeGreaterThanOrEqual(4.5);
      expect(contrastWithWhite(b), `${key} parada 2`).toBeGreaterThanOrEqual(4.5);
      expect(contrastWithWhite(mid), `${key} punto medio`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

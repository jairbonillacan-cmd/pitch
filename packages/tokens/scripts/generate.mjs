import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const PKG_DIR = resolve(import.meta.dirname, "..");
const BRAND_CSS_PATH = resolve(PKG_DIR, "..", "..", "pitchlab-brand", "tokens", "brand-tokens.css");
const DIST_DIR = join(PKG_DIR, "dist");
const SRC_DIR = join(PKG_DIR, "src");

mkdirSync(DIST_DIR, { recursive: true });
mkdirSync(SRC_DIR, { recursive: true });

const brandCss = readFileSync(BRAND_CSS_PATH, "utf8");

// Extraer pares --variable: valor del bloque :root principal
const rootMatch = brandCss.match(/:root\s*\{([\s\S]*?)\}/);
const rawVars = {};
if (rootMatch && rootMatch[1]) {
  for (const line of rootMatch[1].split(/\r?\n/)) {
    const m = line.match(/^\s*(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/);
    if (m && m[1] && m[2]) {
      rawVars[m[1]] = m[2].trim();
    }
  }
}

const derivedAndLightCss = `
/* Tokens derivados (DESIGN_SYSTEM.md §1.1–1.2) */
:root, :root[data-theme="dark"] {
  color-scheme: dark;
  --bg-canvas: var(--background-primary);
  --bg-subtle: var(--background-secondary);
  --on-primary: #0B1020;
  --brand-primary-hover: #C6B2FF;
  --focus-ring: var(--brand-primary);
  --font-sans: var(--font-family);
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  --layout-max: var(--layout-content);
  --radius-xs: 6px;
  --radius-sm: var(--radius-control);
  --radius-md: var(--radius-panel);
  --radius-lg: var(--radius-overlay);
  --time-slow: 420ms;
  --glow: #B49AFF26;
  --shadow-card: none;
  --shadow-mascot: #0b102055;
  --shadow-nav: 0 8px 28px #0b102040;
  --shadow-nav-scrolled: 0 10px 32px #0b102066;
  --shadow-card-hover: none;
  --backdrop-modal: #0b1020b8;
  --backdrop-pin: #0b1020c4;
  --mask-solid: #000000;
  --success-subtle: #132A2E;
  --info-subtle: #182544;
  --warning-subtle: #2B2624;
  --danger-subtle: #2D1E30;

  /* Superficies sólidas derivadas y compatibilidad con tokens previos (sin cristal ni biseles) */
  --glass-scrim: #111114;
  --glass-nav: #000000;
  --glass-lens-bg: #000000;
  --glass-well-bg: #0B0B0E;
  --glass-card-matte: #000000;
  --glass-sheen: transparent;
  --glass-hover-boost: rgba(255, 255, 255, 0.06);
  --glass-corner-hi: #262630;
  --glass-corner-lo: #262630;
  --glass-rim-top: #262630;
  --glass-rim-bot: #262630;
  --glass-rim-clear: transparent;
  --glass-hover-corner-hi: #626274;
  --glass-hover-corner-lo: #626274;
  --glass-hover-rim-top: #626274;
  --glass-hover-rim-bot: #626274;
  --glass-feat-corner-hi: #735EC2;
  --glass-feat-corner-lo: #262630;
  --glass-feat-rim-top: #735EC2;
  --glass-feat-rim-bot: #262630;
  --glass-ring-shadow: none;

  /* PitchLab v4 · Modo Sólido Oscuro (#111114 lienzo -> #000000 tarjetas -> #14141A sub-bloques) */
  --pl-stage-bg: #111114;
  --pl-stage-subtle: #0B0B0E;
  --pl-stage-elevated: #000000;
  --pl-brand: #B49AFF;
  --pl-brand-solid: #7C3AED;
  --pl-brand-hover: #C8B4FF;
  --pl-accent: #7DD3FC;
  --pl-surface: #000000;
  --pl-surface-elevated: #14141A;
  --pl-surface-soft: #14141A;
  --pl-surface-hover: #1E1E26;
  --pl-surface-active: #25203B;
  --pl-text: #F8FAFC;
  --pl-text-secondary: #DCE1EC;
  --pl-text-muted: #ADB5C6;
  --pl-card-border: rgba(255, 255, 255, 0.065);
  --pl-border: #1E1E27;
  --pl-border-strong: #626274;
  --pl-row-rule: #1A1A22;
  --pl-perf-rule: #343442;
  --pl-success: #6EE7B7;
  --pl-warning: #FBBF24;
  --pl-danger: #FDA4AF;
  --pl-info: #7DD3FC;
  --pl-on-primary: #000000;
  --pl-on-solid: #FFFFFF;
  --pl-glow: rgba(180, 154, 255, 0.24);
  --pl-btn-primary-bg: #B49AFF;
  --pl-btn-primary-hover: #C8B4FF;
  --pl-btn-primary-fg: #000000;
  --pl-btn-accent-bg: #7C3AED;
  --pl-btn-accent-hover: #6D28D9;
  --pl-btn-accent-fg: #FFFFFF;
  --pl-glass-scrim-top: rgba(17, 17, 20, 0);
  --pl-glass-scrim: #111114;
  --pl-glass-nav: #000000;
  --pl-glass-rail: #000000;
  --pl-glass-menu: #000000;
  --pl-glass-lens: #000000;
  --pl-glass-card: #000000;
  --pl-glass-pill: #0E0E13;
  --pl-glass-modal: #0B0B0F;
  --pl-table-head-bg: #14141A;
  --pl-glass-input: #14141A;
  --pl-ring-top: rgba(255, 255, 255, 0.065);
  --pl-ring-mid: rgba(255, 255, 255, 0.065);
  --pl-ring-fade: rgba(255, 255, 255, 0.065);
  --pl-ring-bot: rgba(255, 255, 255, 0.065);
  --pl-ring-corner: rgba(255, 255, 255, 0.065);
  --pl-ring-feat-corner: #735EC2;
  --pl-ring-feat-top: #735EC2;
  --pl-ring-feat-bot: rgba(255, 255, 255, 0.08);
  --pl-card-shadow: none;
  --pl-lens-shadow: none;
  --pl-overlay-shadow: 0 16px 40px rgba(0, 0, 0, 0.56);
  --pl-atmo-opacity: 0;
  --pl-avatar-ring: #000000;
  --pl-psplit-track: rgba(255, 255, 255, 0.14);
  --pl-scrollbar-thumb: rgba(255, 255, 255, 0.22);
  --pl-modal-backdrop: rgba(0, 0, 0, 0.80);
  --pl-aura-default-home: #8B5CF6;
  --pl-aura-default-away: #EC4899;
  --pl-aura-1: var(--home-color, var(--pl-aura-default-home));
  --pl-aura-2: var(--away-color, var(--pl-aura-default-away));
  --pl-orb-violet: #8B5CF6;
  --pl-orb-emerald: #10B981;
  --pl-orb-pink: #EC4899;
  --pl-orb-rose: #EC4899;
  --pl-orb-sky: #38BDF8;
  --pl-orb-amber: #F59E0B;
  --pl-orb-opacity: 0;
  --pl-orb-opacity-subtle: 0;
  --pl-auth-beam: transparent;
  --pl-auth-lens: #000000;
  --pl-auth-pane: #14141A;
  --pl-auth-field: #14141A;
  --pl-auth-field-hover: #1E1E26;
  --pl-google-blue: #4285F4;
  --pl-google-green: #34A853;
  --pl-google-yellow: #FBBC05;
  --pl-google-red: #EA4335;
  --pl-locked-surface: #120F1E;
  --pl-compare-surface: #120F1E;

  /* Etiquetas semánticas planas con contraste >= 4.5:1 (sin contornos slop) */
  --pl-pill-brand-fg: #DDD6FE;
  --pl-pill-brand-bg: rgba(139, 92, 246, 0.12);
  --pl-pill-brand-border: transparent;
  --pl-pill-cortex-fg: #FBCFE8;
  --pl-pill-cortex-bg: rgba(236, 72, 153, 0.12);
  --pl-pill-cortex-border: transparent;
  --pl-pill-success-fg: #6EE7B7;
  --pl-pill-success-bg: rgba(16, 185, 129, 0.11);
  --pl-pill-success-border: transparent;
  --pl-pill-warning-fg: #FBBF24;
  --pl-pill-warning-bg: rgba(245, 158, 11, 0.11);
  --pl-pill-warning-border: transparent;
  --pl-pill-danger-fg: #FECDD3;
  --pl-pill-danger-bg: rgba(244, 63, 94, 0.12);
  --pl-pill-danger-border: transparent;
  --pl-pill-info-fg: #7DD3FC;
  --pl-pill-info-bg: rgba(14, 165, 233, 0.11);
  --pl-pill-info-border: transparent;

  /* Motores PitchLab Spacetime Suite v2.1 */
  --engine-tachyon: #7DD3FC;
  --engine-singularity: #C4B5FD;
  --engine-minkowski: #6EE7B7;
  --engine-geodesic: #FBBF24;
  --engine-cortex: #F9A8D4;

  /* Colores de marca de redes sociales (solo para sus logotipos) */
  --social-whatsapp: #25D366;

  /* Boleto exportable 4:5 / 9:16 (siempre estética nocturna editorial) */
  --share-card-bg: #07070A;
  --share-card-surface: rgba(255, 255, 255, 0.06);
  --share-card-fg: #FFFFFF;
  --share-card-secondary: #E4E4E7;
  --share-card-muted: #B4B4BE;
  --share-card-border: rgba(255, 255, 255, 0.16);
  --share-card-accent: #C4B5FD;
  --share-card-success: #6EE7B7;
  --share-card-warning: #FCD34D;
  --share-card-danger: #FDA4AF;

  /* Gradientes de avatar verificados */
  --avatar-grad-1: linear-gradient(135deg, #6D28D9, #2563EB);
  --avatar-grad-2: linear-gradient(135deg, #047857, #0284C7);
  --avatar-grad-3: linear-gradient(135deg, #B45309, #BE123C);
  --avatar-grad-4: linear-gradient(135deg, #4338CA, #7C3AED);
  --avatar-grad-5: linear-gradient(135deg, #0F766E, #4F46E5);

  /* Presets de avatar editorial (contraste >= 5.4:1 frente a --pl-on-solid #FFFFFF en oscuro y claro) */
  --pl-avatar-preset-01: linear-gradient(135deg, #047857 0%, #1E3A8A 100%);
  --pl-avatar-preset-02: linear-gradient(135deg, #5B21B6 0%, #1D4ED8 100%);
  --pl-avatar-preset-03: linear-gradient(135deg, #9A3412 0%, #9F1239 100%);
  --pl-avatar-preset-04: linear-gradient(135deg, #0369A1 0%, #1E40AF 100%);
  --pl-avatar-preset-05: linear-gradient(135deg, #065F46 0%, #0F766E 100%);
  --pl-avatar-preset-06: linear-gradient(135deg, #991B1B 0%, #9D174D 100%);
  --pl-avatar-preset-07: linear-gradient(135deg, #92400E 0%, #78350F 100%);
  --pl-avatar-preset-08: linear-gradient(135deg, #6D28D9 0%, #9D174D 100%);
  --pl-avatar-preset-09: linear-gradient(135deg, #334155 0%, #1E293B 100%);
  --pl-avatar-preset-10: linear-gradient(135deg, #075985 0%, #4C1D95 100%);
  --pl-avatar-preset-11: linear-gradient(135deg, #4338CA 0%, #6D28D9 100%);
  --pl-avatar-preset-12: linear-gradient(135deg, #86198F 0%, #1D4ED8 100%);
}

:root[data-theme="light"] {
  color-scheme: light;
  --brand-primary: #5940B2;
  --brand-primary-hover: #473294;
  --brand-accent: #1F6F99;
  --background-primary: #F3F5FD;
  --background-secondary: #EAEFF9;
  --background-elevated: #FFFFFF;
  --bg-canvas: var(--background-primary);
  --bg-subtle: var(--background-secondary);
  --surface-default: #FFFFFF;
  --surface-hover: #E9ECF7;
  --surface-active: #E6E0FF;
  --text-primary: #0B1020;
  --text-secondary: #3B4560;
  --text-muted: #505A74;
  --border-default: #D5DAE8;
  --border-strong: #7C87A3;
  --success: #0E6345;
  --warning: #7A4800;
  --danger: #A31D34;
  --info: #2744A3;
  --chart-model: #5940B2;
  --chart-observed: #1F6F99;
  --shadow-overlay: 0 16px 40px #0b10202e;
  --shadow-card: none;
  --on-primary: #FFFFFF;
  --glow: #5940B21f;
  --success-subtle: #E6F5EF;
  --info-subtle: #EBF0FC;
  --warning-subtle: #FDF3E6;
  --danger-subtle: #FCEBEC;

  /* Superficies sólidas claras (sin cristal ni biseles) */
  --glass-scrim: #EDF0F7;
  --glass-nav: #F7F8FC;
  --glass-lens-bg: #FFFFFF;
  --glass-well-bg: #E3E7F1;
  --glass-card-matte: #FFFFFF;
  --glass-sheen: transparent;
  --glass-hover-boost: rgba(11, 16, 32, 0.045);
  --glass-corner-hi: #D5DAE8;
  --glass-corner-lo: #D5DAE8;
  --glass-rim-top: #D5DAE8;
  --glass-rim-bot: #D5DAE8;
  --glass-rim-clear: transparent;
  --glass-hover-corner-hi: #7C87A3;
  --glass-hover-corner-lo: #7C87A3;
  --glass-hover-rim-top: #7C87A3;
  --glass-hover-rim-bot: #7C87A3;
  --glass-feat-corner-hi: #5940B2;
  --glass-feat-corner-lo: #D5DAE8;
  --glass-feat-rim-top: #5940B2;
  --glass-feat-rim-bot: #D5DAE8;
  --glass-ring-shadow: none;

  /* PitchLab v4 · Modo Sólido Claro por capas (contraste AA/AAA verificado) */
  --pl-stage-bg: #EDF0F7;
  --pl-stage-subtle: #E3E7F1;
  --pl-stage-elevated: #FFFFFF;
  --pl-brand: #5940B2;
  --pl-brand-solid: #6D28D9;
  --pl-brand-hover: #473294;
  --pl-accent: #075985;
  --pl-surface: #FFFFFF;
  --pl-surface-elevated: #F3F5FB;
  --pl-surface-soft: #F3F5FB;
  --pl-surface-hover: #E7ECF6;
  --pl-surface-active: #EAE4FF;
  --pl-text: #0B1020;
  --pl-text-secondary: #2B3448;
  --pl-text-muted: #515B72;
  --pl-card-border: rgba(15, 23, 42, 0.035);
  --pl-border: rgba(15, 23, 42, 0.08);
  --pl-border-strong: rgba(15, 23, 42, 0.22);
  --pl-row-rule: rgba(15, 23, 42, 0.065);
  --pl-perf-rule: rgba(81, 91, 114, 0.30);
  --pl-success: #065F46;
  --pl-warning: #92400E;
  --pl-danger: #9F1239;
  --pl-info: #1E40AF;
  --pl-on-primary: #FFFFFF;
  --pl-on-solid: #FFFFFF;
  --pl-glow: rgba(89, 64, 178, 0.16);
  --pl-btn-primary-bg: #5940B2;
  --pl-btn-primary-hover: #473294;
  --pl-btn-primary-fg: #FFFFFF;
  --pl-btn-accent-bg: #6D28D9;
  --pl-btn-accent-hover: #5940B2;
  --pl-btn-accent-fg: #FFFFFF;
  --pl-glass-scrim-top: rgba(237, 240, 247, 0);
  --pl-glass-scrim: #EDF0F7;
  --pl-glass-nav: #F7F8FC;
  --pl-glass-rail: #F7F8FC;
  --pl-glass-menu: #FFFFFF;
  --pl-glass-lens: #FFFFFF;
  --pl-glass-card: #FFFFFF;
  --pl-glass-pill: #FFFFFF;
  --pl-glass-modal: #FFFFFF;
  --pl-table-head-bg: #F4F6FB;
  --pl-glass-input: #F1F4FA;
  --pl-ring-top: rgba(15, 23, 42, 0.035);
  --pl-ring-mid: rgba(15, 23, 42, 0.035);
  --pl-ring-fade: rgba(15, 23, 42, 0.035);
  --pl-ring-bot: rgba(15, 23, 42, 0.035);
  --pl-ring-corner: rgba(15, 23, 42, 0.035);
  --pl-ring-feat-corner: rgba(89, 64, 178, 0.40);
  --pl-ring-feat-top: rgba(89, 64, 178, 0.32);
  --pl-ring-feat-bot: rgba(15, 23, 42, 0.06);
  --pl-card-shadow: none;
  --pl-lens-shadow: none;
  --pl-overlay-shadow: 0 12px 32px -6px rgba(15, 23, 42, 0.14);
  --pl-atmo-opacity: 0;
  --pl-avatar-ring: #FFFFFF;
  --pl-psplit-track: rgba(24, 24, 27, 0.13);
  --pl-scrollbar-thumb: rgba(24, 24, 27, 0.22);
  --pl-modal-backdrop: rgba(9, 9, 11, 0.56);
  --pl-aura-default-home: #7C3AED;
  --pl-aura-default-away: #DB2777;
  --pl-aura-1: var(--home-color, var(--pl-aura-default-home));
  --pl-aura-2: var(--away-color, var(--pl-aura-default-away));
  --pl-orb-violet: #7C3AED;
  --pl-orb-emerald: #059669;
  --pl-orb-pink: #DB2777;
  --pl-orb-rose: #DB2777;
  --pl-orb-sky: #0284C7;
  --pl-orb-amber: #D97706;
  --pl-orb-opacity: 0;
  --pl-orb-opacity-subtle: 0;
  --pl-auth-beam: transparent;
  --pl-auth-lens: #FFFFFF;
  --pl-auth-pane: #F3F5FB;
  --pl-auth-field: #F3F5FB;
  --pl-auth-field-hover: #FFFFFF;
  --pl-locked-surface: rgba(109, 40, 217, 0.07);
  --pl-compare-surface: rgba(109, 40, 217, 0.07);

  --pl-pill-brand-fg: #4C1D95;
  --pl-pill-brand-bg: rgba(109, 40, 217, 0.07);
  --pl-pill-brand-border: transparent;
  --pl-pill-cortex-fg: #831843;
  --pl-pill-cortex-bg: rgba(219, 39, 119, 0.07);
  --pl-pill-cortex-border: transparent;
  --pl-pill-success-fg: #065F46;
  --pl-pill-success-bg: rgba(5, 150, 105, 0.08);
  --pl-pill-success-border: transparent;
  --pl-pill-warning-fg: #78350F;
  --pl-pill-warning-bg: rgba(217, 119, 6, 0.08);
  --pl-pill-warning-border: transparent;
  --pl-pill-danger-fg: #881337;
  --pl-pill-danger-bg: rgba(225, 29, 72, 0.07);
  --pl-pill-danger-border: transparent;
  --pl-pill-info-fg: #1E3A8A;
  --pl-pill-info-bg: rgba(37, 99, 235, 0.07);
  --pl-pill-info-border: transparent;

  --engine-tachyon: #075985;
  --engine-singularity: #5B21B6;
  --engine-minkowski: #065F46;
  --engine-geodesic: #92400E;
  --engine-cortex: #9D174D;
  --social-whatsapp: #128C3E;
}
`;

const tailwindThemeBlock = `
@theme {
  --color-brand-primary: var(--brand-primary);
  --color-brand-secondary: var(--brand-secondary);
  --color-brand-accent: var(--brand-accent);
  --color-background-primary: var(--background-primary);
  --color-background-secondary: var(--background-secondary);
  --color-background-elevated: var(--background-elevated);
  --color-surface-default: var(--surface-default);
  --color-surface-hover: var(--surface-hover);
  --color-surface-active: var(--surface-active);
  --color-text-primary: var(--text-primary);
  --color-text-secondary: var(--text-secondary);
  --color-text-muted: var(--text-muted);
  --color-border-default: var(--border-default);
  --color-border-strong: var(--border-strong);
  --color-success: var(--success);
  --color-warning: var(--warning);
  --color-danger: var(--danger);
  --color-info: var(--info);
  --color-on-primary: var(--on-primary);
  --color-chart-model: var(--chart-model);
  --color-chart-observed: var(--chart-observed);
  --radius-control: var(--radius-control);
  --radius-panel: var(--radius-panel);
  --radius-overlay: var(--radius-overlay);
  --radius-pill: var(--radius-pill);
  --shadow-overlay: var(--shadow-overlay);
  --font-sans: var(--font-family);
}
`;

// Colores del escenario oscuro (--pl-*), para quien no puede usar variables CSS (correos).
const darkStageCss = derivedAndLightCss.slice(0, derivedAndLightCss.indexOf(':root[data-theme="light"]'));
const stageDark = {};
for (const m of darkStageCss.matchAll(/^\s*(--pl-[a-z0-9-]+):\s*((?:#[0-9A-Fa-f]{3,8}|rgba?\([^)]*\)));/gm)) {
  stageDark[m[1]] = m[2];
}

const tokensCss = `${brandCss}\n${derivedAndLightCss}`;
const themeCss = `@import "tailwindcss";\n${tokensCss}\n${tailwindThemeBlock}`;

writeFileSync(join(DIST_DIR, "tokens.css"), tokensCss, "utf8");
writeFileSync(join(DIST_DIR, "theme.css"), themeCss, "utf8");

const tsContent = `// Generado automáticamente desde pitchlab-brand/tokens/brand-tokens.css — NO EDITAR MANUALMENTE
export const BRAND_TOKENS = ${JSON.stringify(rawVars, null, 2)} as const;

export const LIGHT_THEME_TOKENS = {
  "--brand-primary": "#5940B2",
  "--brand-accent": "#1F6F99",
  "--background-primary": "#F3F5FD",
  "--background-secondary": "#EAEFF9",
  "--background-elevated": "#FFFFFF",
  "--surface-default": "#FFFFFF",
  "--surface-hover": "#E9ECF7",
  "--surface-active": "#E6E0FF",
  "--text-primary": "#0B1020",
  "--text-secondary": "#3B4560",
  "--text-muted": "#505A74",
  "--border-default": "#D5DAE8",
  "--border-strong": "#7C87A3",
  "--success": "#0E6345",
  "--warning": "#7A4800",
  "--danger": "#A31D34",
  "--info": "#2744A3",
  "--chart-model": "#5940B2",
  "--chart-observed": "#1F6F99",
  "--shadow-overlay": "0 16px 40px #0b10202e",
  "--on-primary": "#FFFFFF",
  "--glow": "#5940B21f"
} as const;

export const DERIVED_DARK_TOKENS = {
  "--on-primary": "var(--background-primary)",
  "--glow": "#B49AFF26"
} as const;

export const STAGE_DARK_TOKENS = ${JSON.stringify(stageDark, null, 2)} as const;

export type BrandTokenKey = keyof typeof BRAND_TOKENS;
`;

writeFileSync(join(SRC_DIR, "tokens.generated.ts"), tsContent, "utf8");
console.log("OK [@pitchlab/tokens]: Generados dist/tokens.css, dist/theme.css y src/tokens.generated.ts");

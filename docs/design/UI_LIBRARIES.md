# Primitivas nativas y librerías de UI sobre los tokens de PitchLab

> **Propósito:** qué primitivas usa la app en producción y cómo quedan aisladas las librerías heredadas únicamente a Storybook.
> **Consumidores:** cualquier agente o persona que toque UI (`packages/ui`, `apps/web`).
> **Fecha:** 2026-12-18 (actualiza la versión 2026-11-09 tras `ADR-051`, `ADR-055`, `ADR-058` y `ADR-065`) · **Jerarquía:** marca (`pitchlab-brand/`) → `DESIGN_SYSTEM.md` → **este documento** → componentes → pantallas.

## 1. Estándar de calidad: *curado*

La meta es una app **curada** al nivel de las apps nativas de Apple: cada pantalla parece decidida, no ensamblada. Se toman los principios de las Human Interface Guidelines con la identidad de PitchLab (Inter, Pulso, Radar), nunca la marca, los iconos ni la tipografía de Apple.

- **Claridad:** una idea por pantalla, una acción primaria por región, jerarquía tipográfica con pocos tamaños de la escala de la marca.
- **Deferencia:** el dato manda y el cromo se retira: superficies calladas, color reservado para lo que significa algo (`DESIGN_SYSTEM.md` §4).
- **Profundidad:** las capas (superficie → elevada → overlay) explican la navegación; la sombra solo en overlays.
- **Movimiento con causa:** cada animación responde a una acción o a un cambio de dato, con `--time-*` y `--ease-out`, y se apaga con movimiento reducido.
- **Tacto:** objetivos de 44 px (`--layout-touch`), foco visible en Pulso, estados completos (cargando, vacío, error, deshabilitado).
- **Oficio:** alineación a la escala `--space-*`, cifras con `.num`, textos que caben en 375 px sin cortes.

## 2. Qué primitivas usar en producción

Elige en este orden y usa una sola fuente por tipo de componente dentro de una pantalla:

1. **Primitivas nativas HTML/React de `packages/ui/src/components/ui/`:**
   - `@pitchlab/ui/primitives`: `Button` (`cva`), `EditorialCard`, `EditorialTable`, `EditorialTabs`, `EditorialFilterBar`, `EditorialKpiStrip`, `EditorialSignalPair`, `EditorialValueCell`, `EditorialEmptyState`, `SettingsGroup`, `SettingsRow` (prefijo DOM neutro `.pl-sf-*`, `0` `"sofascore"` en DOM/HTML/CSS/aria por `FD-16`).
   - `packages/ui/src/components/ui/switch.tsx`: `Switch` nativo sobre `<input type="checkbox" role="switch" switch="">` estilizado en `apps/web/app/native-controls.css`.
2. **Kits deportivos planos de `@pitchlab/ui`:**
   - `@pitchlab/ui/atomic` (`9` componentes, incl. `PropBetLabChart` y `LivePickProgressBar`) y `@pitchlab/ui/picks-components` (`BetBuilderDrawer`, `BookmakerComparePill`, `EvidenceWindowPills`, `NonLinearOddsSlider`, `SavedViewsBar`, `PickEvidenceLabDrawer`, `PicksWorkspaceNav`).
3. **Controles de plataforma nativos en `packages/ui/src/platform/components/`:**
   - `PlSelect` / `PlLeagueSelect` (React nativo + `createPortal`, `0` dependencias externas), modales `<dialog>` con `showModal()` y `closedby` + respaldo de clic para Safari (`ADR-066`), `LazyConfirmActionDialog`, `PanelErrorBoundary` y `<select>` HTML nativos (`.pl-auth-select`, `font-size >= 16px`, `min-block-size >= 44px`) en `/signup` para fecha de nacimiento (`autoComplete="bday-day|month|year"`).
4. **Componente propio nuevo** solo cuando ninguna pieza anterior cubra el caso; nace en `packages/ui` con sus stories en tema oscuro y claro y se expone por subruta explícita (`@pitchlab/ui/<subpath>`). Nunca importes desde el barril `@pitchlab/ui` ni `@pitchlab/ui/platform` en `apps/web/`.

**Prohibido en producción (`ADR-051`, `ADR-055`):**

- **`@base-ui/react`:** retirado al `100 %` del monorepo y bloqueado por prueba automatizada (`packages/ui/tests/picks-catalog.test.ts`). Prohibido reintroducirlo.
- **`@heroui/*` (`@heroui/react`, `@heroui/styles`) y `@astryxdesign/*`:** aislados únicamente a **Storybook** (`devDependencies` de `@pitchlab/ui`, **`0` bytes en los bundles de producción** de `apps/web`). Prohibido importarlos en vistas, componentes o CSS de producción. HeroUI Pro y paquetes `@canary` quedan fuera también en Storybook.

## 3. Cómo comparten el tema y la cascada `@layer`

Un solo juego de tokens (`@pitchlab/tokens`) alimenta toda la interfaz. Las capas se declaran en `apps/web/app/globals.css`:

| Capa (`@layer`) | Contenido en producción | Uso en Storybook |
|---|---|---|
| `theme` | Tema de Tailwind CSS v4 | + tema base HeroUI (`heroui-storybook.css`) |
| `base` | Normalización mínima de `[data-slot]` | Igual |
| `reset`, `astryx-base`, `astryx-theme` | **Vacías (`0 B`)** | CSS de `@astryxdesign/*` en `preview.ts` |
| `legacy` | `@pitchlab/tokens/tokens.css`, alias semánticos y base global | Igual |
| `astryx-pitchlab` | **Vacía (`0 B`)** | Puente `astryx-pitchlab.css` en `preview.ts` |
| `components` | `pitchlab-v4.css` + hojas modulares por ruta (`native-controls.css`, `sofascore-kit.css`, `editorial-primitives.css`, etc.) | + `heroui-components.css` y hojas de todas las rutas |
| `utilities` | Utilidades de Tailwind CSS v4 | Igual |

- **Radios de la marca:** controles `8 px`, paneles `12 px`, overlays `16 px`; las píldoras quedan para chips y filtros.
- **Tema claro y oscuro:** salen de `data-theme` en `<html>`; todo color y curva apunta a tokens (`@pitchlab/tokens`), nunca a hex ni `cubic-bezier` literales (`ADR-065`).
- **Nota exclusiva de Storybook (`<AstryxScope>`):** `packages/ui/src/astryx.tsx` (`<AstryxScope>`) solo envuelve las demos históricas de `packages/ui/src/libraries.stories.tsx` para evitar que `<Theme>` de Astryx borre `data-theme` en `<html>`. No se usa en ninguna ruta de `apps/web/`.

## 4. Higiene CSS y presupuesto modular

- **Hojas por ruta en `@layer components`:** `globals.css` solo carga el núcleo compartido; `editorial-primitives.css` queda fuera de `/app/layout`, `/app` y `/precio` (`ADR-072`), y `heroui-components.css` + `astryx-pitchlab.css` solo se importan en `packages/ui/.storybook/`.
- **Primitivas `:where()` y prefijo neutro:** las utilidades compartidas de `sofascore-kit.css` usan `:where()` `(0,0,0)` dentro de `@layer components`, y todo atributo o clase DOM usa prefijo neutro `.pl-sf-*` / `data-pl-sf-*` (`0` apariciones de `"sofascore"` en DOM/CSS/aria).
- **Cero *jank* y curvas por token (`ADR-053`, `ADR-065`):** prohibido `backdrop-filter`, transiciones sobre `box-shadow`, `mask-composite` en bordes `.glass-ring`, `cubic-bezier(...)` crudos y `ease-in` fuera de `@pitchlab/tokens` (verificado por `no-css-jank` en `scripts/lint-codebase.mjs`).

## 5. Storybook es la fuente visual

`pnpm storybook` (puerto 6006) compila el mismo `globals.css` que la app y tiene el selector **Tema** (oscuro / claro) en la barra. La story `PitchLab/Librerías · HeroUI + shadcn + Astryx` (`libraries.stories.tsx`) es únicamente una vitrina histórica de compatibilidad de tokens en Storybook, no autorización para importar HeroUI o Astryx en producción.

Un componente está **terminado** cuando:

- tiene stories de todos sus estados en los dos temas;
- se revisó en Storybook a 375 y 1440 px con captura, contra los principios del §1;
- `pnpm --filter @pitchlab/ui typecheck` y `test` están en verde.

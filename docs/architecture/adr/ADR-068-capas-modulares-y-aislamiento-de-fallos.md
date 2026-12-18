# ADR-068 · Capas modulares, fronteras de ciclo y aislamiento de fallos

- **Estado:** Aceptada e implementada en `perf/rewrite-modular-2026-12-15` (`0ee68a0e`, `45ccd381`, `4541a05a`, `dce2d88a`, `8d2294ce`).
- **Fecha:** 2026-12-16
- **Complementa:** `ADR-051` (Server-First), `ADR-054` (pulido nativo), `ADR-056` (*Constraint-First* y *ratchet*)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

La auditoría inicial de Ola 0 (`27f65886`) detectó dos huecos estructurales en la frontera cliente/servidor:

- **Sin guardia mecánica de capas ni ciclos.** `packages/ui/src/platform/**` permitía importaciones laterales entre features y no existía detección automática de ciclos en `scripts/lint-codebase.mjs`. Un ciclo de valor permanecía activo: `apps/web/src/server/auth.ts <-> request-security.ts <-> session-user.ts`.
- **Fronteras `<Suspense>` expuestas.** Solo **`2` de `88`** ranuras `<Suspense>` (`2.3 %`) estaban envueltas en un *error boundary*, y solo existían `4` rutas `error.tsx` en todo el App Router. Un error de chunk o de render en una pestaña secundaria derribaba el shell completo.

Los `4` parámetros opcionales de alcance se mantuvieron en **`NO`** (`RETIRAR_SPACETIME_LEGACY=NO`, `ARCHIVAR_SNAPSHOTS_FECHADOS=NO`, `SIMPLIFICAR_WEBGL_3D=NO`, `TOCAR_ZONA_PROTEGIDA_CSS=NO`), y los archivos congelados (`auth.ts`, `api-guards.ts`, `middleware.ts`, `TeamProfileClubView.tsx`, migraciones y snapshots) quedaron con **`0` bytes de diff**.

## Decisión

1. **Dirección unidireccional de capas (`W1-1`, `0ee68a0e`).**
   - `contracts -> primitives -> shared -> features -> routes`.
   - Nueva regla permanente `no-layer-violation` en `scripts/lint-codebase.mjs` (cubre imports estáticos y `import()` dinámicos), con línea base congelada en **`100` entradas heredadas en `61` archivos** y **`0` nuevas permitidas**.
2. **Detección de ciclos con Tarjan SCC (`W1-1`, `0ee68a0e`).**
   - Nueva regla permanente `no-import-cycle` sobre el grafo de importaciones de valor, con línea base en **`1` SCC congelado** (`auth.ts <-> request-security.ts <-> session-user.ts`) y **`0` nuevos permitidos**.
3. **Aislamiento granular con `PanelErrorBoundary` (`W1-2a` `45ccd381`, `W1-2b` `4541a05a`).**
   - `packages/ui/src/platform/components/PanelErrorBoundary.tsx` importa únicamente `react`, devuelve `React.Fragment` cuando no hay fallo (`0` nodos DOM extra, `0` CLS), soporta `resetKeys` con `Object.is`, distingue errores de carga de chunk (recorriendo `cause` hasta profundidad `4`), expone `role="alert"` con botón de recuperación `min-h-11` y tokens `--pl-*` únicamente.
   - `DrawerErrorBoundary` delega internamente en `PanelErrorBoundary` conservando su contrato visual y de props.
   - Las ranuras `<Suspense>` cliente protegidas subieron de **`2` a `79`** (`+3` en `W1-2a`, `+33` en `W1-2b`, `+31` en `W1-5a`, `+10` en `W1-5b`).
4. **Seis nuevas rutas `error.tsx` de segmento (`W1-2a`, `45ccd381`).**
   - `apps/web/app/app/picks/error.tsx`, `parlays/error.tsx`, `social/error.tsx`, `account/error.tsx`, `admin/error.tsx` y `[league]/g/[gameSlug]/error.tsx` (componentes `"use client"` sin barrels). El total en el App Router pasa de `4` a `10` `error.tsx` (más `global-error.tsx`).

## Alternativas descartadas

- **Romper el ciclo de `auth.ts` de inmediato:** requería extraer `serverDb` editando `apps/web/src/server/auth.ts:23` (archivo congelado en este ciclo). Se ratchetea en `1` y se difiere.
- **Usar un paquete externo (`react-error-boundary`):** innecesario frente a una clase local sin dependencias externas y con soporte nativo para fallos de chunk y tokens `--pl-*`.
- **Envolver cada `<Suspense>` con un `<div>` contenedor:** habría alterado selectores CSS de hijo directo y sumado nodos DOM en `ZONA PROTEGIDA`.

## Cómo se comprueba

| Control | Resultado verificado (`#232`, `#238`) |
| --- | --- |
| `node scripts/lint-codebase.mjs` | `1,060` archivos, `0` violaciones (`no-layer-violation` `100/61f`, `no-import-cycle` `1`) |
| `node --test scripts/tests/*.test.mjs` | `58/58` PASS |
| `packages/ui/tests/PanelErrorBoundary.test.tsx` | `6/6` PASS |
| Aborto real de chunk (`CommunitySecondaryTabs`) en Chromium | `main [role="alert"]` visible, shell intacto, `0` `pageerror` |

## Consecuencias

- **Positivas:** toda nueva dependencia lateral o ciclo falla el lint local/CI en `~1 s`; un fallo de chunk o render en pestañas diferidas (`Account`, `Admin`, `Social`, `Picks`, `Parlays`, `Perfil`, `Inicio`, `Match Studio`) queda aislado con recuperación inmediata.
- **Trade-offs / residuales:** `PanelErrorBoundary` + utilidades compartidas de Ola 1 añaden `+7.1 KB` raw (`+2.3 KB` gz6) al JS compartido de `/app/layout`. En `LazyReferralCard3D.tsx:55-64`, cuando ocurre un fallo real, el botón de reintento queda anidado dentro de `.pl-acct-cardbtn` (`0` botones anidados en estado sano/SSR; seguimiento diferido). El ciclo `auth.ts <-> request-security.ts <-> session-user.ts` queda como deuda rastreada en `scratch/deferred.md`.

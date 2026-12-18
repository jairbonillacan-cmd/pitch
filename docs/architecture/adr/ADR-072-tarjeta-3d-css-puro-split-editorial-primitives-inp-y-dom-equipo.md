# ADR-072 · Tarjeta 3D en CSS puro, split `editorial-primitives.css`, INP y DOM de equipo

- **Estado:** Aceptada e implementada en `perf/ultra-speed-2026-12-17` (`5b0adb56`, `cd9a7bcc`, `67ebc73b`, `bae1f79f`, `5d94f442`, `a31a7609`).
- **Fecha:** 2026-12-17
- **Complementa / enmienda:** `ADR-038` (`ReferralCard3D`), `ADR-051` (CSS modular), `ADR-058` (`.pl-sf-*`), `ADR-065` (movimiento), `ADR-066` (plataforma web), `ADR-069` (carga en 3 niveles y presupuestos móviles)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

Tras Ronda 1 (`ADR-069`), las mediciones en navegador real evidenciaron cinco cuellos de cliente pendientes:

- `ReferralCard3D.tsx` (`1,915 L`, chunk `45.37 KB` raw / `14.57 KB` gz6) seguía compilando un shader WebGL SDF de `~560 L` y corriendo `rAF` continuo (`autoRotate`), disparando el TBT a `1,917–2,298 ms` en `/precio` y `1,611–1,863 ms` en `/app/account`. Además, `LazyReferralCard3D` exponía un botón de reintento anidado dentro de `.pl-acct-cardbtn` en caso de error.
- Consolidar `:where()` en `sofascore-kit.css` (`1,371 L`) había subido `/app/layout` a `193.4 KiB` de CSS, y `/precio/page.tsx` importaba `sofascore-kit.css` sin usar ninguna clase `.pl-sf-*`.
- `ConfirmActionDialog` (`10` vistas `club/`), `PublicRecordSections` (`AnalystProfileClubView`), `DailyResultsCalendar` (`HistorialClubView`) y `PropBetLabChart` (`PropsLabClubView`, `PlayerProfileClubView`) seguían en chunks iniciales.
- `PicksFinderView`, `HomeMatchDetailPanel` y `CommandPaletteModal` bloqueaban el cuadro de confirmación o desmontaban el diálogo tras `120 ms`.
- La página de equipo (`P3`) alcanzaba `1,727/1,722` nodos DOM (`> 1,500`) por renderizar simultáneamente las `30–32` filas de ambas conferencias y el detalle tabular oculto dentro de `<details>` cerrados.

## Decisión

1. **Reemplazo de WebGL por CSS 3D acelerado en `ReferralCard3D` (`P2-C1` `5b0adb56`).**
   - `packages/ui/src/platform/public/ReferralCard3D.tsx` pasa a CSS 3D compuesto en GPU (`transform`/`opacity`, `backface-visibility: hidden`, inclinación por puntero limitada a `rAF` activo, **`0` `rAF` en reposo**, **`0` `backdrop-filter`**, **`0` `mask-composite`**, `0` shaders GLSL), conservando las `13` props públicas, el isotipo/wordmark vectoriales, los temas oscuro/claro/expirado/`ULTRA` y `aspect-ratio` (`CLS = 0`).
   - El exportador PNG `2D` (`renderReferralStoryCanvas`/`downloadReferralStoryPng`) se extrae a `packages/ui/src/platform/public/referral-card-export.ts` (tree-shaken del bundle productivo; `tryRenderFrontCardWebGL` retirado).
   - `LazyReferralCard3D.tsx` importa directamente la tarjeta liviana y usa respaldo estático `<span>` cuando `asDecorativeChild` es verdadero, eliminando el `<button>` anidado con `0` cambios en `PlanTab.tsx` ni `InviteTab.tsx`.
2. **Split `editorial-primitives.css` y poda en `/precio` (`P2-CSS-1` `cd9a7bcc`).**
   - `sofascore-kit.css` (`792 L`) conserva únicamente el núcleo compartido de `/app/layout`; las familias `:where()` (`.pl-sf-pill`, `.pl-sf-control`, `.pl-sf-chip`) y `.pl-sf-settings-*` pasan a `apps/web/app/editorial-primitives.css` (`597 L`, `11.75 KB` raw / `2.51 KB` gz6, `@layer components`, `0` `"sofascore"`), importada en `25` rutas editoriales/secundarias, `.storybook/preview.ts` y `css-chunks/standings-brackets.ts` (además se ajusta `.pl-sf-settings-row.is-interactive:active:not(:disabled):not(.is-disabled)`).
   - Se retira el import muerto `sofascore-kit.css` de `apps/web/app/precio/page.tsx`.
3. **Interactividad, `Ctrl+K` y `Speculation Rules` (`P2-C2` `67ebc73b`).**
   - `PicksFinderView.tsx` y `HomeMatchDetailPanel.tsx` (`ZONA PROTEGIDA`, edición estrictamente quirúrgica sin cambios de layout/DOM/CSS) separan la selección urgente (`aria-selected`/`aria-pressed`) de `useDeferredValue`, acotan `scrollIntoView` a desborde real, omiten `groupedByMarket` fuera del modo mercado y condicionan `loadLivePickProgress` a partidos en vivo.
   - `CommandPaletteModal.tsx` eleva el desmontaje al cerrar de `120 ms` a `15,000 ms` (limpiando búsqueda al reabrir) y mueve `setShowSecondary(true)` a `rAF #2`; `ShellChrome.tsx` precarga `CommandPaletteModal` en `requestIdleCallback` post-carga (solo si `saveData !== true` y red distinta de `2g`/`slow-2g`) y precalienta en fase de captura con `Ctrl/Meta+K`.
   - `PublicSiteShell.tsx` y `BlogSurfaces.tsx` extienden `Speculation Rules` (`prefetch`, `moderate`) a `pl-lp--blog` (sin borradores) y excluyen explícitamente formas base y `/*` de `/checkout`, `/pricing/referral`, `/i` y `/precio` (dinámico por SPEI), manteniendo `/app/*` SPA excluido.
4. **Diferimiento de módulos pesados restantes (`P2-C4a` `bae1f79f`, `P2-C4b` `a31a7609`).**
   - `packages/ui/src/platform/components/LazyConfirmActionDialog.tsx` (`shared`, `null` mientras `!open`, `PanelErrorBoundary` + `Suspense`) reemplaza las `10/10` importaciones estáticas restantes de `CoreOverlays` en `club/` (`0` chunks eager).
   - `PublicRecordSummaryCard.tsx` (`shared` rank 2) desacopla el resumen síncrono de `PublicRecordSections.tsx` (`0` eager); `DailyResultsCalendar` se difiere en `HistorialClubView` y `PublicRecordSections` (solo queda eager en `/app/lab`); `PropBetLabChart` se difiere en `PropsLabClubView` y `PlayerProfileClubView` (`0` eager).
5. **DOM `< 1,500` en página de equipo `P3` sin tocar `TeamProfileClubView.tsx` (`P2-C3` `5d94f442`).**
   - En `StandingsBracketsSection.tsx`, `StandingsSplitsPanel` en modo `compact` selecciona de forma determinista (SSR = cliente, `0` `useEffect`) la conferencia del equipo destacado cuando hay `> 1` conferencias (conservando `Todas` a `1` clic) y aplica una ventana centrada de `16` filas con botón `>= 44 px` solo si una conferencia única supera `22` equipos (`18–20` intactas). `KnockoutBracketSvgPanel` monta `.pl-sb-details-list` únicamente cuando `<details>` está abierto.

## Alternativas descartadas

- **Conservar el shader WebGL SDF con carga bajo demanda en hover (`Opción B`):** habría retenido `1,915 L` de GLSL, mantenido riesgo de bloqueo `150–400 ms` en el primer clic/hover y duplicado el mantenimiento visual.
- **Editar `TeamProfileClubView.tsx` para recortar nodos DOM:** descartado por congelamiento `P3` (`ZONA PROTEGIDA`); `StandingsBracketsSection.tsx` redujo `~515` nodos sin tocar un solo byte de `P3`.
- **Activar `Speculation Rules` en `/app/*`:** descartado porque `/app/**` navega como SPA de Next.js App Router (`<Link>` + `prefetchRoute`).

## Cómo se comprueba

- Build y auditoría de artefactos (`#333`, `scratch/p2-comparison.md`): `ReferralCard3D` **`45.37/14.57 → 8.20/3.11 KB`** (`−81.9 % / −78.7 %`, **`0`** `gl_FragColor`/`FS_SRC`/`tryRenderFrontCardWebGL`/`Path2D` en `.next-6425-p2-final/static/`); `editorial-primitives.css` ausente de `/app/layout`, `/app/page` y `/precio/page` (`−1.87 KB` CSS gz6 en `/app/layout` y `/app`, `−3.10 KB` en `/precio`); `ConfirmActionDialog`, `PublicRecordSections` y `PropBetLabChart` en `0` manifiestos iniciales; `0` bytes de diff en `TeamProfileClubView.tsx` y en las `15` hojas `PROTECTED`.
- A/B el mismo día (`#333`, `scratch/p2-ab.md`): `/precio` TBT **`1,917/2,298 → 0.0/0.0 ms` (`−100 %`)**, `/app/account` TBT **`1,611/1,863 → 10.0/15.0 ms` (`−99.4 % / −99.2 %`)**, DOM de equipo **`1,727/1,722 → 1,210/1,207` (`−29.9 %`, `< 1,500`)**, `Ctrl+K` frío **`515.8 → 246.1 ms` (`−52.3 %`)**, `48/48` capturas PNG válidas (`0/0/0/0` errores, `0 px` overflow, `0` regresiones visuales).

## Consecuencias

- **Positivas:** eliminación total del TBT de WebGL en `/precio` y `/app/account`, DOM `< 1,500` restaurado en páginas de equipo sin romper la frontera `P3`, reducción de CSS crítico en `/app/layout` y `/precio`, y `Ctrl+K` frío a menos de la mitad.
- **Trade-offs honestos:** el preload ocioso post-carga añade `+40.5 KB` (`+6` JS / `+3` CSS) dentro de la ventana de `3 s` en `/app` (sin subir First Load JS/CSS); en la corrida única A/B se observaron variaciones de jitter en TBT móvil de `/app`/`/app/liga-mx` y `5` interacciones de escritorio (`INP 80 → 104 ms`, dentro de `<= 200 ms` «Good» y menor que `152 ms` de Ronda 1). `DailyResultsCalendar` sigue eager solo en `/app/lab`.

# ADR-069 · Carga en tres niveles, consolidación CSS y presupuestos móviles

- **Estado:** Aceptada e implementada en `perf/rewrite-modular-2026-12-15` (`6ca8e880`, `af0a1198`, `dce2d88a`, `8d2294ce`, `ab2982ac`, `2bca8900`, `f2ecff77`, `50d55672`, `cfdfd9ae`).
- **Fecha:** 2026-12-16
- **Complementa:** `ADR-038` (`ReferralCard3D`), `ADR-051` (CSS modular), `ADR-052` (móvil nativo), `ADR-054` (tipografía `.num`), `ADR-058` (`.pl-sf-*`), `ADR-065` (movimiento), `ADR-066` (plataforma web)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

Aunque la app ya operaba con CSS modular, persistían cuatro cuellos de botella de cliente:

- Pestañas y pickers secundarios (`Admin`, `Social`, `Perfil`, `Parlays`) viajaban en los chunks iniciales, y `Ctrl+K` / `Clasificación` sufrían cascadas seriales JS→CSS.
- `ReferralCard3D.tsx` duplicaba la subida de texturas cuando `document.fonts` ya estaba cargado, rasterizaba hasta `4K` con `dpr` hasta `3`, subía `backTex` de inmediato y llamaba a `getBoundingClientRect()` dentro de `rAF`.
- `precio-motion.css` arrancaba el `h1` LCP con `opacity: 0`; `referral-card.css` no igualaba el `aspect-ratio` del canvas; `community-social.css` causaba `CLS = 0.0905` móvil al hidratar.
- Las hojas CSS fuera de `ZONA PROTEGIDA` duplicaban miles de declaraciones en pills, controles y chips, mantenían `103` reglas `:hover` sin `@media (hover: hover)`, animaban `width`/`height` en `2` barras, conservaban la hoja muerta `alerts-referees.css` (`189L`) y `account-v2.css` referenciaba un token inexistente `var(--pl-focus-ring)` (`R-17`, WCAG 2.4.7).

Los `4` parámetros opcionales se mantuvieron en **`NO`** (`RETIRAR_SPACETIME_LEGACY=NO`, `ARCHIVAR_SNAPSHOTS_FECHADOS=NO`, `SIMPLIFICAR_WEBGL_3D=NO`, `TOCAR_ZONA_PROTEGIDA_CSS=NO`).

## Decisión

1. **Carga en tres niveles y fin de cascadas JS→CSS (`W1-5a` `dce2d88a`, `W1-5b` `8d2294ce`).**
   - *Nivel 0:* ruta crítica LCP eager (`Para ti`, `Composer`, cabecera/KPIs de perfil, `AdminDataHealthSection`).
   - *Nivel 1:* prefetch por intención (`onPointerEnter`/`onFocus`) junto con CSS en paralelo vía `ensureLazyCss("cmd-palette")` y `ensureLazyCss("standings-brackets")`.
   - *Nivel 2:* `React.lazy` / `import()` en acción con `<Suspense>` de altura reservada + `PanelErrorBoundary` (`ADR-068`). **`9/9` módulos JS** quedaron estrictamente diferidos: `AdminPaymentsCouponsSection`, `AdminSecurityAbuseSection`, `SgpCopulaAuditCard` (verificado `mod31562_inPage=false` en `#248`; `"Sobrecargo alto SGP"` en `page-*.js` proviene solo de `ParlayAndQuantViews.tsx:942`), `MobileParlaySheet`, `share-ticket-raster`, `BadgePickerDialog`, `AnalystProfileStatsPanel`, `CommunitySecondaryTabs` y `CommunityPickers`. `atomic-livebar.css` salió de `/app/picks` (permanece solo en `/app/lab`).
2. **Correcciones de WebGL, LCP y CLS (`B5a` `6ca8e880`, `B5b` `af0a1198`).**
   - `ReferralCard3D.tsx` conserva el **100 %** de su shader SDF (`SIMPLIFICAR_WEBGL_3D=NO`), pero guarda `document.fonts.status !== "loaded"`, limita `potTexWidth` a `[1024, 2048]` (2:1 exacto), difiere `backTex` tras una textura `1×1` hasta girar/voltear, topa `dpr` en `2.0` y mueve `getBoundingClientRect()` a `ResizeObserver`.
   - `precio-motion.css` mantiene `h1` en `opacity: 1` desde el cuadro 1 (`transform` únicamente); `referral-card.css` alinea `.pl-referral-card-fallback` a `aspect-ratio: 1.42 / 1` (`492px`/`420px`); `community-social.css` reserva altura de `.pl-com-filter-panel` y fija `.pl-com-select-wrap { flex: 1 0 100%; }` en `<= 640px`.
3. **Consolidación CSS por familias fuera de `ZONA PROTEGIDA` (`W2-1..W2-4`, `ab2982ac..50d55672`) y `B6` (`cfdfd9ae`).**
   - `0` bytes de diff en las `15` hojas `PROTECTED` (`TOCAR_ZONA_PROTEGIDA_CSS=NO`).
   - Primitivas de especificidad `(0,0,0)` vía `:where()` dentro de `apps/web/app/sofascore-kit.css` (`@layer components`) para `.pl-sf-pill` (`W2-1`, retirando `alerts-referees.css` `189L`), `.pl-sf-control` (`W2-2`) y `.pl-sf-chip` (`W2-3`, restaurando `.num` tabular en `/app/parlays` y en `/resultados` vía `.pl-ed-league-btn.num`).
   - `W2-4`: **`103 → 0`** `:hover` sin guardia (`104` reglas acotadas bajo `@media (hover: hover) and (pointer: fine)`), `.pl-acct-progress-fill` migrada a `transform: scaleX(...)` (`transform-origin: left center`), retirada de `transition: height` en `.pl-prop-bar-fill`, `touch-action: manipulation` acotado y `:active` bajo `prefers-reduced-motion: no-preference`.
   - `B6` (`cfdfd9ae`, `R-17`): `6×` `var(--pl-focus-ring)` → `var(--focus-ring)` en `apps/web/app/account-v2.css` (`16` selectores `:focus-visible`, resolviendo a `#B49AFF` oscuro / `#5940B2` claro).

## Alternativas descartadas

- **Simplificar o reemplazar el shader WebGL de `ReferralCard3D`:** descartado por `SIMPLIFICAR_WEBGL_3D=NO`; el problema eran las subidas redundantes y el reflow en `rAF`, no el shader.
- **Usar selectores de clase sin `:where()` en `sofascore-kit.css`:** habría elevado la especificidad `(0,1,0)` rompiendo sobreescrituras de rutas.
- **Consolidar más de 4 familias CSS en Ola 2:** tarjetas, tablas, modales y avisos quedan diferidos para mantener commits pequeños y auditables visualmente.

## Cómo se comprueba

- Build y auditoría de chunks (`#238`, `#248`): `9/9` módulos JS estrictamente lazy; `atomic-livebar.css` en `2 → 1` rutas; `48/48` capturas válidas (`0` regresiones visuales).
- A/B el mismo día en `.next-6421-rw-base` vs `.next-6422-rw-final` (`#250`, `48/48` corridas `0/0/0/0` errores, `0 px` overflow): `/precio` LCP **`996 → 480 ms` (`−51.8 %`)** escritorio (`−87.0 %` cross-day `#238`) y **`840 → 408 ms` (`−51.4 %`)** móvil; `/app` LCP escritorio **`−47.2 %`**; `/app/social` CLS móvil **`0.0905 → 0`**; `INP` **`152.0 → 144.0 ms` (`−5.3 %`)**.
- `git diff 27f65886` sobre las `15` hojas `PROTECTED` (`#232`): `0` bytes; `git grep pl-focus-ring`: `0`.

## Consecuencias

- **Positivas:** **`−688`** LOC de CSS productivo (`62 → 61` archivos), **`−11.6 KB`** de CSS compilado total (`939.2 → 927.6 KB`), recortes directos de App JS en `/app/admin` (**`−56.8 KB` / `−13.4 %`**), `/app/social` (**`−17.0 KB` / `−3.8 %`**) y `/app/parlays` (**`−10.8 KB` / `−2.6 %`**), foco WCAG 2.4.7 restaurado y `9/11` rutas escritorio + `11/12` móvil con mejor LCP.
- **Trade-offs honestos:** centralizar `:where()` en `sofascore-kit.css` subió el CSS compartido de `/app/layout` en **`+10.2 KB` raw (`+1.7 KB` gz6)** (y `/precio` `+10.4 KB` raw / `+1.7 KB` gz6). `PublicRecordSections.tsx` (`630L`) y `tryRenderFrontCardWebGL` (`L1559-1828`) quedan diferidos (`scratch/deferred.md`).

## Enmienda (2026-12-17)

`ADR-072` (`5b0adb56`, `cd9a7bcc`, `67ebc73b`, `bae1f79f`, `5d94f442`, `a31a7609`, rama `perf/ultra-speed-2026-12-17`) cierra los trade-offs anteriores sin tocar las `15` hojas `PROTECTED` ni `TeamProfileClubView.tsx`: divide `sofascore-kit.css` extrayendo `apps/web/app/editorial-primitives.css` (`−1.87 KB` CSS gz6 en `/app/layout` y `/app`; `−3.10 KB` en `/precio` al retirar el import muerto) y acota `.pl-sf-settings-row.is-interactive:active:not(:disabled):not(.is-disabled)`; sustituye WebGL SDF en `ReferralCard3D.tsx` por CSS 3D puro (retirando `tryRenderFrontCardWebGL` y llevando TBT de `/precio` a `0 ms`); y completa el diferimiento de `ConfirmActionDialog` (`10/10` vistas `club/`), `PublicRecordSections` (`PublicRecordSummaryCard.tsx`), `DailyResultsCalendar` (en `/app/historial` y perfiles) y `PropBetLabChart`.

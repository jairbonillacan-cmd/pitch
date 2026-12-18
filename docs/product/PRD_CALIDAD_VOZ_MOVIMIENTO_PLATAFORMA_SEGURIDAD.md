# PRD · Calidad de voz, movimiento, plataforma web y seguridad

- **Estado:** En ejecución (versión 6, 2026-12-18)
- **Dueño:** Fundador · Ingeniería web
- **Decisiones:** `ADR-064` (voz), `ADR-065` (movimiento), `ADR-066` (plataforma web), `ADR-067` (seguridad), `ADR-068` (capas y aislamiento de fallos), `ADR-069` (carga en 3 niveles y CSS móvil), `ADR-070` (módulos profundos, rutas frías y *property tests*), `ADR-071` (índices precomputados, derivados y archivo de snapshots), `ADR-072` (CSS 3D, `editorial-primitives.css`, INP y DOM equipo), `ADR-073` (`/app/historial` en tuplas, memo de sello, PgBouncer y `@pitchlab/contracts/client`)
- **Depende de:** `MVP_DEFINITION.md`. Este PRD no agrega alcance al MVP: solo ordena la deuda de calidad que le estorba.

## 1. Para qué sirve este documento

En diciembre se revisó el producto en cuatro frentes: voz, movimiento, plataforma web y seguridad. Salió una lista larga. La mayor parte es pulido que ningún usuario de la beta va a notar.

Este PRD separa lo que bloquea la beta con cobro de lo que puede esperar. La regla: **si no lo nota un usuario ni lo explota un atacante, se hace cuando se toque ese archivo, no antes.**

## 2. Prioridades

### P0 · Antes de la beta con cobro (fase 0 del MVP)

| # | Requisito | Estado | Listo cuando |
| --- | --- | --- | --- |
| P0.1 | **CI en verde en `main`.** `main` sigue en `27f65886` (sin `git push` aún); las ramas locales de remediación y calidad (`perf/rewrite-modular-2026-12-15`, `perf/ultra-speed-2026-12-17`, `polish/anti-slop-a-2026-12-18`) ya pasan guardrails, `typecheck` `11/11`, `2,636` pruebas unitarias y build/Storybook en verde. | En curso (pendiente fusión a `main`) | 3 corridas seguidas en verde en `main` |
| P0.2 | **Botón «Ver el parlay oficial del día» de 44 px** en móvil (`.pl-parlay-switch-cta` en `club-home-rail.css:118` + controles hermanos en `A3b` `79397d85`). | **Hecho** | Verificado en Chromium móvil (`390×844`: `44 px`) |
| P0.3 | **Confirmar que el PIN beta está apagado en producción**: `PITCHLAB_ALLOW_BETA_PIN_IN_PROD` no vale `1` en Vercel. Con cuentas activas, el código lo apaga solo (`beta-auth.ts`, `isBetaPinEnabled`). | Por confirmar (fundador) | Variable revisada en Vercel |

Qué rompió el CI (corrida `49408813439`):

- **Pruebas desactualizadas.** El producto cambió a propósito y las pruebas no:
  - `team-profile.spec.ts` espera «Tachyon v3.0», que quitó la limpieza de voz.
  - `goal2-expansion-ux.spec.ts` y `mobile-web-fluidity.spec.ts` esperan un menú sin «Invitar amigos» y con «0.0.1-alpha». El commit `4c69d80b` agregó ese enlace y quitó la versión, con sus propias pruebas unitarias.
  - `adr055-picks-atomic-kit.spec.ts` espera el encabezado «Tendencias y props de jugadores» y el botón «Más» del dock móvil, que ya no existen.
  - `pre-mvp.spec.ts` busca pestañas de liga `.league-tab` en la cabecera, que `4c69d80b` retiró.
- **Fallas sin causa confirmada:** el buscador no aparece como `combobox` en `app-home.spec.ts` y no devuelve resultados para «méxico» ni «Chiefs», `Home` no mueve el foco en una lista de pestañas, `sports-assets.test.ts` cuenta 31 escudos de NHL en lugar de 32 y `snapshot-validator.test.ts` falla. Pueden ser regresiones reales: se investigan antes de tocar sus pruebas.

### P1 · Durante la beta

| # | Requisito | Estado | Listo cuando |
| --- | --- | --- | --- |
| P1.1 | **Lint de voz.** `no-forbidden-math-jargon` ampliado de `3` a los `12` términos visibles de `ADR-064` (`A1a` `a2f66bd0` + `A1b` `681ee344`, `0` violaciones). | **Hecho** | `scripts/tests/lint-codebase.test.mjs` en verde (`12/12` términos) |
| P1.2 | **Pruebas que fijan texto.** Cada commit que cambie texto visible o navegación busca el texto viejo en `apps/web/e2e/` y `**/tests/`, y ajusta las pruebas en el mismo commit. | Regla nueva | Sin fallas de CI por texto viejo durante la beta |
| P1.3 | **Tope global de intentos del PIN** y PIN de 6 dígitos (`ADR-067`). Solo importa si el PIN sigue encendido en algún entorno público. | Pendiente | Prueba unitaria con IP distintas que recibe `429` |

### P2 · Cuando se toque el archivo

No bloquean nada. Se hacen en el mismo commit que ya esté cambiando ese archivo.

| # | Requisito | Estado / Dónde |
| --- | --- | --- |
| P2.1 | Tres curvas de animación como tokens (`ADR-065` §2). | **Hecho** (`A2a` `45f7cb94`, `A2b-1` `b0b7fea6`, `A2b-2` `ac7e8ba5`; `0` `cubic-bezier` crudos en CSS productivo, bloqueado por `no-css-jank`) |
| P2.2 | Quitar la curva con rebote (`0.34, 1.56, 0.64, 1`). | **Hecho** (`A2a` `45f7cb94`: retirado en `live.css` + `LiveMatchControls.tsx` y `launch-screen.css`; bloqueado por `no-css-jank`) |
| P2.3 | Interruptor nativo `<input type="checkbox" switch>` (`ADR-066` §4). | **En curso (diferido a Opción B):** `packages/ui/src/components/ui/switch.tsx` ya usa `<input type="checkbox" role="switch" switch="">` y `HomeFilterBar.tsx` ya usa `<input type="checkbox" role="switch">`; solo restan `3` botones píldora `.pl-rp-switch` en `ClubResponsiblePlayView.tsx` (`2`) y `ResponsiblePlayControls.tsx` (`1`). |
| P2.4 | `AbortSignal.timeout()` y `new Error(msg, { cause })`. | **Hecho** (`A4-web` `bb006d8a`: `cortex.ts`, `market-alerts-copilot.ts`, `blog.ts`; `0` `AbortController` solo-timeout) |
| P2.5 | `lib` en `ES2023`. | Pendiente (`tsconfig.base.json`, diferido a Opción B) |
| P2.6 | Evaluar hashes en la CSP de las rutas públicas (`ADR-067` §4). No hay un punto de inyección demostrado. | Pendiente (`next.config.mjs`) |

## 3. Ya hecho

- **Voz:** cero términos prohibidos en texto visible, contando el que arma el servidor. Se tradujeron los anglicismos de apuestas («Steam» → «Caída fuerte», «push» → «reembolso»). Commits `1f69e122` y `de6fa75f`.
- **Nombres de motor:** toda etiqueta pasa por `publicEngineLabel()`.
- **Buscador `Cmd/Ctrl+K`:** abre sin animación desde `8622d533`.
- **Diálogos:** los 11 cierran al tocar fuera, con respaldo para Safari, desde `bcf36e83` (2026-12-09).
- **Imágenes de la landing:** varios tamaños, dimensiones fijas y una sola imagen prioritaria.
- **Reescritura modular Olas 0–2 (`perf/rewrite-modular-2026-12-15`, `27f65886..cfdfd9ae`, `ADR-068`–`070`):**
  - *Correctitud e invariantes:* corregidos `R-01`–`R-17` (`B1`–`B4`, `B6`, `W1-3a`, `W1-6b2`), incl. `SofascoreCard` → `EditorialCard`, `pl_preview_spei_v1` en cierre de sesión, paginación social con cursor en microsegundos y `LIKE ESCAPE`, `timeZone`/`hourCycle: "h23"` en `12` archivos (`B4`), foco WCAG 2.4.7 `var(--focus-ring)` (`B6` `cfdfd9ae`), `M-2` (`+1,652` picks `FT` restaurados en `/app/historial`) y `5` suites `fast-check` nuevas (`T1` `194a265c`).
  - *Gobernanza y resiliencia:* `5` nuevas reglas permanentes en `lint-codebase.mjs` (`W1-1` `0ee68a0e`), `PanelErrorBoundary` + `6` rutas `error.tsx` (`2 → 79` `<Suspense>` protegidos), `useJsonMutation`/`requestJson` (`21` `fetch` migrados) y `math-pure.ts` + DTOs canónicos (`0 B` runtime).
  - *Rendimiento y CSS móvil:* `9/9` módulos JS estrictamente diferidos, `ReferralCard3D` sin doble subida 4K ni reflow en `rAF` (shader intacto), `/precio` LCP `−51.8 %` mismo día (`−87.0 %` cross-day), `/app/social` CLS móvil `0.0905 → 0`, `/api/picks/screener` frío `1,344.3 → 42.8 ms` (`31.4×`), retiro de `alerts-referees.css` (`189L`), `103 → 0` `:hover` sin guardia y `0` bytes de diff en `ZONA PROTEGIDA`. *(Pendiente fusionar/publicar: `main` sigue en `27f65886` sin `git push`; `P0.3` sigue por confirmar por el fundador.)*
- **Ronda 2 · Ultra Speed · Olas 2A–2E (`perf/ultra-speed-2026-12-17`, `134ae028..88bc9f62`, `ADR-071`–`073`):**
  - *Datos, derivados y compilación:* precomputación de `shell-league-meta.json`, `shell-calendar-index.json`, shards `data/odds_timeseries/by-league/`, sidecars históricos compactos y `data/derived/compact-cat-v1-{m,v}.json` (`Cero-Fuga`), más archivo y retiro de `826` snapshots fechados (`data/snapshots/` `269.32 → 91.95 MiB` Git `−65.9 %`, `.nft.json` máx `323.32 → 139.88 MiB` `−56.7 %`, `pnpm -r build` `644.68 → 462.46 s` `−28.3 %`, `build-storybook` `136.69 → 99.76 s` `−27.0 %`).
  - *Cliente, TBT, CSS y DOM:* `ReferralCard3D` en CSS 3D puro sin WebGL (`45.37 → 8.20 KB`, `/precio` TBT `1,917/2,298 → 0.0/0.0 ms`, `/app/account` TBT `1,611/1,863 → 10.0/15.0 ms`), `editorial-primitives.css` fuera de `/app/layout`, `/app` y `/precio`, `LazyConfirmActionDialog` compartido en `10` vistas + `PublicRecordSummaryCard`/calendario/`PropBetLabChart` diferidos, `useDeferredValue`/precarga ociosa/Speculation Rules (`Ctrl+K` frío `−52.3 %`) y DOM de equipo `1,727 → 1,210` (`< 1,500`) sin tocar `TeamProfileClubView.tsx`.
  - *Servidor, `/app/historial`, contratos e infraestructura:* `@pitchlab/ui/historial-wire` sin pérdida (`/app/historial` HTML `3,380.9 → 513.5 KB` `−84.8 %`, RSC `2,862.4 → 392.1 KB` `−86.3 %`), memo TTL de sello + caché L2 `shell-extend-disk-cache.ts` (`/api/picks/screener` frío `1,080.6 → 19.0 ms`, `/api/shell/extend` reinicio `682.4 → 27.0 ms`), `public-site-data` diferido en `/` y `/login`, `PITCHLAB_DB_POOLER_MODE` (PgBouncer `prepare: false`) + `PITCHLAB_EARLY_HINTS` opt-in (`ADR-050`), migración de `packages/ui/src/**` a `@pitchlab/contracts/client` (`@pitchlab/ui` `typecheck` `102 → 29.2 s`) y reloj fijado en `data-health.test.ts` (`2,613` aprobadas / `40` omitidas / `0` fallidas; `0` regresiones de código E2E; `main` sigue en `27f65886` sin `git push`).
- **Opción A · Anti-Slop (`polish/anti-slop-a-2026-12-18`, `703fa144..79397d85`, `10` commits verificados):**
  - *Voz y lint (`A1a` `a2f66bd0`, `A1b` `681ee344`):* limpiadas las `2` fugas visibles de `Spacetime` (`PrefsTab.tsx`, `PickEvidenceLabDrawer.tsx`) y `7` residuos editoriales de `ADR-064` §4 (`Caída fuerte`, `entradas extra`, `pts`, `notificaciones`, `reembolso`); `no-forbidden-math-jargon` ampliado a los `12` términos con guía hacia `publicEngineLabel()`.
  - *Movimiento y curvas (`A2a` `45f7cb94`, `A2b-1` `b0b7fea6`, `A2b-2` `ac7e8ba5`, `A2c` `38642ef9`):* `3` tokens canónicos en `@pitchlab/tokens` (`--ease-out`, `--ease-in-out`, `--ease-drawer`), retiro de las `2` curvas con rebote y migración total del CSS productivo (`0` `cubic-bezier` crudos ni `ease-in`, bloqueado por `no-css-jank`), pulido de `referral-card.css` y sustracción de `14` `@keyframes` / bucles decorativos infinitos (`−327 L` netas).
  - *Resiliencia de datos extremos (`break-ui`) y ergonomía táctil (`A3a-1` `39da99b5`, `A3a-2` `ba715f40`, `A3b` `79397d85`):* `computePersonInitials` (`Intl.Segmenter`) en `6` vistas, `pluralEs` (`13` sitios), `10` separadores huérfanos `·`, MLB «Carreras esperadas», `line-clamp-2`, `overflow-wrap: anywhere` en `ProfileMenu`/`SettingsRow`, entradas móviles `>= 16 px` y objetivos táctiles `>= 44 px` en móvil/táctil + `11` stories `WorstCase` solo en Storybook (`0` toggle demo en producción).
  - *Plataforma (`A4-web` `bb006d8a`):* `AbortSignal.timeout()` (`cortex.ts`, `market-alerts-copilot.ts`) y `Error` `cause` (`blog.ts`), cerrando `P2.4` (`0` `AbortController` solo-timeout). Validación Stage 2A/2B en verde (`8/8` guardrails, `11/11` `typecheck`, `2/2` evals, `pnpm -r build` `332.68 s`, `build-storybook` `61.84 s`, `0` errores y `0 px` overflow en Chromium `320/390/1280` oscuro/claro).

## 4. Correcciones a versiones anteriores

- La v1 decía que solo 3 de 11 diálogos cerraban al tocar fuera. Ya eran 11.
- La v1 contaba 7 curvas y 9 rebotes mezclando hojas de Storybook. En producción son 8 curvas y 2 rebotes.
- La v2 trataba movimiento y plataforma con la misma urgencia que el CI. La v3 los baja a P2: no afectan a la beta.

## 5. Fuera de alcance

- Rediseños en la `ZONA PROTEGIDA` (Inicio, Ficha de Partido, Equipos).
- Renombrar valores internos como `engineName`. La interfaz los traduce.
- Auditoría de seguridad completa. Se hace antes de promover PitchLab fuera de la beta (fase 3 del MVP).
- Pruebas contra producción.

## 6. Métricas

| Métrica | Hoy | Meta |
| --- | --- | --- |
| Corridas seguidas de CI en rojo en `main` | 8 | 0 |
| Términos prohibidos en texto visible | 0 | 0, protegido por lint |
| Términos que detecta el lint de voz | 12 | 12 |
| Fallas de CI por texto desactualizado durante la beta | — | 0 |

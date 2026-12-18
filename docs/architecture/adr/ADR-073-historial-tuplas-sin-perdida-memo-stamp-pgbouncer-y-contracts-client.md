# ADR-073 · `/app/historial` en tuplas sin pérdida, memo de sello, PgBouncer y `@pitchlab/contracts/client`

- **Estado:** Aceptada e implementada en `perf/ultra-speed-2026-12-17` (`acb2793f`, `c1f6271e`, `1132b154`, `0efed164`, `d11b4ea0`, `c1727d8c`, `8bf56523`, `88bc9f62`).
- **Fecha:** 2026-12-17
- **Complementa:** `ADR-050` (portabilidad), `ADR-051` (*Server-First*), `ADR-055` (`Cero-Fuga`), `ADR-068` (capas), `ADR-070` (rutas frías servidor y `M-2`)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

El perfilado V8 en producción (`scratch/p2-server-plan.md`, `.next-6422-rw-final`) aisló cuatro cuellos de botella de servidor, infraestructura y compilación:

- Tras restaurar los `3,388` picks `FT` (`ADR-070`), `/app/historial` serializaba `892` objetos `PlatformGame` completos vía `<PlatformGamesSupplement>` (`2.97 MB` raw / `150.2 KiB` gz; `3,380.9 KB` HTML, `2,862.4 KB` RSC).
- `getPlatformDataFilesStamp()` carecía de memoización del sello completo (`1.46 ms/llamada` vs `0.0026 ms` en `getSnapshotsRootStamp()`, `550×`), consumiendo `26.4 %` del CPU RSC cálido en `/app/picks`, y `MAX_MTIME_TTL_ENTRIES = 1024` se vaciaba cerca del umbral de `1,019` `statSync`. Además, `server/app/page.js` (`3,804.7 KB`) y `login/page.js` (`3,833.4 KB`) evaluaban `platform-data.ts` y `zod` de forma ansiosa incluso en `cache=HIT`, y un reinicio frío de `/api/shell/extend` reconstruía las `57` ligas (`682–1,246 ms`).
- Aunque `packages/db/src/client.ts` ya fijaba `prepare: false`, no exponía timeouts ni modo de pooler por variables de entorno, `scripts/db-migration-status.mjs` omitía `prepare: false`, y `next.config.mjs` no ofrecía `Link` Early Hints ni caché de `7 d` en iconos.
- `74` archivos productivos y stories de `packages/ui/src/**` aún importaban el barril raíz `@pitchlab/contracts`, arrastrando el árbol de tipos de `zod` en cada `tsc` (`@pitchlab/ui` `102 s`) y en el grafo de webpack.

## Decisión

1. **Formato de tuplas sin pérdida para `/app/historial` (`P2-SRV-3` `1132b154`).**
   - Nuevo módulo isomórfico `packages/ui/src/platform/club/record/historial-wire.ts` exportado por subpath `@pitchlab/ui/historial-wire` (`HISTORIAL_WIRE_VERSION = 1`, diccionario internado de cadenas, precisión completa en `p`/`fairDecimal`/`marketDecimal`, `parseLeagueId` y lookup tipado de `PickConflictGroup` con `0` casts inseguros).
   - Pre-califica en servidor los `7` días de parlays oficiales (`SlimGradedParlayDay`, paridad `spacetime: null`), memoiza el encoding en `WeakMap` dentro de `apps/web/app/app/historial/page.tsx`, retira `<PlatformGamesSupplement>` en esa ruta y expone props opcionales `initialWire` / `initialGradedDays` en `HistorialClubView` y `DailyParlaysResultsSection` sin romper stories ni pruebas existentes.
2. **Memo de sello, caché L2 `shell-extend` e importaciones diferidas SSR (`P2-SRV-12` `c1f6271e`).**
   - `perf-cache.ts` eleva `MAX_MTIME_TTL_ENTRIES` a `4096`, añade `mtimeCacheGeneration` (incrementado en `clearCachedFileMtimeCache` y `setStampTtlOverrideMs`, con `0` cambios en `snapshots.ts`) y `getCachedFileMtimeMsWithTtl`. `platform-data.ts` memoiza la cadena completa de `getPlatformDataFilesStamp()` durante el TTL (`0` `statSync` y `0` `path.join` en caliente; omitido en pruebas con `ttlMs === 0`).
   - `apps/web/src/server/shell-extend-disk-cache.ts` añade caché L2 atómica (`mode: 0o600`, opt-out `PITCHLAB_DISABLE_DISK_CACHE=1`) en `os.tmpdir()` estrictamente separada `m`/`v` × `base`/`parlays` en formato `<meta>\n<bytes>` sin re-parsear JSON, con clave `diskStampWithoutSealVersions` + `mxDay` y validación `sha256` + marcadores de cola `isRedactedForVisitor` (`Cero-Fuga`). Se conserva JSON UTF-8 plano en `/api/shell/extend/route.ts` conforme a `f87a0671` (`next@15.5 sendResponse compat`).
   - `apps/web/app/page.tsx` y `apps/web/app/login/page.tsx` cargan `public-site-data` mediante `await import(...)` diferido (en `/login`, tras el `redirect` de sesión activa); `apps/web/app/app/picks/page.tsx` memoiza `supplementalGames` en `WeakMap`.
3. **Pooling PgBouncer, caché SWR de activos y Early Hints portables (`P2-SRV-4` `acb2793f`).**
   - `packages/db/src/client.ts` y `apps/web/src/server/session-user.ts` exponen `PITCHLAB_DB_POOLER_MODE` (`transaction` por defecto → `prepare: false`), `PITCHLAB_DB_PREPARED_STATEMENTS`, `PITCHLAB_DB_IDLE_TIMEOUT_SEC`, `PITCHLAB_DB_CONNECT_TIMEOUT_SEC` y `PITCHLAB_DB_MAX_LIFETIME_SEC`; `scripts/db-migration-status.mjs` fija `prepare: false`.
   - `apps/web/next.config.mjs` amplía `Cache-Control` en `/brand`, `/icons` e `/icons-dark` a `max-age=604800, stale-while-revalidate=2592000` y habilita cabeceras estándar RFC 8288 `Link: </fonts/InterVariable-latin.woff2>; rel=preload; as=font; type=font/woff2; crossorigin` de forma opt-in en producción (`PITCHLAB_EARLY_HINTS=1`).
4. **Migración de `74` archivos de valor/stories de `packages/ui` a `@pitchlab/contracts/client` (`P2-CON-1..4` `0efed164`, `d11b4ea0`, `c1727d8c`, `8bf56523`, `88bc9f62`).**
   - `packages/contracts/src/client.ts` suma los `export type` puros faltantes (`AnalysisMarketRow` y `Live*`, `0` imports de valor de `zod`) y los `74` archivos no congelados con imports de valor en `packages/ui/src/**` migran al subpath `/client` (`TeamProfileClubView.tsx` congelado y `28` archivos `import type` puros se conservan intactos).

## Alternativas descartadas

- **Añadir `Content-Encoding: gzip` manual en `/api/shell/extend/route.ts`:** descartado tras verificar `f87a0671` y `perf-api-wire-speed.test.ts:102-144` (compatibilidad con `sendResponse` de Next 15.5; la compresión HTTP queda en el proxy reverso estándar de `ADR-050`).
- **Paginar `/app/historial` vía nuevo endpoint `/api/historial`:** descartado por ahora porque el formato de tuplas deja todo el historial de `3,388` picks en `355 KB` raw (`65.8 KB` gz) con filtrado instantáneo en cliente y `> 240 KB` de margen bajo `600 KB`.
- **Activar `Speculation-Rules` por cabecera HTTP en lugar del `<script>` público existente:** descartado por añadir una petición HTTP extra frente al bloque inline ya cubierto por pruebas.

## Cómo se comprueba

- `/app/historial` (`#304`, `#333`, `scratch/p2-ab.md`): carga en vivo de `892` partidos / `3,388` picks = **`355,212 B` raw (`−88.0 %`) / `65,765 B` gz (`−57.2 %`)**, **`totalDiffs=0`**; HTML **`3,380.9/179.1 → 513.5/87.1 KB` (`−84.8 % / −51.4 %`)**, RSC **`2,862.4/158.6 → 392.1/73.5 KB` (`−86.3 % / −53.6 %`)**, RSC warm p50 **`51.1 → 25.9 ms` (`−49.3 %`)**.
- Servidor y compilación (`#289`, `#327`, `#333`, `scratch/p2-comparison.md`): `getPlatformDataFilesStamp()` caliente `1.46 → 0.012 ms` (`0` `statSync`/`path.join`); `/api/shell/extend?scope=base` reinicio warm-`/tmp` **`682.4 → 27.0 ms` (`−96.0 %`)**; `server/app/page.js` **`3,804.7 → 541.6 KB` (`−85.8 %`)**, `login/page.js` **`3,833.4 → 2,151.8 KB` (`−43.9 %`)**; `@pitchlab/ui typecheck` **`102 → 29.2 s` (`−71 %`)**, `pnpm -r build` **`644.68 → 462.46 s` (`−28.3 %`, webpack `106 → 66 s` `−37.7 %`)**, `build-storybook` **`136.69 → 99.76 s` (`−27.0 %`)**, `0` bytes de `zod` en `.next-6425-p2-final/static/`.
- Pruebas y E2E (`#327`, `#340`): `pnpm -r test` **`2,613` aprobadas / `40` omitidas / `0` fallidas**; E2E sobre `.next-6425-p2-final` con `0` regresiones de código (`92/3/5/100` el `2026-12-18` por caducidad de snapshots NBA/NHL congelados al `2026-12-18T02:00Z`; `82/2/0/84` el `2026-12-17` aprobando las `5` pruebas NBA/NHL en el mismo build).

## Consecuencias

- **Positivas:** `/app/historial` se vuelve `6–7×` más ligero sin sacrificar un solo pick `FT`, los arranques fríos de `/` y `/api/shell/extend` caen drásticamente, el build completo y `typecheck` ahorran minutos por corrida, y el pooling PgBouncer/Early Hints quedan 100 % configurables por entorno sin lock-in.
- **Trade-offs honestos:** el formato de tuplas exige mantener sincronizados `encodeHistorialWire` y `decodeHistorialWire` mediante `historial-wire.test.ts`; las mejoras uniformes de `~25–35 %` en warm p50 HTTP de `scratch/p2-ab.md` incluyen variación de frecuencia de CPU (`/api/health` bajó `4.6 → 3.1 ms`), por lo que deben tomarse como cota superior.

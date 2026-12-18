# ADR-070 · Módulos profundos, rutas frías servidor, property tests e invariantes

- **Estado:** Aceptada e implementada en `perf/rewrite-modular-2026-12-15` (`7d91c05c..cfdfd9ae`).
- **Fecha:** 2026-12-16
- **Complementa:** `ADR-055` (catálogo y `Cero-Fuga`), `ADR-056` (*Constraint-First*), `ADR-061` (cuantitativo y parlays), `ADR-063` (`live-outlooks.json`), `ADR-066` (plataforma web)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

La revisión de `27f65886` (`scratch/invariants-report.md`) y la minería de `120` commits `fix` revelaron **`17` contraejemplos reproducibles (`R-01`–`R-17`)**, duplicación significativa en cliente/contratos (`41` archivos con `fetch` manual, `5` variantes divergentes de `decimalToAmerican*`, `25+` DTOs espejo y `42` helpers matemáticos repetidos), pérdida de **`1,652` picks `FT`** en `loadFinishedGames()` (`M-2` / `R-13`) y lecturas frías lentas sobre `shell-index.json` (`9.6 MB`).

Los `4` parámetros opcionales se mantuvieron en **`NO`** (`RETIRAR_SPACETIME_LEGACY=NO`, `ARCHIVAR_SNAPSHOTS_FECHADOS=NO`, `SIMPLIFICAR_WEBGL_3D=NO`, `TOCAR_ZONA_PROTEGIDA_CSS=NO`).

## Decisión

1. **Mutaciones cliente unificadas (`W1-4a` `b909717d`, `W1-4b` `9260e18a`, `W1-4c` `f30f91a5`).**
   - `useJsonMutation` y `requestJson` en `@pitchlab/ui/hooks` (solo `react`, mapa de errores HTTP en español, `Set<AbortController>`, bloqueo síncrono anti-doble-envío y limpieza en desmontaje).
   - Se migraron **`21` llamadas `fetch` crudas**. Quedaron explícitamente excluidas: `PlanTab.tsx` (`5`), `SpeiTransferPricingIsland.tsx` (`3`), `AdminPaymentsCouponsSection.tsx` (`10`) y `CanjearCouponView.tsx` (`2`) por congelamiento de pagos/SPEI/cupones; `PrefsTab.tsx:1263` (`GET /api/me/export`, `Blob` binario); y `platform-sync-client.ts:85` (`postJson`, retorna `Response | null`).
2. **Contratos canónicos y `math-pure.ts` (`W1-6a` `b900f92b`, `W1-6b1` `95bdd512`, `W1-6b2` `fab489cd`).**
   - `packages/contracts/src/{standings,referee}-contracts.ts`: DTOs exclusivamente de tipo (`export type *`, **`0 B`** en runtime, **`−519L`** netas en `W1-6b1`).
   - `packages/contracts/src/math-pure.ts` (`39L`, `0` imports, `"sideEffects": false`): `round1`/`round2`/`round4`, `clamp`, `clampProb`/`clampProbRange`, `normalizeZero`, `roundToHalf`, `MAX_PARLAY_LEGS = 6`, `createLengthPrefixedCacheKey` y `decimalToAmericanSafe` (unifica **`4/5`** copias de `R-11`; devuelve `null` en cuotas `<= 1`/no finitas, usando `?? 0` en campos `number` no nulos; queda pendiente `platform-data.ts:1451`).
3. **Rutas frías servidor e integridad `FT` (`W1-3a` `e991bc85`, `W1-3b` `6b820343`, `B3-fix` `c282cede`).**
   - `readShellCalendarIndexFast()` proyecta `shell-index.json` en `os.tmpdir()` (**`9.6 MB → ~794 KiB / 813 KB`**) con escritura atómica y respaldo al archivo completo.
   - `projectShellGame` añade `preserveAllFinishedPicks?: boolean` (por defecto `false`, manteniendo Etapa 1 `<= 480 KB`); `loadFinishedGames()` pasa `true`, corrigiendo `M-2` (**`1,736 → 3,388` picks `FT`**, **`+1,652`** restaurados en `853/892` partidos).
   - Caché L2 de catálogo compacto en `os.tmpdir()` estrictamente separada `m`/`v` (`pitchlab-compact-cat-v1-{m,v}-<hash>.json`, máx. `512`, validación estructural y `Cero-Fuga` contra manipulación), más `leaguesById` `Map`, `unlockedPickTokens` perezoso y `WeakMap` `squadTeamsBySlug`.
   - `BoundedStampCache.get()` (`B3-fix` `c282cede`) devuelve `undefined` ante sello distinto **sin borrar ni promover** la entrada vigente (contrato de `perf-ssr-optimization.test.ts:199-203`), conservando la guarda `Math.max(1, ...)` de `B3`.
4. **Correcciones `R-01`–`R-17`, suite `fast-check` y reglas permanentes (`B1`–`B4`, `B6`, `T1` `194a265c`, `W1-1` `0ee68a0e`).**
   - Los `17` contraejemplos quedaron cerrados en `B1` (`7d91c05c`), `B2` (`100c419e`), `B3` (`54f85c9e`), `B4` (`abad2bbc`), `B6` (`cfdfd9ae`), `W1-3a` (`e991bc85`) y `W1-6b2` (`fab489cd`) (salvo residuales menores documentados en `scratch/deferred.md`).
   - `T1` (`194a265c`) añadió **`5` archivos `*.property.test.ts`** reutilizando `fast-check@4.10.3` de la raíz (sin nuevas dependencias).
   - `W1-1` (`0ee68a0e`) promovió **`3` reglas permanentes** en `0` global: `no-sofascore-symbol-in-public`, `no-window-in-usestate-init` y `no-unpinned-intl-datetime`.

## Alternativas descartadas

- **Wrapper genérico para las `94` rutas API:** descartado en `#120` por ser una abstracción superficial sobre los `6` wrappers ya existentes en `api-guards.ts`.
- **Borrar en `BoundedStampCache.get()` ante sello distinto:** revertido en `c282cede` porque rompía el contrato explícito de retención hasta `set()` o expulsión LRU (`perf-ssr-optimization.test.ts:199-203`).
- **Preconstruir `shell-league-meta.json` en `services/ingest`:** descartado por `ARCHIVAR_SNAPSHOTS_FECHADOS=NO` y para no tocar `services/ingest` ni `data/snapshots/**`.

## Cómo se comprueba

- A/B mismo día con `/tmp` tibio (`#250`): `/api/picks/screener` frío **`1,344.3 → 42.8 ms` (`−96.8 %`, `31.4×` más rápido)**; prueba `tsx` con reinicio frío completo **`1,474.2 → 285.7 ms` (`5.2×`)** (`#175`).
- Pruebas (`#232`): `5` suites `fast-check` nuevas + `useJsonMutation.test.tsx` (`9/9`) + `ft-history-preservation.test.ts` (`4/4`) + `math-pure.test.ts` (`6/6`) + `perf-api-wire-speed.test.ts` (`7/7`) en verde (`2,578/2,579` ejecutadas; único fallo preexistente por reloj nocturno en `data-health.test.ts:62`).
- `node scripts/lint-codebase.mjs`: `0` violaciones en las `3` reglas promovidas y `6` previas.

## Consecuencias

- **Positivas:** aceleración de orden de magnitud en `/api/picks/screener` frío tras reinicio, historial `FT` íntegro (`+1,652` picks), `0` regresiones de `FD-16`/hidratación/`Intl` sin `timeZone`, y menor duplicación de contratos y mutaciones.
- **Trade-offs honestos:** el TTFB HTML warm p50 subió `+19..+28 ms` en `4` rutas SSR densas (`/app`, `/app/picks`, `/app/parlays`, `/app/props`, permaneciendo en `40–69 ms`; RSC warm `9–12.5 ms`, `#250`), y `/app/historial` con `3,388` picks pesa `150.2 KiB` gz (`2.97 MB` raw; DTO compacto `HistorialWireRow` diferido). Quedan `platform-data.ts:1451` y `4` `MAX_PARLAY_LEGS = 6` locales en `scratch/deferred.md`.

## Enmienda (2026-12-17)

`ADR-071` y `ADR-073` (`15af30e8`, `79a3dcf6`, `9e1db5fd`, `c1f6271e`, `cc4de7a6`, `1132b154`, rama `perf/ultra-speed-2026-12-17`) cierran los pendientes de servidor de Ronda 1: precomputan `shell-league-meta.json`, `shell-calendar-index.json`, `data/odds_timeseries/by-league/` y `data/derived/compact-cat-v1-{m,v}.json`; fijan el reloj de `apps/web/tests/data-health.test.ts` (`3/3` PASS); memoizan la cadena completa de `getPlatformDataFilesStamp()` (`0` `statSync`/`path.join` dentro del TTL) más caché L2 `shell-extend-disk-cache.ts` (`682.4 → 27.0 ms` en reinicio warm-`/tmp`); y reemplazan `<PlatformGamesSupplement>` en `/app/historial` por `@pitchlab/ui/historial-wire` (`355,212 B` raw / `65,765 B` gz, HTML `−84.8 %`, RSC `−86.3 %`, `totalDiffs=0` en los `3,388` picks `FT`).

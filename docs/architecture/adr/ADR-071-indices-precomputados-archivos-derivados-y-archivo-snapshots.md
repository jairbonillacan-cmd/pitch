# ADR-071 · Índices precomputados, archivos derivados y archivo de snapshots fechados

- **Estado:** Aceptada e implementada en `perf/ultra-speed-2026-12-17` (`15af30e8`, `79a3dcf6`, `9e1db5fd`, `cc4de7a6`).
- **Fecha:** 2026-12-17
- **Complementa:** `ADR-047` (`shell-index.json`), `ADR-050` (portabilidad sin lock-in), `ADR-055` (`Cero-Fuga`), `ADR-063` (`live-outlooks.json`), `ADR-070` (rutas frías servidor)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

Incluso tras la proyección en `os.tmpdir()` de `ADR-070`, un arranque frío en contenedor vacío aún cargaba `shell-index.json` (`9.64 MB`), `quotes_latest.json` (`6.66 MB` para las `57` ligas, aunque `51` no tengan ticks) y catálogos compactos del screener construidos al vuelo. Además, `data/snapshots/` retenía **`826` archivos fechados `20XX-XX-XX.json`** (`452` completos + `374` `referee-window/`) que sumaban `196.84 MB` (`65.9 %` de `data/snapshots/`), inflando el trazado `.nft.json` a `323.32 MiB` por ruta (`338.23 MiB` globales únicos) y manteniendo `3` lectores de `readShellIndexEntryFast` en código productivo.

## Decisión

1. **Índices precomputados y shards de momios por liga (`P2-1a` `15af30e8`).**
   - `services/ingest/src/build-shell-index-cli.ts` emite junto a `shell-index.json` los artefactos compactos `data/snapshots/shell-league-meta.json` (`19.7 KB`) y `data/snapshots/shell-calendar-index.json` (`~813 KB`), validados por tamaño y cabecera `builtAt` en los primeros `256 B` (inmune a inversiones de `mtime` tras `git clone`/`COPY`).
   - `services/ingest/src/build-quotes-by-league.ts` particiona `quotes_latest.json` en `data/odds_timeseries/by-league/manifest.json` y `6` shards compactos por liga (`4.57 MiB` / `4.79 MB` total; las `51` ligas ausentes omiten por completo la lectura de `quotes_latest.json`).
   - `snapshots.ts`, `referees.ts` y `book-quotes.ts` leen primero estos índices/shards con respaldo automático a los archivos completos.
2. **Sidecars históricos compactos, retiro de `826` snapshots fechados y cero `readShellIndexEntryFast` en `apps/web` (`P2-1b1` `79a3dcf6`, `P2-1b2` `9e1db5fd`).**
   - `apps/web/scripts/archive-old-snapshots.ts` admite `--keep=0 --delete` y consolida todos los cortes fechados en `finals-archive.json` (`9,903 → 16,681` filas en `57` ligas) más `3` sidecars compactos por liga: `referee-window.json` (`42` ligas), `history-teams.json` (`35` ligas) y `causality-rescue.json` (`41` ligas), conservando los respaldos a archivos fechados heredados para fixtures en pruebas.
   - Se eliminan los `826` archivos fechados (`452` completos + `374` `referee-window/`) y se excluyen los patrones fechados en `.dockerignore`.
   - `apps/web/app/app/[league]/g/[gameSlug]/page.tsx` reemplaza el último lector productivo de `readShellIndexEntryFast` por `peekWarmShellIndexEntry()` + `loadLeagueSnapshotEnvelope(league)` (`0` lectores productivos restantes en `apps/web/`).
3. **Catálogos compactos derivados precomputados y reloj determinista en `data-health.test.ts` (`P2-1c` `cc4de7a6`).**
   - `apps/web/scripts/build-derived-catalogs.ts` genera en el directorio hermano `data/derived/` (fuera de `public/` y fuera de `data/snapshots/` para respetar `check-data-integrity.mjs`) dos artefactos estrictamente separados por acceso: `compact-cat-v1-m.json` (`1,010,642 B`) y `compact-cat-v1-v.json` (`512,730 B`, `Cero-Fuga` verificado: `224/224` picks bloqueados a cero y solo `2` promos abiertas).
   - Sus sellos se basan en huellas de contenido (`si`/`lg`/`q`/`o` ISO, sin `mtimeMs` ni rutas locales), se copian en `Dockerfile`, se regeneran al cierre de `.github/workflows/pre-mvp-snapshot.yml` y `odds-refresh.yml`, y se validan en `scripts/check-data-integrity.mjs`.
   - `apps/web/tests/data-health.test.ts` fija un reloj explícito sobre `loadServerDataHealthReport(nowMsArg)` (`data-health.ts:229`) para eliminar fallos por caducidad nocturna sobre snapshots congelados.

## Alternativas descartadas

- **Almacenar índices derivados en `node:sqlite`:** descartado porque `Dockerfile`/CI/`engines` apuntan a Node 22 (`ExperimentalWarning` o ausente en `22.0–22.4`), complica el trazado de Next 15 y genera *packfiles* binarios pesados en Git con `6–12` corridas diarias de ingesta.
- **Guardar los catálogos derivados bajo `data/snapshots/_derived/`:** descartado porque `check-data-integrity.mjs` valida que cada subdirectorio de `data/snapshots/` corresponda a una liga canónica.
- **Compactar espacios en blanco de los JSON restantes (`P2-1d`, `~33.16 MB`):** diferido para mantener los diffs de ingesta legibles y enfocar el cambio en ganancias estructurales de disco y arranque frío.

## Cómo se comprueba

- Integridad y paridad (`#292`, `#304`, `#327`): `audit-final-scores.ts` (`9,681/9,681`, `47,413` claves, `0` conflictos), paridad estricta `totalDiffs=0` antes/después del archivo en las `8` secciones de árbitros, historial de equipos, finales y causalidad, `check-data-integrity.mjs` PASS (`57` ligas, `1,536` partidos) y `data-health.test.ts` `3/3` PASS (`pnpm -r test` `2,613` aprobadas / `0` fallidas).
- Build y runtime (`#333`, `scratch/p2-comparison.md`, `scratch/p2-ab.md`): `data/snapshots/` **`269.32 MiB (1,119 f) → 91.95 MiB git / 94.44 MiB disk (423 f)` (`−65.9 %`)**; `.nft.json` máximo **`323.32 → 139.88 MiB` (`−56.7 %`)** y global único **`338.23 → 154.85 MiB` (`−54.2 %`)**; `/api/picks/screener` frío A/B **`1,080.6 → 19.0 ms` (`−98.2 %`)** y `396.5 ms` en `/tmp` vacío.

## Consecuencias

- **Positivas:** recorte de `−177.37 MiB` en `data/snapshots/`, `−183.4 MiB` en trazado `.nft.json`, arranque frío de screener sin parsear `shell-index.json` ni `quotes_latest.json` completos, y `0` fallos de reloj en pruebas unitarias.
- **Trade-offs honestos:** los workflows de ingesta ejecutan un paso adicional (`build-derived-catalogs.ts`) y mantienen `2` archivos JSON derivados (`1.45 MiB`) + `7` shards de momios (`4.57 MiB`). La huella de sidecars auxiliares en `buildCompactCatalogContentStamp` usa tamaño en bytes (aceptable porque `latest.json` y `shell-index.json` llevan cabecera ISO).

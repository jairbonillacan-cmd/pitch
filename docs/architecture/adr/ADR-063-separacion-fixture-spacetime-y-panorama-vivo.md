# ADR-063 · Separación entre el fixture congelado de Spacetime y el panorama vivo `data/snapshots/live-outlooks.json`

- **Estado:** Aceptada
- **Fecha:** 2026-12-08
- **Complementa:** `ADR-027`, `ADR-047`, `ADR-050`, `ADR-056`, `ADR-061`

## Contexto

`packages/spacetime/data/live_matchday_v3_snapshot.json` (~`8 MB`, originado en la rama de investigación `prediction-lab`) cumplía dos funciones incompatibles en el monorepo:

1. **Fixture *golden* de investigación y regresión:** las pruebas de `@pitchlab/spacetime` (`live_snapshot_outlooks.test.ts`, `multisport_and_v3.test.ts`, `service_gate.test.ts`) y los registros de candidatos (`candidate_registry_v5_1/v5_2/v6_0.json`) verifican cardinalidades fijas (`242` `edge_matrix_records`, `242` `expected_predictions`, `130` `outlooks`) e inmutabilidad (`ADR-061`).
2. **Fuente de `MatchOutlook[]` de la jornada actual en producción:** `services/ingest/src/odds/regenerate-live-snapshot.ts` iteraba únicamente sobre los `edge_matrix_records` heredados del archivo para no alterar las cardinalidades del fixture. Cuando los partidos de fútbol del fixture envejecieron (21–29 de noviembre), las cuotas frescas `< 72 h` de diciembre (`quotes_latest.json`, `> 7,000` ticks futuros) dejaron de emparejar contra esos eventos y `outlooks_meta.capture_status` cayó en `"active_no_matching_events"` con `n_with_any_fresh_quotes_lt_72h = 0`, además de reescribir `~8 MB` de Git en cada corte de `odds-refresh.yml`.

## Decisión

Separar formalmente ambos roles en dos artefactos independientes y portables (`ADR-050`):

1. **`packages/spacetime/data/live_matchday_v3_snapshot.json` pasa a ser 100 % inmutable en runtime y CI:**
   - Sirve exclusivamente como fixture de regresión de `@pitchlab/spacetime` y como *prior* estructural de solo lectura (`team_master_records`) para la síntesis de partidos vivos.
   - Ningún workflow de datos (`odds-refresh.yml` ni `pre-mvp-snapshot.yml`) muta ni reescribe este archivo.
2. **Nuevo artefacto operativo vivo: `data/snapshots/live-outlooks.json` (`schema_version: "live_outlooks_v1.0.0"`):**
   - Generado en `services/ingest/src/odds/live-outlooks-builder.ts` (invocado desde `regenerateLiveMatchdaySnapshot` y `pnpm --filter @pitchlab/ingest snapshot:live-outlooks`) a partir de los partidos abiertos/vigentes (`[now - 24h, now + 14d]`) de `data/snapshots/<league>/latest.json`, enriqueciendo los *priors* de `team_master_records` con `injuries.json` y `season-results.json`, y emparejando cuotas frescas `< 72 h` estrictamente pre-kickoff (`capMs <= kickoffMs`) desde `data/odds_timeseries/quotes_latest.json` y `data/snapshots/<league>/market-lines.json`.
   - Expone `outlooks: MatchOutlook[]`, `edge_matrix_live: LiveMatchupEdgeRecord[]` y telemetría real en `outlooks_meta` (`n_upcoming_fixtures_seen`, `n_upcoming_fixtures_covered`, `kickoff_min_utc`, `kickoff_max_utc`, `n_with_any_fresh_quotes_lt_72h`, `n_with_fresh_sharp_quotes_lt_72h`, `capture_status`).
   - Validado por `validateLiveOutlooksCandidate` con guardias causales (`POST_KICKOFF_QUOTE`, `BLOCKED_BOOK_SOURCE`, `ABSURD_OVERROUND`, `SELF_MATCH_TEAM`, `EMPTY_OR_REGRESSED_SNAPSHOT`) y guardia anti-congelamiento (`STALE_FIXTURE_WINDOW`).
3. **Lectura *Server-First* con caché `mtimeMs` en `apps/web`:**
   - `apps/web/src/server/spacetime.ts`, `outlook.ts` y `data-health.ts` leen prioritariamente `data/snapshots/live-outlooks.json` vía `readFileSync` + invalidación por `mtimeMs` (`safeStatMtimeMs`), cayendo al fixture base únicamente cuando el artefacto vivo no está presente.
   - Incluido en `apps/web/next.config.mjs` (`outputFileTracingIncludes`) y ya cubierto por `COPY /app/data/snapshots` en `Dockerfile`.

## Alternativas descartadas

- **Mutar `live_matchday_v3_snapshot.json` en CI y relajar los tests de `@pitchlab/spacetime`:** descartada porque rompe la reproducibilidad del benchmark `prediction-lab`, viola `ADR-061` y mantiene diffs de `~8 MB` cada 90 minutos en Git.
- **Requerir ejecuciones manuales de Python en `prediction-lab` cada jornada:** descartada porque acopla producción a una rama offline de investigación y rompe la autonomía 100 % Node.js/TypeScript de `main`.

## Consecuencias

- **Positivas:** `outlooks` siempre refleja la jornada vigente con cuotas frescas emparejadas (`capture_status: "active_permitted_capture"`), el artefacto vivo pesa `< 1.5 MB` (vs `8 MB`), desaparece el churn de `8 MB` en Git por corte de momios y `@pitchlab/spacetime` conserva el 100 % de sus invariantes de regresión.
- **Operativas:** `pre-mvp-snapshot.yml` ejecuta `snapshot:live-outlooks` antes de `snapshot:shell-index`, y `odds-refresh.yml` actualiza `data/snapshots/live-outlooks.json` junto a `quotes_latest.json` y `data/health/data-health.json`.

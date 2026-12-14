# Auditoría Técnica y Cuantitativa Red-Team · PitchLab Spacetime `v6.1`

> [!CAUTION]
> **VEREDICTO EJECUTIVO: NO LISTO PARA PRODUCCIÓN (`BLOQUEADO`)**
>
> El núcleo matemático puro de fútbol `v6.1` (matriz 4-Param NB-DC con `r=20`, walk-forward causal de estado vivo y calibración global monótona en una sola pasada) demuestra una mejora estadísticamente significativa frente a `v6.0` (`ΔLL 1X2 = -0.0172`, IC 95 % `[-0.0298, -0.0044]`, `ECE 0.0325 → 0.0058`). **Sin embargo, existen 6 defectos `Críticos` (`P0`) en integración, causalidad, anclaje de mercado y CI que impiden desplegar `v6.1` tal como está** — destacando la inversión catastrófica de favoritos por usar *cuota de volumen USD* en lugar del *precio* de Polymarket (`ΔLL = +0.2314`), circularidad `pPublished → match.x12 → EV/CLV`, doble calibración que cuadruplica el `ECE`, blanqueo retroactivo de fechas en MLB (`24/24` partidos `FT` con lookahead) y ruptura de la sincronización diaria y plantillas US en CI.

---

## 1. Resumen Ejecutivo y Tablero de Control

Esta auditoría se ejecutó en **modo verificador independiente (solo lectura sobre el repositorio; 0 archivos modificados en `PitchLab`)**, ejecutando el código TypeScript real, suites de pruebas, guardrails estáticos y scripts de estrés en el directorio `scratch`.

| Dimensión auditada | Estado | Evidencia reproducible |
|---|---|---|
| **Artefactos congelados `v3.0..v6.0` & `holdout_sealed`** | **PASS** *(con nota CRLF)* | `0` bytes modificados en `git diff HEAD -- packages/spacetime/data/`; `production_segments_v3_1.json` en **`0/60`**; `production_activated: false`; `holdout_sealed_untouched: true`. |
| **Guardrails y tipos (`typecheck`, `lint-codebase`, `no-demo-prod`)** | **PASS** | `node scripts/lint-codebase.mjs --strict-files=<21 archivos>`: **`0` violaciones** (`127 ms`); `check-no-demo-prod.mjs`: **PASS**; `typecheck` en los 5 paquetes: **`0` errores**. |
| **Suites de pruebas unitarias** | **FAIL (`3` fallos)** | `@pitchlab/spacetime`: `359/359` PASS (`39` skipped); `@pitchlab/models`: `63/63` PASS; `@pitchlab/ingest`: **`1` FAIL** (`snapshot-validator.test.ts:355`); `@pitchlab/web` (16 archivos motor): **`2` FAIL** (`prekickoff-freeze-settlement-v6.test.ts:771`, `nba-nhl-snapshots.test.ts:68`). |
| **Invariantes matemáticos del núcleo `v6_1_engine.ts`** | **PASS** | Error cono 1X2 `5.55e-16` (`< 1e-12`), error total `4.44e-15`, residuo OT NHL `2.55e-15`, `0` `NaN`/`Infinity` ante entradas corruptas/nulas, `53/53` ligas OK con `games=0`, monotonía estricta de totales/props/Early Payout, signos correctos en spreads/hándicaps, sin doble conteo de localía (combinación convexa). |
| **Separación Modelo vs Mercado y Doble Calibración** | **FAIL (`Crítico`)** | `outlook.ts` estampa `pPublished` en `match.x12` (supresión `-20.33 pp` de EV en `picks-catalog.ts`); `picks-catalog-calibration.ts` aplica una 2.ª calibración (`ECE 0.0058 → 0.0222`); `market-anchor-v61.ts` lee `.share` (volumen) en vez de `.price` (`ΔLL +0.2314`). |
| **Causalidad `date' < date`, Anti-EV, `Cero-Fuga` y `FD-16`** | **FAIL (`Crítico`)** | MLB `latest.json` blanqueó `inputsAsOf = startTime` sobre pronósticos con lookahead (`24/24`); `loadNflCausalEpaPriors` ignora `strictCutoffDate` (`32/32` equipos filtrados al `2026-12-14`). `FD-16` real: **PASS** (0 URLs/proveedores/IDs crudos; falso positivo benigno en `"MC Alger"`). Anti-EV (`18 %`/`22 %`/`12 pp`): **PASS** en `picks-catalog-calibration.ts`. |
| **Desempeño empírico `v6.1` vs `v6.0` y sobreajuste** | **MIXTO (`Alto`)** | **Fútbol puro:** mejora robusta y significativa (`-0.0172` 1X2, `-0.0188` O2.5). **US:** regresión significativa en NFL sin proxy (`+0.0178` post-v6 / `+0.0285` 30d por compresión de Elo sin MOV), regresión en totales NHL (`+0.0042` O6.0) y reversión en NBA 30d (`+0.0073` LL), señalando **riesgo alto de sobreajuste** en constantes US. |
| **Ingesta, datasets en disco y workflows de CI** | **FAIL (`Crítico`)** | `pre-mvp-snapshot.yml` falla diariamente en `sync-from-prediction-lab.mjs --data-only` (borra `live_causal_state_v6_1.json` antes de `spacetime test`) y borra `seasonMetrics`/`recentGames` US cada lunes/jueves (falta `--with-stats`); `131/177` (`74.0 %`) `last10` de props NBA son sintéticos planos. |

---

## 2. Catálogo de Bugs, Fallos y Riesgos

Cada hallazgo incluye etiqueta epistémica (`OBSERVADO` / `INFERIDO` / `DESCONOCIDO`), ubicación exacta, reproducción e impacto real.

### Severidad `Crítico` (Bloqueantes de producción · `P0`)

#### `C-01` · Ancla de mercado Polymarket lee cuota de *volumen USD* (`.share`) en lugar de la *probabilidad/precio* (`.price`)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts#L134-L160), [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts#L211-L233), [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts#L279-L294), [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts#L361-L370) frente a [market-pulse.ts](../../../packages/contracts/src/market-pulse.ts#L46-L63).
- **Causa raíz:** En `toMarketPulseView`, `side.share` es **`o.volume / totalVolume`** (proporción de dólares operados), mientras la probabilidad implícita real es **`side.price`**. Las cuatro funciones de extracción de `market-anchor-v61.ts` (`extractSoccerMarketAnchorFromPulseV61`, `extractUsMarketAnchorFromPulseOrSignalV61`, `extractSoccerMarketAnchorFromRowsV61` y `extractUsMarketAnchorFromRowsV61`) inyectan `.share` / `moneyFlow.*Share` como probabilidad de mercado con peso log-lineal `w = 0.75`.
- **Reproducción:**
  - Dato vivo en `data/snapshots/premier-league/market-pulse.json` (`pl-2026-27-md15-arsenal-afc-bournemouth`): `price` real = **Arsenal `59.5 %`, Empate `23.5 %`, Bournemouth `17.5 %`**, pero `share` de volumen = **Arsenal `19.0 %` (\$19.5k), Empate `1.04 %` (\$1.1k), Bournemouth `79.9 %` (\$82.1k)**.
  - Ejecución real (`audit_empirical_and_sensitivity.ts`, `n = 178` partidos con Polymarket, `k = 21` fechas): anclar con `.share` destruye el Log-Loss de **`1.0424` → `1.2738` (`ΔLL = +0.2314`, IC 95 % `[+0.1258, +0.3286]`)** e **invierte completamente al favorito en `16 / 178` partidos (`9.0 %`)**. En cambio, usar `.price` mejora el Log-Loss a **`1.0294` (`ΔLL = -0.0130`)**.
- **Impacto:** Cualquier partido sin cuota Pinnacle/casa que caiga al respaldo de Polymarket/Kalshi publicará probabilidades absurdas e invertidas.

#### `C-02` · Circularidad Modelo vs Mercado: `pPublished` contamina `match.x12` y corrompe EV/CLV (+ doble anclaje en NFL)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [outlook.ts](../../../apps/web/src/server/outlook.ts#L732-L749), [outlook.ts](../../../apps/web/src/server/outlook.ts#L1360-L1435), [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts#L2306-L2360), [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L2233-L2261).
- **Causa raíz:**
  1. `applyOutlook` invoca `v6.1` pasando `marketAnchor` y sobrescribe `match.x12` y `match.projection` con `rec.markets` (**`pPublished` ya anclado al mercado**), descartando `modelMarkets` / `pHomeModel`. Posteriormente, `picks-catalog.ts` lee `game.x12` como si fuera probabilidad pura del modelo para calcular `evPct`, `edgePts`, `noVigEdgePts` y `fairOdds`.
  2. En `projectMultiSportMatchupV61` (NFL, líneas 2233-2261), `market_spread_home_anchor` se mezcla **dentro** de `projectNflWalkforwardV61` (`line 1972`), luego `line 2242` asigna `const pHomeModel = outlook.p_home` (**ya contaminado por el spread de mercado**) y `line 2255` vuelve a anclarlo una **segunda vez** contra `pHomeMarket`.
- **Reproducción (`scratch/stress_test_v61.ts`):** En un partido Liga MX con `pureModelPHome = 0.5296` frente a Pinnacle `noVig = 0.42` (`2.31` dec), el EV real del modelo es **`+22.34 %`**, pero `applyOutlook` estampa `0.4416` en `match.x12`, colapsando el EV medido a **`+2.01 %` (`-20.33 pp` de supresión circular)**.
- **Impacto:** Invalida la señal de valor `EV+`, distorsiona la clasificación de picks y corrompe las métricas futuras de `CLV` (midiendo si el mercado supera al propio mercado).

#### `C-03` · Doble calibración entre `outlook.ts` y `picks-catalog-calibration.ts` cuadruplica el error de calibración (`ECE`)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L1220-L1240), [outlook.ts](../../../apps/web/src/server/outlook.ts#L752-L765), [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts#L865-L901), [picks-catalog-calibration.ts](../../../apps/web/src/server/picks-catalog-calibration.ts#L163-L262).
- **Causa raíz:** `evaluateSoccer57V61` ya templa `rawX12` (`tau = 1.25 / 1.30`) y `outlook.ts` ya aplica `calibrateGlobalMonotoneV61` sobre `totals_2_5` y `btts`. Luego, `picks-catalog.ts` invoca `calibrateVennAbersThreeWayPartitionV6` y `calibrateVennAbersBinaryPartitionV6`, que llaman `calibrateGlobalOddsV61` (`calibrateGlobalMonotoneV61`) una **segunda vez** sobre probabilidades ya calibradas.
- **Reproducción (`scratch/stress_test_v61.ts` y `audit_empirical_and_sensitivity.ts`):**
  - En favoritos fuertes la segunda pasada comprime **`-4.36` a `-8.50 pp`** adicionales (`0.72 → 0.660 → 0.617` en ligas core; `0.85 → 0.757 → 0.672` en expansión) y empuja underdogs **`+3.49` a `+5.14 pp`** (`0.20 → 0.261 → 0.312`), además de desplazar `O2.5` en `-1.25 pp` (`0.5411 → 0.5286`).
  - Empíricamente en `n = 867` (post-v6) y `n = 1,061` (30d): el `ECE 1X2` empeora **4× a 5.5×** (`0.0058 → 0.0222` post-v6; `0.0049 → 0.0266` 30d), el `LL` empeora en `+0.0030` / `+0.0045` y **desaparecen el 100 % de los favoritos `p >= 0.65`** (`n: 12 → 0` post-v6; `15 → 0` 30d).
- **Impacto:** Subestima sistemáticamente favoritos en el catálogo de picks (`fairOdds` inflados), generando falsos picks de valor en underdogs y eliminando picks legítimos de favoritos.

#### `C-04` · Blanqueo retroactivo de contaminación post-kickoff y lookahead real en MLB (`mlb-snapshot.ts` + `mlb/latest.json`)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [mlb-snapshot.ts](../../../services/ingest/src/mlb-snapshot.ts#L105-L165), [latest.json](../../../data/snapshots/mlb/latest.json), [prekickoff-freeze-settlement-v6.test.ts](../../../apps/web/tests/prekickoff-freeze-settlement-v6.test.ts#L771).
- **Causa raíz:**
  1. En `mlb-snapshot.ts:105-124`, el bucle primero alimenta **toda la temporada** al `tracker.update()` y **después** (`lines 152-165`) evalúa los partidos ya finalizados (`status === "final"`), asignándoles `inputsAsOf: g.startTime`! Eso fabrica una marca temporal pre-kickoff sobre un pronóstico que **sí contiene información futura (lookahead)**.
  2. El mismo parche aplicado sobre `data/snapshots/mlb/latest.json` reescribió `inputsAsOf === startTime` en los `24/24` partidos `FT` de postemporada de octubre (cuyos pronósticos reales fueron generados el `2026-11-19`), eludiendo la barrera `sealPreKickoffOutlookV6`.
- **Reproducción:** `pnpm --filter @pitchlab/web exec vitest run tests/prekickoff-freeze-settlement-v6.test.ts` → **FAIL** en línea 771 (`expected 24 contaminated MLB FT games to have hasForecast === false && x12 === undefined`).
- **Impacto:** Viola el axioma central de causalidad pre-kickoff (`inputsAsOf <= startTime` genuino) y rompe la suite de pruebas de sellado inmutable.

#### `C-05` · Contradicción interna en `applyOutlook` US (`21.49 pp` de desfase con `marketGroups`) y pérdida de coherencia ML vs Spread/Puck Line
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [outlook.ts](../../../apps/web/src/server/outlook.ts#L1407-L1455), [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L2263-L2296), [nba-nhl-snapshots.test.ts](../../../apps/web/tests/nba-nhl-snapshots.test.ts#L68).
- **Causa raíz:**
  1. `applyOutlook` sobrescribe `match.x12`, `match.projection` y `match.outcomes` con `v6.1` para NBA/NHL/NFL/MLB, pero **no reconstruye `match.marketGroups`**, dejando las probabilidades heredadas del snapshot `us-snapshot.ts` en el mismo objeto `MatchAnalysis`.
  2. Dentro de `projectMultiSportMatchupV61:2263-2296`, cuando existe `marketAnchor.pHomeMarket`, solo se actualizan `p_home`, `p_away`, `fair_odds_*` y `early_payout`, dejando congelados `expected_margin`, `p_spread_home_cover`, `p_puckline_home_minus_1_5` y `lambda60_home/away` del modelo sin anclar.
- **Reproducción:**
  - `scratch/stress_test_v61.ts`: en Boston Celtics vs Miami Heat, `updated.x12[0] = 0.5651` mientras `updated.marketGroups[0]` retiene **`0.7800` (`21.49 pp` de contradicción interna)**.
  - `pnpm --filter @pitchlab/web exec vitest run tests/nba-nhl-snapshots.test.ts` → **FAIL** en línea 68 (`expected 108.819 to be close to 108.0796`, diff `0.739 > 0.005`).
- **Impacto:** La UI y los consumidores del dataset reciben dos realidades distintas en un mismo partido (tarjeta principal vs tabla de mercados/spreads) y la suite de snapshots US queda rota.

#### `C-06` · Dos fallos destructivos en CI (`.github/workflows/pre-mvp-snapshot.yml`): ruptura diaria del sync Spacetime y borrado de estadísticas US 2×/semana
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [pre-mvp-snapshot.yml](../../../.github/workflows/pre-mvp-snapshot.yml#L184-L217), [sync-from-prediction-lab.mjs](../../../packages/spacetime/scripts/sync-from-prediction-lab.mjs#L742-L766), [v6_1_engine.test.ts](../../../packages/spacetime/tests/v6_1_engine.test.ts#L129), [enrich-people-cli.ts](../../../services/ingest/src/enrich-people-cli.ts#L1475-L1526).
- **Causa raíz:**
  1. **Sync diario roto:** A las 11:00 UTC, `pre-mvp-snapshot.yml:211` corre `sync-from-prediction-lab.mjs --data-only`, cuya línea 765 ejecuta `rmSync(outDir, { recursive: true, force: true })` sobre `packages/spacetime/data/`, **eliminando `live_causal_state_v6_1.json`** (solo preserva `live_matchday_v3_snapshot.json`). Enseguida, la línea 214 ejecuta `pnpm --filter @pitchlab/spacetime test`, donde `v6_1_engine.test.ts:129` exige `live_causal_state_v6_1.json` en disco → falla con `ENOENT` → entra en `discard()` y aborta el sync todos los días (antes siquiera de llegar al paso `246`, que regenera el archivo).
  2. **Destrucción de `squads.json` US:** `pre-mvp-snapshot.yml:193` ejecuta `tsx src/enrich-people-cli.ts --leagues=nba,nhl,mlb,nfl` **sin `--with-stats`**. En `enrich-people-cli.ts:1524`, `withStats` vale `false`, por lo que `ingestUsProSquads` sobrescribe `data/snapshots/{nba,nhl,mlb,nfl}/squads.json` con `stats: emptyStats()`, **borrando `seasonMetrics` y `recentGames`** todos los lunes y jueves.
- **Impacto:** La sincronización diaria de Spacetime fallará al 100 % y el cron de plantillas destruirá los game logs necesarios para props NBA/NHL/MLB/NFL.

---

### Severidad `Alto` (Fallos cuantitativos, fugas de datos o degradación fuerte · `P1`)

#### `A-01` · `v6.1` queda completamente omitido en Big-5, Liga MX y NFL cuando `live-outlooks.json` (`v3.2`) empareja el partido
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [outlook.ts](../../../apps/web/src/server/outlook.ts#L1356-L1361).
- **Causa raíz:** `applyOutlook` busca primero en `live-outlooks.json` (`const o = findOutlook(match)`) y solo ejecuta `v6.1` dentro de `if (!o)`. Como `live-outlooks.json` sigue siendo generado por el motor `v3.2` (`snapshot:live-outlooks` / `regenerate-live-snapshot.ts`) para las 7 ligas troncales (Premier League, LaLiga, Bundesliga, Serie A, Ligue 1, Liga MX y NFL), el 100 % de los partidos cubiertos ahí **nunca ejecutan `v6.1` en producción**.
- **Impacto:** Las ligas de mayor tráfico siguen usando `v3.2` sin las mejoras de `v6.1` en `applyOutlook`.

#### `A-02` · Fuga temporal en `loadNflCausalEpaPriors` + compresión de Elo US sin MOV (regresión significativa en NFL)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [refresh-spacetime-live-state.ts](../../../services/ingest/src/refresh-spacetime-live-state.ts#L116-L188), [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L871-L936).
- **Causa raíz:**
  1. `loadNflCausalEpaPriors` lee `data/snapshots/nfl/latest.json` (`updatedAt = 2026-12-14`) **ignorando `strictCutoffDate`**. Al ejecutar `buildLiveCausalStateFromRepo({ strictCutoffDate: "2026-12-01" })` (`scratch/audit_causality_and_data.ts`), se filtraron **`32 / 32` equipos NFL** con `updated_as_of = "2026-12-14"` (`games_sampled: 12-13`), inyectando 14 días de resultados futuros. Además, `nfl/epa-priors.json` no existe; el fallback deriva un proxy de puntos anotados/recibidos (no EPA/play real de `nflverse`), doblando información ya presente en `rateMargin`.
  2. `buildLiveMultisportCausalStateV61` (`v6_1_engine.ts:873-874, 933`) resetea NBA/NHL/MLB a `elo = 1500` (borrando priors multi-temporada) y actualiza Elo con fórmula binaria `k * (actual - expH)` **sin factor de margen de victoria (MOV)**. Esto comprime la dispersión de Elo: `Std(Elo)` cae de **`72.4 → 59.5` en NFL (`-17.8 %`)** y de **`70.6 → 54.5` en NBA (`-22.8 %`)**.
- **Reproducción (`audit_empirical_and_sensitivity.ts`):**
  - En NFL sin el proxy, `v6.1` **empeora de forma estadísticamente significativa** frente a `v6.0`: ML `+0.0178` LL post-v6 (IC 95 % `[+0.0076, +0.0254]`) y `+0.0285` LL en 30d (`[+0.0139, +0.0470]`); Spread `-3.0` `+0.0188` post-v6 (`[+0.0107, +0.0289]`) y `+0.0287` en 30d (`[+0.0165, +0.0458]`).
  - El proxy causal de puntos solo compensa parcialmente (`0.6363 → 0.6208` post-v6; `0.6214 → 0.6019` 30d), **quedando aún peor que `v6.0` (`0.6184` post-v6 / `0.5929` 30d)**; la versión filtrada al 14-dic crea una ilusión artificial de `-0.0075` LL post-v6 (`0.6133`).
- **Impacto:** Regresión real de precisión en NFL y riesgo de fuga temporal en cualquier backtest o reconstrucción histórica del estado causal.

#### `A-03` · `14.36 %` (`80 / 557`) de equipos de fútbol activos fallan el lookup en `live_causal_state_v6_1.json`
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [outlook.ts](../../../apps/web/src/server/outlook.ts#L743-L744), [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L250-L315).
- **Causa raíz:** `outlook.ts:743-744` pasa `match.home.name` (nombre display, p. ej. `"Bayer 04 Leverkusen"`, `"1. FSV Mainz 05"`, `"SV 07 Elversberg"`, `"Brighton & Hove Albion"`, `"Canadá"`) en vez de `match.home.id` / slug (`bundesliga.bayer-leverkusen`, `bundesliga.mainz`, `premier-league.brighton`), que es la clave con la que `season-results.json` construye `live_causal_state_v6_1.json`. Además, `normalizeSoccerTeamKeyV61` no limpia numerales de clubes alemanes (`04`, `05`, `07`, `96`, `1848`, `1.`), sufijos largos ni acentos/traducciones de selecciones.
- **Reproducción:**
  - `scratch/audit_causality_and_data.ts`: sobre 557 equipos activos de snapshots de fútbol, **`80` (`14.36 %`)** no emparejan ni en `teams_by_league` ni en `global_club_elo`, cayendo silenciosamente a `Elo = 1500, games = 0`.
  - `audit_empirical_and_sensitivity.ts`: en fútbol post-v6 (`n = 867`), pasar `homeName` en lugar de `homeId` multiplica los fallos de `1` a `16` y penaliza el Log-Loss en **`+0.0017`** (`1.0524 → 1.0541`).
- **Impacto:** Clubes Tier-1 de Bundesliga, Premier League y selecciones nacionales reciben predicciones degradadas sin aviso.

#### `A-04` · `extractUsMarketAnchorFromRowsV61` toma la primera fila de spread/total sin validar frescura, casa ni si es línea principal vs alternativa
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts#L313-L359).
- **Causa raíz:** `spreadHomeRow = markets.find(...)` y `totalOverRow = markets.find(...)` no exigen `bookQuotes` válidos, ni `isMarketQuoteFreshWithin72h`, ni `isPermittedMarketQuoteBook`, ni cercanía al precio par (`~1.91`) para distinguir la línea principal de líneas alternativas (p. ej. `-15.5` en NFL/NBA). Si `source === null` (cero cuotas reales), igualmente emite `{ source: "consensus", marketSpreadHome: spreadHomeRow.line }` usando filas generadas por el propio modelo.
- **Impacto:** Puede anclar el margen esperado de un partido US hacia una línea alternativa extrema o hacia la propia salida sintética del modelo (auto-anclaje circular).

#### `A-05` · `74.0 %` (`131 / 177`) de los props en `data/snapshots/nba/player-props.json` tienen series `last10` sintéticas planas
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [bzzoiro-nba-rich.ts](../../../services/ingest/src/providers/bzzoiro-nba-rich.ts#L1810), [player-props.json](../../../data/snapshots/nba/player-props.json), [squads.json](../../../data/snapshots/nba/squads.json).
- **Causa raíz:** Aunque el filtro anti-WNBA funcionó limpiamente (`nonNbaSeedsCount = 0`), `data/snapshots/nba/squads.json` en disco aún conserva el esquema truncado a 5 columnas (`["%3P", "%TC", "%TL", "MIN", "REB"]` — sin `PTS`, `AST`, `3PM`). Al faltar esas estadísticas en `recentGames`, el fallback `buildNbaPlayerPropSeedsFromEspnSquads` rellena `last10` con 10 copias idénticas de `projectionMean` (`varianza = 0`).
- **Reproducción (`scratch/audit_causality_and_data.ts`):** `177` seeds totales, **`131` (`74.0 %`)** con `last10` plano (`every(v => v === last10[0])`) y solo `46` (`26.0 %`) con varianza real (todos de `REB`).
- **Impacto:** En el Bet Lab y evidencia de props NBA, cualquier línea debajo de `mean` muestra falsamente **`10/10 (100 %)`** y cualquier línea arriba muestra **`0/10 (0 %)`**, induciendo a error grave al usuario.

#### `A-06` · `picks-catalog.ts` sigue leyendo `nbaSigmaTotal = 16.8` (`v6.0`) en lugar de `19.0` (`v6.1`)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts#L1651) frente a [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L71).
- **Causa raíz:** `const nbaSigmaTotal = nbaArtifactCfg.sigma_total_base;` lee directamente el artefacto congelado `v6.0` (`16.8`) en vez de `NBA_V61_PHYSICS.sigmaTotalBase` (`19.0`).
- **Impacto:** Las líneas alternativas de totales NBA no incluidas en `totals_by_line` se calculan con una desviación estándar `-11.6 %` más estrecha que el motor `v6.1`, generando sobreconfianza en extremos de totales NBA.

#### `A-07` · Regresión de totales NHL (`O5.5/O6.0/O6.5`) y reversión de NBA en ventana 30 días (riesgo alto de sobreajuste a muestra corta)
- **Etiqueta:** `OBSERVADO`
- **Ubicación:** [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts#L60-L84).
- **Evidencia empírica (`audit_empirical_and_sensitivity.ts`):**
  - **NBA:** En los 21 días post-v6 (`n = 127`, localía atípica `48.8 %`) `v6.1` mejora ligeramente (`-0.0074`, IC `[-0.0310, +0.0153]`, no sig.), pero en los 30 días completos (`n = 196`, localía `50.5 %`) **el signo se invierte y `v6.1` empeora frente a `v6.0` (`+0.0073` LL, Brier `0.2318 → 0.2354`)**.
  - **NHL:** Aunque `ML` (`-0.0088`) y `Puck Line -1.5` (`-0.0075`) mejoran levemente (no significativos), **las 3 líneas de totales empeoran en post-v6** (`O5.5: +0.0042`, `O6.0: +0.0042`, `O6.5: +0.0025`) porque `base60EnvMult = 0.962` + `regulationTieDiagBoost = 1.48` elevan el total proyectado de `6.08` a `6.30` (sobre `obs = 6.24` post-v6). En el barrido ±20 %, `envMult = 0.940` y `diagBoost = 1.184` superan a la base `v6.1` tanto en `ML` como en `O6.0`.
- **Impacto:** Constantes recalibradas sobre 3 semanas con `SE ≈ 0.010–0.015` de Log-Loss no tienen poder estadístico suficiente para fijar parámetros físicos (ver §3.3).

---

### Severidad `Medio` (Huecos operativos, cobertura y observabilidad)

| ID | Etiqueta | Ubicación | Hallazgo e impacto |
|---|---|---|---|
| `M-01` | `OBSERVADO` | [unified_outlook_v6.ts](../../../packages/spacetime/src/unified_outlook_v6.ts#L1-L120) | `buildUnifiedMatchIntelligenceV6` continúa invocando funciones congeladas `v6.0` (`recalibrateSoccer57PrekickoffV60`, `projectMultiSportMatchupFromStateV60`), creando divergencia entre APIs del propio paquete `@pitchlab/spacetime/v6`. |
| `M-02` | `OBSERVADO` | [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts#L373-L396), [outlook.ts](../../../apps/web/src/server/outlook.ts#L1407-L1435) | `extractNhlGoalieConfirmationV61` nunca se llama desde `outlook.ts`, `us-snapshot.ts` no ingesta porteros confirmados NHL y `homeSvPct`/`awaySvPct` siempre caen al promedio de equipo congelado al `2026-11-19`. |
| `M-03` | `OBSERVADO` | [enrich-people-cli.ts](../../../services/ingest/src/enrich-people-cli.ts#L1476-L1478), `data/snapshots/*/squads.json` | En disco, `0/48` `squads.json` de fútbol tienen `minutes` o `recentGames` (más antiguo `2026-11-19`); `nhl/mlb/nba` siguen con 5 columnas antiguas; incluso pasando `--with-stats`, `enrich-people-cli.ts:1478` trunca a `.slice(0, 5)` jugadores arbitrarios por equipo (no top-10 por minutos/uso). |
| `M-04` | `OBSERVADO` | [odds-refresh.yml](../../../.github/workflows/odds-refresh.yml#L17-L125), [odds-refresh-cli.ts](../../../services/ingest/src/odds-refresh-cli.ts#L547-L587) | Los crons `:45` (`--window=prekickoff`) comparten `concurrency: data-pipeline-main` con `pre-mvp-snapshot.yml`, pero `odds-refresh-cli.ts` no omite `refreshNbaRichOddsAndProps` (250 req), `refreshNhlBzzoiroOdds` (120 req), `TheOddsApi` ni `snapshot:expansion` (todas las ligas con `BZZOIRO_UNLIMITED=1`), arriesgando bloqueos de cola y gasto excesivo de créditos. Además `nfl/market-lines.json` y `mlb/market-lines.json` no existen en disco y `quotes_latest.json` tiene `0` ticks NFL. |
| `M-05` | `OBSERVADO` | [snapshot-validator.test.ts](../../../services/ingest/tests/snapshot-validator.test.ts#L355) | Prueba frágil acoplada al snapshot vivo `data/snapshots/liga-mx/latest.json`: falla automáticamente cuando termina la temporada y `0` partidos quedan `scheduled`. |
| `M-06` | `OBSERVADO` | [soccer_57_v6_0.ts](../../../packages/spacetime/src/soccer_57_v6_0.ts) (`clusterBootstrapDiffV60`) | Etiqueta las regresiones estadísticamente significativas (`ci95_lo > 0`) con `verdict: "no significativa"`, lo cual puede ocultar empeoramientos reales en reportes automáticos. |

### Severidad `Bajo` (Higiene, portabilidad y defensiva)

| ID | Etiqueta | Ubicación | Hallazgo e impacto |
|---|---|---|---|
| `B-01` | `OBSERVADO` | `packages/spacetime/data/`, `.gitattributes`, `v6_0_suite.test.ts` | En Windows, 3 JSON congelados `v6.0` tienen `\r\n`, alterando su SHA-256 crudo frente a `candidate_registry_v6_0.json` (100 % idénticos al normalizar LF); 5 JSON `exp_v58..v62` citados en el registro viven solo en `prediction-lab`; `Axioma 16` está en `it.skip`. |
| `B-02` | `OBSERVADO` | [ratings.ts](../../../packages/models/src/us-sports/ratings.ts#L129-L207) | `createNhlTracker` usa Poisson independiente simple sin empty-net ni refuerzo de empate en regulación (`p_ot ≈ 16 %`), divergiendo de la física NHL `v6.1` (`p_ot ≈ 20-23 %`). |
| `B-03` | `OBSERVADO` | [props_v6_0.ts](../../../packages/spacetime/src/props_v6_0.ts#L507) | `projectCoupledPlayerShotsMultiLineV6` no valida `metricSpec` antes de leer `.prior_rate_per90`, lanzando `TypeError` no controlado si recibe un `metric` inválido en JS sin tipos. |
| `B-04` | `OBSERVADO` | `live_causal_state_v6_1.json` + `containsForbiddenFd16Term` | `0` fugas reales de `FD-16` (0 URLs, 0 proveedores, 0 IDs crudos, 0 claves prohibidas de apuestas); el único match textual en valores fue el club legítimo `"MC Alger"` por la regex `\bmc\b` (Monte Carlo). |

---

## 3. Auditoría Empírica `v6.0` vs `v6.1` vs Mercado y Análisis de Sobreajuste

Todos los resultados siguientes provienen de ejecutar el código TypeScript real (`v6_1_engine.ts`, `soccer_57_v6_0.ts`, `multisport_v6_0.ts`) con estado causal reconstruido estrictamente `date' < date` sobre `last_month_dataset.json`, empleando bootstrap por clúster de fecha `cluster_mulberry32` (`1,000` réplicas, semilla `20261214`). Convención: **`ΔLL < 0` significa mejora** del candidato frente al benchmark.

### 3.1 Fútbol (57 competencias) y Deportes US: `v6.1` (modelo puro) vs `v6.0`

| Deporte / Mercado | Ventana | `n` (`k` días) | `LL v6.0` | `LL v6.1` | `ΔLL (v6.1 − v6.0)` | IC 95 % cluster bootstrap | Otras métricas / diagnóstico |
|---|---|---:|---:|---:|---:|---|---|
| **Fútbol · 1X2 (por `homeId`)** | Post-v6 (23 nov–14 dic) | 867 (21) | 1.0696 | **1.0524** | **−0.0172** | **`[−0.0298, −0.0044]`** | **Significativa** · Brier `0.6453 → 0.6339`, ECE **`0.0325 → 0.0058`** |
| **Fútbol · 1X2 (por `homeName` prod)** | Post-v6 (23 nov–14 dic) | 867 (21) | 1.0696 | 1.0541 | −0.0155 | vs `homeId`: `+0.0017` `[−0.0002, +0.0032]` | `16` fallos de lookup vs `1` con `homeId` (`A-03`) |
| **Fútbol · 1X2 (Doble Calibración)** | Post-v6 (23 nov–14 dic) | 867 (21) | 1.0524 *(1×)* | 1.0554 *(2×)* | **+0.0030** | `[−0.0027, +0.0084]` | **ECE se cuadruplica `0.0058 → 0.0222`** (`C-03`) |
| **Fútbol · O2.5** | Post-v6 (23 nov–14 dic) | 867 (21) | 0.6964 | **0.6776** | **−0.0188** | **`[−0.0333, −0.0068]`** | **Significativa** (dispersión `r=20` + env causal) |
| **Fútbol · BTTS** | Post-v6 (23 nov–14 dic) | 867 (21) | 0.6982 | **0.6901** | −0.0082 | `[−0.0199, +0.0026]` | Significativa en 30d: `−0.0084` `[−0.0175, −0.0003]` |
| **Fútbol · 1X2 (por `homeId`)** | 30 días (14 nov–14 dic) | 1,061 (27) | 1.0588 | **1.0459** | −0.0128 | `[−0.0282, +0.0006]` | Brier `0.6378 → 0.6294`, ECE **`0.0309 → 0.0049`** (`2×: 0.0266`) |
| **Fútbol · O2.5** | 30 días (14 nov–14 dic) | 1,061 (27) | 0.6931 | **0.6761** | **−0.0170** | **`[−0.0298, −0.0072]`** | **Significativa** |
| **NBA · ML** | Post-v6 (23 nov–14 dic) | 127 (20) | 0.6758 | **0.6684** | −0.0074 | `[−0.0310, +0.0153]` | ECE `0.1218 → 0.0863`; bias `+0.89 → +0.65` pts (`obs H = 48.8 %`) |
| **NBA · ML** | 30 días (14 nov–14 dic) | 196 (29) | **0.6562** | 0.6636 | **+0.0073** | `[−0.0159, +0.0327]` | **Reversión (`A-07`)**: Brier `0.2318 → 0.2354`, ECE `0.0873 → 0.0677` |
| **NHL · ML (incl. OT)** | Post-v6 (23 nov–14 dic) | 156 (22) | 0.6633 | **0.6546** | −0.0088 | `[−0.0222, +0.0025]` | `pHome 54.3 % → 51.8 %` vs `obs 50.0 %`; 30d (`n=221`): `−0.0058` |
| **NHL · Puck Line −1.5** | Post-v6 (23 nov–14 dic) | 156 (22) | 0.5768 | **0.5693** | −0.0075 | `[−0.0217, +0.0046]` | `p_ot_reg 14.7 % → 19.9 %` (partidos a 1 gol obs: `42.3 %`); 30d: `−0.0026` |
| **NHL · O5.5 / O6.0 / O6.5** | Post-v6 (23 nov–14 dic) | 156 / 138 / 156 | 0.6778 / 0.6867 / 0.6847 | 0.6820 / 0.6908 / 0.6872 | **+0.0042 / +0.0042 / +0.0025** | O6.0 `[−0.0125, +0.0187]` | **Regresión en las 3 líneas**: media total `6.08 → 6.30` vs `obs 6.24` |
| **NFL · ML (v6.1 sin proxy EPA)** | Post-v6 (23 nov–14 dic) | 46 (14) | **0.6184** | 0.6363 | **+0.0178** | **`[+0.0076, +0.0254]`** | **Regresión significativa (`A-02`)** por Elo sin MOV (`Std 72.4 → 59.5`) |
| **NFL · ML (v6.1 + proxy causal)** | Post-v6 (23 nov–14 dic) | 46 (14) | **0.6184** | 0.6208 | +0.0024 | vs sin proxy: `−0.0154` `[−0.0428, +0.0130]` | Aún peor que `v6.0`; **con fuga 14-dic baja falsamente a `0.6133`** |
| **NFL · Spread −3.0 (sin proxy)** | Post-v6 (23 nov–14 dic) | 41 (13) | **0.5886** | 0.6074 | **+0.0188** | **`[+0.0107, +0.0289]`** | **Regresión significativa (`A-02`)**; 30d (`n=63`): **`+0.0287`** `[+0.0165, +0.0458]` |
| **NFL · Spread −3.0 (proxy causal)** | Post-v6 (23 nov–14 dic) | 41 (13) | 0.5886 | **0.5827** | −0.0059 | vs sin proxy: **`−0.0246`** `[−0.0507, −0.0031]` | En 30d (`n=63`): `0.5665` vs `v6.0 0.5627` (`+0.0038` peor que `v6.0`) |
| **NFL · O44.5** | Post-v6 (23 nov–14 dic) | 46 (14) | 0.6758 | **0.6688** | −0.0070 | `[−0.0187, +0.0022]` | En 30d (`n=70`): `0.6750` vs `0.6735` (`+0.0015`) |

#### Calibración de colas y favoritos pesados en Fútbol (`1X2`)

| Variante | Segmento | `n` (post-v6 / 30d) | Prob. media predicha | Acierto observado | Sesgo `(Pred − Obs)` | Diagnóstico |
|---|---|---:|---:|---:|---:|---|
| `v6.0` | Favoritos `p ≥ 0.65` | 103 / 140 | `73.3 %` / `73.3 %` | `56.3 %` / `57.9 %` | **`+17.0 pp`** / **`+15.4 pp`** | Sobreconfianza severa heredada |
| `v6.1` (1 pasada) | Favoritos `p ≥ 0.65` | 12 / 15 | `66.8 %` / `67.7 %` | `75.0 %` / `80.0 %` | `−8.2 pp` / `−12.3 pp` | Corrige sobreconfianza; muestra muy pequeña (`n=12-15`) sugiere ligera sobre-compresión |
| `v6.1` (2 pasadas · **Bug `C-03`**) | Favoritos `p ≥ 0.65` | **`0` / `0`** | `—` | `—` | `—` | **Aniquila 100 % de la cola de favoritos (`ECE 4×` peor)** |

### 3.2 Benchmark contra Mercado Real (`Pinnacle Close` y `Polymarket`)

| Subconjunto de mercado | `n` (`k`) | `v6.0` | `v6.1 Modelo` | Mercado puro | `v6.1 + Ancla` | `ΔLL (Ancla − Modelo)` / IC 95 % | Hallazgo clave |
|---|---:|---:|---:|---:|---:|---|---|
| **Pinnacle Close · 1X2** | 204 (19) | 1.0500 | 1.0479 | 1.0433 | **1.0389** *(w=0.80)* | `−0.0090` `[−0.0394, +0.0272]` | Bate a Pinnacle en muestra (`−0.0044`, no sig.); **el óptimo empírico es más plano en `w = 0.50–0.64` (`1.0370–1.0372`)**, no `0.80` (`1.0389`). |
| **Pinnacle Close · O2.5** | 194 (19) | 0.6772 | 0.6677 | 0.6646 | **0.6637** *(w=0.80)* | `−0.0040` `[−0.0195, +0.0103]` | Empate técnico con Pinnacle (`−0.0009`, IC `[−0.0045, +0.0029]`). |
| **Pinnacle Close · BTTS** | 58 (5) | **0.6418** | 0.6716 | 0.6468 | 0.6499 *(w=0.80)* | **`−0.0217`** `[−0.0552, −0.0021]` | Muestra muy pequeña (`k = 5` fechas); `v6.1` puro sub-rinde en este bloque Big-5. |
| **Polymarket · `PRICE` (correcto)** | 178 (21) | 1.0425 | 1.0424 | 1.0343 | **1.0294** *(w=0.75)* | `−0.0130` `[−0.0431, +0.0250]` | Anclar con `.price` mejora ambos (modelo y Polymarket). |
| **Polymarket · `SHARE` (BUG `C-01` actual)** | 178 (21) | 1.0425 | 1.0424 | **1.4278** | **1.2738** *(w=0.75)* | **`+0.2314`** **`[+0.1258, +0.3286]`** | **Catástrofe estadísticamente significativa**; `16/178` favoritos invertidos. |

### 3.3 Barrido de Sensibilidad `±20 %` y Evaluación de Riesgo de Sobreajuste

| Parámetro (`v6.1`) | Valor `-20 %` → Base → `+20 %` | Métrica objetivo (`post-v6`) | Valores `LL` (`-20 %` / Base / `+20 %`) | Riesgo de sobreajuste |
|---|---|---|---|---|
| **Fútbol · `dispersionR`** (`n=867`) | `16` / `20` / `24` | `O2.5` / `BTTS` | O2.5: `0.6776` / `0.6776` / `0.6777` · BTTS: `0.6897` / `0.6901` / `0.6904` | **BAJO** — superficie ultra-plana (`±0.0003` LL); `r=20` es estructural y estable. |
| **Fútbol · `wfWeight 1X2`** (`n=867`) | `0.56` / `0.70` / `0.84` | `1X2` | `1.0529` / `1.0524` / `1.0524` | **BAJO** — valle muy ancho (`±0.0005` LL entre `0.56` y `0.84`). |
| **Fútbol · `rawTemperTauCore`** (`n=867`) | `1.00` / `1.25` / `1.50` | `1X2` *(raw solo)* | `1.0763` / `1.0640` / `1.0601` | **BAJO-MEDIO** — mejora monótona al templar; evitar doble calibración (`C-03`). |
| **Ancla Pinnacle · `weight`** (`n=204`) | `0.50` / `0.64` / `0.80` / `0.90` | `1X2` | `1.0370` / `1.0372` / `1.0389` / `1.0408` | **MEDIO** — `0.80` sobre-pesa ligeramente al mercado frente al óptimo plano `0.55–0.65`. |
| **NBA · `hcaBasePts`** (`n=127`) | `1.28` / `1.60` / `1.92` | `ML` *(ECE)* | `0.6667` *(0.076)* / `0.6684` *(0.086)* / `0.6703` *(0.082)* | **ALTO** — muestra muy corta (`SE ≈ 0.012`), localía atípica (`48.8 %` vs histórico `~56 %`), revierte en 30d (`n=196`). |
| **NBA · `sigmaMarginBase`** (`n=127`) | `11.44` / `14.30` / `17.16` | `ML` *(ECE)* | `0.6709` *(0.116)* / `0.6684` *(0.086)* / `0.6685` *(0.072)* | **MEDIO** — óptimo razonablemente plano entre `13.8` y `16.0`, pero `14.3` debe anclarse a histórico multi-temporada (`~13.8–14.2`). |
| **NHL · `base60EnvMult`** (`n=156`) | `0.940` / `0.962` / `0.985` | `ML` / `O6.0` *(Tot medio)* | O6.0: **`0.6906`** / `0.6909` / `0.6936` *(Tot `6.16` / `6.30` / `6.44`)* | **ALTO** — `0.962` sobre-estima totales en post-v6 y pierde contra `v6.0` (`0.6867`). |
| **NHL · `homeIceGoalsBoost`** (`n=156`) | `0.024` / `0.030` / `0.036` | `ML` | `0.6545` / `0.6546` / `0.6547` | **ALTO** — rebajar HIA a `0.03` (`51.8 %` home) persigue una racha corta de `50.0 %` (`47.1 %` 30d) frente a `~54 %` histórico NHL. |
| **NHL · `regulationTieDiagBoost`** (`n=156`) | `1.184` / `1.480` / `1.776` | `ML` / `O6.0` *(p_ot)* | ML: **`0.6540`** / `0.6546` / `0.6551` · O6.0: **`0.6908`** / `0.6909` / `0.6909` · OT `16.6%`/`19.9%`/`23.0%` | **ALTO** — empuja `p_ot` al nivel histórico (~22 %) a costa de empeorar `ML`, `O6.0` y `PL` si no se compensa `base60EnvMult`. |
| **NFL · `hcaBasePts` & `epaBlend`** (`n=46`) | HCA `1.40/1.75/2.10` · EPA `0/0.28/0.35/0.42` | `ML` / `Spread −3.0` | HCA ML: `0.6361`/`0.6341`/`0.6325` · EPA ML: `0.6341`/`0.6214`/`0.6188`/`0.6163` | **CRÍTICO** — con solo **`n = 46`** partidos (`14` fechas, `SE ≈ 0.014`), calibrar `epaBlend = 0.35` sobre un proxy de puntos que simplemente compensa la compresión de Elo sin MOV (`A-02`) es sobreajuste puro. |

> [!IMPORTANT]
> **Diagnóstico estadístico de potencia:** Con un solo mes de US sports (`NBA n=127`, `NHL n=156`, `NFL n=46`), el error estándar de `ΔLL` es `0.008–0.015`, lo que exige diferencias `|ΔLL| > 0.020–0.030` para alcanzar significancia real. Fijar `HCA` NBA en `1.6` o HIA NHL en `0.03` sobre 3 semanas con localía anormalmente baja (`48.8 %` NBA, `47.1 %` NHL) conlleva **alto riesgo de regresión a la media** en enero–abril.

---

## 4. Plan Accionable Priorizado (`P0` → `P1` → `P2`)

> [!NOTE]
> **Ningún archivo del repositorio ha sido modificado durante esta auditoría.** El plan siguiente queda listo para ejecutarse en cuanto apruebes el alcance.

### Fase `P0` — Bloqueantes obligatorios antes de cualquier despliegue

1. **Corregir ancla Polymarket/Kalshi para leer `.price` y endurecer `extractUsMarketAnchorFromRowsV61` (`C-01`, `A-04`):**
   - En [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts), sustituir `.share` por `.price` en `extractSoccerMarketAnchorFromPulseV61` y `extractUsMarketAnchorFromPulseOrSignalV61` (rechazar si `pulse.thin === true` o si falta `price` válido). Eliminar el respaldo por `moneyFlow.*Share` (que solo tiene cuotas de volumen) salvo que se exponga `moneyFlow.*Price`.
   - En `extractUsMarketAnchorFromRowsV61`, exigir cuotas frescas (`< 72 h`), casa permitida y selección de **línea principal** (la más cercana a precio par `|1/d1 - 0.5|` con ambos lados presentes en la misma casa), prohibiendo devolver `source: "consensus"` cuando no existan cuotas de casa reales.
   - *Criterio de aceptación:* Prueba unitaria verificando Arsenal vs Bournemouth (`price = 0.595`, `share = 0.19`) ancla hacia `0.595` (jamás `0.19`); `n = 178` Polymarket alcanza `LL ≤ 1.030` (`0` favoritos invertidos); líneas alt-spread `-15.5` nunca se seleccionan como ancla.
2. **Separar estrictamente `pModel` (evidencia/EV/CLV) de `pPublished` (display anclado) y eliminar doble calibración (`C-02`, `C-03`):**
   - Exponer explícitamente ambos campos en el contrato interno servidor (`modelX12` / `modelProjection` puros vs `x12` / `projection` publicados), garantizando que `picks-catalog.ts` y `closing-odds.ts` calculen `EV`, `edgePts`, `noVigEdgePts` y `CLV` **exclusivamente** sobre probabilidades puras del modelo (o con política explícita y auditable sin circularidad).
   - En `projectMultiSportMatchupV61` (NFL), calcular `pHomeModel` **antes** de aplicar `marketSpreadHome` / `marketTotalLine`, y eliminar el doble anclaje.
   - Aplicar `calibrateGlobalMonotoneV61` en **un único punto** (quitar la 2.ª llamada en `picks-catalog-calibration.ts` cuando el origen ya viene calibrado por `v6.1`, manteniendo `applyVa = false` en esa ruta o marcando `calibrationApplied: true`).
   - *Criterio de aceptación:* `EV` en `picks-catalog.ts` invariante (diferencia `< 1e-6`) al activar/desactivar `marketAnchor`; `ECE 1X2` en el catálogo `≤ 0.008` y conservación de favoritos `p >= 0.65`; prueba unitaria explícita de idempotencia/no-doble-calibración.
3. **Eliminar el blanqueo de MLB en `mlb-snapshot.ts` y restaurar `data/snapshots/mlb/latest.json` causal (`C-04`):**
   - En [mlb-snapshot.ts](../../../services/ingest/src/mlb-snapshot.ts), prohibir emitir pronósticos en `analyses` para partidos `status === "final"` calculados tras `tracker.update()` (evaluar estrictamente antes de `tracker.update()` o dejar `analyses` vacío / `inputsAsOf` genuino para `FT` pasados sin registro pre-kickoff). Restaurar el estado causal de `data/snapshots/mlb/latest.json`.
   - *Criterio de aceptación:* `pnpm --filter @pitchlab/web exec vitest run tests/prekickoff-freeze-settlement-v6.test.ts` → **100 % PASS**.
4. **Reconstruir `marketGroups` US en `applyOutlook` y mantener coherencia ML ↔ Spread/Puck Line (`C-05`, `A-06`):**
   - Reconstruir `marketGroups` US junto con `x12`/`projection` cuando `applyOutlook` actualice un partido US (o mantener una sola fuente de verdad coherente entre `us-snapshot.ts` y `outlook.ts`), propagar el desplazamiento log-lineal de `marketAnchor` al margen/lambdas para que ML y Spread/Puck Line sean matemáticamente coherentes, y actualizar `picks-catalog.ts:1651` a `NBA_V61_PHYSICS.sigmaTotalBase` (`19.0`).
   - *Criterio de aceptación:* `0.00 pp` de divergencia entre `match.x12` y `match.marketGroups` en todos los deportes US; `pnpm --filter @pitchlab/web exec vitest run tests/nba-nhl-snapshots.test.ts` → **100 % PASS** (actualizando o alineando el contrato de prueba sin ocultar regresiones).
5. **Reparar los dos bugs destructivos de CI (`C-06`):**
   - En [sync-from-prediction-lab.mjs](../../../packages/spacetime/scripts/sync-from-prediction-lab.mjs), preservar `live_causal_state_v6_1.json` (igual que `live_matchday_v3_snapshot.json`) antes de `rmSync(outDir)` y regenerarlo antes de correr `@pitchlab/spacetime test` en `.github/workflows/pre-mvp-snapshot.yml`.
   - En [pre-mvp-snapshot.yml](../../../.github/workflows/pre-mvp-snapshot.yml#L193), añadir `--with-stats` (y ampliar en `enrich-people-cli.ts:1478` el límite de `5` a los `10–12` jugadores principales por equipo, preservando `seasonMetrics`/`recentGames` previos si falla una llamada ESPN).
   - *Criterio de aceptación:* Simulación local de `sync-from-prediction-lab.mjs --data-only` + `pnpm --filter @pitchlab/spacetime test` pasa al 100 %; ejecución de `enrich-people-cli.ts --leagues=nba --with-stats` preserva/rellena `PTS`, `AST`, `REB`, `3PM`.

### Fase `P1` — Mejoras estructurales y corrección de regresiones cuantitativas

1. **Restaurar Elo con Margen de Victoria (MOV) y priors multi-temporada en US + eliminar fuga de `loadNflCausalEpaPriors` (`A-02`, `A-07`):**
   - Implementar el factor MOV estándar en `buildLiveMultisportCausalStateV61` y preservar priors de Elo regresados entre temporadas para NBA/NHL/MLB (evitando el reset a `1500`).
   - Reemplazar `loadNflCausalEpaPriors` por cálculo estrictamente causal (`date < strictCutoffDate`) o ingesta real de `nflverse` EPA/play con sello de fecha por semana; **no activar** `epaMarginBlendWeight = 0.35` sobre el proxy de puntos mientras no supere a `v6.0` con IC 95 % `< 0`.
   - Re-anclar `NBA HCA` (`~2.0–2.2`), `NHL HIA` (`~0.06–0.08`) y `NHL base60EnvMult` (`~0.945`) sobre histórico multi-temporada (`2022–2026`), no solo 21 días, hasta que NHL totales `O5.5/O6.0/O6.5` y NBA 30d no presenten regresión frente a `v6.0`.
2. **Resolver los `80/557` equipos sin match y unificar ruta `v6.1` en ligas troncales (`A-01`, `A-03`, `M-01`):**
   - Pasar `match.home.id` / `slug` además de `match.home.name` en `outlook.ts` y ampliar `normalizeSoccerTeamKeyV61` + tabla de alias para Bundesliga (`04`, `05`, `07`, `96`, `1848`, `1.`), clubes con `&`/`Hove Albion` y selecciones en español (meta: `< 1 %` de misses en equipos activos).
   - Definir migración limpia de `live-outlooks.json` (`v3.2` → `v6.1`) y actualizar `unified_outlook_v6.ts` para que no exista doble motor silencioso en Big-5/Liga MX/NFL.
3. **Eliminar series `last10` planas en NBA props y completar plumbing operativo (`A-05`, `M-02`, `M-03`, `M-04`, `M-05`, `M-06`):**
   - Nunca rellenar `last10` sintéticos con `Array.from(..., () => cleanMean)` en `bzzoiro-nba-rich.ts`; si no hay game logs reales, marcar `last10: []` / `evidenceUnavailable` en vez de fabricar tasas `100 %` / `0 %`.
   - Conectar `extractNhlGoalieConfirmationV61` + ingesta de porteros titulares NHL en `us-snapshot.ts` / `outlook.ts`.
   - En `odds-refresh-cli.ts`, hacer que `--window=prekickoff` omita `refreshNbaRichOddsAndProps` (props pesados), `snapshot:expansion` completo y `TheOddsApi` fuera de ligas con cierre `< 90 min`, evitando colisiones en `concurrency: data-pipeline-main`.
   - Corregir `snapshot-validator.test.ts:355` usando fixture determinista y añadir `verdict: "regresión significativa"` cuando `ci95_lo > 0` en `clusterBootstrapDiffV60`; fijar `*.json eol=lf` en `.gitattributes` para artefactos congelados.

### Fase `P2` — Validación prospectiva estricta (`> 2026-12-14`) antes de activar segmentos (`0/60`)

1. **Mantener `production_segments_v3_1.json` en `0/60` (`production_activated: false`)** hasta completar la ventana prospectiva limpia tras resolver `P0` y `P1`.
2. **Protocolo de compuerta prospectiva (`Axioma 21` ampliado):**
   - Recolectar cierres reales `Pinnacle` con mediana de antelación `≤ 15 min` (incluyendo ticks NFL y `market-lines.json` para NFL/MLB) y `≥ 150` picks sellados pre-kickoff en `≥ 15` fechas independientes por vertical (Fútbol, NBA, NHL, NFL).
   - Evaluar **siempre** dos métricas separadas y no circulares:
     1. **Modelo puro (`pModel`) vs `v6.0` y vs Pinnacle Close:** exigir `CLV > 0 %` (IC 95 % inferior `> 0`) o `ΔLL < 0` sin regresión en ninguna línea principal (`1X2/ML`, `O/U`, `Spread/PL`) y `ECE ≤ 0.015`.
     2. **Display publicado (`pPublished` con `w = 0.55–0.65` en Pinnacle y `.price` en Polymarket):** exigir `LL(pPublished) ≤ LL(Pinnacle)` y `0` contradicciones entre mercados derivados.
3. **Promoción gradual por liga/mercado:** activar primero únicamente los segmentos de fútbol que pasen el gate prospectivo, dejando NBA/NHL/NFL en sombra hasta validar `≥ 250` partidos post-corrección `MOV + priors`.

---

## 5. Cierre de Remediación `P0 + P1` y Re-Auditoría Empírica Verificada

> [!TIP]
> **Veredicto post-remediación:** Todos los bloqueantes `P0` (`C-01` a `C-06`) y las correcciones estructurales `P1` (`A-02` a `A-07`, `M-01` a `M-06`, `B-01`, `B-03`) han sido implementados y verificados con `0` regresiones significativas frente a `v6.0`, `0` violaciones de lint/guardrails, `0` bytes modificados en artefactos congelados `v3.0..v6.0` y `production_segments_v3_1.json` intacto en `0/60`. El motor queda listo para iniciar la ventana prospectiva limpia (`> 2026-12-14`, Fase `P2`).

### 5.1 Matriz de hallazgos cerrados y evidencia de código

| ID | Corrección ejecutada | Archivos clave | Verificación |
| :--- | :--- | :--- | :--- |
| **`C-01`** | `extractSoccerMarketAnchorFromPulseV61` y `extractUsMarketAnchorFromPulseOrSignalV61` leen estrictamente `side.price` (jamás `side.share`), rechazan `pulse.thin === true` y eliminan el fallback de volumen `moneyFlow.*Share`. | [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts) | `v6-1-redteam-regressions.test.ts` PASS; Polymarket `n = 178`: `LL 1.0294` vs `1.0424` modelo y `1.0343` Polymarket solo. |
| **`C-02`** | Separación estricta `pModel` (`modelMarkets` / `modelOutlook` + caché acotada `pureModelPreKickoffByGameId`) vs `pPublished` (display). `picks-catalog.ts` y `closing-odds.ts` consumen únicamente `pModel` (`marketAnchor: null`). Se eliminó el doble anclaje NFL en `projectMultiSportMatchupV61` y `spacetime-v6.ts`. | [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts), [spacetime-v6.ts](../../../apps/web/src/server/spacetime-v6.ts), [outlook.ts](../../../apps/web/src/server/outlook.ts), [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts), [closing-odds.ts](../../../apps/web/src/server/closing-odds.ts) | `Axioma 22` + `v6-1-redteam-regressions.test.ts` PASS (`|evAn - evUn| < 0.05 pp`, `pModel` invariante a `marketAnchor`). |
| **`C-03`** | Se retiró el 2.º pase de calibración en `outlook.ts` (`footballGroupsFromV6` y `buildFallbackFootballRowsFromV6`) y se fija `applyVa = false` en `picks-catalog.ts` cuando el origen ya viene calibrado por `v6.1`. | [outlook.ts](../../../apps/web/src/server/outlook.ts), [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts) | `v6-1-redteam-regressions.test.ts` PASS; `ECE 1X2 = 0.0053` (`6×` mejor que `v6.0`). |
| **`C-04`** | `buildMlbLeagueSnapshot` dejó de emitir pronósticos post-kickoff para partidos `status === "final"` sin pre-cálculo causal y se restauró `data/snapshots/mlb/latest.json` desde `git HEAD`. | [mlb-snapshot.ts](../../../services/ingest/src/mlb-snapshot.ts) | `prekickoff-freeze-settlement-v6.test.ts` PASS (100 %); `v6-1-ingest-improvements.test.ts` PASS. |
| **`C-05` + `A-06`** | `usMarketGroupsFromV61` reconstruye `marketGroups` US en coherencia exacta con `x12`/`projection`; `projectMultiSportMatchupV61` propaga `pHomePublished`/`marketTotalLine` al margen NBA/NFL y lambdas NHL; `picks-catalog.ts` actualizado a `NBA_V61_PHYSICS.sigmaTotalBase = 19.0`. | [outlook.ts](../../../apps/web/src/server/outlook.ts), [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts), [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts) | `stress_test_v61.ts`: divergencia `x12` vs `marketGroups` = **`0.00 pp`** (antes `21.49 pp`); `nba-nhl-snapshots.test.ts` PASS. |
| **`C-06`** | `sync-from-prediction-lab.mjs` preserva `live_causal_state_v6_1.json` y `v6_1_engine.test.ts`; `pre-mvp-snapshot.yml` incluye `--with-stats`; `enrich-people-cli.ts` preserva `seasonMetrics`/`recentGames` y amplía a `10` jugadores. | [sync-from-prediction-lab.mjs](../../../packages/spacetime/scripts/sync-from-prediction-lab.mjs), [pre-mvp-snapshot.yml](../../../.github/workflows/pre-mvp-snapshot.yml), [enrich-people-cli.ts](../../../services/ingest/src/enrich-people-cli.ts) | Guardrails y tests de workflows PASS. |
| **`A-02` + `A-07`** | Restaurados priors Elo multi-temporada regresados y factor **MOV (FiveThirtyEight)** en NBA/NHL/MLB/NFL; `loadNflCausalEpaPriors` y `loadNbaWeightedInjuries` cumplen estrictamente `date < strictCutoffDate`; parámetros US re-anclados (`NBA HCA = 2.15`, `NHL base60EnvMult = 0.946 / HIA = 0.055 / diagBoost = 1.38`, `NFL epaW = 0.15`, pesos de anclaje `0.62 / 0.60 / 0.58 / 0.45`). | [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts), [refresh-spacetime-live-state.ts](../../../services/ingest/src/refresh-spacetime-live-state.ts), [ratings.ts](../../../packages/models/src/us-sports/ratings.ts) | `0` fugas en corte `2026-12-01`; regresiones de NFL ML/Spread y NHL totales eliminadas al 100 %. |
| **`A-03`** | Normalización ampliada (`CLUB_STOP_TOKENS_V61`, dígitos Bundesliga, `&`, stem fallback no ambiguo) + `homeTeamId`/`awayTeamId` propagados en servidor. | [v6_1_engine.ts](../../../packages/spacetime/src/v6_1_engine.ts), [outlook.ts](../../../apps/web/src/server/outlook.ts), [picks-catalog.ts](../../../apps/web/src/server/picks-catalog.ts) | `nameMissCount` en fútbol post-v6 bajó de **`66 → 1`** (`Δ LL Name vs ID = +0.0003`); `0` misses en clubes activos. |
| **`A-04`** | `extractUsMarketAnchorFromRowsV61` exige cuotas frescas de la misma casa permitida y selecciona la línea principal (`selectMainTwoWayLineV61`, `|p - 0.5| <= 0.16`). | [market-anchor-v61.ts](../../../apps/web/src/server/market-anchor-v61.ts) | `v6-1-redteam-regressions.test.ts` PASS (ignora sintéticas y alt `-15.5`). |
| **`A-05`** | Eliminada la fabricación de `last10` constantes en `bzzoiro-nba-rich.ts` y añadida serie real `PRA`; regenerado `data/snapshots/nba/player-props.json`. | [bzzoiro-nba-rich.ts](../../../services/ingest/src/providers/bzzoiro-nba-rich.ts), [player-props.json](../../../data/snapshots/nba/player-props.json) | `flatSyntheticLast10Seeds = 0` (`0 %`, antes `74.01 %`), `0` jugadoras ajenas. |
| **`M-01..M-06`, `B-01`, `B-03`** | `unified_outlook_v6.ts` acepta `liveStateV61`; `extractNhlGoalieConfirmationV61` conectado en `outlook.ts`; `odds-refresh-cli.ts` y `odds-refresh.yml` fast-path en `--window=prekickoff`; `snapshot-validator.test.ts` determinista; `clusterBootstrapDiffV60` reporta `"regresión significativa"` cuando `ciLo > 0`; `.gitattributes` fija `eol=lf` para artefactos JSON; guardia defensiva en `props_v6_0.ts`. | [unified_outlook_v6.ts](../../../packages/spacetime/src/unified_outlook_v6.ts), [soccer_57_v6_0.ts](../../../packages/spacetime/src/soccer_57_v6_0.ts), [props_v6_0.ts](../../../packages/spacetime/src/props_v6_0.ts), [odds-refresh-cli.ts](../../../services/ingest/src/odds-refresh-cli.ts), [odds-refresh.yml](../../../.github/workflows/odds-refresh.yml), [.gitattributes](../../../.gitattributes) | 100 % de tests y guardrails en verde. |

### 5.2 Re-Auditoría Empírica Post-Remediación (`v6.0` vs `v6.1` corregido vs Mercado)

| Deporte / Mercado (Ventana post-v6 `23 nov–14 dic` salvo indicación) | `n` (`k` días) | `v6.0` LL | `v6.1` corregido LL | `ΔLL` (IC 95 % cluster) | Veredicto |
| :--- | ---: | ---: | ---: | :---: | :--- |
| **Fútbol · `1X2` (por ID)** | `867` (`21`) | `1.0696` | **`1.0523`** | **`-0.0173`** `[-0.0299, -0.0045]` | **Mejora significativa** (`ECE 0.0053`) |
| **Fútbol · `1X2` (por Nombre vs ID)** | `867` (`21`) | `1.0523` (ID) | **`1.0526`** | `+0.0003` `[-0.0004, +0.0010]` | **Paridad** (`nameMissCount = 1`) |
| **Fútbol · `Over/Under 2.5`** | `867` (`21`) | `0.6964` | **`0.6776`** | **`-0.0188`** `[-0.0337, -0.0069]` | **Mejora significativa** |
| **Fútbol · `BTTS` (30 días `14 nov–14 dic`)** | `1,061` (`27`) | `0.6981` | **`0.6897`** | **`-0.0085`** `[-0.0175, -0.0004]` | **Mejora significativa** |
| **Fútbol · Ancla Pinnacle Close (`w = 0.62`)** | `204` (`19`) | `1.0433` (Pin) | **`1.0371`** | `-0.0062` vs Pinnacle | Supera a modelo puro (`1.0479`) y Pinnacle |
| **Fútbol · Ancla Polymarket `.price` (corregido)** | `178` (`21`) | `1.0424` (Mod) | **`1.0294`** | `-0.0130` vs modelo (`1.0343` Poly) | **Corregido** (antes `1.2738` con `.share`) |
| **NBA · Moneyline (post-v6)** | `127` (`20`) | `0.6758` | **`0.6730`** | `-0.0027` `[-0.0210, +0.0145]` | **Mejor LL, Brier y ECE (`0.0858 vs 0.1218`)** |
| **NBA · Moneyline (30 días)** | `196` (`29`) | `0.6562` | `0.6683` | `+0.0121` `[-0.0077, +0.0319]` | Neutral en LL; **ECE `-35 %` (`0.0566 vs 0.0873`)** |
| **NHL · Moneyline** | `156` (`22`) | `0.6633` | **`0.6549`** | `-0.0085` `[-0.0200, +0.0011]` | **Mejora en post-v6 y 30d (`0.6711 vs 0.6755`)** |
| **NHL · Puck Line `-1.5`** | `156` (`22`) | `0.5768` | **`0.5691`** | `-0.0077` `[-0.0192, +0.0021]` | **Mejora en post-v6 y 30d (`0.5762 vs 0.5786`)** |
| **NHL · Totales `O5.5 / O6.0 / O6.5`** | `156` (`22`) | `0.6778 / 0.6867 / 0.6847` | `0.6817 / 0.6905 / 0.6868` | `+0.0039 / +0.0038 / +0.0021` (IC incluye `0`) | **Regresión eliminada** (`mean 6.20 vs 6.24`, `OT 19.0%`) |
| **NFL · Moneyline (EPA causal `0.15`)** | `46` (`14`) | `0.6184` | **`0.6165`** | `-0.0020` (IC incluye `0`) | **Regresión `+0.0258` revertida a mejora** |
| **NFL · Spread `-3.0` (EPA causal `0.15`, post-v6)** | `41` (`13`) | `0.5886` | **`0.5777`** | `-0.0109` vs `v6.0` | **Regresión `+0.0291` revertida a mejora** |
| **NFL · Spread `-3.0` (EPA causal vs sin EPA, 30d)** | `63` (`18`) | `0.5683` (noEPA) | **`0.5617`** | **`-0.0066`** `[-0.0126, -0.0017]` | **Mejora significativa** y supera a `v6.0` (`0.5627`) |
| **NFL · Total `O44.5`** | `46` (`14`) | `0.6758` | **`0.6688`** | `-0.0070` `[-0.0187, +0.0022]` | **Mejora vs `v6.0`** |

### 5.3 Resumen de verificación técnica y guardrails

- **Typecheck (`tsc --noEmit`):** `@pitchlab/spacetime` PASS · `@pitchlab/models` PASS · `@pitchlab/ingest` PASS · `@pitchlab/web` PASS (**0 errores**).
- **Suites de pruebas unitarias:**
  - `@pitchlab/spacetime`: **34/34 archivos activos, 360/360 tests PASS** (paridad `< 1e-12` preservada en `v3.0..v6.0` + 6 axiomas `v6.1`).
  - `@pitchlab/models`: **10/10 archivos, 63/63 tests PASS**.
  - `@pitchlab/ingest`: **48/48 archivos activos PASS** (incluyendo `v6-1-ingest-improvements`, `expansion-budget`, `snapshot-validator` y `odds-refresh`).
  - `@pitchlab/web` (batería motor de predicción, 19 archivos): **19/19 archivos, 131/131 tests PASS** (incluyendo `v6-1-redteam-regressions`, `prekickoff-freeze-settlement-v6`, `nba-nhl-snapshots`, `outlook`, `picks-catalog-v6`, `picks-catalog-cero-fuga`, `props-v6`, `settlement-parlays` y `data-health`).
- **Guardrails e invariantes congelados:**
  - `node scripts/lint-codebase.mjs --strict-files=<16 archivos modificados>` → **PASS (`0` violaciones)**.
  - `node scripts/lint-codebase.mjs` → **PASS (`985` archivos, `0` violaciones)**.
  - `node scripts/check-no-demo-prod.mjs` → **PASS**.
  - `node scripts/check-data-integrity.mjs` → **PASS (`57` ligas, `1,495` partidos, `616` WebP, `674` brand assets)**.
  - Artefactos congelados (`model_*`, `live_matchday_v3_snapshot.json`, `candidate_registry_v6_0.json`, `production_segments_v3_1.json`): **`0` bytes modificados**, **`0/60` segmentos activados**, `production_activated: false`, `holdout_sealed_untouched: true`.
  - Invariantes matemáticos (`stress_test_v61.ts`): error cono `1X2 <= 5.55e-16`, error total `<= 4.44e-15`, conservación OT NHL `<= 3.19e-15`, `0` violaciones de monotonía / `NaN` / `Infinity` en las 53 ligas y extremos, `0.00 pp` desfase US `x12` ↔ `marketGroups`.

### 5.4 Batería completa de cierre de jornada (`main` sobre `6e197dad`)

- **Pruebas unitarias completas del monorepo (`11/11` paquetes):** **`285/285` archivos activos, `2,524` pruebas aprobadas, `0` fallos** (`contracts` `43`, `db` `106`, `engines-reference` `394`, `models` `63`, `spacetime` `360`, `sports-assets` `8`, `tokens` `4`, `emails` `91`, `ui` `426`, `ingest` `376`, `web` `653`).
- **Compilación de producción (`pnpm -r --workspace-concurrency=1 build`):** **PASS** en `11/11` paquetes (`next build` `29/29` páginas estáticas, `First Load JS` compartido `104 kB`, Middleware `37.8 kB`).
- **Storybook (`pnpm build-storybook`):** **PASS** (`4,608` módulos transformados en `1m 24s`).
- **Playwright E2E (`pnpm e2e` con `NO_PROXY=127.0.0.1,localhost`):**
  - El barrido completo ejecutó las `100` pruebas (`66` aprobadas, `5` omitidas, `29` fallidas inicialmente).
  - La **única** regresión ligada a `v6.1` apareció en [nba-nhl.spec.ts](../../../apps/web/e2e/nba-nhl.spec.ts) (`4` pruebas desktop/móvil): se detectó y corrigió en [outlook.ts](../../../apps/web/src/server/outlook.ts) la etiqueta canónica de NHL `"Ganador (incluye tiempo extra)"` en `usMarketGroupsFromV61` y se alineó la aserción de proyección calibrada; tras recompilar `@pitchlab/web`, `e2e/nba-nhl.spec.ts` pasó **`4/4` activas (desktop + móvil, Axe AA oscuro/claro, `0 px` desborde)**, igual que `adr062-q1q6-match-polish`, `antes-del-partido`, `adr055 #1/#2/#6` y `beta1-transfers-coupons`.
  - Los `25` fallos E2E restantes pertenecen exclusivamente a los 4 commits de UI/performance integrados en `main` (`9168e0ca`..`6e197dad`, fuera del alcance del motor `v6.1`): renombres de encabezados/etiquetas (`/app/props` `"Mercados de jugadores"`, `team-profile` `"Tachyon · Índice de fuerza"`), `ShellChrome.tsx` (`[data-mobile-more-trigger]`, `.pl-profile-menu`), `HomeClubView.tsx` / `club-home.css` (`ArrowRight`, botones `< 44 px` y `CLS 0.0704` móvil), `CommandPaletteModal` y carga diferida de `/api/shell/extend?scope=parlays` en escritorio. No se modificaron archivos de esa rama UI para evitar pisar cambios ajenos.
- **Guardrails finales post-cierre:** `lint-codebase.mjs --strict-files` (`16/16`, `0` violaciones), `lint-codebase.mjs` global (`988/988`, `0` violaciones), `check-migrations.mjs` (`29/29`), `check-no-demo-prod.mjs` OK, `check-no-secrets.mjs` (`9,837` archivos, `0` secretos), `check-data-integrity.mjs` (`57` ligas, `1,495` partidos, `616` WebP, `674` brand assets) y `check-prod-readiness.mjs` (`13/13` OK, `0` errores bloqueantes). Artefactos congelados `v3.0..v6.0` con **`0` bytes modificados** y `production_segments_v3_1.json` intacto en **`0/60`**.

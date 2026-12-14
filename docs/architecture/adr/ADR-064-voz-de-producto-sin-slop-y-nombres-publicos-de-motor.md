# ADR-064 · Voz de producto sin slop y nombres públicos de motor

- **Estado:** Aceptada (puntos 1–3 aplicados; ampliación de la regla del punto 4 pendiente, hito H2 del PRD)
- **Fecha:** 2026-12-13
- **Complementa:** `ADR-054`, `ADR-058`, `ADR-060`, `ADR-061`
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md` (R1)

## Contexto

`FD-16` permite nombrar en la interfaz solo los 5 motores propios (`Tachyon`, `Singularity`, `Minkowski`, `Geodesic`, `Cortex IA`), y `DESIGN_SYSTEM.md` §7 exige dato primero y frases cortas en es-MX. Una revisión del 2026-12-13 encontró que esas reglas no se aplicaban de forma automática:

- **Nombre interno visible:** «Spacetime» y la versión del motor (`engineName: "PitchLab Spacetime v6.0"`, `originType: "Spacetime Suite"`) se pintaban tal cual en tarjetas de picks, social y props.
- **Jerga de estadística** en calibración y motores: «ECE», «Brier», «log-loss», «pp».
- **Texto de relleno y duplicados:** «En vivo (En vivo)», promesas («dinero grande») y explicaciones de fórmula en lugar del dato.
- **Una regla que sugiere el término prohibido:** `no-forbidden-math-jargon` en `scripts/lint-codebase.mjs` solo cubre `Fréchet-Hoeffding`, `Armador Inteligente Geodesic` y `Beta(a, b)`, y su propia sugerencia de reemplazo proponía «Motor Spacetime».

## Decisión

1. **Los datos conservan su nombre interno y la interfaz lo traduce.** `packages/ui/src/platform/engine-label.ts` expone `publicEngineLabel(raw)`:
   - Mapea cualquier cadena que contenga `tachyon`, `singularity`, `minkowski`, `geodesic`, `cortex`, `nba`, `nhl` o `mlb` a su nombre público.
   - Todo lo demás devuelve `DEFAULT_PUBLIC_ENGINE_LABEL = "Modelo PitchLab"`.
   - Toda etiqueta de motor que llegue al DOM pasa por esta función. Ninguna vista lee `engineName` u `originType` directamente.
2. **Vocabulario de calibración:**
   - «ECE» se escribe «Desvío de calibración».
   - «Brier» se escribe «Error promedio».
   - «pp» se escribe «pts».
   - `calibrationError` se publica como «< 2 pts».
3. **Lista de términos prohibidos en texto visible:**
   - Los de `FD-16`: proveedores y fórmulas crudas.
   - `Spacetime`, `ECE`, `Brier`, `log-loss`, `Elo`, `Monte Carlo`, `Poisson` y `Dixon-Coles`.
   - «pick seguro», y «gana» o «cobra» usados como recomendación.
   - Las etiquetas de mercado del tipo «X gana» no cuentan: describen el mercado, no recomiendan.
4. **Cumplimiento automático:**
   - `no-forbidden-math-jargon` amplía su expresión a esa lista (solo en literales JSX y cadenas de UI, no en identificadores ni datos).
   - Su sugerencia de reemplazo pasa a decir «nombre público del motor (`publicEngineLabel`)».
   - `packages/ui/tests/sport-outlook.test.tsx` sigue siendo la prueba de referencia de la lista.

## Alternativas descartadas

- **Renombrar `engineName` y `originType` en datos y snapshots:** rompe fixtures inmutables (`ADR-061`, `ADR-063`) y la trazabilidad de `sealed_picks`.
- **Revisión manual de copy en cada PR:** ya falló. La deuda se acumuló en ~92 archivos sin que ninguna prueba lo detectara.

## Consecuencias

- **Positivas:** la voz pública queda protegida por una regla con *ratchet* en `0` (`ADR-056`), los cambios de motor internos no se filtran a la UI y la calibración se lee sin conocimientos de estadística.
- **Costo:** las pruebas E2E y unitarias que fijan texto visible se actualizan junto con el copy. Ya se actualizaron `atomic-kit`, `sofascore-primitives`, `roadmap-v3-components`, `spacetime-v5-ui`, `pre-mvp.spec.ts` y `beta1-transfers-coupons.spec.ts`.

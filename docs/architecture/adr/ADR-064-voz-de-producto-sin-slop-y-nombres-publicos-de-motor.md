# ADR-064 · Voz de producto sin slop y nombres públicos de motor

- **Estado:** Aceptada. Aplicada en el texto. Falta la regla de lint (punto 5, prioridad P1.1 del PRD).
- **Fecha:** 2026-12-13 · **Revisada:** 2026-12-14
- **Complementa:** `ADR-054`, `ADR-058`, `ADR-060`, `ADR-061`
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

`FD-16` permite nombrar solo los 5 motores propios (`Tachyon`, `Singularity`, `Minkowski`, `Geodesic`, `Cortex IA`). `DESIGN_SYSTEM.md` §7 pide dato primero y frases cortas en español de México.

Ninguna de las dos reglas se verificaba sola. En diciembre se encontraron en pantalla:

- Nombres internos: «Spacetime», «v6.0», «Spacetime Suite».
- Estadística: «ECE», «Brier», «log-loss», «pp».
- Texto armado por el servidor con etiquetas de implementación: «acoplada», «Guardia >=», «Núcleo discreto», «multi-pierna».
- Anglicismos de apuestas: «Steam», «push», «extra innings», «empty-net».

La regla de lint que debía impedirlo (`no-forbidden-math-jargon`) solo detecta 3 términos, y su mensaje de ayuda sugería «Motor Spacetime».

## Decisión

1. **Los datos conservan su nombre interno y la interfaz lo traduce.** Toda etiqueta de motor que llega al DOM pasa por `publicEngineLabel()` (`packages/ui/src/platform/engine-label.ts`). Lo que no reconoce se muestra como «Modelo PitchLab».
2. **Términos prohibidos en texto visible:**
   - Proveedores y fórmulas, según `FD-16`.
   - `Spacetime`, `ECE`, `Brier`, `log-loss`, `Elo`, `Monte Carlo`, `Poisson`, `Dixon-Coles`.
   - «pick seguro», y «gana» o «cobra» como recomendación. «América gana» como nombre de mercado sí se permite.
3. **El texto que arma el servidor también es interfaz.** Razones de picks, evidencia y narrativa de Cortex siguen las mismas reglas. Dato primero: «Más de 2.5 goles: 55 %.», no «La línea de 2.5 goles ubica el Más en 55 %».
4. **Vocabulario:**

   | No usar | Usar |
   | --- | --- |
   | ECE | Desvío de calibración |
   | Brier | Error promedio |
   | pp | pts |
   | Steam | Caída fuerte |
   | push | reembolso |
   | extra innings | entradas extra |
   | empty-net | portería vacía |
   | H2H (en una frase) | cara a cara |
   | Web Push, VAPID | notificaciones |

   Se conservan los nombres de función del producto: Bet Builder, Bet Lab y Parlay. Los valores internos (`"steam"`, `sharp_steam`) no cambian.
5. **Cumplimiento automático:** `no-forbidden-math-jargon` suma a su expresión `/\b(Spacetime|ECE|Brier|log-loss|Elo|Monte Carlo|Poisson|Dixon-Coles)\b|pick seguro/i`, solo sobre literales JSX y cadenas de interfaz. Su ayuda dice «usa `publicEngineLabel`».

## Alternativas descartadas

- **Renombrar `engineName` en datos y snapshots:** rompe fixtures inmutables (`ADR-061`, `ADR-063`) y la trazabilidad de `sealed_picks`.
- **Revisar el texto a mano en cada PR:** ya falló una vez.

## Consecuencias

- Cambiar un motor por dentro ya no cambia lo que ve el usuario.
- Las pruebas que fijan texto visible se actualizan en el mismo commit que el texto. No se hizo con `team-profile.spec.ts` (que esperaba «Tachyon v3.0») y el CI de `main` quedó en rojo. La limpieza se había validado con `vitest related`, que no corre Playwright. Desde entonces, antes de cada commit de texto se busca el texto viejo en `apps/web/e2e/`.

---

## Enmienda (2026-12-18)

- **Regla de lint completada (`A1a` `a2f66bd0` + `A1b` `681ee344`, rama `polish/anti-slop-a-2026-12-18`):** se corrigieron las `2` fugas visibles de `Spacetime` (`PrefsTab.tsx`, `PickEvidenceLabDrawer.tsx`) y `7` residuos de vocabulario de §4 (`STEAM → Caída fuerte`, `Extra Innings → entradas extra`, `pp → pts`, `Web Push/push → notificaciones`, `push → reembolso`). `no-forbidden-math-jargon` en `scripts/lint-codebase.mjs` quedó ampliada a los **`12` términos** con extractor ligero sin dependencias sobre `packages/ui/src/**`, `apps/web/{app,src/server}/**` (excl. `/motores`) y `packages/emails/src/**`, con mensaje guía hacia `publicEngineLabel()` y cobertura automatizada en `scripts/tests/lint-codebase.test.mjs` (`0` violaciones en `1,072` archivos).

# ADR-065 · Estándar de movimiento e interacción

- **Estado:** Propuesta
- **Fecha:** 2026-12-13
- **Complementa:** `ADR-053` (cero *jank*), `ADR-054` (pulido nativo), `docs/design/INTERACTION_PATTERNS.md`
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md` (R2)

## Contexto

`AGENTS.md` ya prohíbe `backdrop-filter` y transiciones sobre `box-shadow`, y limita la animación a `transform`, `opacity` y colores. Lo que no define es **cuándo** animar ni **con qué curva**. Una auditoría con la skill `improve-animations` (filosofía de Emil Kowalski, nivel `quick`) encontró:

- **M1 (alta):** la paleta `Cmd/Ctrl+K` (`apps/web/app/club-legacy.css:1161`) hace un fundido de `180ms` en cada apertura, aunque es la acción más frecuente del club.
- **M2 (media):** 7 curvas `cubic-bezier` distintas.
  - `cubic-bezier(0.22, 1, 0.36, 1)` está escrita a mano 43 veces.
  - `--ease-out` en `@pitchlab/tokens` (`0.2, 0.8, 0.2, 1`) y `--pl-ease-reveal` en `pitchlab-v4.css` (`0.23, 1, 0.32, 1`) son dos curvas de salida distintas.
- **M3 (media):** 9 usos de la curva con rebote `cubic-bezier(0.34, 1.56, 0.64, 1)` en botones y chips. No encaja con un producto de datos.
- **Sin hallazgo:**
  - No hay `ease-in` ni `transition: all`.
  - 50 hojas respetan `prefers-reduced-motion`.
  - `.pl-page-enter` (`200ms`) es correcto.
  - La onda de tinta de `LoginSurfaceV4.tsx` (`scale(0)`) es un patrón de onda y respeta la preferencia de movimiento reducido.

## Decisión

1. **Frecuencia antes que estética:**
   - Lo que se usa más de 100 veces al día no anima: paleta de comandos, atajos de teclado, cambio de pestaña con teclado.
   - Lo que se usa decenas de veces al día (hover y navegación de listas) anima poco o nada.
   - Modales, hojas y toasts animan con normalidad.
   - Solo los momentos raros admiten un toque de celebración: primer pick sellado, alta de cuenta.
2. **Tres curvas, como tokens en `@pitchlab/tokens`:**
   - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` para entradas y salidas.
   - `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` para movimiento en pantalla.
   - `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)` para hojas y cajones. Coincide con el actual `--pl-ease-rail`.
   - `--pl-ease-reveal` y `--pl-ease-rail` quedan como alias.
   - `ease-in` en UI queda prohibido.
3. **Duraciones:**

   | Elemento | Duración |
   | --- | --- |
   | Respuesta al presionar | `100–160ms` |
   | Tooltips y popovers | `125–200ms` |
   | Menús | `150–250ms` |
   | Modales y hojas | `200–500ms` |

   Cualquier otra UI se queda por debajo de `300ms`.
4. **Física:**
   - Nunca `scale(0)` en entradas. Se parte de `scale(0.95–0.97)` más `opacity: 0`.
   - Los popovers crecen desde su disparador y los modales desde el centro.
   - Al presionar, `scale(0.97)`.
5. **Interrupción:** lo que el usuario puede revertir a medio camino (toggles, expandir y contraer, hojas) usa `transition` o `@starting-style`, no `@keyframes`.
6. **Accesibilidad:** con `prefers-reduced-motion: reduce` se quita el desplazamiento y se conserva el cambio de opacidad o color. El hover con movimiento va dentro de `@media (hover: hover) and (pointer: fine)`.
7. **Herramientas:** las skills `improve-animations`, `review-animations` y `animate` (instaladas en `~/.claude/skills`) son la referencia al crear o revisar movimiento, con estos valores.

## Alternativas descartadas

- **Mantener cada hoja con sus curvas:** perpetúa M2, y cada pantalla nueva inventa otra curva.
- **Una biblioteca de animación en JS:** contradice el presupuesto de JS de `ADR-051`. CSS más `@starting-style` cubre los casos actuales.

## Consecuencias

- **Plan de ejecución:** M1, luego M2, luego M3, cada uno en un commit con su story en tema oscuro y claro.
- **Verificación:** revisión a cámara lenta en DevTools (Animations al 10 %) y en un iPhone real para hojas con arrastre (`useSheetSwipeDismiss`).

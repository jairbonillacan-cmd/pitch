# ADR-065 · Estándar de movimiento e interacción

- **Estado:** Aceptada. Rige para todo movimiento nuevo. Migrar las curvas existentes es P2: se hace al tocar cada hoja, no en un barrido.
- **Fecha:** 2026-12-13 · **Revisada:** 2026-12-14
- **Complementa:** `ADR-053` (cero *jank*), `ADR-054` (pulido nativo), `docs/design/INTERACTION_PATTERNS.md`
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

`AGENTS.md` ya limita qué propiedades se animan. No dice cuándo animar ni con qué curva. Una revisión de diciembre encontró:

- **Animación en la acción más frecuente.** El buscador `Cmd/Ctrl+K` hacía un fundido de `180ms` al abrir. Se corrigió en `8622d533`: ahora abre al instante.
- **Curvas sin token.** Hay 8 curvas `cubic-bezier` distintas en 66 usos del CSS de producción. La más común, `0.22, 1, 0.36, 1`, está escrita a mano 40 veces. El token `--ease-out` tiene otro valor (`0.2, 0.8, 0.2, 1`).
- **Rebote.** La curva `0.34, 1.56, 0.64, 1` aparece en `globals.css` y `live.css`. Un producto de datos debe sentirse preciso.

Lo que ya estaba bien: no hay `ease-in` ni `transition: all`, y 38 hojas de producción respetan `prefers-reduced-motion`.

## Decisión

1. **Frecuencia antes que estética.**
   - Lo que se usa muchas veces al día no anima: buscador, atajos de teclado, cambio de pestaña.
   - Modales, hojas y avisos sí animan.
   - Solo los momentos raros admiten algo de celebración, como el primer pick sellado.
2. **Tres curvas, como tokens de `@pitchlab/tokens`:**

   | Token | Valor | Uso |
   | --- | --- | --- |
   | `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | Entradas y salidas |
   | `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | Movimiento dentro de la pantalla |
   | `--ease-drawer` | `cubic-bezier(0.32, 0.72, 0, 1)` | Hojas y cajones |

   `--pl-ease-reveal`, `--pl-ease-rail` y `--pl-landing-ease` pasan a ser alias. `ease-in` queda prohibido en la interfaz.
3. **Duraciones:**

   | Elemento | Duración |
   | --- | --- |
   | Respuesta al presionar | 100–160 ms |
   | Tooltips y popovers | 125–200 ms |
   | Menús | 150–250 ms |
   | Modales y hojas | 200–500 ms |

4. **Física.**
   - Nada entra desde `scale(0)`: se parte de `scale(0.95)` con `opacity: 0`.
   - Los popovers crecen desde su disparador.
   - Al presionar, `scale(0.97)`.
5. **Interrupción.** Lo que se puede revertir a medio camino (interruptores, acordeones, hojas) usa `transition` o `@starting-style`, no `@keyframes`.
6. **Movimiento reducido.** Con `prefers-reduced-motion: reduce` se quita el desplazamiento y se conserva el cambio de opacidad o color. El hover con movimiento va dentro de `@media (hover: hover) and (pointer: fine)`.
7. **Parallax**, como se usa en la landing desde `de6fa75f`:
   - Solo en páginas públicas. Nunca en `/app/**`, donde el scroll sirve para leer datos.
   - Solo CSS (`animation-timeline: view()`), dentro de `@supports` y de `prefers-reduced-motion: no-preference`. Sin respaldo en JS.
   - Solo `transform`, con un máximo de 3 capas por escena.
   - Una capa que muestra el producto conserva su `alt` y se puede leer mientras se mueve.

## Alternativas descartadas

- **Dejar que cada hoja defina sus curvas:** así llegamos a 8.
- **Una biblioteca de animación en JS:** no cabe en el presupuesto de JS de `ADR-051`. CSS con `@starting-style` cubre los casos actuales.

## Consecuencias

- Las curvas existentes migran a los tokens cuando se edita cada hoja. Al cambiar el valor de `--ease-out`, se revisan sus usos en el mismo commit.
- Prueba de que la migración terminó: `grep -ho "cubic-bezier([^)]*)"` sobre el CSS de producción solo encuentra las 3 definiciones de tokens.
- Las hojas con arrastre (`useSheetSwipeDismiss`) se prueban en un iPhone real, no solo en el emulador.

---

## Enmienda (2026-12-18)

- **Migración completa de curvas, retiro de rebotes y sustracción de movimiento (`A2a` `45f7cb94`, `A2b-1` `b0b7fea6`, `A2b-2` `ac7e8ba5`, `A2c` `38642ef9`, rama `polish/anti-slop-a-2026-12-18`):** `@pitchlab/tokens` define los `3` tokens canónicos (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`), se retiraron los `2` rebotes (`live.css` + `LiveMatchControls.tsx` `onAnimationEnd`, `launch-screen.css`), se migraron las `48` curvas restantes y `use-sheet-swipe-dismiss.ts` (`0` `cubic-bezier` crudos y `0` `ease-in` en las `62` hojas productivas, bloqueado por `no-css-jank` en `scripts/lint-codebase.mjs`), y se eliminaron `14` `@keyframes` / `@property --pl-ultra-angle` y bucles decorativos infinitos (`.pl-ultra-tag`, `.pl-referral-ultra-word`, `.pl-lp-ultra-word`, `.fresh .dot`, `spawnRipple`, `pl-tab-fade`, `account-v2.css` `0.01ms !important`; `−327 L` netas; verificado `animationName === "none"` en Chromium).

# ADR-066 · `modern-web-guidance` como estándar de plataforma web

- **Estado:** Propuesta
- **Fecha:** 2026-12-13
- **Complementa:** `ADR-051` (Server-First), `ADR-053` (cero *jank*), `ADR-055` (`@base-ui/react` retirado)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md` (R3)

## Contexto

`AGENTS.md` ya declara obligatoria la skill `modern-web-guidance` (guías de Chrome para HTML, CSS y APIs de cliente), pero sin una política de compatibilidad ni una lista de patrones adoptados. El escaneo `legacy-scan` del 2026-12-13 sobre `packages/ui/src`, `apps/web/app` y `apps/web/src` arrojó 95 avisos:

- **Bloqueados por configuración (88):** `js/copying-array-methods` (`toSorted`, `findLast`, …). Se descartan porque `tsconfig.base.json` declara `lib: ["ES2022", …]`.
- **Reales:**
  - `js/abort-signal-timeout`: `apps/web/src/server/cortex.ts:201` y `market-alerts-copilot.ts:251`.
  - `js/error-cause`: `apps/web/src/server/blog.ts:322`.
  - `switch`: `packages/ui/src/platform/club/home/HomeFilterBar.tsx:1251`.
  - Escalonados con `:nth-child` repetido: `legacy-d1-storybook.css:1987`, `public-surfaces.css:3394` y `precio-motion.css:258`.

Revisión de diálogos contra las guías `light-dismiss-a-dialog` y `animate-to-from-top-layer`:
- `closedby="any"` con respaldo solo existe en 3 de 11 diálogos.
- `TopLayerModalDialog`, que es la base compartida, no lo tiene.

## Decisión

1. **Compatibilidad:**
   - Lo que es Baseline ampliamente disponible se usa sin respaldo.
   - Lo que no lo es sigue el respaldo que indica la guía. No se omite por ser «solo Safari».
   - Lo que solo mejora la experiencia (`@view-transition`, `sibling-index()`) se adopta como mejora progresiva y nunca bloquea una función.
2. **Diálogos (`TopLayerModalDialog` y todo `<dialog>` modal):**
   - Se abren con `showModal()`, nunca con `open`.
   - Llevan `closedby="any"` (o `"closerequest"` si la acción es destructiva) más el respaldo por rectángulo de clic para navegadores sin soporte.
   - La animación de capa superior incluye `overlay` y `display` en `transition-property`, con `transition-behavior: allow-discrete` declarado por separado (nunca dentro del atajo `transition`) y `@starting-style` en el nivel superior.
3. **Formularios:**
   - Validación visible con `:user-invalid`, sincronizada con `aria-invalid`.
   - El error se enlaza por `aria-describedby`.
   - Hoy hay 36 usos, que se conservan.
4. **Interruptores:** `<input type="checkbox" switch>` con `input-switch-polyfill`, cargado por `import()` solo si `!('switch' in HTMLInputElement.prototype)`.
5. **JavaScript de servidor y cliente:**
   - `AbortSignal.timeout(ms)` en lugar de `AbortController` más `setTimeout`.
   - `new Error(msg, { cause })` al relanzar errores.
6. **Configuración:**
   - `tsconfig.base.json` sube `lib` a `ES2023`.
   - La migración a métodos que copian el arreglo es oportunista, en archivos que ya se estén tocando.
7. **Flujo:**
   - Antes de escribir UI se ejecuta `search` y `retrieve` de la guía correspondiente.
   - `legacy-scan` solo se usa en auditorías amplias, y sus avisos se filtran con el criterio `keepWhen`/`dropWhen` de cada regla.

## Alternativas descartadas

- **Bibliotecas de diálogo de terceros:** `ADR-055` retiró `@base-ui/react`. El `<dialog>` nativo cubre capa superior, foco y `Esc` sin JS extra.
- **Barrido masivo de `toSorted`:** 88 cambios sin valor para el usuario y con riesgo de conflictos. Se hace de forma oportunista.

## Consecuencias

- **Diálogos:** una sola implementación base. Los demás diálogos heredan cierre, foco y animación.
- **Riesgo:** Safari no soporta `closedby`. Sin el respaldo por rectángulo, el cierre al tocar fuera falla en iOS. Por eso el respaldo es obligatorio y lleva prueba en `TopLayerModalDialog`.

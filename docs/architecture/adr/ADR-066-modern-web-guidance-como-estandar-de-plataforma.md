# ADR-066 · `modern-web-guidance` como estándar de plataforma web

- **Estado:** Aceptada. Diálogos e imágenes ya cumplen. Interruptores, `AbortSignal`, `cause` y `ES2023` son P2: se hacen al tocar esos archivos.
- **Fecha:** 2026-12-13 · **Revisada:** 2026-12-14
- **Complementa:** `ADR-051` (Server-First), `ADR-053` (cero *jank*), `ADR-055` (`@base-ui/react` retirado)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

`AGENTS.md` obliga a consultar `modern-web-guidance` antes de escribir HTML, CSS o JS de cliente. Faltaba decir qué compatibilidad se exige y qué patrones ya están adoptados.

El escaneo `legacy-scan` del 2026-12-13 dio 95 avisos. 88 eran `toSorted`, `findLast` y similares, que el proyecto no puede usar porque `tsconfig.base.json` declara `lib: ES2022`. Los demás:

- `AbortController` con `setTimeout` en `cortex.ts` y `market-alerts-copilot.ts`.
- Un error relanzado sin `cause` en `blog.ts`.
- Interruptores hechos con `<button role="switch">` en 4 vistas y en la primitiva `components/ui/switch.tsx`.
- Escalonados escritos a mano con `:nth-child`.

La primera versión de esta ADR decía que solo 3 de 11 diálogos cerraban al tocar fuera. Era un error: los 11 lo hacen desde `bcf36e83` (2026-12-09).

## Decisión

1. **Compatibilidad.**
   - Lo que es Baseline ampliamente disponible se usa sin respaldo.
   - Lo que no, lleva el respaldo que indica la guía, aunque solo falte en Safari.
   - Lo puramente estético (`@view-transition`, `sibling-index()`) es mejora progresiva y nunca bloquea una función.
2. **Diálogos.** Todo `<dialog>` modal:
   - se abre con `showModal()`;
   - lleva `closedby="any"`, o `"closerequest"` si la acción es destructiva, más el respaldo por rectángulo de clic, porque Safari no soporta `closedby`;
   - anima la capa superior con `overlay` y `display` en `transition-property` y `transition-behavior: allow-discrete` declarado aparte.
3. **Formularios.** Errores con `:user-invalid`, sincronizados con `aria-invalid` y enlazados por `aria-describedby`.
4. **Interruptores.** `<input type="checkbox" switch>`, con `input-switch-polyfill` cargado por `import()` solo si el navegador no lo soporta. Se cambia una vez en la primitiva y las 4 vistas la usan.
5. **JavaScript.** `AbortSignal.timeout(ms)` para tiempos de espera y `new Error(msg, { cause })` al relanzar.
6. **Configuración.** `lib` sube a `ES2023`. Los métodos nuevos se adoptan al tocar cada archivo, sin barrido.
7. **Imágenes de páginas públicas.**
   - `srcSet` con una variante móvil, `sizes`, y `width` y `height` explícitos.
   - `fetchPriority="high"` solo en la imagen principal. Las demás llevan `loading="lazy"` y `decoding="async"`.
   - WebP o AVIF. Máximo 120 KB en escritorio y 40 KB en móvil por imagen decorativa. Hoy la más pesada pesa 112 KB y 39 KB.
8. **Imágenes generadas con IA.**
   - Solo decorativas: estadios, balones, texturas.
   - Nunca escudos, marcas, jugadores reales ni capturas inventadas del producto. Esos salen de los activos oficiales (`ADR-060`) o de capturas reales.
9. **Cómo se usa la guía.** Antes de escribir UI se buscan y leen las guías que aplican. `legacy-scan` queda para auditorías amplias, y cada aviso se revisa antes de actuar.

## Alternativas descartadas

- **Bibliotecas de diálogo de terceros:** el `<dialog>` nativo ya resuelve capa superior, foco y `Esc`. `ADR-055` retiró `@base-ui/react`.
- **Migrar los 88 métodos de una vez:** muchos cambios, ningún beneficio visible y riesgo de conflictos.

## Consecuencias

- Hay una sola implementación base de diálogo, y los demás heredan cierre, foco y animación.
- El respaldo por rectángulo no se puede quitar mientras Safari no soporte `closedby`.
- Prueba de que lo pendiente terminó: 0 `role="switch"` fuera de la primitiva, 0 `AbortController` usados solo como tiempo de espera y `lib` en `ES2023`.

---

## Enmienda (2026-12-16)

- Complementada por **`ADR-069`** (y **`ADR-070`**): en CSS fuera de `ZONA PROTEGIDA` se adoptan primitivas `:where()` `(0,0,0)` dentro de `@layer components`, acotado estricto de `:hover` bajo `@media (hover: hover) and (pointer: fine)` (`103 → 0` sin guardia, `104` acotadas), transiciones y feedback `:active` condicionados a `prefers-reduced-motion: no-preference`, barras animadas en GPU con `scaleX` y `transform-origin: left center` (`.pl-acct-progress-fill`), `touch-action: manipulation` y foco visible `--focus-ring` (`B6` `cfdfd9ae`). Además, `no-unpinned-intl-datetime` y `no-window-in-usestate-init` refuerzan `hourCycle: "h23"` y determinismo SSR (`B4` `abad2bbc`).

## Enmienda (2026-12-18)

- **Cierre de P2.4 y estado real de P2.3 (`A4-web` `bb006d8a`, rama `polish/anti-slop-a-2026-12-18`):** se reemplazó `AbortController` + `setTimeout` por `AbortSignal.timeout()` en `apps/web/src/server/cortex.ts` y `market-alerts-copilot.ts` (`0` controladores solo-timeout en todo el repositorio) y se añadió `{ cause: err }` (retirando el cast `as Error`) en `apps/web/src/server/blog.ts`. En P2.3, la primitiva `packages/ui/src/components/ui/switch.tsx` ya renderiza `<input type="checkbox" role="switch" switch="">` y `HomeFilterBar.tsx` ya usa `<input type="checkbox" role="switch">`; únicamente restan `3` botones píldora `.pl-rp-switch` (`ClubResponsiblePlayView.tsx` ×2 y `ResponsiblePlayControls.tsx` ×1) y `lib: ES2023` (P2.5), ambos diferidos a Opción B.

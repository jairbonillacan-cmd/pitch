# PRD · Calidad de voz, movimiento, plataforma web y seguridad

- **Estado:** Propuesto
- **Fecha:** 2026-12-13
- **Dueño:** Fundador (producto) · Ingeniería web
- **Decisiones relacionadas:** `ADR-064` (voz sin slop), `ADR-065` (movimiento), `ADR-066` (estándar de plataforma web), `ADR-067` (revisión de seguridad)
- **Fuentes:** `apps/web/PRODUCT.md`, `docs/design/DESIGN_SYSTEM.md` §7, `docs/design/UI_LIBRARIES.md` §1 y §5, `AGENTS.md`

## 1. Resumen

PitchLab promete «método visible» y una experiencia al nivel de una app nativa. Una revisión del 2026-12-13 encontró cuatro tipos de deuda que contradicen esa promesa sin romper nada visible en las pruebas:

1. **Voz:** texto genérico, jerga académica y nombres internos en pantallas públicas y del club.
2. **Movimiento:** curvas y duraciones escritas a mano, animación en acciones de alta frecuencia y rebotes en un producto de datos.
3. **Plataforma web:** diálogos y hojas que no usan el comportamiento nativo del navegador de forma uniforme, y patrones de JavaScript anteriores a las APIs actuales.
4. **Seguridad:** dos controles que dependen de configuración de despliegue que el código no garantiza.

Este PRD define qué se corrige, cómo se mide y qué queda fuera. La limpieza de voz ya se hizo en el árbol de trabajo (~92 archivos). Este documento la formaliza y la protege con reglas automáticas.

## 2. Problema

### 2.1 Voz (evidencia)

- Términos de estadística visibles para el usuario: «ECE», «Brier», «log-loss», «pp», «calibración auditada».
- Nombres internos visibles: «Spacetime», versiones y pilares de motor («v6.0», «Spacetime Suite») en tarjetas de picks, social y props.
- Etiquetas duplicadas o rotas: «En vivo (En vivo)» en el filtro de Inicio, «Ver todas» sin contador.
- Texto de relleno típico de IA: frases de tres adjetivos, promesas («dinero grande»), explicaciones de fórmula en lugar del dato.
- Claves técnicas en pantallas legales (`/baja` mostraba claves crudas de consentimiento y una URL).

Esto viola `FD-16` y la regla de voz de `DESIGN_SYSTEM.md` §7: dato primero, frases cortas, es-MX.

### 2.2 Movimiento (auditoría con `improve-animations`, nivel `quick`)

| # | Severidad | Categoría | Ubicación | Hallazgo |
| --- | --- | --- | --- | --- |
| M1 | Alta | Propósito y frecuencia | `apps/web/app/club-legacy.css:1161` | La paleta `Cmd/Ctrl+K` (`.pl-cmd-dialog`) hace un fundido de `180ms` en cada apertura. Es la acción más repetida del producto y debe abrir sin animación. |
| M2 | Media | Cohesión y tokens | `globals.css`, `pitchlab-v4.css`, hojas por ruta | 7 curvas `cubic-bezier` distintas. `cubic-bezier(0.22, 1, 0.36, 1)` aparece 43 veces escrita a mano y el token `--ease-out` de `@pitchlab/tokens` vale `cubic-bezier(0.2, 0.8, 0.2, 1)`, distinto de `--pl-ease-reveal`. |
| M3 | Media | Cohesión (personalidad) | `live.css:133`, `globals.css:1068`, `legacy-d1-storybook.css` (7) | 9 usos de la curva con rebote `cubic-bezier(0.34, 1.56, 0.64, 1)` en un producto de datos que debe sentirse preciso. |
| M4 | Baja | Cohesión | `legacy-d1-storybook.css:1987`, `public-surfaces.css:3394` | Escalonado con `:nth-child` repetido a mano. |

Revisado y descartado:
- La onda de tinta de `LoginSurfaceV4.tsx:192` arranca en `scale(0)`, pero respeta `prefers-reduced-motion` y es un patrón de onda.
- `.pl-page-enter` dura `200ms`, usa una curva de salida fuerte y un desenfoque de `2.5px`.
- No hay `ease-in` ni `transition: all`.
- 50 hojas manejan `prefers-reduced-motion`.

### 2.3 Plataforma web (auditoría con `modern-web-guidance`)

- **Diálogos:** el cierre al tocar fuera (`closedby="any"` más el respaldo por rectángulo para Safari) solo existe en `BetBuilderDrawer`, `PickEvidenceLabDrawer` y `PicksScreenerWidgets`. No está en `TopLayerModalDialog`, `MobileParlaySheet`, `LeagueCategorySheet`, `BadgeInfoTrigger`, `FeedbackSupportDialog`, `BadgePickerDialog`, `components/ui/dialog.tsx` ni `PublicNavBarClient`.
- **Interruptor:** `HomeFilterBar.tsx:1251` usa `role="switch"` sin el atributo nativo `switch` ni su polyfill condicional.
- **Tiempo de espera de red:** `apps/web/src/server/cortex.ts:201` y `market-alerts-copilot.ts:251` usan `AbortController` más `setTimeout` donde basta `AbortSignal.timeout()`.
- **Causa de errores:** `apps/web/src/server/blog.ts:322` relanza errores sin `cause`.
- **Escalonados:** `precio-motion.css:258` y los dos casos de M4 pueden usar `sibling-index()` como mejora progresiva.
- **Configuración:** `tsconfig.base.json` declara `lib: ["ES2022", …]`. Eso bloquea `toSorted`, `findLast` y `toReversed`, que son Baseline ampliamente disponibles. El escaneo marcó 88 casos que hoy no se pueden migrar.

### 2.4 Seguridad (revisión enfocada con `security-audit`, modo guía, solo lectura del código)

Ninguno de estos puntos es un hallazgo confirmado. Son hipótesis que dependen de hechos fuera del repositorio.

- **S1 · PIN beta.**
  - `/api/beta/unlock` acepta un PIN de 4 dígitos (10,000 combinaciones). Lo protege un límite de 5 intentos cada 15 minutos por IP, con la IP obtenida por `trustedClientIp`.
  - La resistencia a fuerza bruta depende de que el proxy de producción entregue la IP real (`PITCHLAB_TRUSTED_PROXY`). No hay tope global contra intentos distribuidos.
  - Mitigación existente: el PIN se apaga en producción cuando hay cuentas, salvo `PITCHLAB_ALLOW_BETA_PIN_IN_PROD=1`.
- **S2 · CSP de rutas públicas.**
  - Las rutas fuera del `matcher` del middleware (`/`, `/resultados`, `/motores`, `/blog/*`, `/legal/*`, `/verificacion`) reciben la CSP de `next.config.mjs`, que permite `script-src 'self' 'unsafe-inline'`. Las rutas del matcher usan `nonce` más `'strict-dynamic'`.
  - No se encontró un punto de inyección. Es endurecimiento, no una vulnerabilidad demostrada.
- **Revisado sin hallazgo:**
  - El verificador de recibos (`VerificationSurface.tsx`) corre solo en el cliente, solo afecta al propio usuario y limita la profundidad de canonicalización (`MAX_CANONICAL_DEPTH = 32`).
  - No usa `dangerouslySetInnerHTML`, `innerHTML` ni `eval`.

## 3. Objetivos

1. **Voz:** 0 términos prohibidos en el DOM público y del club. Los únicos nombres de motor visibles son los 5 de `FD-16` y «Motor NBA/NHL/MLB».
2. **Movimiento:**
   - Un solo juego de curvas y duraciones en tokens.
   - 0 animaciones en acciones de alta frecuencia.
   - 0 curvas con rebote fuera de momentos de celebración.
3. **Plataforma:** todo diálogo modal se abre con `showModal()`, se cierra al tocar fuera con `closedby="any"` más su respaldo, y anima la capa superior incluyendo `overlay` en la transición.
4. **Seguridad:** cada riesgo que dependa del despliegue tiene un dueño y una verificación escrita antes del lanzamiento público.

## 4. Fuera de alcance

- Rediseño de layouts en la `ZONA PROTEGIDA` (`/app` Inicio, Ficha de Partido, Equipos). Solo se permiten cambios de texto y pulido.
- Renombrar valores almacenados como `engineName` y `originType`. Los datos conservan sus nombres internos y la interfaz los traduce.
- Una auditoría de seguridad completa con artefactos (`security-audit` en modo completo). Requiere una petición explícita aparte.
- Pruebas contra entornos desplegados.

## 5. Requisitos

### R1 · Voz (`ADR-064`)

- **R1.1** Toda etiqueta de motor visible pasa por `publicEngineLabel()` (`packages/ui/src/platform/engine-label.ts`).
- **R1.2** Extender la regla `no-forbidden-math-jargon` de `scripts/lint-codebase.mjs` con `ECE`, `Brier`, `log-loss` y `Spacetime` en texto visible, usando la misma lista que ya prueba `packages/ui/tests/sport-outlook.test.tsx`.
- **R1.3** La sugerencia de reemplazo de esa regla deja de proponer «Motor Spacetime».
- **R1.4** Las cifras de calibración se expresan en «pts», con «Desvío de calibración» y «Error promedio» como nombres.

### R2 · Movimiento (`ADR-065`)

- **R2.1** Quitar la transición de apertura de `.pl-cmd-dialog` (M1) y conservar el cierre instantáneo.
- **R2.2** Unificar las curvas en `@pitchlab/tokens`:
  - `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`
  - `--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)`
  - `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`
  - Las 43 copias de `0.22, 1, 0.36, 1` migran a `--ease-out`.
- **R2.3** Retirar la curva con rebote de botones y chips (M3). Solo se admite en celebraciones raras y documentadas.
- **R2.4** Duraciones: botones `100–160ms`, popovers `125–200ms`, menús `150–250ms`, modales y hojas `200–500ms`.

### R3 · Plataforma web (`ADR-066`)

- **R3.1** `TopLayerModalDialog` adopta `closedby="any"` con el respaldo por rectángulo, y el resto de diálogos lo heredan.
- **R3.2** `HomeFilterBar` usa `<input type="checkbox" switch>` con carga condicional de `input-switch-polyfill`.
- **R3.3** `AbortSignal.timeout()` en `cortex.ts` y `market-alerts-copilot.ts`, y `new Error(msg, { cause })` en `blog.ts`.
- **R3.4** Subir `lib` en `tsconfig.base.json` a `ES2023` y migrar a `toSorted`, `findLast` y similares de forma oportunista, sin un barrido masivo.

### R4 · Seguridad (`ADR-067`)

- **R4.1** PIN beta: añadir un tope global por ventana (además del tope por IP) y aceptar PIN de 6 dígitos o más.
- **R4.2** Documentar en la guía de despliegue el valor obligatorio de `PITCHLAB_TRUSTED_PROXY` por proveedor.
- **R4.3** CSP pública: evaluar hashes de scripts en línea (o SRI) para retirar `'unsafe-inline'` de `script-src` en rutas estáticas, sin perder `revalidate`.

## 6. Métricas de éxito

| Métrica | Hoy | Meta |
| --- | --- | --- |
| Términos prohibidos en el DOM de `/motores`, `/verificacion`, `/app/picks`, `/app/alertas`, `/app/props` | 0 (verificado el 2026-12-13) | 0, cubierto por lint |
| Curvas `cubic-bezier` distintas en CSS de producción | 7 | ≤ 3 tokens |
| Diálogos con cierre nativo al tocar fuera | 3 de 11 | 11 de 11 |
| Hallazgos reales de `legacy-scan` (sin contar los bloqueados por `lib`) | 6 | 0 |
| Riesgos de seguridad sin dueño ni verificación | 2 | 0 |

## 7. Hitos

1. **H1 (hecho, sin commit):** limpieza de voz en ~92 archivos y `publicEngineLabel`.
2. **H2:** lint de voz (R1.2 y R1.3) y token de curvas (R2.2).
3. **H3:** diálogos (R3.1), interruptor (R3.2), paleta sin animación (R2.1).
4. **H4:** seguridad R4.1 y R4.2, antes del lanzamiento público.
5. **H5:** CSP pública (R4.3) y `lib` ES2023 (R3.4).

## 8. Riesgos

- **Pruebas E2E con texto fijo:** dependen del texto visible. Cada cambio de copy debe actualizar su prueba en el mismo commit (ya pasó con `pre-mvp.spec.ts` y `beta1-transfers-coupons.spec.ts`).
- **Safari:** no soporta `closedby`, así que sin el respaldo por rectángulo el cierre al tocar fuera falla en iOS.
- **CSP de rutas estáticas:** pasar a `nonce` en rutas públicas obligaría a renderizado dinámico y rompería `revalidate` (`ADR-051`). Por eso se evalúan hashes.

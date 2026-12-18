# Patrones de interacción y movimiento

> **Propósito:** cómo se comporta cada interacción de PitchLab.
> **Vigencia (2026-12-18):** este documento conserva los flujos D1 originales como referencia histórica. En todo conflicto de movimiento, rendimiento, voz o plataforma mandan **`ADR-053`** (cero *jank*), **`ADR-064`** (voz sin slop), **`ADR-065`** (estándar de movimiento) y **`ADR-066`** (`modern-web-guidance`).
> **Consumidores:** agentes de UI y QA.

## 1. Movimiento global (`ADR-065` y `ADR-053`)

**Principio rector:** frecuencia antes que estética. Las superficies de alta frecuencia (buscador `Cmd/Ctrl+K`, atajos de teclado, cambio de pestañas, filtros, filas de partidos y barras de datos) **no animan**; el movimiento se reserva a transiciones con causa espacial (modales, hojas, cajones, menús, tooltips y respuesta táctil).

| Elemento | Regla vigente (`ADR-065`) | Duración / curva |
|---|---|---|
| Buscador `Cmd/Ctrl+K`, pestañas, filtros y tarjetas de partido | Sin animación de entrada, sin desplazamiento hover ni conteos al cargar | `0 ms` (inmediato) |
| Respuesta al presionar (`:active`) | `transform: scale(0.97)` solo con `prefers-reduced-motion: no-preference` | `100–160 ms` `var(--ease-out)` |
| Tooltips y popovers | `opacity` + `scale(0.95) → 1` creciendo desde su disparador | `125–200 ms` `var(--ease-out)` |
| Menús y transiciones dentro de pantalla | Solo propiedades de compositor (`transform`, `opacity`, `color`, `background-color`, `border-color`) | `150–250 ms` `var(--ease-out)` / `var(--ease-in-out)` |
| Modales, hojas y cajones (`<dialog>`, `useSheetSwipeDismiss`) | Capa superior con `overlay`/`display` + `transition-behavior: allow-discrete` aparte (`ADR-066`) | `200–500 ms` `var(--ease-drawer)` |
| Hover en escritorio | Acotado a `@media (hover: hover) and (pointer: fine)`; sin `box-shadow` animado ni `translateY` en filas | `120–180 ms` `var(--ease-out)` |
| Parallax en landing pública (`ADR-065` §7) | Solo CSS `animation-timeline: view()` en `@supports`, máx. 3 capas `transform`, nunca en `/app/**` | Ligado al scroll |
| Prohibido en CSS de producción | `cubic-bezier(...)` crudos, `ease-in`, rebotes (`y2 > 1`), `backdrop-filter`, `box-shadow` animado, `scale(0)` y bucles decorativos infinitos (`> 5 s` sin pausa) | Bloqueado por `no-css-jank` |

- **Tokens canónicos (`@pitchlab/tokens`):** `--ease-out` (`0.23, 1, 0.32, 1`), `--ease-in-out` (`0.77, 0, 0.175, 1`) y `--ease-drawer` (`0.32, 0.72, 0, 1`).
- **Movimiento reducido (`prefers-reduced-motion: reduce`):** se eliminan desplazamientos y transformaciones espaciales, conservando transiciones breves de opacidad o color sin usar `animation-duration: 0.01ms !important` global. Todo sigue siendo legible e inmediato.

## 2. Análisis de partido (modal con traza de cálculo)

1. **Clic en una tarjeta:**
   - Se abre `<dialog>` modal con `showModal()` y `closedby="any"` (o `"closerequest"` en acciones destructivas) + respaldo de rectángulo para Safari (`ADR-066`): el fondo se oscurece (`180 ms`, sin `backdrop-filter` por `ADR-053`) y la ventana entra con `opacity` + `scale(0.95) → 1` (`var(--ease-out)`).
   - La URL cambia a `#liga/partido`.
2. **Traza de cálculo** (solo si el partido no ha terminado y no hay movimiento reducido):
   - Radar con su tableta, el título «Calculando {local} vs {visitante}» y una barra de progreso.
   - **6 pasos con valores reales**, uno cada 230 ms: sincronización con su hora de corte, fuerza de ataque y defensa, ajuste por localía y muestra, proyección, escenarios evaluados y mercados listos.
   - Cada paso entra con un spinner y pasa a check al llegar el siguiente. Debajo hay un esqueleto de tabla.
   - «Saltar →» termina la traza de inmediato.
   - Si el partido ya se calculó en la sesión, la traza dura 70 ms por paso.
   - **Los pasos nunca nombran proveedores ni algoritmos** (FD-16).
3. **Resultado:**
   - Encabezado del partido (emblemas, proyección y barra 1X2).
   - La tabla de mercados se anima (barras más conteo). La fila líder de cada grupo va en Pulso y la de «Resultado» lleva la etiqueta «Favorito».
   - A la derecha: marcador más probable, «Compara con tu cuota» y factores del modelo.
   - Pie: «Modelo PitchLab · en validación», hora de corte y «No garantiza resultados».
4. **Interacción en el resultado:**
   - Clic, Enter o Espacio en una fila la selecciona (`aria-pressed`) y actualiza la comparación sin volver a animar la tabla.
   - La cuota acepta decimal (2.10) o americana (+110 / −150) y muestra la probabilidad implícita y la diferencia en puntos porcentuales. **No se guarda.**
5. **Cierre:** con ×, clic fuera o Escape. Anima la salida (200 ms), restablece la URL a `#liga` y devuelve el foco a la tarjeta de origen.
6. **Foco:** al abrir y al cambiar de fase, el foco va a la ventana (`tabindex="-1"`), sin anillo visible en ella.
7. **Partido finalizado:** sin traza. Muestra el marcador final, la proyección previa y la etiqueta «Análisis publicado antes del partido · sin cambios».

## 3. Acceso a la beta (PIN)

1. «Entrar a la beta» (en el login, la landing o crear cuenta con `#beta`) abre el diálogo del PIN: Radar, «Beta privada», «Código de acceso», 4 casillas y teclado 3×4 (1–9, borrar todo, 0, borrar un dígito).
2. **Entrada:** clic o teclado físico (dígitos y Retroceso). La tecla se hunde (scale .92). La casilla se llena con un rombo (180 ms). La casilla activa lleva el anillo `--glow`. Un `role="status"` anuncia «N de 4 dígitos».
3. **Al completar los 4 dígitos** se valida:
   - **Error:** sacudida de 420 ms y casillas en rojo con «Ese código no es. Revisa con quien te invitó.»; se limpia a los 650 ms.
   - **5 errores:** teclado deshabilitado 30 s.
   - **Éxito:** casillas en verde, Radar salta, «Listo. Bienvenido a PitchLab.», barra de progreso de 900 ms y redirección a `next` (por defecto el panel, conservando la liga pedida).
4. **Producción** (`FD-17`, `ADR-067`): la validación ocurre en el servidor (`PITCHLAB_BETA_CODE`), con cookie HttpOnly firmada y límite de intentos por IP. Con cuentas activas el PIN se apaga solo en producción salvo que `PITCHLAB_ALLOW_BETA_PIN_IN_PROD=1`.
5. **Panel protegido:** sin acceso redirige a `login.html?next=…`. «Salir» borra el acceso.

## 4. Navegación y filtros

- **Barra flotante (sitio):** el enlace de la sección visible se marca con un rombo debajo. En móvil solo quedan logo, tema y «Entrar» (o también «Crear cuenta» desde 480 px).
- **Selector de liga (panel):** cambia `#liga`, resetea el filtro de día y vuelve a renderizar el encabezado (con la mascota de la liga) y las tarjetas (con entrada escalonada). Las ligas «Pronto» quedan deshabilitadas.
- **Filtro de día:** chips con contador, pegajosos bajo el header. «Toda la jornada/semana» por defecto.
- **Demo de la landing («Con PitchLab»):** 3 partidos en chips. Al elegir uno se muestra una traza corta (5 pasos, 130 ms) y luego la tabla con barras.

## 5. Formularios de cuenta (`/login` y `/signup`)

- Las cuentas reales (`better-auth`, `ADR-032`) están activas en `/login` y `/signup` junto con fecha de nacimiento en `<select>` nativos (`autoComplete="bday-day|month|year"`, `font-size >= 16 px`, `min-block-size >= 44 px`) y casilla de `18+` (cumplimiento C-07). El estado histórico D1 con `fieldset disabled` a opacidad `.55` solo aplicó al prototipo pre-lanzamiento.

## 6. Estados vacíos y de error

- **Vacío:** Radar (`radar`), una frase y una acción («Ver toda la jornada»).
- **Sin acceso a crypto** (abrir el prototipo por `file://`): mensaje para abrirlo desde el servidor.
- **Errores de datos (implementación):** `ErrorState` con reintento, sin cifras inventadas.

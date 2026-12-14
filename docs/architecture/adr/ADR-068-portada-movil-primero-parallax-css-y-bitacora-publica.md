# ADR-068 · Portada móvil-primero con parallax en CSS y bitácora pública

- **Estado:** Aceptada
- **Fecha:** 2026-12-14
- **Documenta:** `de6fa75f` (rediseño de la portada), la bitácora de 4 resultados, el copy sin relleno y las animaciones de entrada del 2026-12-14
- **Complementa:** `ADR-051` (server-first y cero *jank*), `ADR-052` (móvil como app nativa), `ADR-054` (diseño plano), `ADR-064` (voz), `ADR-065` (movimiento), `ADR-066` (plataforma web)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md` (R5)

## Contexto

La portada (`/`) es la única superficie que ve un visitante antes de crear su cuenta. Antes del 2026-12-14 tenía tres problemas:

1. **Pensada para escritorio.** En móvil, la mayoría de las visitas, el análisis del partido quedaba debajo de varias pantallas de texto.
2. **Profundidad visual costosa.** Las alternativas habituales para dar sensación de profundidad (JavaScript en `scroll`, `backdrop-filter` o desenfoques) están prohibidas por `ADR-051` y `ADR-053` por su costo en cuadros.
3. **El historial no se veía.** La promesa central del producto («lo publicado antes del partido no se edita») solo aparecía como un enlace a `/resultados` y como un único resultado en la pestaña «Bitácora».

## Decisión

### 1. Orden de la portada, móvil primero

| Sección | Ancla | Contenido |
|---|---|---|
| Hero | `#top` | «¿Quién gana? ¿Cuánto paga?», deportes cubiertos, una frase de lo que hace el producto, prueba de 7 días y render de la app |
| Jornada | `#hoy` | Selector de liga, partido real con probabilidades, forma L5, lectura de Cortex IA y «Compara tu momio» |
| Herramientas | `#que-obtienes` | 4 pestañas: Análisis, Parlays, Avisos y Bitácora |
| Motores | `#motores` | Escena con parallax, 3 pasos del cálculo (historial, probabilidad, lectura), cifras de entrenamiento y prueba, y qué analiza cada uno de los 5 motores |
| Planes | `#precio` | Gratis frente a Pase PitchLab Ultra, mensual o anual |
| Preguntas y cierre | `#faq` | Preguntas frecuentes y llamada final |

La barra usa las anclas Partidos, Herramientas, Planes y Preguntas. La página es un Server Component con islas cliente mínimas (`LandingMatchdayIsland`, `FeatureShowcaseIsland`, `PricingCardIsland`) y `revalidate = 300` (`ADR-051`).

### 2. Parallax solo con CSS

- Se usan **animaciones ligadas al desplazamiento** (`view-timeline` + `animation-timeline`, `animation-range: entry 0% exit 100%`) en `apps/web/app/landing.css`. No hay JavaScript ni escucha de `scroll`.
- Dos escenas, cada una con su propia línea de tiempo: el hero (`--pl-hero-parallax`: fondo y teléfonos) y la escena de motores (`--pl-cinema-parallax`: estadio, balón y texto). La retícula del hero y la escena del cierre se retiraron el 2026-12-14 (ver §4).
- Solo se anima `transform` (`translateY`, `scale`, `rotate`). Cero `backdrop-filter`, cero `filter: blur()` y cero `box-shadow` animado.
- Todo va dentro de `@media (prefers-reduced-motion: no-preference)` y `@supports ((animation-timeline: view()) and (animation-range: entry))`. Sin soporte o con movimiento reducido, la página queda estática y completa: es una mejora progresiva, no una dependencia (`ADR-066`).
- La curva local `--pl-landing-ease` vale `cubic-bezier(0.23, 1, 0.32, 1)`, la misma que `ADR-065` fija para `--ease-out`. Cuando ese token exista en `@pitchlab/tokens`, la variable local debe apuntar a él.

### 3. Imágenes

- Renders en `webp` (y `avif` para los teléfonos) con `srcSet`, `sizes`, `width` y `height` explícitos, para no provocar saltos de diseño.
- Solo la imagen del hero lleva `fetchPriority="high"`; las de las escenas inferiores usan `loading="lazy"` y `decoding="async"`.
- Las imágenes decorativas tienen `alt=""` y `aria-hidden`. Los fondos tienen versión oscura y clara (`.only-dark` / `.only-light`).

### 4. Voz de la portada

Referencia de tono: portadas de la competencia que dicen qué hace el producto en una frase y muestran el dato. Reglas, además de `ADR-064`:

- **Una promesa, un dato.** El hero dice qué hace PitchLab («Te decimos qué es lo más probable en cada partido y cuánto debería pagar»), no qué tecnología usa. «Análisis deportivo con IA» queda solo en el `<title>` por búsqueda.
- **Sin listas de tres adjetivos ni frases de película.** Retirados «Probabilidades reales, lectura de Cortex IA y momio justo…», «Del estadio a los números» y «Cinco motores leyendo cada jornada antes del silbatazo».
- **Cada cifra una sola vez.** «+100,000 partidos» aparece en el título de la escena y en la ficha de métricas, no en tres lugares.
- **El cierre pide lo que el botón hace.** «¿A quién sigues?» pedía elegir equipo y el botón abría la prueba; ahora es «La jornada ya tiene pronóstico.»
- **El cierre de las demás páginas públicas** (`/precio`, `/resultados`, `/motores`, blog y legales) dice «Revisa la jornada antes de apostar.» en lugar del eslogan «Lee el juego con datos.», que sigue siendo el eslogan de marca (`apps/web/PRODUCT.md`) pero no explica qué pasa al tocar el botón. Con sesión iniciada, el botón dice «Ir a la app» en todas las páginas: antes, fuera de la portada, decía «Probar 7 días gratis» aunque llevaba a `/app`.
- **Ningún dato inventado en imágenes.** El render del cierre (`cta-ball-cards`) traía cifras horneadas («NFL +5.6 pts», «Monterrey o empate 72.3%») que no venían de ningún partido. Se retiró: el cierre de todas las páginas públicas es solo texto y botón. Los archivos siguen en `public/landing/` porque `phase2b-perf.test.ts` los usa.
- **Sin adornos de plantilla.** Fuera la píldora con punto del kicker (ahora es texto), la retícula de fondo detrás de los teléfonos, los monogramas de letra de cada motor y el contador «5 motores» junto a una lista de 5.
- **Precio sin repetir.** En la portada, el plan Gratis dice «Sin cuenta» y su botón «Ver la jornada»; se quitaron «Sin cuenta ni tarjeta» (repetido) y la etiqueta «7 días gratis» encima del botón «Empezar 7 días gratis».

### 5. Movimiento de la portada

Todo vive en `landing.css`, dentro de `@media (prefers-reduced-motion: no-preference)`: con movimiento reducido la página es estática y completa. Solo se anima `opacity` y `translate`/`scale`.

| Momento | Animación | Duración |
|---|---|---|
| Carga | Las 5 piezas del hero suben y aparecen escalonadas cada 70 ms; los teléfonos suben sin cambiar de opacidad, para no retrasar el LCP | 560 ms y 820 ms |
| Cambio de liga | El partido y «Compara tu momio» entran; la barra de probabilidad se llena con `scale` | 320 ms y 720 ms |
| Cambio de pestaña | El panel entra; las barras de la tabla se llenan fila por fila y las filas de Parlays y Bitácora entran escalonadas cada 60 ms | 280–640 ms |
| Desplazamiento | Encabezados, tarjetas de precio, preguntas y cierre aparecen al entrar en pantalla (`animation-timeline: view()`, rango `entry 0px entry 200px`); los 3 pasos del método entran desde la izquierda | Ligado al scroll |

- El escalonado usa `sibling-index()` dentro de `@supports`, con reglas `:nth-child()` dentro de `@supports not (…)` como respaldo.
- Las apariciones al desplazar son decorativas: sin soporte de `view()` no hay animación y el contenido se ve igual (mejora progresiva, sin polyfill).
- Ningún contenido termina oculto: todas las animaciones usan `both` y su estado final es el estado natural del elemento.

### 6. Bitácora pública con aciertos y fallos

- La pestaña «Bitácora» muestra hasta **4 pronósticos calificados**, los más recientes por fecha de inicio (`buildFinishedResultItems`), con su probabilidad, momio justo, marcador final y la etiqueta «Se cumplió» o «No se cumplió» (icono y texto, nunca solo color).
- No se eligen a mano ni se filtran los fallos. No se muestra un porcentaje de acierto: 4 partidos son ruido, y `ADR-037` exige muestra mínima para cualquier tasa pública.
- Enlace «Ver todos los resultados» a `/resultados`, con objetivo táctil de 44 px. Si no hay partidos calificados, la pestaña lo dice y conserva el enlace.

## Alternativas descartadas

- **Parallax con JavaScript (`scroll` + `requestAnimationFrame` o una librería):** añade JS a una página que debe ser de 0 JS por defecto (`ADR-051`) y compite con el hilo principal en móviles de gama media.
- **Video de fondo:** pesa más que todas las imágenes juntas y no respeta `prefers-reduced-motion` sin lógica extra.
- **Una sección aparte de historial en la portada:** duplicaría la pestaña «Bitácora» y alargaría la página en móvil. La pestaña ya está en el flujo natural de lectura y enlaza al historial completo.
- **Mostrar solo el último acierto:** contradice «el historial es íntegro» (`apps/web/PRODUCT.md`, principio 3).

## Consecuencias

- Verificado el 2026-12-14 en el servidor de desarrollo: 0 px de desbordamiento a 375 y 1440 px, ningún objetivo táctil menor de 44 px en móvil, entradas de 16 px, contraste AA de la bitácora en ambos temas (mínimo 5.35:1 en claro) y de los números de paso (6.01:1 en claro). Las animaciones terminan con `opacity: 1` y `scale: 1`.
- E2E `apps/web/e2e/pre-mvp.spec.ts`: verifica el nuevo kicker, el enlace «Ver la jornada», las 4 pestañas, que la bitácora no pase de 4 filas, su etiqueta de resultado y el enlace a `/resultados`.
- Stories: `PublicLandingBitacora` y `PublicLandingBitacoraVacia`, en oscuro y claro, abren directamente la pestaña.
- Los navegadores sin animaciones ligadas al desplazamiento ven la portada sin parallax. Es aceptable: no se pierde contenido.
- Pendiente: sustituir `--pl-landing-ease` por el token de `ADR-065` cuando se acepte, y documentar la portada actual en `docs/design/GUIA_RECREACION_GPT.md` §3, que aún describe una versión anterior.

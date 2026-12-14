# Auditoría Integral Anti-Slop · PitchLab Web App & Storybook

> **Rama:** `design/anti-slop` (cortada sobre `58865328`)
> **Fecha:** 14 de diciembre de 2026
> **Cobertura verificada en vivo:** Web App completa (**46 rutas** en escritorio `1440×900` y móvil `375×812`, tema oscuro y claro, PIN beta `2026`) + Storybook completo (**764 / 764 stories** en **63 grupos**, oscuro y claro) + escáner estático `impeccable detect` + forense de las **49 hojas CSS** y **292 archivos UI**.
> **Datos estructurados adjuntos:** [`data/code-forensics.json`](./data/code-forensics.json) · [`data/impeccable-detect-web.json`](./data/impeccable-detect-web.json) · [`data/storybook-summary.json`](./data/storybook-summary.json) · [`evidence/`](./evidence/) (`22` capturas).

> [!CAUTION]
> **Veredicto directo:** El feedback de los usuarios tiene razón de fondo. PitchLab **no se ve «slop» por falta de trabajo**, sino por **acumulación de 5 generaciones visuales incompatibles** superpuestas (D1 azul marino + Liquid Glass v4 + tarjetas negro puro `#000000` + kit editorial `.pl-sf-*` + landing parallax con clichés de SaaS IA). Cada pantalla repite el mismo molde de dashboard generado por IA (eyebrow morado → H1 Inter → 4 cajas KPI negras → caja de filtros → caja de tabla), mientras que en el detalle aparecen botones azul marino D1 sobre fondos negros, 3 estilos distintos de CTA primario, tablas cortadas a 1440 px, 7–8 barras apiladas en móvil y bugs visibles de confianza (tabla difuminada en `/app/picks`, `0.0 %` en `/login`, texto blanco sobre blanco en `Tu pase`).

---

## 1. Salud de Diseño y Diagnóstico Sistémico

### 1.1 Puntuación Heurística Global (Nielsen · Aplicación completa)

| # | Heurística | Puntaje | Hallazgo determinante |
|---|---|---:|---|
| 1 | Visibilidad del estado del sistema | **2 / 4** | `.pl-soft-busy` difumina toda la tabla de `/app/picks` sin indicador claro; `/login` muestra `0.0 %` durante 1.2 s por `CountUpNumber`; contadores contradictorios (`1982` vs `358 picks`, `Todos 121` vs `96 resultados`). |
| 2 | Correspondencia con el mundo real | **2 / 4** | Fugas en inglés (`League phase · Matchday 6`, `W/D/L` en Bet Lab, `Offside`), slug crudo `super-lig` en `/app/momios`, `Árbitro por confirmar` y `Arena` en un partido de NBA, 4 formatos de fecha distintos entre pantallas. |
| 3 | Control y libertad del usuario | **3 / 4** | Buena base de navegación contextual y `Cmd+K`, pero `Accesos rápidos >` y `Rol: Socio` flotan encima de contenido útil; en móvil desaparece `Explorar` del dock inferior (reemplazado por `Mi récord`). |
| 4 | Consistencia y estándares | **1 / 4** | **Fallo sistémico principal:** 3 paletas conviviendo, 4 radios/colores de CTA primario, 2 navbars públicas incompatibles (`/` vs `/precio`/`/resultados`/`/motores`), 2 layouts de precios contradictorios, 67 valores de `border-radius`, 143 tamaños de fuente y 2 estilos de iconos opuestos dentro del mismo pack WebP. |
| 5 | Prevención de errores | **3 / 4** | Buen trabajo en bloqueos SGP, confirmación de acciones destructivas y validación de formularios, pero `/app/parlays` y `/app/historial` cortan opciones/columnas a 1440 px. |
| 6 | Reconocimiento antes que recuerdo | **2 / 4** | En móvil `/` los 4 tabs de liga pierden etiqueta; `Pick del día` y tablas densas entierran la señal principal entre 7–10 píldoras con igual peso visual. |
| 7 | Flexibilidad y eficiencia | **3 / 4** | `Cmd+K`, presets rápidos y vistas guardadas aportan valor real para el perfil investigador (P2), aunque `/app/picks` y `/app/momios` duplican controles de filtro (dropdown + tira de chips de ligas a la vez). |
| 8 | Diseño estético y minimalista | **1 / 4** | **Corazón del problema «slop»:** elevación invertida en modo oscuro (`#000000` sobre `#111114`), «boxception» (cajas dentro de cajas dentro de cajas con borde de 1 px), hasta **118 píldoras** en una vista, **15 cajas KPI** en `/app/admin`, gradientes arcoíris en `/precio` y relleno decorativo (balón 3D parallax) en `/`. |
| 9 | Recuperación ante errores | **3 / 4** | Estados 404 y vacíos limpios en general, aunque en Match Studio prepartido/finalizado dos cajas vacías (`Momento del partido`, `Eventos por tiempo`) ocupan toda la columna izquierda superior. |
| 10 | Ayuda y documentación | **2 / 4** | Glosario inline (`?`) útil, pero repetido 5 veces en `/app/lab` como ruido visual y acompañado de bloques tipo «1 / 2 / 3 Empieza en 1 minuto». |
| **Total** | **Evaluación global** | **22 / 40** | **Necesita rediseño estructural de sistema visual (banda «Funcional pero ensamblado / AI-slop»)** |

### 1.2 Radiografía Cuantitativa del Código y Renderizado

```mermaid
flowchart LR
  subgraph Tokens["@pitchlab/tokens (3 sistemas conviviendo)"]
    D1["D1 Brand Navy\n#0B1020 -> #151E34 -> #222D49"]
    V4["v4 Solid Dark (invertido)\n#111114 -> #000000 -> #14141A"]
    LP["Landing Clean\n#0B0B0E -> #14141A -> #1E1E26"]
  end
  subgraph CSS["apps/web/app (49 archivos · 59,874 líneas · 1.26 MB)"]
    C1["legacy-d1-storybook.css\n(72 KB, solo Storybook)"]
    C2["club-legacy + club-home\n+ picks-screener (260 KB)"]
    C3["sofascore-kit + atomic-kit\n(62 KB)"]
    C4["public-surfaces + landing\n+ auth (126 KB)"]
  end
  subgraph SB["Storybook (764 stories)"]
    S1["Carga Astryx + HeroUI\n+ 49 CSS a la vez"]
    S2["174 stories con 404\n(sin mock de fetch)"]
    S3["357 duplicados\noscuro/claro manuales"]
  end
  D1 --> C1
  D1 --> C2
  V4 --> C2
  V4 --> C3
  LP --> C4
  C1 --> S1
  C2 --> S1
  C3 --> S1
  C4 --> S1
```

| Dimensión forense | Medición real | Referencia estándar *curado* | Veredicto |
|---|---:|---:|---|
| Hojas CSS en `apps/web/app/` | **49 archivos / 59,874 líneas / 1,264.6 KB** | 1 núcleo + capas acotadas (< 15 archivos) | **Crítico** |
| Valores distintos de `font-size` en CSS | **143** | 7–9 escalones rígidos | **Crítico** |
| Valores distintos de `font-weight` en CSS | **21** (`400..900`, `450`, `550`, `650`, `720`, `750`, `760`, `780`, `850`) | 3–4 pesos (`400, 500, 600, 700`) | **Crítico** |
| Valores distintos de `border-radius` en CSS | **67** (cada entero de `2px` a `32px` + `999px`) | 4 tokens (`8`, `12`, `16`, `999`) | **Crítico** |
| Bloques `style={{ ... }}` inline en `packages/ui/src` | **862** | < 50 (solo valores dinámicos de datos) | **Alto** |
| Archivos prod mezclando Tailwind + CSS a medida | **123 / 292** | 1 estrategia consistente | **Alto** |
| Archivos prod aún con clases `.glass-*` | **49** (`377 / 764` stories en Storybook) | 0 (el vidrio fue retirado) | **Alto** |
| Escáner `impeccable detect` (estático en `apps/web/app`) | **21 hallazgos** (`4` grid-line bg, `2` side-tab, `6` Inter único, `9` bounce-easing) | 0 | **Alto** |
| Píldoras visibles en `/app` (escritorio / móvil) | **91** (`74` sobre el pliegue) / **83** (`62` af) | ≤ 15 por viewport | **Crítico** |
| Nodos DOM en Match Studio fútbol (`cruz-azul-vs-chivas`) | **5,054** (`3.3×` sobre el tope de `1,500`) | < 1,500 | **Crítico** |
| Stories en Storybook con errores 404 en consola | **174 / 764 (22.8 %)** · **214** requests fallidos | 0 | **Crítico** |

---

## 2. Las 8 Causas Raíz de por qué PitchLab se ve «muy slop»

### Causa 1 · Elevación invertida en modo oscuro (`#000000` sobre `#111114`) + choque de 3 paletas

En [`packages/tokens/dist/tokens.css`](../../../packages/tokens/dist/tokens.css), el tema oscuro usa `#111114` para el fondo de página (`--pl-stage-bg`) y **negro puro `#000000`** para las tarjetas (`--pl-surface`), para luego subir otra vez a `#14141A` en sub-bloques internos. Visualmente, cada tarjeta se percibe como un **agujero negro recortado en una pared gris** con un borde blanco tenue.

Encima de eso, el mismo `:root` conserva los tokens navy de D1 (`#0B1020`, `#151E34`, `#222D49`), que siguen pintando botones secundarios (`+ Agregar`, `Compartir`, `Ver mi perfil`, `Canjear cupón`, `Actualizar`, `Solo con valor`, `Cargar ejemplo válido`) en **azul marino frío sobre tarjetas negro puro**, mientras los acentos usan la paleta por defecto de Tailwind (`#B49AFF` lavanda, `#7C3AED` violeta, `#EC4899` rosa neón, `#7DD3FC` cian, `#6EE7B7` menta).

> [!IMPORTANT]
> **Contraste revelador:** El **modo claro** (`#EDF0F7` → `#FFFFFF` → `#F3F5FB`) se ve inmediatamente mucho más limpio y creíble que el modo oscuro precisamente porque respeta la física normal de elevación (las superficies elevadas son más claras que el lienzo). En cuanto el usuario entra al modo oscuro por defecto, el choque `#111114` + `#000000` + botones navy `#222D49` + acentos violeta/rosa grita «interfaz generada por IA».

### Causa 2 · «Boxception» y la plantilla única de dashboard SaaS IA

Casi todas las vistas del sitio y del club repiten el mismo andamiaje mecánico:
1. Eyebrow en mayúsculas morado (`PRECIO`, `HISTORIAL ÍNTEGRO`, `MOTORES`, `LOS MOTORES`, `HOY EN PITCHLAB`, `ADMIN · DATOS`, `BET BUILDER`).
2. H1 gigante en Inter ExtraBold + 1 línea de subtítulo.
3. Tira de **4 cajas KPI idénticas de igual ancho** (incluso cuando alguna está vacía o dice `0 pendiente` en `/app/props` o `—` en `/app/liga-mx/r/...`).
4. Caja redondeada con borde de 1 px para filtros.
5. Caja redondeada con borde de 1 px para la tabla o contenido, que a su vez contiene sub-tarjetas redondeadas con borde de 1 px.

El extremo está en `/app/admin` (**15 cajas con borde en una sola pantalla**) y en `PropBetLabChart` (**5 capas de cajas redondeadas anidadas** más 10 píldoras `J6 xG 0.64` en dos filas y 5 mini-tarjetas KPI debajo).

### Causa 3 · Asfixia por cromo en móvil y sopa de píldoras

En móvil (`375×812`), la interfaz dedica entre el **52 % y el 100 % del primer pliegue** a barras apiladas, chips redundantes y KPIs antes de entregar el dato que el usuario vino a buscar:
- **`/app` móvil:** 7 barras apiladas (~420 px) → solo caben 1.5 partidos en pantalla.
- **`/app/picks` móvil:** 8 capas verticales (header + tabs workspace + H1 + tabs screener + búsqueda + badge/filtros + banner gigante Pick del Día + presets) antes del primer pick.
- **`/app/momios` móvil:** **0 filas de momios visibles** en todo el primer pliegue de 812 px.
- **Filtros duplicados:** `/app/parlays` y `/app/social` ponen un `<select>` de ligas Y una fila horizontal de chips de ligas uno encima del otro.

### Causa 4 · Landing y `/precio` saturados de clichés de «SaaS de IA»

- Píldora en el hero con punto morado `● Análisis deportivo con IA` + titular bicolor (`¿Quién gana?` / `¿Cuánto paga?` en morado) + malla de cuadrícula con máscara radial ([`apps/web/app/landing.css`](../../../apps/web/app/landing.css), detectado por `impeccable detect` en 4 hojas CSS).
- Teléfonos del hero con capturas desactualizadas (`Belice vs Sint Maarten`, `Proy. 1.45 - 1.49`) que **permanecen en modo oscuro incluso cuando la landing está en tema claro**.
- Sección intermedia parallax decorativa con balón 3D flotante (`Del estadio a los números`) + 3 píldoras genéricas (`+100,000 partidos`, `136 variables`, `5 motores propios`) que no muestra producto real.
- **Texto con gradiente arcoíris** (`$299` y `Ultra`) en `/precio` y en `ReferralInvite3D`.
- **Contradicción comercial entre `/` y `/precio`:** la landing inventa una tabla SaaS de 2 tarjetas (`Gratis $0` vs `Ultra $299`, `"Ahorra 33 %"`), mientras `/precio` vende un solo pase (`"ahorras 4 meses"`). Además, la barra de navegación cambia por completo de enlaces entre `/` (`Partidos · Herramientas · Planes · Preguntas`) y `/precio`/`/resultados`/`/motores` (`Motores · Resultados · Precio`).

### Causa 5 · Tres sistemas de botones, tres sistemas de iconos y cero escala unificada

- **Botones primarios sin identidad única:** lavanda `#B49AFF` con texto negro (`/app`, `/parlays`, `/login`), violeta neón `#7C3AED` con texto blanco (`/app/picks`), pill gris (`/pricing/referral`), y secundarios azul marino D1 `#222D49` vs contornos negros `#000000`. Además, **múltiples CTAs primarios compitiendo en la misma pantalla** (3 apilados en `/app/alertas`, 2 en `/app/lab`, 2 en `/resultados`, 1 por cada post `Seguir` compitiendo con `Publicar` en `/app/social`).
- **Radios de botón rotos entre páginas:** pill `999px` en navbar y `/login`, `12px` en hero `/`, `10px` en `/onboarding`, `8px` en `/app/social`.
- **Iconos mezclados:** dentro de `PackSportIcons` conviven ilustraciones 3D sombreadas estilo 2010 (`Eventos`) con iconos lineales blancos planos (`Interfaz` y `Mercados`); en la barra pública la luna de tema parece clipart 3D junto a tipografía limpia; y en varios botones los iconos WebP desaparecen o quedan invisibles en tema claro (`Ver partido completo`, `Sellar`, `Exportar CSV`, `Saldo`, tab `Mis alertas`).

### Causa 6 · Tipografía plana (Inter único) y movimiento artificial

- `Inter` carga todo el peso como única fuente display y de datos, pero con **143 tamaños y 21 pesos distintos** sin jerarquía editorial reconocible.
- **Animaciones tipo template:** 15 entradas escalonadas durante `1.6 s` + `<CountUpNumber>` desde `0.0 %` en `/login` ([`LoginPreviewPanel.tsx`](../../../packages/ui/src/platform/public/LoginPreviewPanel.tsx)) y **9 usos de `cubic-bezier(0.34, 1.56, 0.64, 1)`** (rebote elástico) detectados por `impeccable detect` en `globals.css`, `live.css` y `legacy-d1-storybook.css`.

### Causa 7 · Bugs visuales y de credibilidad visibles al instante (P0)

1. **Tabla difuminada en `/app/picks`** (oscuro y claro): `.pl-soft-busy` aplica `filter: blur(1.5px)` a toda la tabla durante el fetch, pareciendo un paywall roto ([`apps/web/app/pitchlab-v4.css`](../../../apps/web/app/pitchlab-v4.css)).
2. **`23.7 %` y `0.0 %` en `/login`:** el panel de muestra arranca probabilidades reales en cero durante la coreografía de entrada.
3. **Texto blanco sobre fondo blanco en `/app/account?tab=plan` (modo claro):** el logotipo `"PitchLab"` de la tarjeta `Tu pase` es invisible, dentro de una tarjeta 85 % vacía.
4. **CTA final roto en `/` (`¿A quién sigues?`):** 60 % derecho vacío en sólido lavanda.
5. **Tablas y chips cortados en 1440 px:** `/app/historial` corta `PROB. / JUSTO` y oculta `ESTADO`; `/app/alertas` corta `ESTADO`; `/app/parlays` corta `Basquetbol (1` y `Coppa Ital`; Match Studio corta `Córners, tiros,`.
6. **Controles flotantes tapando texto:** `Accesos rápidos >` (abajo izquierda) y `Rol: Socio` (abajo derecha) tapan filas reales de tablas, precios y encabezados en `/app`, `/app/liga-mx`, `/app/champions-league`, `/app/account`, `/app/historial`, `/app/comparar` y perfil de jugador.
7. **Datos/etiquetas incoherentes en vivo:** `Árbitro por confirmar` y `Arena` en NBA (`Celtics vs Wizards`); underdog `+778` (`Gana Wizards`) como primer pick sobre un favorito del 89 %; `Hull City vs Tottenham` listado en Premier League; `super-lig` crudo y 4 primeras filas vacías (`— — —`) en `/app/momios`; `Tomado-164` / `Momio justo-192` sin espacio y `@sofia_nfl` respondiéndose a sí misma en `/app/social`; `1 partidos` en `/app/liga-mx`; `Lunes 14 De Diciembre` en Title Case; `?modo=equipos&liga=liga-mx` ignorado en `/app/comparar` (abre MLS).
8. **Escudo y DT deslavados en móvil `/app/liga-mx/t/monterrey`**, punto de proyección estirado como `0` en `LivePickProgressBar`, y checkbox azul por defecto del navegador en `/onboarding`.

### Causa 8 · Storybook inflado, ruidoso y divorciado de producción

- **764 stories** donde **357 (46.7 %)** son clones manuales `-oscuro`/`-claro` redundantes con el botón global de tema.
- **174 stories (22.8 %)** generan **214 errores 404 en consola** porque los componentes llaman a `/api/live/scoreboard` (`121×`), `/api/public/session` (`29×`), `/api/live/games/*` (`38×`), `/api/parlays/sgp` (`6×`) y `/api/picks/screener` (`3×`) sin mock en [`.storybook/preview.ts`](../../../packages/ui/.storybook/preview.ts).
- **Falsa paridad visual:** `.storybook/preview.ts` carga `@astryxdesign/*`, `heroui-storybook.css`, `legacy-d1-storybook.css` (`72.1 KB`) y las **49 hojas CSS juntas**, mientras producción tiene **`0` imports de HeroUI** y **`0` vistas de Astryx**. En `PitchLab/Librerías · HeroUI + shadcn + Astryx`, Astryx pinta texto blanco sobre lavanda `#B49AFF` (falla contraste AA).

---

## 3. Evidencia Visual Capturada (`22` capturas)

### 3.1 Superficies Públicas y Auth (`/`, `/precio`, `/login`, `/onboarding`)

| Superficie | Captura | Hallazgo principal |
|---|---|---|
| Landing `/` (oscuro completo) | ![Landing completo oscuro](./evidence/01-landing-full-dark.png) | Hero plantilla IA, balón 3D parallax, 2 tarjetas de precio y CTA final con 60 % vacío a la derecha |
| Landing `/` (claro hero) | ![Landing claro hero](./evidence/02-landing-hero-light.png) | Header flotante con sombra fuerte y teléfonos aún en modo oscuro con capturas viejas |
| `/precio` (oscuro) | ![Precio oscuro](./evidence/03-precio-gradient-dark.png) | Texto con gradiente arcoíris en `$299` y `Ultra`, navbar distinta a `/` y 1 sola tarjeta |
| `/login` (oscuro) | ![Login bug CountUp](./evidence/04-login-countup-bug.png) | `CountUpNumber` muestra `23.7 %` para un 50 % y `0.0 %` para Jacksonville (`-192`) |
| `/onboarding` (oscuro) | ![Onboarding slop](./evidence/05-onboarding-slop.png) | `Premier Le...` y `UEFA Champio...` truncados, pills sin borde y checkbox azul nativo sin tema |

### 3.2 Club Core y Saturación Móvil (`/app`, `/app/picks`, `/app/parlays`, `/app/momios`)

| Superficie | Captura | Hallazgo principal |
|---|---|---|
| `/app` (móvil oscuro) | ![Inicio móvil](./evidence/06-app-home-mobile-chrome.png) | 7 barras de cromo y filtros (~420 px) antes del primer partido |
| `/app` (escritorio claro) | ![Inicio escritorio claro](./evidence/07-app-home-desktop-light.png) | Mejor elevación, pero flecha invisible en `Ver partido completo` e icono perdido en `Sellar` |
| `/app/picks` (escritorio oscuro) | ![Picks difuminado](./evidence/08-picks-blur-bug.png) | Tabla completa difuminada por `.pl-soft-busy` y CTA `#7C3AED` distinto al resto de la app |
| `/app/picks` (móvil oscuro) | ![Picks móvil 8 capas](./evidence/09-picks-mobile-8layers.png) | 8 capas verticales y contadores contradictorios (`1982` vs `358 picks`) antes del primer pick |
| `/app/parlays` (escritorio oscuro) | ![Parlays chips cortados](./evidence/10-parlays-clipped-navy.png) | Chips cortados (`Basquetbol (1`, `Coppa Ital`), botones navy D1 y grilla 3+1 huérfana |
| `/app/momios` (móvil oscuro) | ![Momios móvil sin filas](./evidence/11-momios-mobile-zerorows.png) | 100 % del primer pliegue consumido en KPIs y filtros: 0 filas de momios visibles |

### 3.3 Tablas Cortadas, Contraste Roto, Boxception y Fichas Profundas

| Superficie | Captura | Hallazgo principal |
|---|---|---|
| `/app/historial` (escritorio) | ![Historial cortado](./evidence/12-historial-clipped-table.png) | Columna `PROB./JUSTO` cortada a la mitad y `ESTADO` fuera de vista en 1440 px |
| `/app/account?tab=plan` (claro) | ![Cuenta Plan blanco sobre blanco](./evidence/13-account-plan-white-on-white.png) | Texto blanco `"PitchLab"` invisible sobre blanco en `Tu pase`; `Accesos rápidos` tapa texto |
| `/app/admin` (escritorio) | ![Admin 15 cajas](./evidence/14-admin-15-boxes.png) | 15 cajas con borde apiladas (doble tira KPI + 5 mini-cajas + 2 tarjetas workflow) |
| Match Studio NBA | ![Match Studio NBA](./evidence/15-match-nba-empty-ref.png) | `Árbitro por confirmar` y `Arena` en NBA, 2 cajas vacías gigantes a la izquierda y pick `+778` primero |
| Equipo Monterrey (móvil) | ![Equipo Monterrey móvil](./evidence/16-team-monterrey-faded.png) | Escudo lavado, avatar DT borroso y botón `TABLA Y LIGA` en mayúsculas |

### 3.4 Storybook y Referencia Positiva Interna

| Componente / Vista | Captura | Hallazgo principal |
|---|---|---|
| `Librerías · HeroUI + shadcn + Astryx` | ![Storybook Librerías](./evidence/17-sb-libraries-drift.png) | Librerías retiradas de prod en navy D1 sobre `#111114`; texto blanco sobre lavanda en Astryx |
| `PropBetLabChart` | ![Storybook PropBetLabChart](./evidence/18-sb-propbetlab-boxception.png) | 5 niveles de cajas anidadas + 10 píldoras xG + 5 cajas KPI dentro de un solo componente |
| `LivePickProgressBar` | ![Storybook LivePickProgressBar](./evidence/19-sb-livepick-oval-bug.png) | Marcador de proyección deformado en óvalo vertical que se lee como el número `0` |
| `Pack Deportivo WebP` | ![Storybook Pack Iconos](./evidence/20-sb-icons-mixed-styles.png) | Mezcla de iconos 3D tipo emoji 2010 (`Eventos`) con trazos blancos planos (`Interfaz`/`Mercados`) |
| `BetBuilderDrawer` | ![Storybook BetBuilder](./evidence/21-sb-betbuilder-clash.png) | Botones navy D1 sobre drawer negro puro, 8 datos en 180 px y pie cortando `Tu boleto` |
| **Referencia interna:** `/app/account?tab=prefs` | ![Referencia Preferencias](./evidence/22-benchmark-prefs-clean.png) | Lista agrupada limpia estilo Apple Settings sin sopa de píldoras ni cajas KPI decorativas |

---

## 4. Matriz Completa Ruta por Ruta (Web App)

> **Nota técnica:** Todas las rutas evaluadas presentaron **`0 px` de desbordamiento horizontal** en `1440×900` y `375×812` y **`0` imágenes con `naturalWidth === 0`**. Los problemas críticos no son de rotura básica de layout, sino de **estética, jerarquía, densidad, contraste, recortes internos y coherencia**.

### 4.1 Rutas Públicas, Auth, Blog y Legales (`15` rutas)

| Ruta | Estado | DOM | Píldoras | `#000` | Nivel Slop | Hallazgos específicos verificados |
|---|---|---:|---:|---:|---|---|
| `/` Landing | `200` | 540 | 14 | 0 | **Alto (P0)** | Hero plantilla IA (`● Análisis deportivo con IA`, H1 bicolor, grid radial); teléfonos viejos siempre oscuros en modo claro; balón 3D parallax decorativo; 2 tarjetas de precio (`Gratis $0`) contradiciendo `/precio`; **CTA final `¿A quién sigues?` vacío 60 % a la derecha**; tabs de liga móvil sin etiquetas; `Hull City vs Tottenham` en Premier. |
| `/precio` | `200` | 334 | 1 | 13 | **Alto (P1)** | **Gradiente arcoíris en texto (`$299` y `Ultra`)**; borde morado neón; tarjeta 3D estilo Revolut desconectada de la marca; navbar distinta a `/` (`Motores · Resultados · Precio`). |
| `/resultados` | `200` | 1,182 | 37 | 123 | **Alto (P1)** | Molde idéntico eyebrow morado + 4 cajas KPI `#000000`; 2 CTAs primarios lavanda sobre el pliegue (`Probar 7 días` + `Verificar un recibo`); siglas grises `KIN`/`PEL`/`CPA`/`L1P` poco legibles; 1 error de consola en escritorio. |
| `/verificacion` | `200` | 244 | 1 | 5 | **Medio (P1)** | Botón y textarea **navy D1** chocando con tarjeta `#000000`; lista de 3 pasos numerados `1/2/3` en caja lateral. |
| `/motores` | `200` | 444 | 2 | 44 | **Medio (P2)** | Doble eyebrow morado (`MOTORES` y `LOS MOTORES`), 4 KPIs `#000000` idénticos a `/resultados`. |
| `/blog` y `/blog/[slug]` | `200` | 302–354 | 1–5 | 8–11 | **Medio (P2)** | Tarjeta destacada 55 % vacío negro puro; eyebrow `BLOG`; 3 tarjetas simétricas negras debajo. |
| `/login` | `200` | 195 | 1 | 2 | **Crítico (P0)** | **`CountUpNumber` muestra `23.7 %` y `0.0 %` en probabilidades reales**; glow morado/verde cliché de login SaaS; 15 animaciones escalonadas de 1.6 s. |
| `/signup` | `200` | 188 | 1 | 2 | **Medio (P2)** | Mismo glow lateral y tarjeta negra; radio de botón pill `999px` distinto a `/onboarding` (`10px`) y `/` (`12px`). |
| `/onboarding` | `200` | 260 | 10 | 12 | **Alto (P1)** | **`Premier Le...` y `UEFA Champio...` cortados** a 1440 px; pills sin seleccionar invisibles sin borde; **checkbox azul sin tema**; **3 fallos de contraste en modo claro**; `18` nodos `.glass-*`. |
| `/canjear`, `/baja`, `/legal/*`, `404` | `200/404` | 87–385 | 0–3 | 1–8 | **Bajo–Medio** | Tarjetas `#000000` sobre `#111114`; `404` funcional pero genérico; legales correctos en estructura. |

### 4.2 Club Interno (`/app/**` · `31` rutas verificadas)

| Ruta | Zona (`FEATURE_MAP`) | DOM | Píldoras | `#000` | Nivel Slop | Hallazgos específicos verificados |
|---|---|---:|---:|---:|---|---|
| `/app` Inicio | `ZONA PROTEGIDA (P1)` | 1,212–1,384 | **91 / 83** | 20–34 | **Crítico (P0/P1)** | **7 barras de cromo en móvil (~420 px)**; `74` píldoras sobre el pliegue en desktop; **flecha invisible en `Ver partido completo` e icono ausente en `Sellar` en claro**; **3 fallos contraste móvil claro**; `Lunes 14 De Diciembre`; `Accesos rápidos >` tapa Premier League; falta `Explorar` en dock móvil; `sparkles` en `Recomendados para ti`. |
| `/app/picks` | `REDISEÑO (R2)` | 1,355 | **80 / 70** | 20 | **Crítico (P0)** | **Tabla entera difuminada por `.pl-soft-busy`** en oscuro y claro; **8 capas verticales en móvil**; contadores contradictorios (`1982` vs `358 picks`); CTA `#7C3AED` distinto al resto de la app; Pick del Día presume `Local 17 %`; **3 fallos contraste claro**. |
| `/app/parlays` | `REDISEÑO (R1)` | 569 | **60 (60 af)** | 15 | **Alto (P1)** | **Chips cortados a 1440 px** (`Basquetbol (1`, `Coppa Ital`); filtro de ligas duplicado (select + chips); botones **navy D1** sobre `#000000`; grilla 3+1 huérfana en boleto vacío; CTA deshabilitado con contraste pobre. |
| `/app/props` | `REDISEÑO (R3)` | 957 | 25 | 53 | **Alto (P1)** | **7 niveles de cromo/tabs** antes de la tabla; pill `Muestra ≥ 45m / ≥ 18m` estilizada como CTA primario sin ser botón; KPI `Titularidad: 0 pendiente`; contadores contradictorios (`Todos 121` vs `96 resultados`); siluetas genéricas repetidas; botones navy D1. |
| `/app/momios` | `REDISEÑO (R4)` | 1,224 | 34 | **120** | **Crítico (P0/P1)** | **0 filas visibles en móvil `375×812`** (100 % cromo/KPIs); **slug crudo `super-lig`**; las 4 primeras filas sobre el pliegue tienen `— — —` en todas las casas; botones `+` y `Solo con valor` en **navy D1**. |
| `/app/comparar` (Eq/Jug) | `REDISEÑO (R5)` | 675–742 | 24 / 3 | 8 | **Alto (P1)** | **Ignora `?liga=liga-mx`** y abre MLS; escudos grises `SLC`/`PU`; barras morado vs rosa neón; botones navy D1. |
| `/app/social` | `MEJORA (S1)` | 767 | **63** | 11 | **Alto (P1)** | **3 estilos de botón en la misma pantalla** (navy D1, lavanda cuadrado, pill morado); `Seguir` compite como CTA primario en cada post; **sin espacio en `Tomado-164` y `Momio justo-192`**; `@sofia_nfl` respondiéndose a sí misma; filtro de ligas duplicado; 1 `pageerror` en móvil. |
| `/app/lab` (Banca / Picks) | `REDISEÑO (R6)` | 485–729 | 10 | 10–19 | **Alto (P1)** | `?tab=banca` abre en `Picks`; **iconos invisibles en `Exportar CSV` y KPI `Saldo`**; 2 CTAs lavanda primarios; botones navy D1; bloque `Empieza en 1 minuto (1/2/3)` encima de caja punteada vacía. |
| `/app/historial` | `REDISEÑO (R6)` | 1,003 | 52 | 63 | **Crítico (P0)** | **Columna `PROB./JUSTO` cortada y columna `ESTADO` invisible a 1440 px**; cajas `#000000` anidadas; `Accesos rápidos` tapa la última fila. |
| `/app/alertas` | `OLA 4 (O4-1)` | 341–389 | 10 | 10 | **Alto (P1)** | **3 CTAs primarios lavanda apilados** (`+ Nueva regla`, `Iniciar sesión`, `✨ Interpretar regla`) + botón navy D1; **icono invisible en tab `Mis alertas`**; tabla corta `ESTADO` en escritorio con datos; 1 `pageerror` en escritorio. |
| `/app/notifications` | `MEJORA` | 267–311 | 3 | 4 | **Medio (P2)** | Contenedor `#000000` vacío; falta coherencia con tabs de `/app/alertas`. |
| `/app/account` (`plan`, `cfdi`, `referrals`) | `REDISEÑO (R9/R10)` | 457–497 | 10–12 | 15–21 | **Crítico (P0)** | **Texto blanco `"PitchLab"` invisible sobre blanco en `Tu pase` (modo claro)**; tarjeta `Tu pase` 85 % vacía; badge `Ultra` negro con borde arcoíris en tema claro; banner side-tab amarillo; `Accesos rápidos >` tapa el precio `$299`; mismatch `@jair` vs `@socio_pl`; 1 fallo contraste claro en todas las pestañas. |
| `/app/account?tab=prefs` | `REDISEÑO (R10)` | 1,173 | **118** | 45 | **Bajo (Referencia)** | **La vista más limpia de la app** (lista agrupada estilo Apple Settings en `General`), solo lastrada por `#000000`, eyebrow `GENERAL` y las 100+ píldoras de ligas abajo. |
| `/app/tech`, `/app/juego-responsable`, `/app/canjear` | `REDISEÑO (R13/R9)` | 315–551 | 0–2 | 4–59 | **Medio (P2)** | Mismo molde eyebrow + 4 KPIs `#000000` + tabla en `/app/tech`. |
| `/app/tipster` | `REDISEÑO (R11)` | 473 | 7 | 11 | **Alto (P1)** | **2 banners side-tab apilados** (amarillo + verde) antes del H1; botón navy D1 `Simular vista visitante`; `Hull City vs Tottenham` en Premier. |
| `/app/admin` | `REDISEÑO (R12)` | 1,215 | **76** | 33–43 | **Alto (P1)** | **15 cajas con borde en una sola pantalla** (doble tira KPI + 5 tarjetas de umbrales + 2 tarjetas de workflows); `Partidos en cartelera: 0`; `Accesos rápidos` tapa buscador. |
| `/app/liga-mx`, `/app/champions-league`, `/app/nba` | `ZONA PROTEGIDA (P1)` | 1,107–1,259 | 6–7 | 24–29 | **Medio (P1)** | Buena arquitectura base en 2 columnas, pero: `1 partidos`, nombres de equipos en `ALL-CAPS`, barra verde lateral en tabla, **`League phase · Matchday 6`** en inglés en UCL, `Accesos rápidos` tapa el #3 de proyección. |
| `/app/[league]/g/[gameSlug]` (Fútbol & NBA) | `ZONA PROTEGIDA (P2)` | **5,054** / 1,284 | 5 | **121** / 22 | **Crítico (P0/P1)** | **`DOM = 5,054` en fútbol** (`109` filas sin virtualizar); **`Árbitro por confirmar` + `Arena` en NBA**; **2 cajas vacías gigantes** ocupando la columna izquierda; **8 tabs + 2 sub-tabs + tira de pills cortada** (`3` niveles); pick `+778` (`Gana Wizards`) primero sobre Celtics 89 %. |
| `/app/liga-mx/t/monterrey` | `ZONA PROTEGIDA (P3)` | 1,462–1,535 | 21 / 5 | 59 | **Alto (P1)** | **Escudo lavado y avatar DT borroso en móvil**; botón `TABLA Y LIGA` all-caps con icono borroso; fecha `7/12/26` incompatible con el resto. |
| `/app/liga-mx/t/.../p/[playerSlug]` | `REDISEÑO (R3)` | 621 | 28 | 15 | **Medio (P2)** | Caja vacía `Sin próximo partido`, 6 cajas KPI negras, botón navy D1, `Offside 0` en inglés. |
| `/app/liga-mx/arbitros` y `/r/[refereeSlug]` | `OLA 4 (O4-2)` | 429–720 | 4–16 | 23–67 | **Medio (P2)** | Mismo molde KPIs `#000000`, `Mexico` / `Jesus Rafael Lopez Valle` sin acentos, KPI `Penales ajustados: —` vacío, botón navy D1. |
| `/app/u/sofia_nfl` | `REDISEÑO (R7)` | 541–581 | 8 | 32 | **Alto (P1)** | **Avatar `SM` con texto negro sobre gradiente azul-morado**, 4 hexágonos apilados + pill `Insignias 7`, navy D1 + lavanda, 4 cajas KPI negras. |

---

## 5. Auditoría Completa de Storybook (`764 / 764` stories · `63` grupos)

### 5.1 Resumen de Salud y Cobertura

| Métrica de Storybook | Resultado | Diagnóstico |
|---|---:|---|
| Stories totales indexadas y renderizadas | **764 / 764** (`0` crashes fatales, `0` timeouts) | Cobertura de compilación sana |
| Grupos en el sidebar | **63** | Fragmentados en 4 taxonomías distintas (`PitchLab/`, `PitchLab v4 /`, `Platform v4 /`, `Platform/`) |
| Duplicados manuales `-oscuro` / `-claro` | **357 / 764 (46.7 %)** | Redundantes con el switcher global `Tema` de `preview.ts` |
| Stories con errores 404 en consola / red | **174 / 764 (22.8 %)** · **214** requests 404 | Falta mock global de `fetch` para `/api/live/scoreboard` (121×), `/api/public/session` (29×), `/api/live/games/*` (38×), `/api/parlays/sgp` (6×), `/api/games/*/preview` (6×), `/api/picks/screener` (3×), `/api/me/signup` (2×) |
| Stories vacías (`height = 0`) | **2** | `pitchlab-d1-design-system--pin-pad-dialog` y `pitchlab-d1-design-system--analysis-modal-result` |
| Stories con `<img>` rotas | **2** (`/_escudo-roto-demo.png` en D1 light) | En modo claro deja `img.naturalWidth === 0` sin desmontar el `<img>` |
| Stories usando `.glass-*` / tarjetas `#000000` | **377 (49.3 %)** / **363 (47.5 %)** | Mitad del catálogo perpetúa el modo oscuro invertido y clases glass muertas |
| Exports `.tsx` en `@pitchlab/ui` sin story | **5 / 48** | `PublicSiteShell`, `RouteSkeletons`, `BrandLogo`, `SignupPreviewPanel`, `auth-runtime-context` |

### 5.2 Derivas Críticas entre Storybook y Producción

1. **Librerías fantasma en Storybook:** [`libraries.stories.tsx`](../../../packages/ui/src/libraries.stories.tsx) y [`.storybook/preview.ts`](../../../packages/ui/.storybook/preview.ts) cargan `@heroui/react`, `@heroui/styles` y `@astryxdesign/*`, cuando producción tiene **`0` imports de HeroUI** y **`0` vistas con Astryx**.
2. **Cascada engañosa:** `.storybook/preview.ts` importa las **49 hojas CSS simultáneamente** + `legacy-d1-storybook.css` (`72.1 KB`).
3. **Componentes obsoletos activos:** `PitchLab/D1 Design System` (12 stories), `PitchLab/Arranque` (`LaunchScreen` retirado, 8 stories), `PitchLab v4 / Liquid Glass & Spacetime Suite` (59 stories).
4. **4 generaciones de «Atómicos» compitiendo:** `Componentes Atómicos v2`, `v3`, `v4 (Goal 3)` y `Atomic Kit/*` (9 carpetas).
5. **Bugs propios detectados en componentes de Storybook:** `LivePickProgressBar` (punto de proyección estirado como `0`), `AtomicLineupPitch` (jerseys morado/rosa + ratings pisando dorsales), `AtomicMatchHeaderBar` (alineación y botón `Seguir`), `AtomicStatComparisonBar` (cambio de color sin leyenda en negativos), `BetBuilderDrawer` (pie sticky cortando `Tu boleto`), `PickEvidenceLabDrawer` (`W/D/L` en inglés, eje Y `4.1/8.1/12.3` para enteros, títulos truncados).

---

## 6. Hoja de Ruta Anti-Slop Priorizada (en rama `design/anti-slop`)

### Ola 1 · Cirugía de Sistema Base y Bugs P0 (Mayor impacto visual por hora)
1. **Corregir la elevación del modo oscuro y matar tokens D1 navy residuales** en `packages/tokens`: pasar a elevación física real (p. ej. lienzo `#0B0C10` → tarjeta `#13151B` → sub-superficie `#1B1E27`, cero `#000000` sobre gris) y retirar `#222D49` de todos los botones secundarios.
2. **Unificar 1 sistema de botones y 1 escala de radios/pesos:** 1 único CTA primario, 1 secundario neutro, máx. 1 primario por vista; reducir de 67 radios → **4 tokens** (`8`, `12`, `16`, `999`) y de 21 pesos → **4 pesos** (`400`, `500`, `600`, `700`).
3. **Cerrar los 10 bugs P0:** quitar `filter: blur` de `.pl-soft-busy` en `/app/picks`; eliminar `<CountUpNumber>` desde `0.0 %` en `/login`; reparar blanco-sobre-blanco en `Tu pase` (`/app/account?tab=plan`); reparar CTA vacío de `/` y checkbox nativo de `/onboarding`; corregir iconos invisibles en claro (`Ver partido completo`, `Sellar`, `Exportar CSV`, `Saldo`, `Mis alertas`); reparar recorte de tablas en `/app/historial` y `/app/alertas` y chips en `/app/parlays`; reubicar `Accesos rápidos >` y `Rol: Socio`; ocultar `Árbitro` y `Arena` en deportes US.

### Ola 2 · Des-slopear Landing, `/precio` y Auth (Primera impresión)
1. **Rehacer el hero de `/` sin plantilla SaaS IA:** eliminar píldora `● Análisis deportivo con IA`, quitar el grid decorativo (`codex-grid-background`), reemplazar teléfonos estáticos oscuros por producto vivo/adaptado al tema, eliminar balón 3D parallax (`Del estadio a los números`) y alinear la oferta comercial y navbar entre `/` y `/precio`.
2. **Limpiar `/precio` y Referidos:** eliminar texto con gradiente arcoíris (`$299` y `Ultra`), eliminar eyebrows morados en mayúsculas y rediseñar `Tu pase` como una pieza editorial sobria.
3. **Identidad tipográfica propia:** evaluar una tipografía display con carácter editorial deportivo para titulares (`h1`/`h2`) conservando `Inter` con `.num` para datos/tablas.

### Ola 3 · Densidad Editorial, Menos Cajas y Móvil Primero en el Club
1. **Romper el molde «4 cajas KPI + Boxception»:** reemplazar tiras de 4 cajas negras por bandas tipográficas separadas por líneas finas (`1px`), eliminar cajas anidadas (`PropBetLabChart`, `BetBuilderDrawer`, `/app/admin`, `/app/momios`) y limitar píldoras por tarjeta a máximo 2 señales.
2. **Rescatar el primer pliegue móvil (`375×812`):** colapsar las 7–8 barras de `/app`, `/app/picks` y `/app/momios` a máximo **2 barras compactas**; eliminar filtros de liga duplicados (`select` + chips).
3. **Unificar iconografía y copy:** un solo estilo vectorial plano (retirar iconos 3D de `Eventos` y `sparkles` decorativos), traducir fugas (`W/D/L` → `G/E/P`, `League phase · Matchday 6`, `super-lig` → `Süper Lig`), unificar formato de fecha (`14 dic 2026`), y (con visto bueno sobre `P2`) colapsar cajas vacías prepartido y virtualizar los `109` picks en Match Studio (`5,054 → < 1,200` DOM).

### Ola 4 · Saneamiento de Storybook y Consolidación de CSS
1. **Storybook honesto con producción:** agregar mock global de `fetch` en `.storybook/preview.ts` (`174 → 0` stories con 404); aislar o retirar `HeroUI`, `Astryx` y `legacy-d1-storybook.css`; colapsar los **357 duplicados `-oscuro`/`-claro`**; reorganizar los 63 grupos en 5 raíces (`Fundamentos`, `Primitivas`, `Atómicos`, `Público`, `Club`) y cubrir los 5 exports faltantes.
2. **Reparar bugs puntuales en componentes:** `LivePickProgressBar`, `AtomicLineupPitch`, `AtomicMatchHeaderBar`, `BetBuilderDrawer`.
3. **Podar CSS muerto:** consolidar las 49 hojas (`59,874` líneas) retirando `.glass-*` residuales y `!important`.

---

## 7. Handoff para continuar en casa

```bash
git fetch origin
git checkout -b design/anti-slop origin/design/anti-slop
pnpm install --frozen-lockfile

# Servidor de desarrollo aislado (loopback, puerto > 6000)
BETTER_AUTH_URL=http://localhost:6440 PITCHLAB_DIST_DIR=.next-6440-dev pnpm --filter @pitchlab/web exec next dev -H 127.0.0.1 --port 6440

# Storybook aislado (puerto 6006)
pnpm --filter @pitchlab/ui storybook
```

- **PIN beta en desarrollo:** `2026`
- **Punto de partida recomendado:** confirmar las 3 decisiones abiertas (orden Ola 1 vs Landing primero, tipografía display + CTA primario único, y alcance sobre `ZONA PROTEGIDA` `P1`/`P2`) y arrancar con Ola 1.

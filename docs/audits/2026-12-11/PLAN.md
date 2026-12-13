# PitchLab · Plan de remediación · 11 de diciembre de 2026

Base `b968d77c`. [Hallazgos y evidencia](INFORME.md) · [Recetas y cobertura](COBERTURA.md). El informe y la cobertura describen el corte anterior a las correcciones. Esta bitácora distingue lo implementado en local de las tareas abiertas. Esfuerzo en jornadas netas de una persona familiarizada con el monorepo, con pruebas y revisión, sin esperas de terceros. Los intervalos altos cubren falta de fixtures o cambios de proveedor.

## Seguimiento del 12 de diciembre sobre `e1ed3c09`

### T03, T04 y T16 · Comprobación tras integrar el corte

Se integraron por avance directo `b42ce391` y `e1ed3c09`. Los dos commits cambian 56 archivos en `data/`. Se conservaron los cambios de código locales. La conciliación con `pnpm --filter @pitchlab/web exec tsx scripts/audit-final-scores.ts` dio 9,479 coincidencias de 9,479 filas en 47 archivos, cuatro observaciones sustituidas y cero filas inválidas, ausencias o disputas. El recuento de finales de fútbol aptos para consultar estadísticas pasó de 5,778 de 5,914 a 5,943 de 5,943. El corte incorpora claves válidas para los 136 casos pendientes en el anterior. El entorno local carece de `BZZOIRO_API_KEY`. Se verificaron la elegibilidad y el comportamiento con respuestas simuladas. Queda por medir la disponibilidad de estadísticas de cada mercado en el proveedor.

Las diez temporadas modificadas pasaron de 4,078 a 4,375 finales. Para comparar los registros anteriores se usaron ID o alias, después pareja de equipos e inicio exacto y, para los cambios de mediodía, pareja ordenada, jornada y fecha en la misma edición. Los rivales y resultados coincidieron. De los 136 identificadores históricos, 35 de LaLiga figuran también en el nuevo archivo. Los otros 101 siguen resolviendo marcador al consultar `readFinalScores()` con el histórico, aunque el nuevo archivo de temporada no los contiene. Esa lectura por ID antiguo no acredita un vínculo a estadísticas. El ensayo del escritor local que conserva los alias se detalla más abajo.

### T06 y T13 · Calendario de NBA y NHL

La primera ejecución de `pnpm test` a las 18:04 de Ciudad de México tuvo 2,440 aprobadas, 40 omitidas y un fallo en 527 s. La prueba de NHL elegía el primer evento sin terminar de la fuente, con inicio a las 18:00 UTC del 12 de diciembre. Al correr después de las 00:00 UTC del 13, el calendario ya lo había excluido según el límite de cuatro horas de `isOverdueEvent`. El acceso a `x12` fallaba porque faltaba el partido en el calendario.

Se conservó la política de producto. `apps/web/tests/nba-nhl-snapshots.test.ts` fija la fecha de evaluación en el último corte de ambas ligas y compara todos los pronósticos vigentes. En una prueba aparte adelanta el reloj a cuatro horas y un milisegundo después del último inicio y comprueba la exclusión de citas vencidas y la permanencia de finales. El primer ensayo focalizado detectó una aserción incompatible con Vitest 2. Tras usar `assert` de Vitest pasaron los tres casos con `pnpm --filter @pitchlab/web exec vitest run tests/nba-nhl-snapshots.test.ts`, el control de tipos de web y el lint estricto de 24 archivos.

### T06 y T14 · Enlaces vencidos y estabilidad en navegador

La segunda ejecución de `pnpm test` pasó a las 18:21 con 2,442 aprobadas, 40 omitidas y cero fallos en 431 s. Pasaron `pnpm build` en 102 s y `pnpm build-storybook` en 37 s. En el primer `pnpm e2e` con `PW_WORKERS=2` pasaron 94 casos, tres se omitieron y uno falló en 737 s. Chromium devolvió 43.99999237060547 px de alto en un enlace con mínimo de 44 px en el encabezado de la ficha. La prueba `adr055-picks-atomic-kit.spec.ts` compara ahora el menor entre la dimensión de diseño y la dimensión visible a tres decimales. Conserva el mínimo de 44 px y comprueba la interacción en cuatro puntos. Las seis repeticiones con `pnpm --filter @pitchlab/web exec playwright test e2e/adr055-picks-atomic-kit.spec.ts:293 --workers=2 --repeat-each=3` pasaron en 16 s.

En el segundo `pnpm e2e` sobre la misma compilación pasaron 92 casos, tres se omitieron y tres fallaron en 677 s. La visita directa a NHL falló en ambos tamaños. El partido de las 20:30 UTC seguía en la fuente como programado después de las 00:30 UTC. La página lo resolvía aunque el calendario lo había retirado. El resumen vacío llegaba al shell diferido sin partidos y la ficha leía `league` de un valor inexistente (digest `3693566393`). Con otros partidos presentes en el shell, el código de respaldo también podía seleccionar otro encuentro. Este segundo riesgo se identificó por lectura del código.

La ruta `app/app/[league]/g/[gameSlug]/page.tsx` ahora devuelve al usuario a su liga al expirar una cita sin resultado. Si entre la resolución de la URL y la lectura del resumen falta el partido o su identidad no coincide, aplica el mismo desvío temporal. Los IDs desconocidos siguen con `notFound()`. Se conserva el diseño de la ficha. La prueba de `perf-streaming-layout.test.ts` reprodujo el fallo antes de la corrección. Verifica el umbral exacto de cuatro horas de NHL, un milisegundo después para NS y LIVE y el acceso a FT. Las dos suites focalizadas de web pasaron diez casos. En `nba-nhl.spec.ts` se comprueban por separado una previa futura y el regreso a la liga desde un enlace vencido cuando el corte dispone de esos encuentros.

El tercer fallo fue en el control móvil de Champions. Dos logos de liga y dos de equipo seguían con `complete=false` y ancho natural cero al capturar el informe. La causa de la demora externa no quedó probada. En `ola7-usability-audit.spec.ts` se repite la medición del DOM hasta cinco segundos solo cuando quedan imágenes pendientes. Se mantienen las comprobaciones de ancho natural, recursos rotos, tema y geometría.

### Cierre local de las 19:07 · 12 de diciembre

Última ejecución sobre `e1ed3c09` más los cambios locales, en secuencia desde las 18:48 de Ciudad de México. La compilación incorpora la corrección de la ruta de partido. Los intentos previos quedan descritos arriba.

| Comando | Resultado | Tiempo |
|---|---|---:|
| `pnpm test` | 2,443 aprobadas, 40 omitidas, cero fallos. Lint global limpio en 969 archivos | 344 s |
| `pnpm build` | Correcto. JavaScript compartido de 104 kB, Inicio 290 kB, partido 304 kB, equipo 283 kB y notificaciones 152 kB según Next | 76 s |
| `pnpm build-storybook` | Correcto | 23 s |
| `pnpm e2e` con `PW_WORKERS=2` | 97 aprobadas, tres omitidas, cero fallos en Chromium | 661 s |

Playwright comprobó el enlace vencido, el partido vigente de NHL, la ficha de NBA, los objetivos táctiles y los escudos en escritorio y móvil. Las omisiones de navegador fueron las dos variantes sin encuentro futuro carente de pronóstico y la repetición móvil del barrido de tamaños ejecutado en escritorio. Las otras 40 corresponden a Spacetime (39) e ingesta (1). También pasaron el control de tipos de web, los 45 controles de `node --test scripts/tests/*.mjs`, el lint estricto de 29 archivos y la integridad de 57 ligas y 1,593 partidos del índice. La prueba de navegador usó el servidor local de producción en loopback. No se publicó esta revisión ni se modificaron servicios externos.

## Seguimiento del 12 de diciembre sobre `3299a374`

El PR #16 ya está integrado en `main`. Al iniciar la revisión, `HEAD` y `origin/main` coincidían en `3299a37498d47af7b2878c3cc1b5a04f595e4bb9`. La entrada siguiente documenta el trabajo previo a la integración. Los cambios descritos en esta sección se probaron localmente sobre ese commit. No se ejecutaron despliegues ni migraciones de producción.

### T03 y T16 · Continuidad de finales

Con el escritor real, dos cortes de Liga MX con finales A+B y B+C dejaban solo B+C. Ahora se conservan A+B+C para la misma edición. Se rechazan un corte vacío sobre una edición con finales, un corte anterior al publicado, un ID o alias reasignado y un marcador incompatible. Cambiar de edición permite comenzar sin finales. La expansión valida el candidato y lo contrasta con la temporada y el corte publicado antes de reemplazar `latest.json`. Una interrupción del disco entre dos escrituras sigue requiriendo la verificación de integridad. Los cambios de identidad y las correcciones oficiales siguen requiriendo revisión.

- Reproducir con `pnpm --filter @pitchlab/ingest exec vitest run tests/bzzoiro-season.test.ts tests/expansion-budget.test.ts`. Los 28 casos pasan. Las pruebas usan archivos temporales.
- `pnpm --filter @pitchlab/web exec tsx scripts/audit-final-scores.ts` concilió 9,182 de 9,182 filas en 47 archivos, con cuatro observaciones sustituidas y cero ausencias, conflictos o filas inválidas. El recuento por liga de identificadores principales y alias da 9,260 claves, 78 de ellas alias, sin duplicados internos. `node scripts/check-data-integrity.mjs` verificó 57 ligas y 1,632 partidos del índice. Estas pruebas miden coherencia local. La actualidad del proveedor requiere un corte nuevo.

### T03 y T16 · Cambio de horario, posterior a la batería de las 13:02

Se reprodujo la transición de `3299a374` a `b42ce391` en un directorio temporal. Al conservar los finales ausentes, el escritor local duplicaba 101 partidos con hora histórica de mediodía UTC (18 de Bundesliga, 25 de Ligue 1, 28 de Premier y 30 de Serie A). En Liga MX rechazaba el corte por diez cambios de hora con ID estable. Son resultados de la simulación del escritor local. El corte de GitHub no contiene esos 101 duplicados.

Los ajustes se acotan a jornadas numeradas de Liga MX y las cinco grandes ligas europeas, en la misma edición, con los mismos equipos en el mismo orden y marcador idéntico. Se acepta un desfase máximo de tres horas con el mismo ID. Para pasar del formato histórico al de jornada en Europa se exige mediodía UTC en el registro antiguo, misma fecha, formato de ID histórico de la liga y edición, e ID nuevo calculado por edición, jornada y ambos clubes. Se guarda el ID anterior como alias. Una identidad de jornada ambigua detiene la escritura. Las dobles carteleras de MLB siguen usando el inicio exacto.

Para repetir, tomar con `git show` los pares de `data/snapshots/<liga>/season-results.json` y `latest.json` de ambos commits para las diez ligas con cambios de temporada. En una raíz temporal por prueba, copiar los dos archivos antiguos. Convertir las filas nuevas a partidos finales con los IDs de ambos clubes, hora, jornada, marcador y sede, separar las prórrogas en `extraTimeById` y pasar el nuevo `latest.json` validado a `writeSeasonResultsFile` como `candidate`. Ejecutar dos veces. Se obtuvieron 4,375 de 4,375 finales con la identidad, inicio y resultado nuevos, cero IDs o alias anteriores perdidos y archivos idénticos en la segunda pasada. El ensayo no modifica los datos del repositorio ni repara alias ausentes de cortes ya publicados. En las tres suites de ingesta indicadas en T04 pasaron 35 pruebas.

### T04 · Identidad de estadísticas y marcador

- El simulador devolvió ocho córners de un evento ajeno y otro ensayo mostró 9–2 en lugar de 1–2. En ambos casos la petición apuntaba al evento correcto. Ahora el marcador individual verifica el ID de respuesta. Si las estadísticas declaran un `event_id`, debe coincidir con el vínculo de Bzzoiro al leerlas y al liquidar. Los registros anteriores sin ese campo conservan las comprobaciones de fase, partido, marcador y, cuando existen, liga e inicio. Se mantiene la consulta por lotes de hasta 40.
- Una respuesta 404, vacía o cruzada ya no recibe siete días de vigencia. La siguiente consulta tras un minuto puede recuperar los datos. La prueba verifica que varias visitas consecutivas no consuman otra llamada y que las estadísticas válidas de ambos equipos sigan en caché al día siguiente.
- Reproducir con `pnpm --filter @pitchlab/web exec vitest run tests/live.test.ts tests/reviewed-finals.test.ts tests/settlement-parlays.test.ts --no-file-parallelism`. Se verificaron 36 casos entre las tres suites.

### T04 · Captura sin visitas, posterior a la batería de las 13:02

El cron `/api/cron/settle-picks` intenta completar estadísticas de fútbol cuando un pick o una selección de parlay con marcador final no puede calificarse con la evidencia local. Abarca córners totales y por equipo, tiros, tiros a puerta, faltas, tarjetas, puntos por tarjetas y resultados de primera y segunda mitad. Sin la configuración existente de Bzzoiro o con `PITCHLAB_OFFLINE=1`, sigue operando con el material local. No requiere nueva tarea programada ni migración.

1. `final-stats-identity.ts` busca una clave admitida por PostgreSQL entre el ID principal y los alias de la misma edición. Las ligas con equipos registrados permiten contrastar sus dos IDs. Para expansión, `services/ingest/src/providers/bzzoiro-fixture.ts` reproduce la clave publicada a partir de la liga, fecha, nombres normalizados de ambos clubes y evento del proveedor. La comprobación posterior exige inicio exacto, liga y resultado final. No se aceptan coincidencias ambiguas, listados paginados incompletos, prórrogas o penales en esta recuperación.
2. `final-stats-recovery.ts` usa la cuota existente, una reserva de caché por partido y hasta 12 llamadas en serie. Deja de iniciar solicitudes a los 12 segundos desde la primera y cada petición tiene dos segundos de espera máxima. El plazo no limita otras fases del cron. El vínculo se relee tras guardarlo. La evidencia recuperada se separa de la de directo y se vuelve a verificar antes de calificar. Un mismo final se intenta una vez por barrido y dispone de un minuto de espera entre intentos normales.
3. La respuesta agrega `finalStatsRecovery` cuando se habilita el lector. Revisar llamadas, capturas, datos ausentes, aplazamientos y errores junto con `pendingWithoutGrade`. Una captura no garantiza que esté disponible cada mercado. Los fallos del proveedor, el presupuesto insuficiente y las discrepancias entre observaciones se señalan con `partial` y `failures`. Los resultados incompletos no se convierten en ceros.

**Alcance comprobado.** `pnpm --filter @pitchlab/web exec tsx scripts/audit-final-scores.ts` concilió 9,182 de 9,182 filas. En las 41 ligas de fútbol con finales y lector habilitado, 5,778 de 5,914 tienen identidad local apta para intentar la consulta. Los otros 136 tienen claves históricas con dos puntos sin un alias utilizable. Esta medida no garantiza disponibilidad del evento ni del desglose estadístico en el proveedor. El registro de equipos por sí solo cubría 923 de esos 5,914 finales antes del control de formato de clave.

**Reproducción.** Usar `pnpm --filter @pitchlab/web exec vitest run tests/final-stats-recovery.test.ts tests/settlement-parlays.test.ts tests/reviewed-finals.test.ts tests/live.test.ts tests/prekickoff-freeze-settlement-v6.test.ts --no-file-parallelism --hookTimeout=60000 --testTimeout=60000`. PGlite y un proveedor simulado reproducen el caso sin visitas que antes liquidaba cero simples. Tras un 429, dos trabajadores concurrentes resuelven un simple y un parlay con una consulta de estadísticas, generan dos avisos y una selección posterior usa la caché sin red. Dos recuentos incompatibles bloquean la decisión y se reportan. Verificar también `pnpm --filter @pitchlab/ingest exec vitest run tests/bzzoiro-season.test.ts tests/expansion-budget.test.ts tests/bzzoiro-fd16-guard.test.ts`.

**Pendiente operativo.** Comprobar respuestas reales en un entorno autorizado, estadísticas individuales y pendientes por antigüedad en varias corridas. Si se acumulan aplazamientos, rotar la prioridad de los pendientes antes de aumentar el presupuesto. Revisar los 136 IDs con fuentes históricas verificadas. Ante una discrepancia, retirar la inyección de `finalStatsFeed` en la ruta para volver a la lectura local y conservar la evidencia. No reabrir selecciones selladas automáticamente.

### T13 y T14 · Hidratación y estabilidad

El registro anterior a esta revisión mostró 87 E2E aprobadas, ocho fallidas y una omitida. Tres fallos registraron React #418. Con caché caliente de las 00:01 UTC y una sesión nueva a las 23:59 UTC del mismo día, el ranking de ejemplo daba 24 frente a 25 resultados para el mismo analista e invertía los puestos tercero y cuarto. El cálculo ahora usa el mismo inicio de día UTC que la clave de caché y guarda una sola jornada por perfil. La ventana de clasificación conserva el reloj de la solicitud. El fallo de consistencia está reproducido. No hay evidencia suficiente para atribuirle todos los #418 observados en otras rutas.

Pasaron ocho casos con `pnpm --filter @pitchlab/ui exec vitest run tests/community-ranking-hydration.test.ts tests/profile-stats.test.ts`. La prueba de preferencias usa la hidratación del Club y espera el contenido de Momios e Historial en vez de depender de que se detenga el tráfico de red. Conserva las aserciones de accesibilidad y desborde.

### Verificación del seguimiento y recuperación de escudos

La primera batería sobre esta revisión se ejecutó en secuencia el 12 de diciembre, desde las 12:25 de Ciudad de México. Pasaron `pnpm test` (2,418 aprobadas, 40 omitidas, 314 s), `pnpm build` (73 s) y `pnpm build-storybook` (26 s). Con `PW_WORKERS=2`, `pnpm e2e` terminó en 666 s con 91 aprobadas, tres omitidas y dos fallidas. Las pruebas de Comunidad, Preferencias, Inicio con navegación, fichas y parlays se completaron sin reproducir los errores de hidratación. El escenario de NBA/NHL sin pronóstico carecía de un partido programado que cumpliera la condición. El barrido de redimensionado se ejecutó en escritorio y se omitió su duplicado móvil.

En `ola7-usability-audit.spec.ts`, el calendario de escritorio devolvió diez imágenes pendientes con `complete=false` y ancho natural cero. En el otro caso venció la espera de diez segundos del escudo en el encabezado de liga. Las trazas muestran solicitudes de imágenes aún abiertas. No prueban una caída general del proveedor. La regresión `emblem-recovery.spec.ts` retiene la respuesta de imagen de Liga MX y compara las dimensiones del escudo inicial y del respaldo. Antes del cambio, a los seis segundos seguía seleccionada la URL remota.

El respaldo se activa tras tres segundos de espera. Los escudos con carga diferida comienzan ese plazo al entrar en pantalla. La carga, el error, el desmontaje y el cambio de origen cancelan la espera. El componente reutiliza el recurso alternativo disponible o las iniciales, manteniendo las medidas y la etiqueta accesible. Las stories de escudos en claro y oscuro muestran ambos estados. Para aislar la comprobación tras compilar, ejecutar `pnpm --filter @pitchlab/web exec playwright test e2e/emblem-recovery.spec.ts e2e/ola7-usability-audit.spec.ts --workers=2`.

### Cierre local del 12 de diciembre

Segunda ejecución completa sobre `3299a374` con los cambios locales, de 12:44 a 13:02 en Ciudad de México. Los cuatro comandos se ejecutaron en secuencia, sin reintentos dentro de Playwright.

| Comando | Resultado | Duración |
|---|---|---:|
| `pnpm test` | 2,418 aprobadas, 40 omitidas. Lint global sin violaciones en 966 archivos | 321 s |
| `pnpm build` | Correcto, incluido el control de datos de demostración | 70 s |
| `pnpm build-storybook` | Correcto, con avisos de Vite sobre directivas de módulos y tiempos de complementos | 20 s |
| `pnpm e2e` con `PW_WORKERS=2` | 95 aprobadas, 3 omitidas, 0 fallidas. El caso de demora pasó en escritorio y móvil, al igual que los dos recorridos que fallaron en el primer intento | 637 s |

Las 40 omisiones corresponden a Spacetime (39) e ingesta (1, caché xG local ausente). Las tres de E2E son las dos variantes sin partido programado carente de pronóstico y el barrido de tamaño duplicado en móvil. También pasaron los controles de tipos de web, UI e ingesta, los 45 casos de `node --test scripts/tests/*.mjs`, la detección de secretos, el lint estricto en 14 archivos y `git diff --check`. Esta ejecución usó el servidor de pruebas de Next en loopback. No certifica disponibilidad de producción ni sustituye el ensayo de restauración de T18.

## Avance anterior a la integración del 12 de diciembre

**Alcance.** Cambios locales sobre `b968d77c`. La auditoría y la entrada del 11 quedan como evidencia del estado anterior. Ningún cambio en cuentas, históricos fechados, registros de producción o credenciales. No se publicaron los cambios.

### T03, T04 y T16 · Fuente y liquidación

- El paso secundario de `pre-mvp-snapshot.yml` descargaba ESPN y reconstruía los resultados de las cinco ligas europeas y Liga MX después del proveedor principal. Se retiró ese paso y su CLI. `buildFootballSnapshot` ya calcula las últimas cinco actuaciones con la misma temporada que consume `writeSeasonResultsFile`. Se conserva el respaldo existente en `services/ingest/src/cli.ts`. Sigue pendiente probar el primer corte hospedado.
- El comparador exige liga, edición, local, visitante e instante UTC exacto. La coincidencia de marcador permite conservar el ID publicado como alias de temporada. La muestra local incorpora 1 de Liga MX, 13 de NBA y 11 de NHL que diferían entre `latest` y temporada. Se conserva además el alias histórico del encuentro de Montreal. Los partidos reprogramados sin prueba de identidad siguen separados.
- Ejecutar `pnpm --filter @pitchlab/web exec tsx scripts/audit-final-scores.ts`. El CI incorpora este control. En local se pasó de 9,174 coincidencias sobre 9,179 filas a **9,176 de 9,176** en 47 archivos. La reducción neta de tres resulta de consolidar siete duplicados y reponer cuatro empates. Quedaron 46,687 claves entre IDs, alias e históricos, sin archivos o filas inválidas, faltantes ni disputas. Cuatro observaciones anteriores quedaron superadas con evidencia. La conciliación mide consistencia interna. Solo las muestras citadas aquí tuvieron contraste externo.
- LaLiga se contrastó con las páginas de resultados de los 20 clubes, agrupando por inicio, rivales y marcador. El corte local del 11 a las 21:20 UTC tenía 152 finales y Elche–Sevilla en juego. Se corrigieron 11 asignaciones del [RC Deportivo](https://www.laliga.com/es-MX/clubes/rc-deportivo/resultados) al [Alavés](https://www.laliga.com/es-MX/clubes/d-alaves/resultados) y 7 del [Espanyol](https://www.laliga.com/es-MX/clubes/rcd-espanyol/resultados) al Barcelona. Se conservaron las claves anteriores y se sustituyeron horas sintéticas de mediodía. Los 0–0 omitidos son Valencia–Celta y Osasuna–Levante en J2, Málaga–Levante en J4 y Real Sociedad–Celta en J6, comprobables en [Celta](https://www.laliga.com/es-MX/clubes/rc-celta/resultados), [Osasuna](https://www.laliga.com/es-MX/clubes/c-a-osasuna/resultados) y [Málaga](https://www.laliga.com/es-MX/clubes/malaga-cf/resultados). Cuadran partidos, empates y goles a favor y en contra de los 20 equipos. Se corrigió la forma de Alavés, Deportivo y Racing en `latest.json`.
- FA Cup conserva el 2–2 a 90 minutos y registra por separado los goles de prórroga. [Rochdale–Newport](https://rochdaleafc.co.uk/newport-report-facup-051226/) acabó 2–3 y [Crewe–Plymouth](https://www.thefa.com/news/2026/dec/06/emirates-fa-cup-second-round-wrap-20261206) 3–2. Solo se explica el total si la suma es exacta, hay empate reglamentario y la evidencia es posterior. La [NHL](https://www.nhl.com/news/florida-panthers-montreal-canadiens-game-recap-december-5-2026) confirma Montreal 4–2 Florida y [Ouest-France](https://www.ouest-france.fr/sport/football/resultats-matchs/match-reipertswiller-sundhoffen-1421-26200/) y [Foot Mercato](https://www.footmercato.net/live/562282403547548480-reipertswiller-vs-sundhoffen) coinciden en Reipertswiller 6–1 Sundhoffen. Para estos dos últimos casos `reviewed-finals.ts` acota la revisión a la clave, hora de observación y pares de tanteos exactos. Una discrepancia nueva continúa en cuarentena. La fuente francesa es secundaria.
- La caché de estadísticas finales se separa de la de directo. Se acepta la clave anterior si acredita fase final y coinciden partido y resultado. Con identidad de temporada se requieren además liga e inicio. Se consultan alias en bloques de 40. Sin recuento de rojas de ambos equipos no se liquidan puntos por tarjetas. El cron declara ejecución parcial ante conflictos o filas ilegibles. Quedan pendientes la captura automática sin visita y la evidencia para mercados individuales. No se recalificaron picks existentes.

### T08, T10, T11, T14 y T17 · Comportamiento comprobado

- La entrega del cupón exige ID no vacío. PGlite y correo simulado cubren acuse en blanco, espera, dos reintentos simultáneos y lectura posterior de una única reserva enviada. Un acuse de API tampoco prueba recepción en el buzón.
- El guardado de picks y parlays con cuenta espera una respuesta HTTP correcta, éxito booleano e ID válido para confirmar en Mi récord. El rechazo conserva el boleto. Se evita publicar en Comunidad si falla el sellado asociado. Se probaron 401, 503, 500, fallo de red, respuestas mal formadas y duplicados.
- El borrador de la cuenta activa espera el catálogo de parlays. React en modo estricto cubre recarga, cambio de cuenta, cierre de sesión, cuota ausente y edición antes de que llegue la respuesta. El PIN compartido mantiene el boleto en memoria y avisa de su pérdida al recargar. Se eligió esta política para evitar compartir selecciones en un acceso sin identidad individual. En navegador beta se cargaron dos selecciones y al recargar se observó el estado vacío anunciado.
- Next dev aislado, `127.0.0.1:9990`, modo sin proveedor externo. En `/app/laliga/g/malaga-vs-barcelona-9fh21b` se midieron las dos migas, jornada y ambos equipos a 320, 375, 768 y 1440 px en oscuro y claro, y a 1024 y 1280 en claro. Las cinco áreas miden al menos 44 × 44 px, reciben el puntero a dos píxeles de ambos bordes verticales y el documento no desborda. Se ajustaron también navegación, búsqueda, perfil, campana y cierre de PIN. El contenedor principal de la ficha llegó a 1,991 descendientes en desarrollo. T12 queda abierto hasta medir en build y aislar el contenido por debajo del primer pliegue.
- En Parlays a 1440 px el ancho de filtros cambiaba de 497 a 458 px y el grupo de resultados de 285 a 324 px al pasar de 52 a 219 partidos. Tras reservar espacio los anchos se mantuvieron en 436 y 346 px en tres recargas. En una hubo una diferencia transitoria de 5 px en el eje vertical. A 375 px la lista de propuestas crecía 151 px. Tras el ajuste midió 626 px en ambas muestras. A 320 px se mantuvo una diferencia de 20 px bajo el primer pliegue. Cero desborde horizontal en las muestras. La pestaña compartida estaba en segundo plano. Estas mediciones de geometría no acreditan el presupuesto CLS ni descartan React 418. Se mantiene la validación PR16 y PR17 en build.

### Validaciones locales y orden de integración

**242 pruebas focalizadas aprobadas en la reanudación**, sin sumar las del día anterior. Usar `pnpm --filter @pitchlab/<paquete> exec vitest run tests/<archivo> --no-file-parallelism` y para web añadir `--hookTimeout=60000 --testTimeout=60000`. Repeticiones del mismo archivo contadas una vez.

| Área | Casos | Archivos |
|---|---:|---|
| web | 91 | settlement-parlays, transfers-coupons-routes, reviewed-finals, perf-streaming-layout, standings-brackets, shell-extend-security, emails, prekickoff-freeze-settlement-v6, live |
| ingest | 51 | season-identities, bzzoiro-season, standings, expansion-budget, us-standings-mlb, health-monitor |
| ui | 55 | journal-receipt, parlay-draft, parlay-draft-hook, daily-parlay, phase2c-client-session, shell-header-nav, record-view, phase1-overlays-badges, progressive-shell-cache, phase2a-mobile-ux |
| scripts | 45 | `node --test scripts/tests/*.mjs` |

Pasaron typecheck de contracts, ingest, ui y web, lint global y estricto, control de secretos, cero demo e integridad de datos. Se comprobaron 57 ligas y 1,647 partidos del índice. El preflight local devolvió 13 controles correctos y cinco avisos de entorno. Pendientes la batería de cierre autorizada por separado, PostgreSQL independiente, dos cuentas de prueba en navegador, correo sumidero, soporte y CFDI, acuses del host y ensayo de restauración.

**Integración completada.** La conciliación sobre `9da90c49` preservó los partidos nuevos y los ajustes verificados de identidad, ronda y prórroga. El PR #16 incorporó también el corte `c010a029`. Los recuentos vigentes aparecen al principio de este documento.

## Avance local del 11 de diciembre

Los cambios parten de `main` en `b968d77c`. Siguen en el árbol de trabajo. No se han desplegado, ni se han modificado registros reales. La decisión de venta sigue pendiente.

| Trabajo | Entregado en local | Comprobación pendiente |
|---|---|---|
| T01 y T02 | Verificación del SHA y de los acuses, fallo ante 401, HTML, respuesta parcial o timeout. Comprobación de IDs y fecha de corte entre índice y archivos. Escudo de Tigres corregido en origen y proyecciones. | Comparar dos ejecuciones con registros del host. Confirmar un solo orquestador por tarea. `PITCHLAB_REVISION` admite un SHA de 40 caracteres y puede tomar el SHA que expone el host. |
| T03 y T16 | Contrato de temporada, compatibilidad con juegos antiguos y JSONL, separación de errores y cuarentena de conflictos, alias por edición, equipos y hora exacta. Se recuperaron cuatro semifinales verificadas contra el corte de Liga MX del 10 de diciembre. | Resolver las cinco filas señaladas abajo con fuente oficial. Revisar cambios de horario e IDs sin coincidencia exacta. Conservar las dos observaciones y decidir qué autoridad aprueba una corrección. |
| T04 | Cursor y cuotas por lotes de 40, actualización condicional de una captura anterior, parciales observables. Lectura de estadísticas disponibles en caché de partido, con identidad, fase final y tantos verificados. | La caché depende de que se haya consultado el detalle final. Falta cobertura automática de finales sin lectura, estadísticas individuales y mercados sin fuente. Estos siguen pendientes. Verificar doble ejecución con conexiones independientes en PostgreSQL. |
| T05 | Verificación del equipo solicitado, exclusión de semillas ambiguas y vencimiento de 24 h para las propuestas NBA leídas del archivo. Verificación del destino de los enlaces. | Contrastar dos cortes reales tras el cambio. La coincidencia conservadora de nombres puede descartar homónimos. Falta identidad estable entre traspasos. |
| T06 y T07 | El calendario mide eventos con reloj deportivo, distingue cuotas ausentes de una lista vacía, excluye citas vencidas del conjunto de juegos y conserva finales. Selecciones entra en el corte diario. Sin marcador válido se muestra una raya o se omite el evento no clasificable. | Comprobar el siguiente corte de selecciones, reprogramación y recuperación del proveedor. Conservar trazabilidad para estados desconocidos. |
| T08 | Reserva de cupón en la misma transacción de aprobación, un solo reclamo por ventana, reintento con clave estable y estado visible. Liquidación y notificación interna se confirman juntas. | Verificar correo con sumidero. No hay evidencia de recepción real. El cron nuevo `/api/cron/transfer-coupons` depende de que los crons de GitHub estén habilitados. No habilitarlos en paralelo sin revisar el calendario del host. |
| T09 | Textos de precios, metadatos y cuenta indican CFDI bajo solicitud. | Titular y operaciones deben acreditar el canal de soporte, emisión y seguimiento. No se dio de alta un proveedor fiscal. |
| T10 y T11 | Mínimo táctil en miga, liga y equipos. El borrador se conserva en la pestaña para la cuenta activa durante 30 minutos. Revalida todas las piernas y cuotas, caducidad y conflictos. Se descarta íntegro si faltan selecciones. | Medición táctil real en cuatro anchos. Verificar recarga cuando el shell aún no ha recibido el complemento, sesión vencida y cambio de cuenta en navegador. |
| T12 y T13 | Lectores de finales separados. Inventario y comprobación automática de rutas. Generación de tokens al instalar. Pruebas de activos y comparador desacopladas de la ventana deportiva del día. | Repetir instalación limpia y medir DOM con build final. |
| T14 | Las pruebas de navegador conservan el nodo, contenedor y geometría de cada salto, y la ruta y fase del error de hidratación. | Diagnóstico instrumentado. Siguen sin acreditar la causa y la corrección de CLS y React 418. Ejecutar PR16 y PR17 con el mismo build en tres repeticiones. |
| T15 | El feed descarta la copia expirada y aplica espera por liga de 60 s ante rechazo y 15 s ante otros errores. | Confirmar acceso desde hosting y validar recuperación visible de la sección tras el siguiente intento. |
| T17 y T18 | PGlite cubre aprobación, reintento, canje, migraciones y dos ejecuciones del barrido. Lectura de resultados reproducible sin DB. | Falta recorrido completo en entorno aislado con dos cuentas reales de prueba, restauración de una copia autorizada de PostgreSQL y evidencia de operación. |

### Conciliación sin escribir

Desde la raíz ejecutar `pnpm --filter @pitchlab/web exec tsx scripts/audit-final-scores.ts`. El comando devuelve código 1 mientras haya discrepancias. Encontró 47 archivos y 9,179 filas. Coinciden 9,174, faltan cero sin explicación y hay cuatro finales discutidos y una fila inválida. Se apartaron cinco claves en el mapa combinado, que incluye aliases e historia. La fila inválida contiene al mismo equipo a ambos lados y se rechaza al validar. Las cifras cuentan registros deportivos, no picks o clientes.

- `coupe-de-france` · Reipertswiller frente a Sundhoffen, 28 de noviembre.
- `fa-cup` · Rochdale frente a Newport County y Crewe Alexandra frente a Plymouth Argyle, 5 y 6 de diciembre.
- `nhl` · Florida Panthers frente a Montreal Canadiens, 5 de diciembre.
- `laliga` · `laliga-sr-401882806` del 21 de noviembre asigna Alavés a ambos lados. Revisar resolución de visitante en `season-form-cli.ts`. No asignar un rival por parecido de nombre.

Para cada discrepancia comparar `season-results.json`, `latest.json`, cortes fechados e histórico. Guardar fuente, hora de captura y regla de resultado reglamentario. Revisar impactos en modo simulación antes de integrar una corrección. No recalificar picks ya sellados de forma automática.

### Recuperación de correo

La reserva en `scheduled_emails` usa usuario, tipo `transfer_coupon` y solicitud. El primer intento ocurre al aprobar. El reclamo atómico difiere 30 minutos la próxima ejecución elegible. El workflow optativo consulta cada dos horas hasta el límite de 20 horas desde la reserva. Si el cupón ha sido canjeado o desactivado, se cancela el correo. Si se agota la ventana, revisar el acuse del proveedor y conciliar con el cupón existente. Evitar generar un segundo cupón. Un identificador de proveedor solo acredita aceptación.

### Verificación de la implementación local

Se ejecutaron 315 pruebas distintas. Los reintentos y las repeticiones de un mismo archivo cuentan una sola vez. Los archivos de Vitest se ejecutaron con `pnpm --filter @pitchlab/<paquete> exec vitest run tests/<nombre>.test.ts --no-file-parallelism`, usando la extensión real y hasta 60 segundos para tests y preparación con PGlite. El listado siguiente reúne las corridas por paquete.

| Paquete | Pruebas aprobadas | Archivos o comando |
|---|---:|---|
| web | 148 | settlement-parlays, prekickoff-freeze-settlement-v6, kickoff-batch, transfers-coupons-routes, payment-mode, data-health, standings-brackets, props-explorer-v5, live, social-blocks, shell-extend-security, shell-progressive-and-offline, bzzoiro-license-fd16, nba-nhl-snapshots, compare-and-search, league-news, emails, api-guards |
| db | 14 | migration_0024, migrations-parity, transfers-coupons |
| ingest | 72 | bzzoiro-season, health-monitor, bzzoiro-unlimited, us-standings-mlb, expansion-budget |
| ui | 28 | parlay-draft, live, phase2c-client-session.test.tsx y daily-parlay.test.tsx |
| sports-assets | 8 | sports-assets |
| scripts | 45 | `node --test scripts/tests/*.mjs` |

- `typecheck` aprobado en web, db, ingest, contracts, ui y sports-assets. Lint global y estricto, `check-no-demo-prod.mjs` y `git diff --check` sin incidencias. `check-data-integrity.mjs` verificó 57 ligas, 1,647 partidos, 616 WebP y 674 activos de marca. `check-prod-readiness.mjs` informó 13 controles correctos y cinco avisos de entorno. Esta compuerta no adjudica discrepancias históricas.
- El lector sin conexión entregó 1,591 partidos, cero citas vencidas según `isOverdueEvent` y cero próximos en Amistosos. Es una muestra del 12 de diciembre UTC, distinta del reloj de R2. El archivo de entrada permanece completo. La regla local usa 4 h salvo NFL y MLB, que admiten 6 h.
- Con `PITCHLAB_OFFLINE=1` y el mismo corte, medir `collectPreKickoffClosingOdds(buildServerRawPlatformDataset())` iniciando el reloj después de construir el dataset. Al sustituir la consulta de horarios por partido por un índice por ejecución, una muestra pasó de 14,913 ms a 116 ms. Las 743 filas serializadas con JSON.stringify produjeron el mismo SHA-256 `3a06cc8a7a54fe3d50521f9067070d6cac89734dc2b020f15341860948ea1683`. Es una medición local de esta etapa, no del cron completo. El archivo settlement-parlays pasó de 79.9 a 10.6 s en las dos últimas corridas, con distinta carga concurrente.
- Se reprodujo una publicación incoherente en fixture y se probaron fallos HTTP, timeout, doble ejecución con 81 pendientes y reintento simultáneo del correo sin enviar mensajes reales. Los cuatro workflows pasaron lectura YAML y sus 28 bloques de shell pasaron validación sintáctica con expresiones de Actions sustituidas. No se ejecutaron workflows.
- Pendientes de validación final por las reglas de la jornada, en secuencia, `pnpm test`, `pnpm build`, `pnpm build-storybook` y `pnpm e2e`. Los resultados anteriores de COBERTURA corresponden a la auditoría original.

## Orden de integración recomendado

| Etapa | Entregas | Condición para avanzar |
|---|---|---|
| Contención | PR02 primero para el corte. PR15, PR01, PR03 y PR04 en paralelo. PR05 después del control de publicación | Último conjunto íntegro recuperable, descartes localizados y fallos visibles |
| Resultados y pase | PR06 → PR07 → PR08 y PR19. PR09 → PR10 en paralelo. PR11 según canal aprobado | Cero resultados ambiguos liquidados, activación única y recuperable |
| Experiencia | PR16 antes de PR13. PR17, PR12, PR18 independientes. PR14 al final | Presupuesto de estabilidad y pruebas de regresión con datos reproducibles |
| Salida | PR20 y PR21 | Acreditar la revisión, recuperación y permisos antes de vender |

Los números de PR identifican alcances. Conservar la evidencia del corte original aunque avance el calendario. Ejecutar cada reproducción antes y después, con SHA de código y datos, reloj, rol, resultado y restricciones. Separar implementación local, verificación de prueba y verificación operativa.

## Secuencia de entrega

1. **Contener antes de ampliar ventas.** PR01–PR02 para conocer qué realmente se ejecuta y evitar otro corte inválido. PR03–PR05 en paralelo para retirar recomendaciones ambiguas, marcadores ficticios y eventos sin vigencia. Evitar suspender ligas sanas. Si no se puede acreditar la plantilla de NBA, ocultar solo las props afectadas y conservar la consulta de equipos.
2. **Restaurar resultados y entrega.** PR06–PR08 sobre identidad y liquidación en orden. PR09–PR10 para entrega de cupones y avisos en paralelo con PR06. Operaciones puede comenzar T09 de inmediato. La venta asistida requiere haber verificado emisión y recuperación del pase, atención y trazabilidad de liquidaciones.
3. **Fiabilidad y experiencia.** Corregir reproducibilidad y validar recorridos por rol antes de dar por resueltos los flujos. Después terminar accesibilidad, borradores y documentación. T10 y T12 pueden investigarse en paralelo sin rehacer Inicio, Partido ni Equipo.

Cada PR debe incluir el fixture reducido que antes fallaba, pasar lint estricto de los archivos de producto, typecheck del paquete, pruebas focalizadas y comprobaciones de datos. Para UI, stories clara y oscura, teclado y 320, 375, 390 y 1440 px. Al cierre solicitado, ejecutar la batería completa secuencial en entorno limpio. Para los cambios de datos conservar el último artefacto bueno, comprobar lectura de la versión previa y revisar diferencias por liga. Para escrituras usar primero esquema aditivo, luego lector compatible, después escritor y finalmente conciliación. Conservar el historial y limitar las transiciones de sealed_picks a las autorizadas por los triggers. Cualquier operación real requiere autorización separada.

## Fase 0 · Contención y señal operativa

### T01 · PR01 · PL-01 y PL-02 · Hacer verificables los crons y la revisión

**Operación y web, 1–3 días.** Pedir al operador acceso de lectura a registros del host y correlacionar los seis avisos por hora y destino. Revisar `.github/workflows/{odds-refresh,app-crons,prod-smoke}.yml`, `apps/web/vercel.json`, `scripts/prod-smoke.mjs` y `apps/web/app/api/health/route.ts`. Elegir un orquestador por tarea y documentar quién lo sustituye. Registrar revisión del despliegue, hora del corte, duración, código de respuesta y conteos procesados, sin URLs privadas ni tokens. Separar éxito de publicación y ejecución posterior. Esperar una revisión compatible con el corte antes de llamar. Tratar un challenge sin evidencia de aplicación como inconcluso y alertar. Limitar reintentos a fallos transitorios y operaciones idempotentes.

**Aceptación y reversión.** Un servidor de prueba que responde 401, 503, timeout, HTML de challenge o revisión vieja debe impedir certificar éxito. HTTP 200 con contrato correcto y revisión esperada debe pasar. Repetir una invocación sin duplicar efectos. Comprobar dos ciclos programados y alertar si falta acuse durante una ventana programada más tolerancia acordada. Si aparecen duplicados, quitar el segundo disparador y mantener observabilidad. Sin migración. Correlacionar 503 sin DB con el registro de migraciones antes de autorizar cualquier cambio de esquema. El diagnóstico de la causa HTTP depende de logs conservados.

### T02 · PR02 · PL-03 · Publicar un conjunto coherente

**Ingesta, 1–2 días.** En `services/ingest/src/bzzoiro-expansion-cli.ts` rastrear la rama de Concacaf y la conservación de datos antiguos. Resolver logos mediante el registro propio o null, incluido el caso de conservación. Regenerar latest e índice juntos en entorno de prueba. En ambos workflows de datos ejecutar `check-data-integrity.mjs` y `check-prod-readiness.mjs` sobre el árbol candidato antes de publicar. Verificar la coherencia después de rebase. No excluir del validador la entrada infractora.

**Aceptación y reversión.** Fixture Tigres con URL externa y un equipo sin activo. Deben producir un recurso permitido o null en ambas representaciones. Inyectar un índice antiguo y exigir fallo antes de commit o hook. Verificar las dos compuertas sobre el artefacto resultante y cero dominios inválidos. Ante discrepancia conservar el paquete completo anterior y marcar el refresco incompleto. Sin migración.

### T05 · PR03 · PL-07 · Verificar identidad de jugador antes de recomendar

**Datos NBA y catálogo, 2–5 días.** Guardar en pruebas respuestas anonimizadas de dos equipos de un mismo evento. Verificar el filtro documentado y la pertenencia en `services/ingest/src/providers/bzzoiro-nba-rich.ts:1705,1879`. Rechazar respuestas sin prueba de equipo, liga o vigencia. Introducir identidad compuesta interna por jugador, equipo y evento con vigencia para traspasos. No enviar identificadores internos a DOM. Validar antes de escribir desde `us-snapshot-cli.ts`, y antes de construir candidatos en `apps/web/src/server/{team-profile,picks-catalog}.ts`. Conservar lectura de archivos antiguos, omitiendo candidatos ambiguos. Resolver el enlace con la misma fuente de plantilla de la página.

**Aceptación y reversión.** R2 con el mismo roster para dos equipos debe aislar el lote, conservar mercados de equipo y producir un aviso. Un traspaso con vigencias disjuntas y dos homónimos deben funcionar. Cero jugadores en ambos lados del mismo partido y cero enlaces 404 desde las props visibles. Comparar semillas válidas, descartes y enlaces rotos en dos cortes. Si cae cobertura sin verificación de identidad, mantener la familia cerrada hasta recuperar datos fiables. Sin migración de usuarios.

### T07 · PR04 · PL-09 · Preservar el estado desconocido

**UI y directo, 0.5–1.5 días.** Centralizar presentación de marcador y fase para HomeFilterBar, home-view-helpers, LeagueHubSidebar y MatchHeroAndRail. Usar la política de `isEffectiveLiveGame` con reloj y procedencia. Requerir ambos tantos finitos. Mostrar guion y aviso de demora si faltan, conservar 0–0 solo con dos valores explícitos. Sin cambiar el layout protegido.

**Aceptación y reversión.** Simular ausencia de clave, respuesta parcial, proveedor lento, dato viejo, descanso, 0–0 real y final. Inicio, hub y ficha deben coincidir en cada transición y recuperarse en el siguiente sondeo sin saltos ni pérdida de foco. Comprobar que la redacción de visitante persiste. Si hay discrepancias, volver a estado neutral sin números. Independiente de PR03.

### T06 · PR05 · PL-08 · Medir vigencia por evento

**Ingesta y salud, 2–4 días.** Coordinar con PR02. En `national-cli.ts`, `health/health-monitor.ts`, `packages/contracts/src/league-capabilities.ts`, `apps/web/src/server/data-health.ts` y selector de destacados, distinguir último intento, último dato válido y estado pendiente de confirmación. Fijar tolerancias por deporte, época y aplazamiento. Incluir actualización programada de selecciones cuando haya ventana y restaurar solo ligas con evidencia. Si el proveedor falla, conservar los finales y sacar citas vencidas de recomendaciones y destacado. Incorporar contador de pendientes fuera de ventana, edad de última observación y fuente por liga. Diferenciar archivo de cuotas vacío de ausente. Pasar la misma decisión de salud calculada en servidor al listado de `HomeClubView.tsx`, Explorar y destacados. Comprobar que Amistosos con 45 juegos y 472.8 h no reaparezca como vigente al cambiar de pestaña.

**Aceptación y reversión.** Reloj fijo en el corte de auditoría. Detectar los 37 candidatos de R2 sin convertirlos automáticamente en finales. En `adapters/bzzoiro-season.ts` tratar finished sin marcador y estado desconocido como pendientes de confirmación. Probar Saudi, UEFA Nations, amistoso, doble jornada, receso, aplazado y cambio de fecha. Al volver el proveedor, actualizar una sola cita y retirar el aviso. Monitorizar dos corridas incluidas las parciales. Campos nuevos opcionales para que el lector anterior tolere el reporte. Si hay falsos positivos volver al reporte previo y conservar la exclusión prudente de apuestas vencidas.

## Fase 1 · Resultado auditable y acceso pagado

### T03 · PR06 y PR07 · PL-04 y PL-05 · Contrato de resultado e identidad canónica

**Datos y DB, 3–7 días.** PR06 debe compartir esquema en `packages/contracts`, lector en `apps/web/src/server/settlement.ts` y productor en `services/ingest/src/pipeline.ts`. Admitir matches con tantos directos y games históricos, validar marcador, fecha y estado. Registrar entradas descartadas. Decidir con producto qué evidencia oficial corrige un final, incluidos penales y tiempo extra. No sobrescribir automáticamente dos resultados incompatibles. Separar error de archivo, conflicto y ausencia. Mantener el lector antiguo como compatibilidad.

PR07 debe conservar aliases de fuentes en `core-league-bzzoiro.ts`, `season-form-cli.ts` y adaptadores US. Basar la correspondencia en competencia, edición, ronda, participantes, identificador estable y horario con historial de reprogramación. Si hace falta persistencia, tabla aditiva de alias por fuente y edición con clave única, importación repetible y simulación de solo lectura. No reconciliar únicamente por nombre y fecha. Comparar resultados previstos con el sistema actual sin escribir liquidaciones.

**Aceptación y reversión.** Ejecutar el escritor real en fixture temporal y leer su salida. R1 debe explicar el 100 % de filas válidas mediante resolución, cuarentena explícita o conflicto trazable y no perder las claves históricas. Probar ida y vuelta MX, 10 LaLiga, NBA/NHL, doble MLB, reprogramación y 6–1 frente a 5–1. Medir pendientes por edad y colisiones antes y después. Activar por liga tras revisar discrepancias. Ante una liquidación incompatible detener escritura, volver al lector anterior y conservar aliases para investigar. No relanzar históricos sin aprobación.

### T04 · PR08 · PL-06 y PL-16 · Conectar estadística final y limitar el barrido

**Backend, 2–5 días tras PR06.** En `api/cron/settle-picks/route.ts`, `settlement.ts` y adaptador de estadísticas de partido resolver mapas de finales verificados por ID canónico para los mercados admitidos. Mantener pendientes con causa y próxima revisión cuando falte evidencia. Procesar por cursor estable en lotes SQL de 40 o menos. Separar fallos en captura de cierre, registro de resultado, actualización y aviso. Evitar que dos ejecutores reclamen la misma transición.

**Aceptación y reversión.** Invocar el handler de prueba con estadísticas ausentes, después completas y duplicadas. Validar simple, parlay parcial, córners, tiros, push, anulado y jugador sin minutos. Probar 81 pendientes y dos trabajadores. Una decisión auditable por selección y cero duplicados. Medir pendientes sin stats, edad y duración. Si falla la nueva fuente, detener solo esos mercados y mantener el registro original. Coordinar deduplicación con T08.

### T08 · PR09 y PR10 · PL-10 y PL-12 · Separar confirmación y entrega

**Backend, DB y consola, 3–6 días.** PR09 en `packages/db/src/{schema,market-alerts}.ts`, servicio de aprobación, `pick-results.ts` y `transfer-emails.ts`. Revisar primero las reservas de correo y claves de deduplicación existentes. Si no cubren el caso, crear una cola transaccional en PostgreSQL con unicidad por evento, destinatario y canal, estado, contador, próximo intento y referencia de proveedor. Guardar intención con el cambio de estado, sin copiar datos sensibles a logs. Reintentar con límite y reclamación atómica. Un emisor sin proveedor no debe marcar sent. No duplicar reservas de renovación. PR10 en AdminPaymentsCouponsSection y ruta de aprobación debe distinguir aprobado, entrega pendiente, aceptado y fallo. Permitir recuperar el mismo cupón con autorización y auditoría.

**Aceptación y reversión.** Adaptador falso con excepción, aceptación sin ID, caída posterior al envío y segundo intento. La aprobación repetida devuelve 200 con alreadyApproved y el canje del último cupo admite un solo ganador. Añadir carrera de dos aprobaciones en conexiones independientes. Deben conservar un cupón y un aviso lógico. La cuenta debe poder canjear después de recuperar el envío. Verificar latencia y edad máxima de cola, fallos y duplicados. Desplegar esquema compatible antes del productor, habilitar consumidor en modo simulación y después entrega controlada. Si suben duplicados, pausar consumidor, mantener intenciones y conciliarlas con IDs existentes antes de reanudar.

### T09 · Operación y PR11 · PL-11 y PL-17 · Validar atención y facturación

**Responsable comercial y operaciones, 1–3 días si es manual, 4–8 adicionales si se automatiza.** Confirmar identidad y canal de soporte con el titular. Verificar recepción en entorno autorizado con buzón sumidero y revisar registros de correo con DNS y proveedor. No confundir envío de Resend con entrada. En `app/legal/{privacidad,terminos}`, `app/precio`, `src/server/json-ld.tsx` y cuenta indicar canal real, plazo y tratamiento de incidencias aprobados. Decidir si CFDI será manual con folio y seguimiento o integrado con `src/server/billing/cfdi.ts`. No activar un proveedor por defecto. Para automatizar, diseñar registro idempotente por pago, acceso solo al titular, retención mínima y adaptador simulado.

**Aceptación y reversión.** Pedido ficticio aprobado, solicitud válida, dato fiscal inválido, repetición, rechazo y recuperación. La interfaz y mensajes deben reflejar el estado real y el operador poder ubicar la solicitud sin datos sensibles en logs. Probar etiquetas y canal en móvil. Si falla la integración, volver al canal manual comprobado, conservar folios y ajustar la oferta. No publicar una promesa sin responsable y procedimiento.

## Fase 2 · Calidad de entrega y experiencia

### T10 · PR12 · PL-13 · Objetivos táctiles

**UI, 0.5–2 días.** Revisar la miga y enlaces de clubes en MatchHeroAndRail, primitivas compartidas y hoja de partido. Extender hitbox sin cambiar jerarquía ni solapar otros enlaces. Comprobar puntos a 20 px del centro con elementFromPoint y activación real. Medir 320, 375, 390 y 1440 px, ambos temas, zoom y teclado. Aceptar cuando cada control móvil dispone de 44 × 44 px utilizables, sin desborde global ni cambio de layout. Revertir la regla local si invade otro objetivo. No rediseñar Equipo.

### T11 · PR13 · PL-14 · Política de borrador

**Producto y UI, 0.5–2 días.** Decidir si se guarda solo durante la pestaña. En `platform-provider.tsx` y el constructor, si se conserva, persistir identificadores mínimos con caducidad por usuario y revalidar hora, acceso, conflicto y precio al hidratar. Al cambiar de cuenta, cerrar sesión o sellar, limpiar el borrador. Si se elige comportamiento efímero, avisarlo antes de abandonar. Nunca restaurar automáticamente una apuesta sellada.

**Aceptación.** Reproducir dos piernas, recarga, vuelta atrás, segundo usuario, evento empezado y cambio de cuota. Se conserva solo lo autorizado o se anticipa la pérdida. Medir restauraciones rechazadas sin identificar usuarios. Reversión a borrador en memoria con texto explícito, sin despliegue de DB.

### T12 · PR14 · PL-15 · Presupuesto, estructura y documentación

**Web y documentación, 1–3 días.** Repetir R3 en next start sin herramientas beta y medir nodos, bytes, tiempo de interacción y estabilidad en Inicio, Picks y ficha. Si persiste exceso aplicar paginación y render diferido solo bajo el primer pliegue. Mantener RSC y separación de sesión. Extraer primero el lector de resultados y validadores específicos de mercado de módulos grandes al tocar T03 y T04, sin cambiar sus exportaciones. Evitar refactorizar todo el catálogo simultáneamente. Sincronizar ROUTE_MAP, FEATURE_MAP y PROJECT_STATE con los contratos y commit de referencia. Añadir detección de rutas sin ficha al CI.

**Aceptación.** Listas con menos de 1,500 nodos en build representativo o excepción explícitamente aprobada, shell bajo su guardia de 480 KB, scroll y foco restaurados y cero rutas de producto sin inventario. Comparar tres muestras por viewport y volver al render anterior si se pierde contenido o surge CLS. Sin migración.

### T13 · PR15 · PL-18, PL-22 y PL-24 · Recuperar una señal estable de pruebas

**Tooling, 0.5–1.5 días.** Puede adelantarse a fase 0. Separar en `packages/sports-assets/tests/sports-assets.test.ts` una muestra fija y amplia de registro de la comprobación de todos los participantes realmente presentes. Probar una Final de dos clubes y una temporada completa, con un club desconocido que sí deba fallar. No limitarse a bajar el umbral a 98. En `apps/web/tests/compare-and-search.test.ts` sustituir la fecha NHL como supuesto de actividad universal por fixtures con Champions finalizada y con un próximo encuentro. Aceptar que la primera quede fuera y la segunda entre dentro de 30 días. Probar también día 31, estado en vivo y borde de medianoche. En `packages/tokens/package.json` y guía de inicio definir la precondición del generador y verificar instalación limpia con Node 22 de CI y versión local.

**Aceptación.** /login carga a la primera sin archivos generados previos, las pruebas detectan una clave ausente y no fallan al reducirse la jornada. Repetir la ejecución raíz con y sin paralelismo. No cambiar datos de calendario para satisfacer un test. Revertir cambios de herramienta por separado del registro. Sin migración.

### T14 · PR16 y PR17 · PL-19 y PL-20 · Aislar el salto y la hidratación

**Web y QA, 2–4 días.** PR16, instrumentar solo en pruebas `ola8-cwv-integrity.spec.ts:116–160,460` para capturar nodo, contenedores y rectángulos de layout-shift. Comparar primer HTML, hidratación y ampliación del shell de `/app/parlays`. Reservar espacio estable para el bloque causal sin ocultar contenido. PR17, aislar el error de `adr055-picks-atomic-kit.spec.ts:293–362` por URL y fase, comparar SSR con primer render controlando reloj, tema, zona, viewport y estado de directo. Examinar carga de shell, bridge y ficha antes de cambiar un componente. No suprimir errores de hidratación ni relajar aserciones.

**Aceptación y reversión.** Ejecutar los dos casos de COBERTURA cinco veces con un trabajador y cinco con concurrencia normal, con y sin caché, medir también móvil. CLS ≤ 0.02 en cada recorrido y cero #418, errores de página o 5xx. Revertir la modificación localizada ante pérdida de foco, navegación o rendimiento. Conservar diagnósticos sin datos de usuario.

### T15 · PR18 · PL-21 · Hacer visible la degradación de noticias

**Integraciones, 1–2 días.** En `espn-news.ts` contrastar con registros de salida autorizados del host. Distinguir respuesta denegada, timeout y ausencia editorial, respetar restricciones del proveedor y evitar insistir ante 403. Limitar antigüedad de caché y etiquetar última actualización o vacío recuperable. Medir respuestas por estado y edad sin guardar URLs sensibles.

**Aceptación.** Servidor falso devuelve 200, 403, timeout y recuperación. Probar con y sin caché, reloj vencido y solicitudes simultáneas. Mostrar solo material todavía válido y recuperarse sin recargar toda la app. Si el origen sigue rechazando, retirar el módulo degradado sin bloquear la ficha. No se necesita migración.

### T16 · PR19 · PL-23 y PL-05 · Mantener el cuadro entre rondas

**Datos y web, 1–3 días.** Ejecutar tras definir la identidad en PR06–07, en paralelo con T04. En `season-form-cli.ts`, `standings-brackets.ts:326–411` y `standings-brackets-pure.ts` conservar fase y ronda precisas por edición y eliminatoria aunque la fuente secundaria solo diga Liguilla. Aceptar archivos antiguos, usar tablas de correspondencia verificables y dejar sin clasificar lo ambiguo. No asignar una ronda solo por fecha. No reconstruir o cambiar el layout de Equipo.

**Aceptación.** Fixture secuencial del 10 al 11 de diciembre con cuatro partidos de semifinales y dos de final. Al reducir latest a la final, el cuadro sigue mostrando semifinales y final, sin duplicados y con global correcto. Probar otra edición para evitar cruces de temporada. Ejecutar standings-brackets.test.ts y comparar rondas por liga antes de publicar. Ante duplicados recuperar el índice anterior y mostrar cobertura parcial.

## Fase 3 · Comprobar las condiciones de venta

### T17 · PR20 · PL-10, PL-12 y PL-14 · Verificar sesiones de prueba

**QA y web, 2–4 jornadas.** Preparar en paralelo con T08 y cerrar tras T11. En apps/web/e2e/fixtures.ts y beta1-transfers-coupons.spec.ts separar el simulador beta de sesiones reales de prueba con Better Auth, reloj controlado, dos socios, administrador, DB aislada y correo interceptado. Probar alta y enlace vencido, reenvío, reanudación de onboarding, vencimiento del pase con Atrás y recarga y sesión expirada al guardar. Comprobar redacción en SSR, JSON y memoria. Alternar dos cuentas en la misma pestaña tras paginar más de 40 avisos y bloquear, y verificar que no se compartan notificaciones ni borradores. Ensayar solicitud, aprobación, caída del emisor, recuperación del mismo cupón, canje y nueva sesión. Exigir un único pase y cero operaciones ajenas. Aislar las cuentas de prueba al terminar y detener la salida ante cualquier fuga.

### T18 · PR21 · PL-01, PL-02, PL-04, PL-10 y PL-16 · Recuperación y salida

**Operación y DB, 1–3 jornadas más observación.** Antes de cambiar el esquema cotejar en lectura los 29 SQL y journal hasta 0028 con objetos instalados. Probar instalación y actualización en PostgreSQL desechable, paridad PGlite, triggers y lectura anterior. Verificar restauración en copia aislada. Orden de despliegue propuesto de esquema aditivo a lector compatible, simulación, escritor limitado y consumidor. Revertir consumidores y escritores primero, conservando acuses y datos. Sin evidencia de paridad mantener desactivadas las nuevas escrituras.

Para recomendar venta exigir dos ciclos con SHA y acuses correctos, dos cortes sin recomendaciones contradictorias, ninguna doble liquidación, pendientes con causa y próxima revisión, T17 completo, atención y facturación acreditadas y cero fallos de los casos auditados. Registrar motivo, riesgo y responsable de cada omisión. Una comprobación bloqueada permanece pendiente. Retirar temporalmente prestaciones opcionales no acreditadas y comprobar que no se anuncien.

## Orden de trabajo y cierre

Los números de PR son identificadores de alcance, no PRs ya creados. Orden recomendado de integración por dependencia y riesgo.

- Operación puede comenzar PR01 y verificar T09 mientras datos prepara PR02, PR03 y PR05. UI puede trabajar PR04 de forma independiente. Adelantar PR15 para separar fallos de fixtures de regresiones.
- Integrar PR06 y luego PR07 antes de activar PR08 o PR19. PR09 precede a PR10 y se coordina con PR08. PR11 depende del canal comercial elegido.
- Ejecutar PR16 y PR17 sobre una línea base que ya compile. PR12 y PR13 tienen pruebas separadas. Cerrar con PR14 y revisión de las 57 rutas.
- Decisiones del responsable de producto pendientes sobre calendario de crons, autoridad para corregir finales, política de borrador, emisión fiscal y canal de atención. Para vender, conservar evidencia de una activación de prueba, recuperación de correo, conciliación de resultados, ausencia de recomendaciones contradictorias y señal inequívoca del despliegue.

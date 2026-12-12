# Auditoría de PitchLab · 11 de diciembre de 2026

[Alcance, pruebas y reproducción](COBERTURA.md) · [Tareas, dependencias y reversión](PLAN.md)

> Este documento conserva la evidencia anterior a la implementación. El [avance local y las comprobaciones posteriores](PLAN.md#avance-local-del-11-de-diciembre) se registran por separado.

## Dictamen ejecutivo

**Recomiendo condicionar la venta general a que se pueda demostrar un ciclo completo de datos, liquidación y acceso pagado.** La web pública responde, el visitante sin sesión es redirigido y hay evidencia favorable sobre permisos, cálculo, bloqueo social, aprobación repetida y canje concurrente en pruebas. La evidencia operativa aún permite publicar datos inválidos, mostrar recomendaciones contradictorias y perder señales de fallo.

| Decisión | Evidencia que importa | Salida exigible |
|---|---|---|
| Contener primero el riesgo de informar mal | 45 semillas NBA para dos nombres repetidos en cinco equipos, 37 citas vencidas y 0–0 sin goles recibidos | Retirar solo la recomendación ambigua y distinguir desconocido de cero |
| Verificar el servicio completo | Seis avisos de cron en tres ejecuciones verdes y un smoke inconcluso | Acuse por trabajo, revisión servida y edad real por liga |
| Proteger resultados | 7,620 claves ausentes al cruzar temporada y lector real, un marcador en conflicto | Conciliación explicable por ID y evidencia final suficiente antes de liquidar |
| Cerrar el circuito comercial | Un aviso de envío puede sobrevivir al fallo de correo | Pedido de prueba hasta acceso verificable, reintento y atención operativa |

No se encontró evidencia para cuantificar pérdidas reales, pagos fallidos ni exposición de cuentas. Los fallos de la copia auditada se distinguen de la observación anónima en producción. Los datos personales y las credenciales se excluyeron de los artefactos.

**Balance de cierre.** 24 hallazgos, 11 de severidad alta. Se inventariaron 57 páginas, 92 archivos de API y 57 ligas. Typecheck, lint y ambas compilaciones pasaron. Vitest sumó 2,372 casos aprobados, 3 fallidos y 40 omitidos al completar por paquetes lo que detuvo la prueba raíz. Playwright registró 91 aprobados, 2 fallidos y 3 omitidos. Los scripts de control dieron 38 de 39. La [matriz](COBERTURA.md) distingue los fallos reproducibles, los intermitentes y los límites de cada medición.

## Estado verificable

- **Corte reproducible** del 11 de diciembre de 2026 en Windows, zona America/Mexico_City. Rama local `main`, HEAD `b968d77c524344e44d873b482bf4b40f76da8a17` (21:21:53 UTC), igual a `git ls-remote origin main` al iniciar y de nuevo a las 22:21 UTC. Sin cambios rastreados al inicio. Había recursos de diseño sin rastrear que quedaron fuera del análisis. Sin merge, pull, push ni cambio de rama.
- **Código y operación**. [CI 48421108221](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48421108221) pasó para `8fc9cbb2` del 9 de diciembre tras un fallo anterior en otra revisión. Diez commits de datos separan esa evidencia de HEAD. [Snapshot 48877716256](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48877716256) arrancó a las 21:17:50 UTC y publicó el corte. El estado de Vercel en GitHub para HEAD era success a las 21:26:05 UTC. Sin PR abierto al consultar.
- **Producción**. [Salud pública](https://pitchlab.mx/api/health) devolvió HTTP 200 con `ok=true`, servicio pitchlab-web y runtime vercel. No devuelve SHA. La lista GitHub Deployments consultada estaba vacía. HEAD es **candidato desplegado**, no se pudo certificar la revisión que resolvió cada petición ni leer las variables del host. Las páginas públicas se midieron aparte. No se usaron cuentas reales, destinos de correo, pagos ni consultas privadas.
- **Criterio**. Alta significa que puede cambiar el dato, la liquidación, la entrega de un pase o el control de publicación. Media afecta diagnóstico, continuidad o una tarea con alternativa. Baja afecta mantenimiento o pulido. La confianza describe el hecho reproducido. Donde solo hay un riesgo, se explicita la condición. Las cantidades son del corte, sin inferir usuarios afectados, pérdidas ni incidentes reales a partir de fixtures.

## Catálogo de hallazgos

### PL-01 · Alta · Los refrescos de momios ocultan fallos de dos crons

**Operación, Actions, cuenta de servicio.** Consultar con `gh run view <id> --log` los pasos finales de [48775180230](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48775180230), [48794109155](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48794109155) y [48831458943](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48831458943), iniciadas a las 11:39, 13:39 y 17:00 UTC. Buscar «no respondió 200». Se esperaban acuses verificables para liquidación y alertas. En las tres hay aviso para ambos y conclusión global exitosa. `.github/workflows/odds-refresh.yml:186–198` consume el fallo de curl con echo. Alta confianza en la ocultación. Los mensajes no identifican el código HTTP ni distinguen transporte, autenticación y aplicación. Tampoco prueban que ningún cron alternativo haya corrido. Riesgo de pasar horas sin actualizar resultados o avisos. El hook puede adelantarse al despliegue del mismo corte. Ver T01 y PL-02.

### PL-02 · Alta · La señal de disponibilidad no acredita la revisión ni la frescura

**Producción, visitante y CI.** Abrir health y el [smoke 48879147765](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48879147765) de las 21:26 UTC. Se esperaba una prueba concluyente de páginas en el nuevo despliegue. Hubo respuesta pública en navegador pero el smoke exitoso quedó inconcluso ante la protección perimetral. `scripts/prod-smoke.mjs:32–36,92–95` permite terminar bien si no se exige el modo estricto. `.github/workflows/app-crons.yml:38–48` depende de dos variables ausentes del inventario de repositorio. Corridas 48740599129 y 48736906215 omitidas. El calendario de Vercel existe en código, falta su historial. Alta confianza en el hueco de observabilidad. No se deduce caída. Ver T01.

### PL-03 · Alta · El corte publicado incumple dos controles de datos

**Checkout, operador.** Ejecutar `node scripts/check-data-integrity.mjs` y `node scripts/check-prod-readiness.mjs`. Ambos debían aceptar los datos publicados. Ambos señalan el logo externo de Tigres en `data/snapshots/concacaf-champions/latest.json`, `games[0].away.logoUrl`, y su réplica en `data/snapshots/shell-index.json`. Dominio a.espncdn.com, encuentro del 31 de mayo. Ya estaba en `517decf5`. Son dos ubicaciones de un mismo defecto. Alta confianza. La comprobación vive en `.github/workflows/ci.yml:46–50` pero falta antes del commit de datos. Revisar también `services/ingest/src/bzzoiro-expansion-cli.ts:1156–1167`. El origen histórico preciso del logo queda abierto. Impacta la siguiente CI y la portabilidad, sin evidencia de que el navegador lo solicitara. Ver T02.

### PL-04 · Alta · El lector de resultados omite el contrato de temporada

**Local, proceso de liquidación.** Ejecutar la receta R1 de [cobertura](COBERTURA.md). Se esperaba resolver cada resultado de temporada válido por ID, conservar históricos y distinguir correcciones. En 47 archivos con 9,179 filas, 7,620 búsquedas exactas fallaron en el mapa combinado de 39,063 claves. De las demás, una difirió. En Coupe de France, partido Reipertswiller–Sundhoffen del 28 de noviembre, el archivo de temporada marca 6–1 y el lector devuelve 5–1 con observación de las 18:41:58 UTC. No se adjudica aquí el marcador oficial.

`services/ingest/src/pipeline.ts:545–600` escribe `matches[]` con `homeScore/awayScore`. `apps/web/src/server/settlement.ts:77–172` interpreta temporada como `games[]` con estado y resultado. Las consultas de líneas y piernas usan el ID exacto (863, 963). La prueba de `apps/web/tests/settlement-parlays.test.ts:94–123` no valida el ciclo real del escritor. Alta confianza. Un partido fuera de latest e histórico o con otra identidad puede dejar picks pendientes o mantener una observación obsoleta. **7,620 no mide apuestas ni personas**. Ver T03 y PL-05.

### PL-05 · Alta · La misma cita deportiva cambia de identidad entre fuentes

**Local, ingesta y liquidación.** Comparar latest y season-results por fecha UTC y equipos, solo como diagnóstico. Cruz Azul–Guadalajara de la ida figura como `mx-2026-lg-cruz-azul-chivas-bz656724` y `mx-2026-lg-cruz-azul-chivas-401938871`. Marcador 2–1 en ambos. En la muestra coinciden los tantos pero difieren las claves de 1 encuentro MX, 13 NBA y 11 NHL. LaLiga sí conserva 10/10 claves comunes de finales en la ventana. Se esperaba continuidad aun al enriquecer con otra fuente. `services/ingest/src/season-form-cli.ts:108–136,196–295` vuelve a obtener resultados de fuentes distintas, y el conservador de IDs del ingest principal no garantiza la misma clave en todos los productos. Alta confianza en la divergencia, impacto individual por determinar. En MLB la fecha y los equipos pueden repetirse en una doble cartelera. Ver T03.

### PL-06 · Alta · Faltan estadísticas finales en la ejecución ordinaria de liquidación

**Local, servicio.** Seguir `apps/web/app/api/cron/settle-picks/route.ts:17` hasta `apps/web/src/server/settlement.ts:421–457,705,781,877,994`. El cron entrega la hora, no el mapa opcional de estadísticas. Probar el mismo total de córners con y sin estadísticas. Con evidencia suficiente se obtuvo `won`, sin ella `null`. Devolver pendiente si falta evidencia es prudente. El defecto es que la ruta ordinaria no conecta la evidencia al evaluador. Alta confianza en ese camino. Riesgo para selecciones simples y parlays que dependen de algo más que goles o puntos. Falta cuantificar las realmente selladas. Ver T04.

### PL-07 · Alta · Las props NBA sitúan a los mismos jugadores en ambos equipos

**Ingesta y navegador local, socio beta.** Abrir `/app/props`, filtrar los enlaces de perfil de Bucks contra Grizzlies y seguir el primero de Memphis. Se esperaba una plantilla verificable por encuentro y una ficha funcional. Se vieron enlaces para un mismo jugador en ambos lados y la primera ficha devolvió HTTP 404. Como control, la primera ficha de la plantilla de Elche devolvió 200. La pantalla anunciaba 120 props calibradas, 79 NBA. No se infiere que las 79 sean erróneas.

En `data/snapshots/nba/player-props.json`, 45 semillas, 2 nombres distintos, 5 equipos por nombre y una única combinación de últimos diez valores y minutos para puntos por nombre. Reproducir con R2. `services/ingest/src/providers/bzzoiro-nba-rich.ts:1705–1713,1879–1935` pide el roster por team_id y asigna el equipo del bucle a cada semilla. No exige demostrar pertenencia en esa unión. `apps/web/src/server/picks-catalog.ts:1675–1678` además indexa candidatos por slug de jugador. Alta confianza en la contradicción. Que el proveedor ignore el filtro es una hipótesis que exige respuestas originales. Impacta la credibilidad de la recomendación y el acceso a evidencia. Ver T05.

### PL-08 · Alta · Fechas vencidas se siguen ofreciendo como próximas

**Archivos, Actions y local, socio beta.** Comparar `startTime` y `status` de latest con las 21:20:55 UTC y visitar `/app/amistosos` y `/app/saudi-pro-league`. Se esperaban resultados, aplazamientos o un estado sin actualización. Siguen programados 37 encuentros de hace más de seis horas. Amistosos aporta 19, Nations de Concacaf 9, Nations de UEFA 4 y Saudi 5. Inicio de liga destaca Inglaterra–Ucrania del 5 de diciembre en Amistosos. En Saudi se destaca un partido de las 08:50 del día, ya pasado. Dos [contrastes externos](COBERTURA.md#contrastes) muestran partidos terminados. El agregado Tier 2 admite Saudi aunque haya partidos vencidos. El hub de Amistosos se puede abrir directamente.

`services/ingest/src/health/health-monitor.ts:89–135` mide edad del archivo Tier 2. `packages/contracts/src/league-capabilities.ts:793,909` y `apps/web/src/server/data-health.ts:514–535` gobiernan clasificación y recuento, sin garantizar vigencia de cada cita. Existe `national:snapshot` en `services/ingest/package.json`, sin invocación ordinaria identificada en los workflows. Una publicación parcial con índice actualizado puede conservar fechas antiguas. El adaptador de temporada presenta otro riesgo relacionado. Con ambos tantos nulos, al ejecutar `mapBzzoiroStatus` en `services/ingest/src/adapters/bzzoiro-season.ts:93–101`, finished se convirtió en scheduled y unknown en in_progress. Postponed sí se conservó. No se atribuyen las 37 citas a ese adaptador sin respuestas originales. La navegación móvil mostró Amistosos en Explorar. En `packages/ui/src/platform/club/home/HomeClubView.tsx:611,646` el filtro recibe señal positiva sin edad. La función real `isLeagueHealthyForUi('amistosos', {hasValidSnapshot:true, gamesCount:45})` dio true y con `snapshotAgeHours:472.8` dio false. Alta confianza en el desfase, media en la causa específica por torneo. Ver T06.

### PL-09 · Alta · Un marcador desconocido se presenta como empate

**Local sin clave de directo, socio beta.** Abrir Inicio, observar Tendencias y comparar la lista, ficha y `GET /api/live/scoreboard`. Para Elche–Sevilla, Auxerre–Toulouse y Hamburger–Schalke, la franja mostraba 0 - 0. La lista tenía guion. La respuesta 200 comunicaba que el marcador no estaba configurado, sin fecha de captura y sin goles, con fase scheduled en la muestra. La ficha móvil de Elche indicaba Inicio a las 14:00 aunque el snapshot lo marcaba en curso. Se esperaba un estado desconocido homogéneo, distinguible de dos ceros reales.

`packages/ui/src/platform/club/home/home-view-helpers.ts:126` permite actividad por snapshot. `HomeFilterBar.tsx:140` sustituye un texto ausente por 0 - 0. Revisar también `LeagueHubSidebar.tsx:139` y `MatchHeroAndRail.tsx:169`. Alta confianza en ausencia de fuente. No se observó un partido autenticado en producción. Ver T07.

### PL-10 · Alta · La confirmación de SPEI puede anunciar un cupón que no salió

**Código, administrador y comprador.** Seguir la aprobación en `apps/web/app/api/admin/transfers/[id]/approve/route.ts:71–105`, el envío en `apps/web/src/server/transfer-emails.ts:130–166` y el aviso de éxito en `packages/ui/src/platform/club/AdminPaymentsCouponsSection.tsx:615–635`. La transferencia y el cupón se confirman antes del correo. El despacho captura y registra el error, y la vista interpreta éxito HTTP como envío. `apps/web/src/server/mailer.ts:95–107` selecciona el adaptador de consola si falta RESEND_API_KEY. Se esperaba separar aprobación, aceptación por el proveedor y entrega. Alta confianza en la ruta estática. No se provocó un fallo real. El cupón se puede recuperar manualmente, pero un cliente puede quedarse esperando. La prueba confirma que una segunda aprobación secuencial no reenvía el correo. Falta verificar dos aprobaciones simultáneas y recuperar un envío fallido. Ver T08.

### PL-11 · Media · El soporte y las declaraciones públicas requieren verificación operativa

**Producción, visitante.** Revisar Términos, Privacidad, Precio y los registros del dominio. La forma de contacto remite al dominio propio. La zona consultada no mostraba MX. `Resolve-DnsName pitchlab.mx -Type MX` devolvió SOA, sin intercambiador explícito. Esto no prueba imposibilidad de entrega. Las páginas muestran la identificación genérica de respaldo de `apps/web/app/legal/terminos/page.tsx:27–33` y `apps/web/app/legal/privacidad/page.tsx:39–48`. Se esperaba identificar el canal operativo y poder acreditar las promesas de atención y facturación. Sin evidencia de recepción, configuración fiscal activa o validación del texto por el responsable. Alta confianza en las observaciones, incertidumbre sobre el servicio. No es un dictamen legal. Ver T09.

### PL-12 · Media · Una liquidación confirmada puede perder su aviso

**Código, socio.** Seguir `apps/web/src/server/pick-results.ts:152–175` y la selección de pendientes de `settlement.ts:789–814`. Tras persistir el resultado se intenta notificar. Una excepción se registra y la próxima búsqueda de pendientes puede excluir el pick liquidado. Se esperaba una intención recuperable y deduplicada. La idempotencia de una inserción repetida no garantiza que el primer intento fallido se vuelva a ejecutar. Riesgo de historial incompleto, independiente del fallo del cron de PL-01. Confianza media hasta inyectar un fallo controlado. Ver T08.

### PL-13 · Media · Controles móviles por debajo del mínimo del proyecto

**Local, socio beta, 375 × 812, claro.** En la ficha de Elche–Sevilla medir rectángulos de enlaces con getBoundingClientRect. Inicio 49 × 19, LaLiga 60 × 19, equipo local 66 × 19 y visitante 76 × 19 px. El encabezado de jornada midió 148 × 20. Objetivo interno de 44 × 44. La captura visual mostró navegación y escudos legibles sin desborde global. La medición del enlace no demuestra que un pseudo-elemento no extienda la zona, por lo que se requiere verificar el área pulsable. En escritorio también hay navegación de 32 px y cierre de diálogo de 36 px. Alta confianza en los rectángulos. No se declara incumplimiento formal de WCAG. Ver T10.

### PL-14 · Media · El borrador del parlay desaparece al recargar

**Local, socio beta, escritorio.** Abrir `/app/parlays`, pasar de tres a dos selecciones de riesgo medio, cargar al boleto y recargar la misma URL. El aviso confirmó dos selecciones y se mostró el cálculo combinado. Después apareció «Tu boleto combinado está vacío» y el generador volvió a tres. `packages/ui/src/platform/platform-provider.tsx:380,1039–1106` mantiene las piernas en memoria. Alta confianza en beta. No se selló el boleto ni se perdió un registro persistido. Producto debe decidir entre conservar un borrador aislado y advertir que es efímero. Ver T11.

### PL-15 · Baja · El presupuesto de DOM y el mapa de rutas necesitan medición repetible

**Local, socio beta y revisión.** Contar elementos tras hidratación con R3. Inicio alcanzó 1,620 en escritorio y 1,573 en móvil, ante la meta de menos de 1,500. Partido alcanzó 2,488 y equipo 1,625 en escritorio. Los conteos incluyen herramientas de desarrollo y no prueban regresión en producción. Adicionalmente, el mapa no enumera literalmente Notificaciones, el preset de avatar ni las dos rutas de bloqueo. PROJECT_STATE aún encabeza la rama de rendimiento del 9 de diciembre ya integrada. Alta confianza en el inventario, media en el riesgo de coste de render. Ver T12.

### PL-16 · Alta · El barrido de liquidación puede agotar recursos y perder diagnósticos

**Código, proceso de servicio.** Seguir `apps/web/src/server/settlement.ts:789–814,957,1027`. Se esperaba avance acotado, indicadores de error por etapa y recuperación después de una interrupción. Se seleccionan todos los pendientes con inicio pasado sin límite SQL, y hay capturas que convierten fallos en cero o undefined al calcular cierres, registrar resultados o despachar callbacks. La carga del mapa de archivos sola tomó 7.266 segundos en una medición local. No extrapolar ese tiempo al host. Alta confianza en la consulta y el tratamiento de errores. La saturación depende del volumen y no se demostró en producción. Puede agravar PL-01, PL-04 y PL-12. Ver T04.

### PL-17 · Media · El camino automatizado para CFDI queda incompleto

**Producción pública y código, comprador.** Abrir Precio, buscar `stampInvoice(` y `buildPaseTotalInvoice(` en el producto y revisar `apps/web/src/server/billing/cfdi.ts:84–150`. Hay construcción y timbrado en el adaptador y referencias en pruebas. No se encontró llamada de negocio ni ruta de emisión en las 92 API inventariadas. La página promete factura disponible. No hay evidencia para descartar un proceso manual externo. Alta confianza en la falta de integración en este checkout. Para el comprador se necesita una solicitud y seguimiento verificables. Ver T09.

### PL-18 · Media · La prueba de escudos falla con una final de dos clubes

**Local, desarrollo y CI potencial.** Ejecutar `pnpm test`. La suite corta en `packages/sports-assets/tests/sports-assets.test.ts:102–131`. Verifica correctamente cada clave de la muestra, después exige al menos 100 clubes del calendario actual. Solo hay 98 distintos sumados por liga. Bundesliga 18, LaLiga 20, Liga MX 2, Ligue 1 18, Premier 20, Serie A 20. La ventana de Liga MX contiene solo la Final. El umbral confunde tamaño de jornada y cobertura del registro. Alta confianza. No indica que falten dos logos. Ver T13.

### PL-19 · Media · Parlays desplaza contenido en las tres ejecuciones de escritorio

**Build local, Chromium 1440 × 900, beta.** Ejecutar `apps/web/e2e/ola8-cwv-integrity.spec.ts:488`. En /app/parlays el desplazamiento acumulado (CLS) debía ser como máximo 0.02 según el presupuesto propio. Se midió 0.0374 en la batería y 0.0374 y 0.0315 en las repeticiones aisladas. Un evento en cada medición. Alta confianza en la regresión frente al umbral. El observador de la prueba conserva valores y tiempos pero no el nodo causal. No se ha demostrado que PL-14 tenga la misma causa. Ver T14.

### PL-20 · Media · Diferencia de hidratación intermitente en el recorrido a Partido

**Build local, Chromium escritorio, beta.** En `apps/web/e2e/adr055-picks-atomic-kit.spec.ts:293–362` abrir Inicio, navegar a ficha, recorrer pestañas y revisar errores de la página. La aserción de errores de servidor pasó. La de errores de página recibió React #418 con argumento HTML. El caso pasó en ambos reintentos con un trabajador. Confianza alta en 1 fallo de 3, baja en la causa. El listener abarca la navegación, por lo que no identifica un componente específico. Riesgo de reconstrucción del árbol y pérdida de interacción, sin demostrar fallo permanente. Ver T14.

### PL-21 · Media · Noticias devuelve 403 y recurre a caché o vacío

**Build local, proceso web.** Contar eventos `news_feed_fetch_failed` en la ejecución completa E2E. Hubo 41 con HTTP 403, entre otros en Liga MX y Premier. Son eventos de registro, no 41 ligas ni 41 usuarios. Se esperaba información reciente o una indicación inequívoca de indisponibilidad. `apps/web/src/server/espn-news.ts:311,368–371` registra el fallo y devuelve cached o null. Confianza alta en el fallo observado, sin prueba del motivo ni del comportamiento del proveedor desde el host productivo. Ver T15.

### PL-22 · Baja · El arranque en frío depende de CSS generado

**Local, desarrollador.** Tras instalar dependencias e iniciar Next aislado, la primera consulta a /login respondió 500 en unos 11 s por falta de `@pitchlab/tokens/tokens.css`. El destino compilado de `packages/tokens/package.json` se materializó al ejecutar `pnpm --filter @pitchlab/tokens typecheck`. Volver a solicitar la ruta permitió entrar. Alta confianza en esa recuperación. No implica que la compilación de producción carezca de estilos. Ver T13.

### PL-23 · Media · El cuadro de Liga MX pierde las semifinales entre cortes

**Local, lector de clasificación y tests.** Comparar `data/snapshots/liga-mx/2026-12-10.json` con el día 11 y ejecutar `apps/web/tests/standings-brackets.test.ts:204`. El día 10 hay cuatro semifinales y dos juegos de Final. El día 11 solo se mantienen los dos de Final en latest. Las 13 filas de temporada desde el 25 de noviembre usan la etiqueta genérica Liguilla. `buildLeagueKnockoutBracket("liga-mx")` devolvió una sola ronda donde la prueba exige al menos dos. Reproducido dos veces. El problema es la pérdida de contexto del cuadro, no que latest se limite a la Final.

`apps/web/src/server/standings-brackets.ts:326–411,1382–1407` combina temporada y snapshot actual. La clasificación en `standings-brackets-pure.ts:589–592` necesita una ronda reconocible. Alta confianza en las rondas omitidas del resultado de servidor. La pantalla histórica del día anterior no se observó en producción. Comparte con PL-05 la pérdida de atributos al cambiar de fuente. Ver T16.

### PL-24 · Media · La prueba del comparador exige una liga sin próximos partidos en el corte

**Local, QA.** `apps/web/tests/compare-and-search.test.ts:24–44` toma como referencia la fecha del corte NHL y exige Champions League en el catálogo. Los 16 encuentros de `champions-league/latest.json` son finales del 8 y 9 de diciembre. `apps/web/src/server/compare.ts:49–69` aplica `packages/contracts/src/competitions.ts:159–179`, que excluye finales en la ventana activa. Falló en 2 de 2 ejecuciones. Alta confianza en la incompatibilidad del test con esta entrada, igual que PL-18. No demuestra que el comparador deba ofrecer una competición inactiva ni que falte una cita dentro de 30 días. Ver T13.

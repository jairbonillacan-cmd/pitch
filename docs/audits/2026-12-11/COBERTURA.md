# Cobertura y reproducción · PitchLab · 11 de diciembre de 2026

[Informe](INFORME.md) · [Plan](PLAN.md). Base `b968d77c524344e44d873b482bf4b40f76da8a17`. Las horas de operación se expresan en UTC salvo indicación CDMX. Se revisaron AGENTS, PROJECT_STATE, FEATURE_MAP, ROUTE_MAP, CONSTRAINT_FIRST_PLAYBOOK, reglas de diseño y criterios ADR-050 a ADR-062. La revisión evita operar producción con cuentas y separa datos del repositorio, pruebas con fixtures y navegación.

> Este documento conserva la evidencia anterior a la implementación. El [avance local y las comprobaciones posteriores](PLAN.md#avance-local-del-11-de-diciembre) se registran por separado.

## Cómo leer la matriz

- **Probada** significa que se completó el escenario especificado, incluso si dio un resultado incorrecto. **Parcial** implica que se recorrió solo parte del flujo. **Código** es revisión estática, sin validación funcional de esa fila. **Bloqueada** indica qué dato o permiso faltó. Una página abierta no acredita una escritura.
- **P** es https://pitchlab.mx como visitante, navegador 1280 × 800 oscuro. **L** es el servidor Next de desarrollo en http://localhost:9990, enlazado a 127.0.0.1, socio simulado por beta, sin secretos privados. **T** son pruebas automatizadas con datos locales o sustitutos. **G** es control de código y registros de GitHub de solo lectura.
- En L se usó BETTER_AUTH_URL alineada al puerto, PITCHLAB_DIST_DIR aislado, herramientas de preview y rate limit en memoria. Sin DATABASE_URL ni claves reales en este proceso. La sesión beta tiene fullAccess pero no privilegios de fundador, según `apps/web/src/server/viewer-access.ts`. Los ejemplos que se ven en la consola no acreditan acceso administrativo. T usa la preparación efímera propia de las pruebas. No se ejecutó una migración sobre una base existente.

| Rol o estado | Evidencia favorable | Límite y comprobación restante |
|---|---|---|
| Visitante P | Portada y páginas públicas 200. Al ir a /app termina en login. Inicio de sesión por enlace y opción de Google visibles | Parcial. Para cerrar el enlace de 15 minutos, recuperación y OAuth hace falta buzón sumidero y cliente de prueba con callback local |
| Socio beta L | PIN local, Inicio, escritorio y móvil, cambio de tema, cuotas y lectura de contenido | Parcial. Comparte almacenamiento entre pestañas de prueba. No equivale a una suscripción real |
| Socio activo T | Pruebas de transferencia, canje, preferencias, exportación, alertas y comunidad | Parcial. Falta enlazar el estado del fixture a una sesión Better Auth de navegador en staging |
| Vencido T | Caso de render de ExpiredPassGate en `packages/ui/tests/account-referrals.test.ts:500,577` | Bloqueada la transición en navegador. Sembrar pase con expiración controlada, abrir props, dejar vencer, navegar atrás y recargar. Comprobar redacción en SSR, JSON y memoria |
| Sesión caducada | Sin sesión P y 401/403 T, incluidos controles de permisos y mutaciones de alertas sin pase en market-alerts.test.ts:845,880 | Parcial. No se revocó una sesión real. Simular caducidad entre lectura y guardado y verificar retorno tras acceder |
| Administrador T | `api-admin-security-contracts.test.ts:181,234,309,404` y `transfers-coupons-routes.test.ts` cubren denegación a anónimo y socio, CSRF, feedback y aprobación | Parcial. Para la consola real falta fundador verificado de prueba, base desechable y correo interceptado |
| Servicio | Logs de Actions y pruebas de crons autorizados con secretos ficticios | Parcial. Faltan registros de aplicación, acuses correlacionados y estado desplegado de base de datos |

## Uso del producto

En P se abrieron 19 destinos iniciales y comprobaciones adicionales de precio, sesión y legales. Las 19 navegaciones terminaron con 200, incluidas redirecciones. Login mostraba acceso por enlace, sin flujo separado de contraseña observado. Precio mostraba 7 días, $299 MXN mensual o $2,390 anual e IVA y CFDI. El navegador registró bloqueos CSP para scripts auxiliares de Cloudflare. Los enlaces mailto continuaban presentes en la muestra. No se debilitó CSP ni se atribuye una rotura de correo a esos avisos.

En L se probó la primera navegación por Tab al enlace para saltar contenido, foco visible y apertura del diálogo de PIN. En Inicio se avanzó dos días hasta el domingo 13, se revisó el panel de partido en escritorio y se abrió la ficha completa en móvil. La selección de partido usa la consulta match. Se recorrieron fútbol, NBA, NFL, NHL y MLB, árbitro, equipo y jugador. El slug de partido inexistente produjo 404 con acciones de Inicio y Resultados. Al navegar a notificaciones una primera carga excedió 55 s del navegador de prueba. Una repetición y la visita móvil respondieron 200 con petición de inicio de sesión. No hay evidencia suficiente para atribuir ese timeout a la ruta.

En Preferencias se cambió Americano a Decimal. El ejemplo pasó de −127 a 1.79, la elección sobrevivió a la recarga y Explorar en la otra pestaña mostró Decimal. El tema claro persistió durante el recorrido móvil, y se volvió a oscuro. Explorar abrió ligas y accesos con cero desborde del documento. En Parlays, dos selecciones cargaron correctamente antes de perderse en recarga. La carga de Alertas ofreció edición y exigió cuenta para guardar. En Props, el contraste entre enlaces es PL-07. El recorrido de cuenta no descargó datos personales ni activó borrado.

**Evidencia visual reproducible.** Vista móvil de partido, 375 × 812 claro. Cabecera con búsqueda, avisos y perfil, miga sobre tarjeta con escudos y hora 14:00, reparto 23/27/50 y cuatro picks. Se vio una barra de pestañas interna que continuaba por la derecha y navegación inferior fija. Ver mediciones PL-13. Se observó la captura en sesión y se conservan únicamente mediciones y texto depurado en estos documentos. No se guarda ninguna traza de cuenta, URL firmada, captura identificable ni log crudo.

## Matriz de las 57 páginas

Enumeración de `apps/web/app/**/page.tsx` sin expandir slugs ni queries. Se comprobó una instancia o una entrada por plantilla, no todos los datos ni combinaciones de controles. † indica ausencia literal en ROUTE_MAP. Las aperturas de demo y páginas con un estado de error se identifican expresamente.

| Página | Entorno | Cobertura | Resultado o límite |
|---|---|---|---|
| `/app/[league]/arbitros` | L | Parcial | Liga MX. Falta validar un cambio de árbitro real |
| `/app/[league]/g/[gameSlug]` | L | Parcial | Elche–Sevilla. Ruta inexistente controlada. Falta final en tiempo real |
| `/app/[league]/games/[gameId]` | L | Probada | ID de partido a slug canónico 200 |
| `/app/[league]` | L | Parcial | MX, LaLiga, NBA, NHL, MLB, NFL, Saudi y Amistosos. No se navegó cada liga |
| `/app/[league]/r/[refereeSlug]` | L | Parcial | Árbitro de LaLiga. Revisar histórico externo |
| `/app/[league]/t/[teamSlug]/p/[playerSlug]` | L | Parcial | Elche 200 y perfil enlazado de Memphis 404. PL-07 |
| `/app/[league]/t/[teamSlug]` | L | Parcial | Elche y enlace a jugador. Sin edición |
| `/app/[league]/teams/[teamId]` | L | Probada | ID de equipo a ficha canónica 200 |
| `/app/[league]/teams/[teamId]/players/[playerSlug]` | L | Probada | Enlace histórico a jugador canónico 200 |
| `/app/account` | L | Parcial | Plan, preferencias y consultas referrals/cfdi. No inferir que una query active esa sección. Sin facturar |
| `/app/admin` | L | Parcial | Demo en L. Permisos, aprobación y rechazo en T. Falta sesión admin de staging |
| `/app/alertas` | L | Parcial | Vista previa. Falta guardar con pase y comprobar entrega sin envío externo |
| `/app/canjear` | L | Parcial | Vista previa más canje T. Falta sesión persistida de navegador |
| `/app/comparar` | L | Parcial | Comparador. Falta segundo deporte con datos incompletos |
| `/app/historial` | L | Parcial | Récord. Falta trayectoria personal de varios días |
| `/app/juego-responsable` | L | Probada | Apertura y lectura |
| `/app/lab` | L | Parcial | Lectura. Falta historial de modelo por temporada |
| `/app/momios` | L | Parcial | Vista y casas. Falta movimiento de cuota observado en dos cortes |
| `/app/notifications` † | L | Parcial | Sin sesión de correo. Falta paginar, leer y comprobar otra identidad. PL-12 |
| `/app` | P + L | Parcial | Calendario, detalle, navegación, directo degradado. PL-08 y PL-09 |
| `/app/parlays` | L | Parcial | Dos selecciones y recarga. Sin sellado manual. PL-14 |
| `/app/picks` | L | Parcial | Tres estados y evidencia. Liquidación real pendiente |
| `/app/props` | L | Parcial | Listado y perfiles. PL-07 |
| `/app/social` | L | Parcial | Consenso vacío, Ranking y Siguiendo. Mutaciones en T |
| `/app/tech` | L | Probada | Apertura y lectura |
| `/app/tipster` | L | Parcial | Ejemplo. Sin conexión financiera |
| `/app/u/[handle]` | L | Parcial | Perfil simulado. Falta contrastar perfil privado real de prueba |
| `/baja` | P | Parcial | Sin token de baja ni escritura |
| `/blog/[slug]` | L | Parcial | Artículo de momio justo |
| `/blog/categoria/[categoria]` | L | Parcial | Categoría de momios |
| `/blog` | P + L | Probada | Apertura y lectura |
| `/canjear` | P | Parcial | Entrada anónima. Ver T para canje |
| `/como-funciona` | L | Probada | Destino / |
| `/comunidad` | L | Probada | Destino / |
| `/i/[code]` | L | Parcial | Código sintético redirigió a invitación. Falta canje de referido válido |
| `/legal/creditos` | P | Probada | Apertura y lectura |
| `/legal/juego-responsable` | P | Probada | Apertura y lectura |
| `/legal/privacidad` | P | Probada | Apertura y lectura |
| `/legal/terminos` | P | Probada | Apertura y lectura |
| `/login` | P + L | Parcial | P muestra enlace y Google. L accedió por PIN. Falta correo interceptado |
| `/metodologia` | L | Probada | Destino /motores |
| `/motores` | P | Probada | Apertura y lectura |
| `/offline` | P | Parcial | Acceso directo. Falta pérdida de red y reconexión real |
| `/onboarding` | P | Parcial | Entrada. Falta alta con correo de prueba y reanudación |
| `/p/[pickId]` | L | Probada | Pick semanal enlazado desde Tipster, 200 |
| `/` | P | Probada | Apertura y lectura |
| `/parlays` | L | Probada | Destino / |
| `/plans` | P | Probada | Destino /precio |
| `/plans/referral` | L | Parcial | Ejemplo local. Falta atribución real |
| `/precio` | P | Parcial | Precios y periodo de prueba. Transferencia solo con fixtures |
| `/pricing` | L | Probada | Destino /precio |
| `/pricing/referral` | P | Probada | Destino /precio |
| `/resultados` | P | Probada | Apertura y lectura |
| `/signup` | P + L | Parcial | P formulario. L con sesión redirige al inicio. Sin crear cuenta real |
| `/tecnologia` | L | Probada | Destino /motores |
| `/u/[handle]` | L | Parcial | Identidad de beta devolvió 404 público. Falta perfil público opt-in de prueba |
| `/verificacion` | P | Probada | Apertura y lectura |

### Medición de navegador

Muestra tras hidratación en L. DOM cuenta todos los elementos, incluso ayuda de desarrollo. La columna de ancho es el exceso del documento sobre el viewport útil en CSS px. En la pasada inicial 1280 oscuro se recibieron 33 respuestas finales 200 de 34 intentos. El intento restante de Notificaciones se recuperó. En la muestra móvil de diez navegaciones todas respondieron 200. En escritorio de 1440 se repitieron las cinco rutas aquí indicadas, además de las consultas adicionales a fichas, blog y administración. Las sesiones privadas compartían preferencias.

| Ruta | 1280 oscuro DOM | 375 claro DOM | 1440 oscuro DOM | Exceso en las muestras |
|---|---:|---:|---:|---:|
| /app | 1620 | 1573 | — | 0 |
| /app/picks | 1263 | 1264 | 1480 | 0 |
| /app/parlays | 747 | 748 | — | 0 |
| /app/notifications | Timeout | 478 | 477 | 0 |
| /app/social | 945 | 961 | 960 | 0 |
| /app/account?tab=prefs | 1349 | 1350 | — | 0 |
| /app/props | 1115 | 1116 | 1115 | 0 |
| /app/momios | 1301 | 1294 | — | 0 |
| /app/alertas | 553 | 554 | 553 | 0 |

En otro recorrido se obtuvieron 2,488 nodos en la ficha canónica de partido y 1,609 en equipo a 375 px. En 1440 oscuro la lectura directa de Parlays en desarrollo registró un cambio de 0.00019 en la zona de previsualización, muy inferior al que detectó el recorrido E2E en build. No atribuir ambos al mismo nodo.

La prueba de registro sin sesión en localhost, con correo de sintaxis inválida, mostró validación en español, entrada de 16 px y cero llamadas a /api/me/signup. No se ingresó una dirección real. En Picks se cambió entre liquidados, activos y recomendados y Analizar abrió el detalle de un mercado. En Comunidad se probó Consenso vacío, Ranking y Siguiendo sin cuentas seguidas. El enlace al perfil interno simulado funcionó, pero el mismo handle no correspondía a un perfil público. Las rutas antiguas de LaLiga para partido, equipo y jugador llegaron a su URL canónica.

### Evidencia de continuidad y privacidad

La consola de ejemplo se abrió en L cambiando el simulador entre Admin, Visitante y Socio. Se mantuvo el rótulo de demostración y el navegador no registró solicitudes /api/admin en esas tres observaciones. No se usó el simulador para atribuir un rol real. En T, las pruebas de `transfers-coupons-routes.test.ts:207,266,546,646,750` cubren solicitud incompleta, precio, rechazo, aprobación, canje, preferencias, alta y revocación de acceso y comisiones. La aprobación secuencial repetida devolvió 200 con `alreadyApproved=true` y sin nuevo envío (líneas 452–463). El 409 de las líneas 599–610 corresponde al canje posterior de un cupón agotado. La prueba simultánea en `packages/db/tests/transfers-coupons.test.ts:342–353` enfrentó dos canjes con un solo cupo y obtuvo un éxito y un agotado. Falta probar la aprobación concurrente. No se ejecutó ninguna transferencia bancaria.

La lectura de `app/api/me/notifications/route.ts` limita a 40, excluye beta, usa cursor de hora e ID y condiciona alertas a fullAccess. `packages/db/src/social.ts:1290–1314,1412–1425` acota bloqueos al propietario y excluye actores bloqueados de la consulta social. En `packages/db/src/market-alerts.ts:764–767` el aviso se crea con la transacción y una clave por regla y evento. En contraste, PL-12 describe la ruta de liquidación. Para cerrar en staging, usar dos cuentas de prueba con actividad diferenciada, ver más de 40 eventos, marcar y volver a abrir, bloquear desde una cuenta y cambiar de sesión en la misma pestaña. Repetir tras vencimiento. Esperar cero filas de la otra identidad, estado de lectura propio y ninguna alerta premium recuperable sin permiso.

En `apps/web/tests/market-alerts.test.ts:198–880` se validan 16 escenarios, cinco tipos de evento, deduplicación temporal, parser sin clave, sustituto del modelo ante error y respuestas 401 y 403. Esto comprueba comportamiento con dependencias controladas. No confirma procesamiento por el cron remoto.

El flujo de directo lee una captura fresca o reclama su actualización en `apps/web/src/server/live.ts:296–316`. Si otro proceso tiene la reserva puede devolver la captura anterior o null. Ante error libera la reserva y ofrece datos previos con aviso. Un contador de edad junto al resultado es esencial para distinguir respuesta exitosa, ausencia de datos y valores vigentes. En una prueba local del adaptador de temporada con home_score y away_score nulos se obtuvo finished → scheduled, postponed → postponed, tbd → scheduled y unknown → in_progress.

Para comprobar el estado de la DB, la lectura local de `packages/db/migrations/meta/_journal.json` encontró 29 entradas con etiquetas coincidentes con los 29 SQL y tiempos estrictamente crecientes. Esta evidencia solo acredita el journal del repositorio. El cargador de pruebas en `packages/db/src/migrate.ts` usa los SQL ordenados y el comando de producción declarado en el paquete usa drizzle-kit. Comparar la última revisión aplicada y objetos resultantes en lectura antes de planificar cambios.

### Condiciones aún no cubiertas

| Condición | Estado | Cómo cerrar sin producción |
|---|---|---|
| Fallo de proveedor, caché antigua y carga | Parcial. Avisos reales de noticias y ausencia de directo, compilación fría y timeout de notificaciones. Sin emulación controlada de una red lenta | Simulador local con latencia fija, error, respuesta incompleta y recuperación. Verificar esqueleto, posibilidad de volver atrás y edad visible |
| Cambio de cuenta y sesión expirada en mitad de interacción | Bloqueada en navegador real | Dos sesiones desechables de miembro y reloj de expiración. Probar en la misma pestaña y con botón Atrás |
| Escritura social, alertas guardadas y bandeja de socio | Parcial T y L | Base preconfigurada de QA, cuentas activas, disparador simulado y adaptador de entrega local. Comprobar idempotencia tras doble clic y recarga |
| Autenticación externa y alta válida | Bloqueada de extremo a extremo | Sumidero de enlaces y callback OAuth de pruebas. Cubrir enlace vencido, reenvío y reanudación del onboarding |
| Cobro, envío y factura verificables | Parcial, sin salir del entorno simulado | Cuenta de sandbox autorizada, emulador de pago y correo, recepción y recuperación de cupón. Sin pagos ni mensajes reales |
| Recuperación operativa | Bloqueada en el servicio real | Metadatos de backup y comprobante reciente de restauración, logs de scheduler, inspección de esquema y comparación de SHA servida. No restaurar ni relanzar el pipeline durante una auditoría de lectura |

## Inventario de API

92 archivos route.ts bajo apps/web/app/api, 122 combinaciones de verbo explícito y ruta. Además, `GET /blog/rss.xml` fuera de API, probada su apertura en L con respuesta XML 200. Enumeración por exportaciones y referencias a envoltorios. Las guardas se muestran como conjunto por archivo, sin implicar que todos los métodos usen todas. 90 archivos con envoltorio estándar y dos contratos especiales que requieren revisión propia. La columna de evidencia es conservadora. «Código» significa solo inspección estática aunque la suite global llegue a ejecutar casos adicionales. «Parcial B» indica petición de navegador, «Parcial T» pruebas de contrato o integración focalizadas en local. No equivale a validar todos los verbos. Los roles se derivan del contrato de `apps/web/src/server/api-guards.ts`. Public admite visitante, Session exige sesión válida, Member controla la mutación de miembro, ActivePase exige pase, Admin exige privilegios y Cron usa identidad de servicio. Revisar además las opciones de cada ruta y el alcance del registro.

| Ruta | Métodos | Guardas o contrato | Cobertura |
|---|---|---|---|
| `/api/admin/access/grant` | POST | AdminMutation | Parcial T |
| `/api/admin/access/revoke` | POST | AdminMutation | Parcial T |
| `/api/admin/audit` | GET | AdminMutation | Código |
| `/api/admin/coupons/[id]/redemptions` | GET | AdminMutation | Código |
| `/api/admin/coupons/[id]` | PATCH | AdminMutation | Código |
| `/api/admin/coupons/batch` | POST | AdminMutation | Parcial T |
| `/api/admin/coupons` | GET, POST | AdminMutation | Código |
| `/api/admin/data-health` | GET | AdminMutation | Código |
| `/api/admin/flags` | POST | AdminMutation | Código |
| `/api/admin/inbox` | GET, PATCH | AdminMutation | Parcial T |
| `/api/admin/members` | GET | AdminMutation | Código |
| `/api/admin/moderation` | GET, POST | AdminMutation | Código |
| `/api/admin/overview` | GET | AdminMutation | Código |
| `/api/admin/security-abuse` | GET | AdminMutation | Parcial T |
| `/api/admin/tipster-payouts/[id]/mark-paid` | POST | AdminMutation | Código |
| `/api/admin/tipster-payouts` | GET | AdminMutation | Código |
| `/api/admin/tipsters` | POST | AdminMutation | Código |
| `/api/admin/transfers/[id]/approve` | POST | AdminMutation | Parcial T |
| `/api/admin/transfers/[id]/reject` | POST | AdminMutation | Código |
| `/api/admin/transfers` | GET | AdminMutation | Código |
| `/api/alerts/batch` | POST | ActivePaseMutation | Parcial T |
| `/api/alerts/copilot` | POST | ActivePaseMutation | Parcial T |
| `/api/alerts` | GET, POST, PATCH, DELETE | ActivePaseMutation, SessionRead | Parcial T |
| `/api/analytics/funnel` | POST | PublicRead | Código |
| `/api/auth/[...all]` | GET, POST | Better Auth | Código |
| `/api/beta/logout` | POST | PublicRead | Código |
| `/api/beta/unlock` | POST | PublicRead | Parcial B |
| `/api/billing/checkout` | POST | MemberMutation | Código |
| `/api/compare` | GET | SessionRead | Código |
| `/api/cron/monthly-record` | GET, POST | CronSecret | Código |
| `/api/cron/push-alerts` | GET, POST | CronSecret | Parcial T |
| `/api/cron/settle-picks` | GET, POST | CronSecret | Parcial T |
| `/api/cron/tipster-payouts` | GET | CronSecret | Código |
| `/api/cron/weekly-digest` | GET, POST | CronSecret | Código |
| `/api/games/[gameId]/preview` | GET | SessionRead | Parcial B |
| `/api/handles/check` | GET | PublicRead | Código |
| `/api/handles/suggest` | GET | PublicRead | Código |
| `/api/health` | GET | PublicRead | Parcial B |
| `/api/live/alerts` | GET | SessionRead | Código |
| `/api/live/games/[gameId]` | GET | SessionRead | Parcial B |
| `/api/live/scoreboard` | GET | SessionRead | Parcial B |
| `/api/me/avatar/preset` † | PUT | MemberMutation | Código |
| `/api/me/avatar` | POST, DELETE | MemberMutation | Código |
| `/api/me/badges` | GET | SessionRead | Código |
| `/api/me/coupons/preview` | GET | SessionRead | Código |
| `/api/me/deletion-request` | POST | MemberMutation | Parcial T |
| `/api/me/email-preferences` | GET, PUT | MemberMutation, SessionRead | Código |
| `/api/me/email-preferences/unsubscribe` | GET, POST | PublicRead | Código |
| `/api/me/export` | GET | SessionRead | Parcial T |
| `/api/me/feedback` | POST | MemberMutation | Parcial T |
| `/api/me/journal` | GET, POST | ActivePaseMutation, SessionRead | Código |
| `/api/me/live-picks` | GET | SessionRead | Código |
| `/api/me/notifications/read` | POST | MemberMutation | Código |
| `/api/me/notifications` | GET | SessionRead | Código |
| `/api/me/plan` | GET | SessionRead | Código |
| `/api/me/preferences` | GET, PUT | MemberMutation, SessionRead | Parcial T |
| `/api/me/profile` | GET, PATCH | MemberMutation, SessionRead | Código |
| `/api/me/profile/x` | POST, DELETE | MemberMutation | Parcial T |
| `/api/me/push` | GET, POST, DELETE | ActivePaseMutation, SessionRead | Código |
| `/api/me/redeem` | POST | MemberMutation | Parcial T |
| `/api/me/referrals` | GET | SessionRead | Parcial T |
| `/api/me/signup` | GET, POST | MemberMutation, SessionRead | Código |
| `/api/me/transfers/[id]` | PATCH, DELETE | MemberMutation | Código |
| `/api/me/transfers` | GET, POST | MemberMutation, SessionRead | Parcial T |
| `/api/me/watchlist` | GET, POST | ActivePaseMutation, SessionRead | Código |
| `/api/news/article` | GET | SessionRead | Código |
| `/api/parlays/sgp` | POST | ActivePaseMutation | Código |
| `/api/picks/lab/[pickId]` | GET | SessionRead | Código |
| `/api/picks/screener` | GET | SessionRead | Código |
| `/api/public/session` | GET | PublicRead | Parcial B |
| `/api/search/players` | GET | SessionRead | Código |
| `/api/search/referees` | GET | SessionRead | Código |
| `/api/shell/extend` | GET | SessionRead | Parcial B |
| `/api/social/blocks/[targetUserId]` † | DELETE | MemberMutation | Parcial T |
| `/api/social/blocks` † | GET, POST | MemberMutation, SessionRead | Parcial T |
| `/api/social/consensus` | GET | SessionRead | Código |
| `/api/social/follows` | GET, POST | ActivePaseMutation, SessionRead | Código |
| `/api/social/posts/[id]/comments/[commentId]/like` | PUT | ActivePaseMutation | Parcial T |
| `/api/social/posts/[id]/comments/[commentId]` | DELETE | MemberMutation | Parcial T |
| `/api/social/posts/[id]/comments` | GET, POST | ActivePaseMutation, SessionRead | Parcial T |
| `/api/social/posts/[id]/copy` | POST | ActivePaseMutation | Parcial T |
| `/api/social/posts/[id]/like` | PUT | ActivePaseMutation | Parcial T |
| `/api/social/posts/[id]` | GET, DELETE | MemberMutation, SessionRead | Código |
| `/api/social/posts` | GET, POST | ActivePaseMutation, SessionRead | Código |
| `/api/social/ranking` | GET | SessionRead | Código |
| `/api/social/reports` | POST | ActivePaseMutation | Código |
| `/api/social/votes` | GET, POST | ActivePaseMutation, SessionRead | Código |
| `/api/tipster/connect` | POST | MemberMutation | Código |
| `/api/tipster/me` | GET | SessionRead | Código |
| `/api/u/[handle]/record` | GET | PublicRead | Parcial T |
| `/api/u/[handle]` | GET | PublicRead | Código |
| `/api/webhooks/stripe` | POST | Webhook Stripe | Código |

† Sin coincidencia literal en ROUTE_MAP. Para las filas de código faltan como mínimo una identidad de prueba con el rol indicado, un recurso propio de fixture y un caso denegado. Para webhooks, push y cobros hacen falta simuladores o credenciales de sandbox. Para cron se debe usar reloj y base efímeros sin despacho externo. Nunca repetir esas rutas manualmente sobre producción.

## Datos deportivos y contratos

1. **Origen.** El corte no es exclusivamente Bzzoiro. De 57 etiquetas source se cuentan 8 bzzoiro, 35 pitchlab-football-v2, 10 espn+bzzoiro, 2 pitchlab-concacaf-v1, 1 mlb_statsapi y 1 nflverse. El log de [48877716256](https://github.com/jairbonillacan-cmd/pitch/actions/runs/48877716256) documenta Bzzoiro para Liga MX (172 eventos, 167 IDs conservados, Final) y LaLiga (184, 113, J16). Los conteos de temporada de ingesta no son el tamaño de la ventana de pantalla.
2. **Selección.** `services/ingest/src/core-league-bzzoiro.ts:25,107–140` usa IDs del registro de ligas. Sin clave, sin configuración, ante fallo, mapeo inferior al 90 % o sin jornada activa vuelve a los caminos de `cli.ts:318,384,458,507` como ESPN u OpenFootball. `adapters/bzzoiro-season.ts:93,199–291` normaliza estado, reloj e identidad previa y evita tratar aplazados como activos. Se observó Hull–Tottenham aplazado con fecha original 12 de diciembre 15:00 UTC. Falta un segundo corte con nueva fecha para demostrar continuidad extremo a extremo.
3. **Publicación.** El validador comprueba forma y consistencia. La escritura de latest, resultados de temporada e índice tiene consumidores distintos. El monitor de las 21:20:55 UTC marcó degraded, cero incidentes, 15 Tier 1 y 31 de 42 Tier 2 sanas. Europa League tenía aviso de cuotas (25.2 h). Concacaf Champions esperaba bajas y alineaciones. NBA tenía archivo de líneas con cero filas, MLB sin archivo. Ambos aparecían como pendientes sin archivo. Registró OK en los dos workflows pese a PL-01. Existe cobertura deshabilitada de alineaciones fuera de fútbol.
4. **Entrega.** `apps/web/src/server/platform-data.ts:193–219` separa cachés de socio y visitante, con vencimiento y rescate ante fallo. El shell progresivo se amplía con /api/shell/extend. `apps/web/src/server/live.ts:226–316,451–516` separa presupuesto, caché y fuente en vivo. La publicación de un snapshot no implica que el sondeo tenga proveedor. En local se observaron respuestas 200 de extend, preview, scoreboard y detalle en vivo. Las mediciones de recurso con status 0 durante navegación no se contaron como 5xx.
5. **Resultado.** Catálogo, evidencia, selección y sellado desembocan en `settlement.ts` y `pick-results.ts`. La evidencia de rendimiento o integridad del algoritmo no certifica capacidad de cerrar cada mercado. PL-04 a PL-06 separan un formato omitido, una identidad distinta y evidencia final no conectada.

### Contrastes

Lectura pública independiente del archivo local. ESPN podría ser también un respaldo aguas arriba. Las horas del navegador se interpretan en America/Mexico_City. No se usaron claves directas Bzzoiro.

| Fuente leída | Dato de contraste | Resultado |
|---|---|---|
| [ESPN MX, ida](https://www.espn.com.mx/futbol/resultados/_/fecha/20261210/liga/mex.1) | Cruz Azul 2–1 Guadalajara, 10 dic a las 20:00 CDMX, 11 dic 02:00 UTC | Coincide el marcador de Final. Hay dos IDs entre productos |
| [ESPN MX, vuelta](https://www.espn.com.mx/futbol/resultados/_/fecha/20261213/liga/mex.1) | 13 dic 20:07 frente a 14 dic 02:05 UTC en latest | Posible desfase de 2 min si la fuente usa la misma zona. Reconfirmar programación oficial antes de cambiar |
| [ESPN España](https://www.espn.com.mx/futbol/resultados/_/fecha/20261204/liga/esp.1) | Alavés 2–2 Espanyol, 4 dic | Coincide. El corte activo de liga es J16 |
| [ESPN España](https://www.espn.com.mx/futbol/resultados/_/fecha/20261211/liga/esp.1) | Elche–Sevilla, 11 dic 14:00 local | Coincide el horario de ficha. Resultado final no certificado por esta consulta |
| [ESPN Saudi](https://www.espn.com.mx/futbol/resultados/_/fecha/20261210/liga/ksa.1) | Abha 0–0 Al Riyadh, final del 10 dic | Desacuerdo. En latest sigue programado a las 12:30 UTC |
| [ESPN Nations](https://www.espn.com.mx/futbol/resultados/_/fecha/20261117/liga/uefa.nations) | Bosnia 2–1 Rumania, final del 17 nov | Desacuerdo. En latest sigue programado |
| [NBA](https://www.nba.com/games?date=2026-12-10) | Knicks 114–103 Charlotte, 10 dic | Coincide resultado. No valida los rosters de props |
| [NHL](https://api-web.nhle.com/v1/score/2026-12-10) | Boston 5–1 Tampa Bay, jornada del 10 dic, 11 dic 00:00 UTC | Coincide |
| [MLB Stats API](https://statsapi.mlb.com/api/v1/schedule?sportId=1&date=2026-10-05) | Yankees 2–5 Tampa Bay, jornada del 5 oct, 6 oct 00:00 UTC | Coincide. Muestra histórica, sin pretensión de validar todas las fechas futuras |
| NFL | Snapshot nflverse y cruce por ID | Parcial. Falta otro registro independiente por evento |

### Recetas reproducibles de solo lectura

**R1.** Desde raíz, usar `node --require tsx/cjs` por entrada estándar. Se compara cada fila, sin fusionar por nombre. El mapa se construyó en 7.266 s en una corrida local, sin inferir latencia de producción.

```js
const fs=require('node:fs')
const path=require('node:path')
const {loadFinalMatchScores,gradeSelection}=require('./apps/web/src/server/settlement.ts')
const root=path.resolve('data/snapshots')
const scores=loadFinalMatchScores(root,path.resolve('data/history'))
let n=0,miss=0,diff=0,missingExamples=[]
for(const league of fs.readdirSync(root)){
 const f=path.join(root,league,'season-results.json')
 if(!fs.existsSync(f))continue
 const rows=JSON.parse(fs.readFileSync(f,'utf8')).matches
 let m=0
 for(const r of rows){
 n++
 let s=scores.get(r.id)
 if(!s){miss++;m++;if(league==='laliga'&&missingExamples.length<2)missingExamples.push([r.id,r.date])}
 else if(s.home!==r.homeScore||s.away!==r.awayScore)diff++
 }
 if(['laliga','liga-mx','nba','nhl','mlb','nfl'].includes(league))console.log(league,m,rows.length)
}
console.log(JSON.stringify({n,miss,diff,missingExamples,loaded:scores.size}))
```

Ausentes/filas por ID exacto en seis ligas, MX 147/166, LaLiga 104/155, NBA 355/355, NHL 509/509, MLB 2,180/2,202 y NFL 126/194. Para el desacuerdo imprimir liga, fecha y ambos tantos en la rama diff. Para PL-06 se usó `const i={market:'corners_total',selection:'over',line:9.5}`. `gradeSelection(i,2,1)` dio null y `gradeSelection(i,2,1,{cornersHome:6,cornersAway:5})` dio won.

**R2.** Con Python 3.12 desde raíz. Los 1,647 ID de latest son únicos, sin ausencias en el índice ni incoherencias final/resultado en esta comprobación. Hubo 1,029 finales, 613 programados, 4 en curso y 1 aplazado. El recuento de pertenencia al índice no comprueba igualdad de cada atributo.

```python
from pathlib import Path
import json, collections, re, datetime
base=Path('data/snapshots')
def read(f):return json.loads(Path(f).read_text(encoding='utf-8-sig'))
def snap(league,name='latest'):return read(base/league/(name+'.json'))
shell=read(base/'shell-index.json')['leagues']
h=read('data/health/data-health.json')
now=datetime.datetime.fromisoformat(h['generatedAtUtc'])
rows=[]
ids=collections.Counter()
for name,entry in shell.items():
 f=base/name/'latest.json'
 if not f.exists(): rows.append([name,'-',None,'-',{},[],[],[],None,entry['state'],None,0,0]);continue
 a=read(f)
 games=a['games']
 ids.update(g['id'] for g in games)
 by=collections.Counter(g['status'] for g in games)
 late=[g['id'] for g in games if g['status'] in ('scheduled','live') and (now-datetime.datetime.fromisoformat(g['startTime'])).total_seconds()>21600]
 bad=[g['id'] for g in games if (g['status']=='final')!=(g.get('result') is not None)]
 noidx=[g['id'] for g in games if g['id'] not in {t['id'] for t in entry.get('data',{}).get('games',[])}]
 age=round((now-datetime.datetime.fromisoformat(a['updatedAt'])).total_seconds()/3600,1)
 ff=base/name/'season-results.json'
 ms=read(ff).get('matches',[]) if ff.exists() else []
 mi={m['id']:m for m in ms}
 common=[g for g in games if g['status']=='final' and g['id'] in mi]
 mismatch=[g['id'] for g in common if (g['result']['home'],g['result']['away'])!=(mi[g['id']].get('homeScore'),mi[g['id']].get('awayScore'))]
 rows.append([name,a['source'],age,a['periodLabel'],by,late,bad,noidx,mismatch,entry['state'],a['updatedAt'],len(common),len(ms)])
print(len(ids), sum(n>1 for n in ids.values()))
print([sum(len(r[k]) for r in rows) for k in (5,6,7,8)])
seeds=snap('nba','player-props')['seeds']
teams=collections.defaultdict(set)
for s in seeds: teams[s['player']].add(s['teamSlug'])
print(len(seeds),len(teams),sorted(map(len,teams.values())))
```

**R3.** Navegar con el rol y viewport de cada fila. Esperar hidratación y estabilización breve, contar `document.querySelectorAll('*').length`, calcular `document.documentElement.scrollWidth - document.documentElement.clientWidth` y medir en CSS px los rectángulos de botones y enlaces visibles. Los tiempos del servidor de desarrollo incluyen compilación. No se usan como percentiles de producción.

## Calendario completo del corte

Origen literal de latest. La etiqueta agregada no identifica al proveedor de cada campo. Edad en horas contra generatedAtUtc de data-health, redondeada a una décima. F, P, V y A son final, programado, en curso y aplazado. La columna tardíos cuenta programados con más de seis horas transcurridas, umbral diagnóstico de esta auditoría. La última columna cuenta claves de finales de latest presentes en matches frente al total de filas de temporada, no el porcentaje de aciertos del modelo. Cero filas de temporada puede significar archivo ausente. Todas las filas se comprobaron por lectura de archivos. Los contrastes independientes se indican aparte.

| Liga | Origen | Edad | Periodo | F/P/V/A | Tardíos | Comunes/temporada |
|---|---|---:|---|---:|---:|---:|
| amistosos | espn+bzzoiro | 472.8 | Fecha FIFA | 25/20/0/0 | 19 | 0/0 |
| brasileirao | pitchlab-football-v2 | 17.2 | Regular season · Matchday 37 | 16/0/0/0 | 0 | 16/203 |
| brasileirao-b | pitchlab-football-v2 | 17.2 | League phase · Matchday 37 | 16/0/0/0 | 0 | 16/214 |
| bundesliga | bzzoiro | 0 | Jornada 13 | 9/8/1/0 | 0 | 9/99 |
| bundesliga-2 | pitchlab-football-v2 | 17.2 | Regular season · Matchday 13 | 16/20/0/0 | 0 | 16/126 |
| caf-champions | pitchlab-football-v2 | 17.2 | Group B · Matchday 1 | 16/24/0/0 | 0 | 16/106 |
| carabao-cup | pitchlab-football-v2 | 17.2 | Round 3 | 16/4/0/0 | 0 | 16/84 |
| champions-league | pitchlab-football-v2 | 17.2 | League phase · Matchday 6 | 16/0/0/0 | 0 | 16/184 |
| championship | pitchlab-football-v2 | 17.2 | Regular season · Matchday 19 | 16/32/0/0 | 0 | 16/240 |
| concacaf-champions | pitchlab-concacaf-v1 | 17.2 | Toluca win 6-5 on penalties | 1/0/0/0 | 0 | 1/1 |
| concacaf-nations | espn+bzzoiro | 472.8 | Fase de grupos y cuartos | 23/9/0/0 | 9 | 0/0 |
| conference-league | pitchlab-football-v2 | 17.2 | League phase · Matchday 5 | 16/18/0/0 | 0 | 16/322 |
| copa-africana | espn+bzzoiro | 592.9 | Final | 48/0/0/0 | 0 | 0/0 |
| copa-america | espn+bzzoiro | 592.9 | Final | 32/0/0/0 | 0 | 0/0 |
| copa-asiatica | espn+bzzoiro | 592.9 | Final | 48/0/0/0 | 0 | 0/0 |
| copa-colombia | pitchlab-football-v2 | 17.2 | Round of 16 | 16/0/0/0 | 0 | 16/32 |
| copa-del-mundo | espn+bzzoiro | 592.9 | Final | 48/0/0/0 | 0 | 0/0 |
| copa-del-rey | pitchlab-football-v2 | 17.2 | Round 2 | 16/16/0/0 | 0 | 16/104 |
| copa-do-brasil | pitchlab-football-v2 | 17.2 | Round of 16 | 16/0/0/0 | 0 | 16/29 |
| copa-oro | espn+bzzoiro | 592.9 | Final | 31/0/0/0 | 0 | 0/0 |
| coppa-italia | pitchlab-football-v2 | 17.2 | Round of 64 | 16/4/0/0 | 0 | 16/31 |
| coupe-de-france | pitchlab-football-v2 | 17.2 | Round 8 | 16/32/0/0 | 0 | 16/136 |
| dfb-pokal | pitchlab-football-v2 | 17.2 | Round 2 | 16/0/0/0 | 0 | 16/56 |
| eliminatorias | espn+bzzoiro | 592.9 | Repechaje | 48/0/0/0 | 0 | 0/0 |
| eredivisie | pitchlab-football-v2 | 17.2 | Regular season · Matchday 14 | 16/27/0/0 | 0 | 16/134 |
| eurocopa | espn+bzzoiro | 592.9 | Final | 36/0/0/0 | 0 | 0/0 |
| europa-league | pitchlab-football-v2 | 17.2 | League phase · Matchday 6 | 16/0/0/0 | 0 | 16/182 |
| fa-cup | pitchlab-football-v2 | 17.2 | Round 2 | 16/32/0/0 | 0 | 16/386 |
| j1-league | pitchlab-football-v2 | 44 | Regular season · Matchday 17 | 16/22/0/0 | 0 | 16/177 |
| laliga | bzzoiro | 0 | Jornada 16 | 10/9/1/0 | 0 | 10/155 |
| leagues-cup | pitchlab-concacaf-v1 | 200.2 | Fase de grupos y KO | 2/0/0/0 | 0 | 2/2 |
| libertadores | pitchlab-football-v2 | 17.2 | Round of 16 | 16/0/0/0 | 0 | 16/29 |
| liga-1-peru | pitchlab-football-v2 | 17.2 | League phase · Matchday 16 | 16/1/0/0 | 0 | 16/156 |
| liga-argentina | pitchlab-football-v2 | 17.2 | Clausura, Group A · Matchday 16 | 16/1/0/0 | 0 | 16/254 |
| liga-f | pitchlab-football-v2 | 17.2 | Regular season · Matchday 12 | 16/17/0/0 | 0 | 16/103 |
| liga-mx | bzzoiro | 0 | Liguilla · Final | 1/1/0/0 | 0 | 0/166 |
| liga-portugal | pitchlab-football-v2 | 17.2 | Regular season · Matchday 12 | 16/32/0/0 | 0 | 16/116 |
| ligapro-ecuador | pitchlab-football-v2 | 17.2 | Regular season · Matchday 7 | 16/6/0/0 | 0 | 16/162 |
| ligue-1 | bzzoiro | 0 | Jornada 14 | 9/8/1/0 | 0 | 9/115 |
| ligue-2 | pitchlab-football-v2 | 17.2 | Regular season · Matchday 13 | 16/23/0/0 | 0 | 16/126 |
| mlb | mlb_statsapi | 0 | Serie Mundial 2026 | 24/30/0/0 | 0 | 22/2202 |
| mls | pitchlab-football-v2 | 17.2 | League phase | 16/2/0/0 | 0 | 16/317 |
| nba | bzzoiro | 0 | 10 dic – 13 dic | 13/14/0/0 | 0 | 0/355 |
| nfl | nflverse | 0 | Semana 14 | 1/14/0/0 | 0 | 1/194 |
| nhl | bzzoiro | 0 | 10 dic – 14 dic | 11/22/0/0 | 0 | 0/509 |
| premier-league | bzzoiro | 0 | Jornada 15 | 10/10/0/1 | 0 | 10/138 |
| primera-a-colombia | pitchlab-football-v2 | 17.2 | Group B · Matchday 3 | 16/0/0/0 | 0 | 16/214 |
| primera-chile | pitchlab-football-v2 | 17.2 | Regular season · Matchday 29 | 16/0/0/0 | 0 | 16/120 |
| pro-league-belgica | pitchlab-football-v2 | 17.2 | Regular season · Matchday 12 | 16/28/0/0 | 0 | 16/117 |
| saudi-pro-league | pitchlab-football-v2 | 44 | Regular season · Matchday 13 | 16/32/0/0 | 5 | 16/124 |
| segunda-espana | pitchlab-football-v2 | 17.2 | Regular season · Matchday 16 | 16/32/0/0 | 0 | 16/187 |
| serie-a | bzzoiro | 0 | Jornada 15 | 10/9/1/0 | 0 | 10/140 |
| serie-b | pitchlab-football-v2 | 17.2 | Regular season · Matchday 15 | 16/32/0/0 | 0 | 16/160 |
| sudamericana | pitchlab-football-v2 | 17.2 | Round of 16 | 16/0/0/0 | 0 | 16/45 |
| super-lig | pitchlab-football-v2 | 17.2 | Regular season · Matchday 13 | 16/18/0/0 | 0 | 16/126 |
| uefa-nations | espn+bzzoiro | 472.8 | Fase de ligas | 44/4/0/0 | 4 | 0/0 |
| uefa-super-cup | pitchlab-football-v2 | 17.2 | Final | 1/0/0/0 | 0 | 1/1 |

## Integraciones, entorno y recuperación

| Sistema | Cobertura y evidencia | Configuración a cotejar y prueba faltante |
|---|---|---|
| GitHub y host | Parcial G/P. Estado Vercel success sobre HEAD y health 200. Sin prueba de SHA servido. Cinco referencias origin sin merge por ascendencia local, explore_pickbot_architecture, generate_match_picks_engine, mejorar_predicciones_futbol, prediction-lab y web-scraping. No se deduce deuda de producto de una rama divergente | PITCHLAB_HOSTED, PITCHLAB_RUNTIME_LABEL, PITCHLAB_SITE_URL, DEPLOY_HOOK_URL. Revisar alias activo, versión y logs de despliegue. No hubo ejecución de hooks |
| DNS/CDN | Parcial, zona Cloudflare activa. CNAME proxied para raíz y www, sin MX en la consulta. Consulta MX independiente devolvió SOA. PL-02 y PL-11 | Falta log perimetral del smoke, política de caché por ruta, buzón de pruebas y constancia de recepción. No se modificó DNS |
| Postgres | T probada con datos efímeros. 29 SQL en packages/db/migrations, 0000–0028. Rutas usan serverDb y Drizzle. No se obtuvo estado de Neon | DATABASE_URL, NEON_DATABASE_URL del entorno production. Comparar en modo lectura el registro de migraciones, tablas, columnas, checks e índices de 0028 y triggers de 0025/0027. Solicitar fecha de última copia y restauración ensayada en entorno aislado. Sin dictaminar migraciones pendientes |
| Better Auth | P pública y T parcial. Beta y sesión real separadas. No se inició OAuth | BETTER_AUTH_URL, BETTER_AUTH_SECRET, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, PITCHLAB_BETA_CODE, PITCHLAB_COOKIE_SECRET, PITCHLAB_CAPTCHA_PROVIDER. Falta callback de sandbox, expiración y segunda cuenta |
| Correo y push | Código y T parcial. Resend opcional y consola de respaldo. PL-10 y PL-12 | RESEND_API_KEY, EMAIL_FROM, PITCHLAB_SUPPORT_EMAIL, PITCHLAB_ADMIN_EMAILS, VAPID_PUBLIC_KEY, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT. Validar entrega, rechazo y reanudación solo con sumidero |
| SPEI | Probada la simulación en T, sin movimientos reales. `billing/payment-mode.ts:21–26` elige transferencia por defecto | PITCHLAB_PAYMENTS_MODE, PITCHLAB_TRANSFER_BANK, PITCHLAB_TRANSFER_BENEFICIARY, PITCHLAB_TRANSFER_CLABE. Faltan configuración operacional verificada y conciliación de sandbox |
| Stripe, Connect y fiscal | Código. El modo Stripe exige selección explícita, clave y los dos precios. El adaptador fiscal no demuestra emisión | STRIPE_SECRET_KEY, STRIPE_PRICE_MONTHLY, STRIPE_PRICE_ANNUAL, STRIPE_WEBHOOK_SECRET, STRIPE_CONNECT_WEBHOOK_SECRET, FACTURAPI_KEY. Faltan entorno de pruebas, eventos firmados simulados, repetición y recuperación. No se realizó cargo |
| Avatar y media | Código. `avatar-storage.ts:42–100` selecciona adaptadores S3, GCS o Blob según configuración. Preset en DB sin requerir almacenamiento. No se subieron archivos | S3_AVATAR_*, AVATAR_PUBLIC_BASE_URL, PITCHLAB_MEDIA_ORIGINS. Verificar con contenedor de objetos de prueba, fallo al cambiar imagen y limpieza tras reemplazo |
| Deportes y directo | Parcial G/L/P. Ver tabla de 57 ligas. No hubo consulta privada directa a Bzzoiro | BZZOIRO_API_KEY, BZZOIRO_UNLIMITED, BZZOIRO_LIVE_DAILY_MAX, BZZOIRO_LIVE_RESERVE, FOOTBALL_DATA_API_KEY, FIVEDOLLAR_FOOTBALL_API_KEY, THE_ODDS_API_KEY, PITCHLAB_MAX_ODDS_AGE_HOURS. Faltan dos capturas autorizadas por partido en vivo, cuota restante y recuperación tras fallo |
| Noticias y Copiloto | ESPN respondió 403 en T. Vista previa de reglas L. Sin invocar modelos privados | OPENROUTER_API_KEY, OPENROUTER_MODEL, PITCHLAB_AI_ENABLED. Probar reglas deterministas con modelo desactivado y fallo de formato en simulado |

En el inventario de **nombres** de secretos de repositorio se observaron BZZOIRO_API_KEY, CRON_SECRET, FIVEDOLLAR_FOOTBALL_API_KEY, FOOTBALL_DATA_API_KEY, OPENROUTER_API_KEY y PITCHLAB_SITE_URL. Variables de repositorio observadas OPENROUTER_MODEL y PITCHLAB_AI_ENABLED. Su presencia no acredita validez, uso, alcance ni equivalencia con el host. Un nombre ausente puede existir en otro ámbito. Sin acceso a credenciales de aplicación o DB de producción.

### Los siete workflows

| Archivo bajo .github/workflows | Evidencia y cadencia UTC | Límite o recuperación |
|---|---|---|
| ci.yml | G. Push y PR, Ubuntu Node 22, instalación congelada. Último verde de código observado en 8fc9cbb2 | Repetir integridad sobre el artefacto en cada publicación. El verde anterior no cubre diez commits de datos |
| pre-mvp-snapshot.yml | G. 04:30 y 11:00 diarios, lun/jue/vie 17:30 y 23:30, fin de semana 12:00, 16:30 y 21:30 | Expansión con cuatro trabajadores, presupuesto de 420 s y timeout de paso de 8 min. La programación ordinaria de las 11 UTC hace expansión completa y las demás solo cuotas de copas Tier 1. Pasos parciales de expansión, forma, Cortex, pronósticos e índice pueden continuar ante error. Revisar líneas 126–144, 183–244 y commit desde 260. Comparar manifest y último corte bueno |
| odds-refresh.yml | G. Mar/mié 00,12,18 h. Lun/jue/vie 12,17,19,22:30. Mar/vie/sáb 00 y 01:30. Sáb/dom 08 y cada dos horas de 11:30 a 23:30, dom/lun 00:30 y 02:30 | Varias expresiones coinciden el martes a las 00 UTC. No se infiere doble ejecución. PL-01. Verificar marca de cuota por liga y acuse posterior |
| app-crons.yml | G. Opt-in mediante PITCHLAB_ENABLE_GH_CRONS y PITCHLAB_BASE_URL. Se observaron omisiones. CRON_SECRET es necesario | En apps/web/vercel.json también hay liquidación 12 h, tipsters 15 h, alertas 16 h, resumen lunes 14 h y mensual día 1 a las 15 h. Verificar responsable único y deduplicación |
| prod-smoke.yml | G/P. Ejecución exitosa inconclusa tras snapshot, PL-02 | Requiere distinguir respuesta de la app, challenge y revisión anterior |
| db-migrate.yml | G y código. Push a main en packages/db/migrations o despacho manual. Sin corridas en la consulta. Si falta NEON_DATABASE_URL avisa y omite | No usar su estado como prueba de paridad. Falta consulta de esquema de solo lectura |
| deploy-cloud-run.yml | G y código. Corrida 48878446107 omitida en HEAD. Adaptador opcional, sin evidencia de que atienda el dominio | Verificar únicamente si el operador lo usa para contingencia. No desplegado en esta auditoría |

## Arquitectura, privacidad y mantenimiento

La separación entre contratos, adaptadores de ingesta, motores, DB, servidor Next y vistas facilita probar módulos en aislamiento. El punto débil medido es el cruce entre dos lectores de formatos distintos. El tipado y las pruebas por paquete no evitaron PL-04. El catálogo supera 2,500 líneas y agrupa selección, calibración y redacción. El mismo identificador interviene en catálogo, vista y liquidación. Conviene compartir el contrato de resultados y comprobar la unión del escritor con el lector antes de reorganizar vistas.

El lint de 958 archivos y typecheck resultaron favorables. Son verificaciones de reglas configuradas, sin acreditar por sí mismas cada ADR. Se revisaron rutas de sesión, pase, administrador y cron, límites, cabeceras privadas y selección de caché. `api-social-cron-public-contracts.test.ts:120–222` incluye 503 sin DB, acceso denegado, marca de agua, no-store, lista limitada y permisos de comentarios. `social-blocks.test.ts:48–109` prueba dueño, auto-bloqueo, validación y 401. Las pruebas de notificaciones cubren el almacén en cliente. Falta validar en navegador dos socios reales de prueba en la misma pestaña. Sin pruebas intrusivas ni lectura de registros privados. El análisis de dependencias y escaneo estático no garantizan ausencia de defectos.

Las cachés de proceso requieren atención en despliegues con varias instancias. Los resultados locales no demuestran invalidación simultánea entre nodos. La disponibilidad de un respaldo de archivo puede ocultar un retraso. Separar métricas de edad, error y uso del respaldo, en particular en live, noticias, cuotas y alertas. La consulta sin límite de liquidación y los fallos absorbidos se detallan en PL-16.

## Registro de validación

Windows, Node 26.13.1, pnpm 12.11.2, Next 15.5.29. CI declara Node 22. El resultado local es del entorno indicado. No se descargaron versiones de Node para simular paridad. Los tiempos incluyen arranque y varían por caché. El servidor de desarrollo permaneció aislado de la salida del build y del servidor next start de Playwright.

### Guardas y muestras durante la investigación

| Comando o grupo | Resultado |
|---|---|
| `pnpm typecheck` | Correcto en el workspace. El generador de tokens resolvió el arranque de PL-22 |
| `node scripts/lint-codebase.mjs` | 958 archivos, cero violaciones |
| `node scripts/check-no-demo-prod.mjs` | Correcto |
| `node scripts/check-no-secrets.mjs` | Correcto en 9,537 archivos del alcance del script |
| `pnpm audit --prod --audit-level=moderate` | Sin avisos conocidos en la consulta |
| `node scripts/check-data-integrity.mjs`, `node scripts/check-prod-readiness.mjs` | Fallaron ambos por las dos ubicaciones de PL-03 |
| `node --test scripts/tests/*.mjs` | 38 de 39. Falla check-data-integrity.test.mjs:142 sobre el árbol real, misma causa PL-03 |
| Vitest focalizado antes del cierre | Web 45/45 en 81.61 s, ingesta 29/29 en 27.68 s, UI 24/24 en 44.82 s. Son subconjuntos, no sumarlos al total |

```sh
pnpm --filter @pitchlab/web exec vitest run tests/transfers-coupons-routes.test.ts tests/api-admin-security-contracts.test.ts tests/api-social-cron-public-contracts.test.ts tests/social-blocks.test.ts tests/market-alerts.test.ts tests/data-health.test.ts tests/settlement-parlays.test.ts tests/picks-catalog-cero-fuga.test.ts --no-file-parallelism --hookTimeout=60000 --testTimeout=60000
pnpm --filter @pitchlab/ingest exec vitest run tests/bzzoiro-season.test.ts tests/health-monitor.test.ts tests/snapshot-validator.test.ts --no-file-parallelism
pnpm --filter @pitchlab/ui exec vitest run tests/notifications.test.ts tests/notification-inbox-store.test.ts tests/preview-spei-store.test.ts --no-file-parallelism
```

### Batería completa en orden

| Orden | Comando | Tiempo | Resultado |
|---|---|---:|---|
| 1 | `pnpm test` | 8 s | Salida 1. Se interrumpió el grafo tras sports-assets, PL-18 |
| 2 | `pnpm build` | 116 s | Salida 0. Guardas correctas. Advertencias de Edge para CompressionStream y DecompressionStream de jose al importar cookies Better Auth |
| 3 | `pnpm build-storybook` | 26 s | Salida 0. Compilación exitosa. No se comparó visualmente cada story |
| 4 | `pnpm e2e` | 583 s | Salida 1. Chromium, tres trabajadores, 96 casos, 91 pasan, 2 fallan, 3 omitidos |

First Load JS informado por Next, en kB. Compartido 104, Login 115, registro 131, Precio 146, Inicio 288, Partido 303, Equipo 283, Jugador 248, Picks 302 y Props 237. No representan peso de datos de vuelo, tiempo interactivo ni experiencia de red real. La advertencia del runtime requiere comprobar compatibilidad en el host antes de cambiar versiones, sin evidencia de caída de sesión asociada.

Playwright usó su configuración de build en 127.0.0.1:3100, escritorio 1440 × 900 y móvil 390 × 844. Incluye reducción de movimiento, navegación por Tab, flechas y Escape, buscador, controles de diálogo, controles de parlay, doble interacción, contraste automático Axe AA en vistas representativas y recorrido de anchuras. Pasaron los casos de SPEI de prueba, referencia única y estado pendiente, ausencia de CLABE en vista anónima y consola no expuesta a beta. Se omitieron los dos estados vacíos de NBA/NHL condicionados a un encuentro sin pronóstico que no existía y la segunda pasada de redimensionado móvil, expresamente cubierta desde escritorio. Los logs de esta corrida incluyen 110 avisos de directo sin clave, 41 fallos 403 de noticias, eventos del limitador de memoria y dos avisos de límite. No se interpretan como registros de producción.

### Repeticiones y cobertura que faltaba tras el corte de pnpm

`pnpm --filter @pitchlab/web exec playwright test e2e/adr055-picks-atomic-kit.spec.ts:293 e2e/ola8-cwv-integrity.spec.ts:488 --project=desktop --workers=1 --repeat-each=2` tardó 40 s.

| Recorrido | Batería inicial | Repetición 1 | Repetición 2 |
|---|---|---|---|
| Inicio → Partido | React #418 al revisar pageErrors | Pasó | Pasó |
| Estabilidad de Parlays | CLS 0.0374 | CLS 0.0374 | CLS 0.0315 |

`pnpm -r --workspace-concurrency=1 --no-bail test` tardó 73 s. La misma aserción de 98 clubes falló en ambos intentos. El segundo completó ocho paquetes. Para cubrir las dependencias omitidas se ejecutaron después, uno por uno, `pnpm --filter @pitchlab/ui test`, `pnpm --filter @pitchlab/ingest test` y `pnpm --filter @pitchlab/web test`.

| Paquete | Pasa | Falla | Omite |
|---|---:|---:|---:|
| contracts | 43 | 0 | 0 |
| db | 105 | 0 | 0 |
| spacetime | 354 | 0 | 39 |
| tokens | 4 | 0 | 0 |
| engines-reference | 394 | 0 | 0 |
| models | 63 | 0 | 0 |
| sports-assets | 7 | 1 | 0 |
| emails | 91 | 0 | 0 |
| ui | 385 | 0 | 0 |
| ingest | 355 | 0 | 1 |
| web | 571 | 2 | 0 |
| **Total por paquete** | **2,372** | **3** | **40** |

Total de Vitest de los 11 paquetes sin contar dos veces reintentos o muestras. La suite web tardó 368 s de pared. Dos fallos adicionales, clasificación MX y catálogo del comparador, se repitieron en un segundo intento con `pnpm --filter @pitchlab/web exec vitest run tests/standings-brackets.test.ts tests/compare-and-search.test.ts --no-file-parallelism --testTimeout=60000 --hookTimeout=60000` (14 pasan, 2 fallan). Ver PL-23 y PL-24. Para MX se contrastaron las etiquetas de ronda de archivos del 10 y 11 de diciembre y temporada. Para Champions se contaron 16 finales y cero próximos en el archivo. No atribuir los tres fallos a infraestructura de pruebas.

Las 39 omisiones de Spacetime incluyen suites explícitamente desactivadas de paridad, pruebas de ledger y artefactos congelados. En ingesta `xg-offline.test.ts:11` depende de caché local. Clasificar qué invariantes siguen vigentes y reponer fixtures auditables antes de usar el conteo como garantía de calibración. La inspección no certifica rentabilidad o capacidad predictiva.

Las evaluaciones locales de CI también pasaron. `pnpm run eval:cortex` obtuvo 8/8 entradas válidas, 16/16 rechazos esperados y 24/24 respaldos deterministas. `pnpm run eval:alerts` obtuvo 16/16, con 13 aceptaciones y 3 rechazos. No equivalen a una llamada privada a un modelo externo.

**Cierre de alcance.** No se dispararon workflows, despliegues ni operaciones de DB de producción. Las salidas temporales de pruebas y compilación las generaron las propias herramientas. Se verificó que los dos archivos generados con cambios de finales de línea no tenían diferencias de contenido y se restituyó el formato original. No se incluye el PIN de desarrollo ni material de autenticación.

# Plan de MVP

- **Fecha:** 2026-12-14. Sustituye la versión del 2026-11-08.
- **Dueño:** Fundador.
- **Pregunta que debe contestar el MVP:** ¿hay aficionados en México que paguen $299 MXN al mes por el análisis de partidos de PitchLab?

## 1. Dónde estamos

### Lo que ya funciona en producción (`pitchlab.mx`)

- Cuentas abiertas, con 7 días de prueba sin tarjeta.
- Cobro manual por transferencia SPEI con referencia única. El acceso se activa con un cupón.
- Análisis de partidos, picks con momio justo, parlays, comunidad, Mi récord y alertas.
- Datos y momios que se actualizan solos por GitHub Actions. El panel «Salud de datos» vive en `/app/admin`.
- Embudo propio en Postgres (`packages/db/src/funnel.ts`): landing → registro (2 pasos) → primer pick sellado → transferencia SPEI → cupón canjeado.

### Lo que no sabemos todavía

| Pregunta | Por qué importa | Cómo la contestamos |
| --- | --- | --- |
| ¿Alguien paga? | Los documentos del proyecto no registran ningún pago confirmado. | Beta con cobro (fase 2). |
| ¿El modelo aporta algo frente al mercado? | Es la promesa central. Sin muestra suficiente, es una afirmación. | `/resultados` con n, desvío de calibración y CLV por liga. |
| ¿Los textos legales aguantan una revisión? | `/precio` ya acepta pagos por SPEI y los textos siguen siendo borradores (`DECISIONES_FUNDADOR_F4.md` §4). | Revisión con un abogado en México (fase 1). |
| ¿Cuánto cuesta operar al mes? | `COST_MODEL.md` es de noviembre y no incluye Bzzoiro ni la IA real. | Sumar las facturas de diciembre. |

### El problema real

En noviembre el MVP eran 3 ligas y un comparador de momios. Hoy el producto cubre 57 ligas, 34 familias de mercados, parlays, comunidad, tipsters con comisiones, Stripe Connect y CFDI. Se construyó mucho y se validó poco. El costo se nota: el CI de `main` lleva varias corridas en rojo, y cada cambio de texto o de navegación rompe pruebas en otro lado.

El MVP no necesita más funciones. Necesita poder cobrar con tranquilidad y ver si alguien paga.

## 2. Alcance

### Dentro: lo que se promete y se vigila a diario

| Área | Alcance |
| --- | --- |
| Ligas con promesa | Liga MX, Premier League y NFL (`FD-01`). Las demás siguen visibles con su estado de datos, pero la portada no promete su cobertura. |
| Análisis por partido | Probabilidades, momio justo, picks con evidencia y Cortex IA. |
| Récord verificable | Picks sellados que no se editan, y `/resultados` con n y calibración. |
| Cuenta y cobro | Registro, prueba de 7 días, SPEI con referencia, cupón y factura a solicitud. |
| Legal | Términos, privacidad, juego responsable y créditos, revisados por un abogado. |

### Congelado: existe, sigue funcionando, pero no recibe trabajo nuevo

- Marketplace de tipsters, comisiones y pagos por Stripe Connect.
- Stripe Checkout, mientras el cobro sea por SPEI.
- Nuevas ligas, nuevas familias de mercados y nuevos motores.
- Rediseños de la landing y de la `ZONA PROTEGIDA`.
- Optimizaciones de velocidad que no corrijan una regresión medida.

Descongelar algo requiere una razón que venga de la beta, no de una idea.

### Decisión pendiente del fundador

- **Props de jugadores:** el 2026-11-11 se decidió esperar datos partido a partido (`DECISIONES_FUNDADOR_F4.md` §3.2). Después, `ADR-055` publicó `/app/props` con datos de Bzzoiro. Hay que decidir si entran al MVP con la etiqueta «en validación» o si se ocultan hasta tener calibración.

## 3. Fases

Las fechas suponen que una sola persona dedica tiempo parcial y que entre el 24 de diciembre y el 1 de enero se avanza poco. El Clausura 2027 de la Liga MX y los playoffs de la NFL empiezan en enero: es el momento natural para invitar gente.

### Fase 0 · Base estable (15–21 de diciembre)

| Tarea | Responsable | Listo cuando |
| --- | --- | --- |
| CI en verde: pruebas E2E desactualizadas y el botón de 38 px en `/app` | Agente | 3 corridas seguidas en verde en `main` |
| Secretos que faltan en GitHub Actions (`THE_ODDS_API_KEY`, `VERCEL_DEPLOY_HOOK_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `PITCHLAB_ADMIN_EMAILS`, `PITCHLAB_SITE_URL`) | Fundador | «Salud de datos» sin alertas durante 7 días |
| Confirmar que el PIN beta está apagado en producción (`PITCHLAB_ALLOW_BETA_PIN_IN_PROD` distinto de `1`, `ADR-067`) | Fundador | Variable revisada en Vercel |
| Congelar el alcance de §2 | Fundador | Este documento aprobado |

### Fase 1 · Cobrar con tranquilidad (22 de diciembre – 4 de enero)

| Tarea | Responsable | Listo cuando |
| --- | --- | --- |
| Revisión legal de `/legal/*` y de lo que promete la portada | Fundador + abogado | Textos aprobados, con nombre y domicilio fiscal del responsable |
| Persona que factura (física o moral) | Fundador + contador | Decidido. La factura se sigue emitiendo a solicitud. |
| Confirmar que el plan de hosting permite uso comercial (Vercel Hobby no lo permite) | Fundador | Plan comercial activo antes del primer pago |

Si la revisión legal no termina el 4 de enero, la fase 2 empieza igual, pero solo con invitados que no pagan.

### Fase 2 · Beta con cobro (5–25 de enero)

- **Quién:** de 30 a 50 personas invitadas a mano. Conocidos que siguen Liga MX, Premier League o NFL, y miembros de 2 o 3 grupos de aficionados. Nada de anuncios pagados.
- **Qué reciben:** 7 días de prueba y, al terminar, el pago por SPEI a $299 o $209 con el cupón de referido.
- **Qué hace el fundador cada semana:**
  1. Revisar el embudo en `/app/admin`.
  2. Hablar con al menos 3 personas que se registraron, incluidas las que no pagaron.
  3. Anotar en una página qué preguntan, qué no entienden y por qué pagan o no pagan.
- **Qué hace el agente:** solo corrige errores que la beta encuentre. Cada error que vea un usuario se corrige en menos de 48 horas.

### Fase 3 · Decisión (semana del 26 de enero)

| Resultado de la beta | Decisión |
| --- | --- |
| 5 o más pagos SPEI | Seguir. Antes de promover PitchLab fuera de la beta: auditoría de seguridad completa (`ADR-067`). Después, abrir a más gente, medir la renovación del mes 2 y evaluar Stripe para el cobro recurrente. |
| De 2 a 4 pagos | Ajustar antes de crecer: precio, mensaje de la portada o alcance. Repetir la beta 3 semanas. |
| 0 o 1 pago | Parar y replantear la propuesta con lo que dijeron los usuarios, antes de escribir más código. |

Con $299 y sin comisión de pasarela, cada pago deja unos $258 MXN sin IVA. Cinco pagos cubren el hosting comercial y la base de datos, pero no el tiempo del fundador. El umbral mide interés real, no rentabilidad.

## 4. Métricas

Solo se miden cosas que hoy se pueden medir con el embudo de `funnel.ts`.

| Métrica | Fuente | Meta de la beta |
| --- | --- | --- |
| Registros completos / invitados | `signup_step2` | ≥ 50 % |
| Primer pick sellado / registros | `first_sealed_pick` | ≥ 40 % |
| Transferencias SPEI / registros | `spei_transfer` | ≥ 10 % |
| Pagos confirmados | `coupon_redeemed` | ≥ 5 |
| Errores visibles sin corregir a las 48 h | Registro manual del fundador | 0 |

No hay meta de retención ni de MRR en esta beta: 3 semanas no alcanzan para medirlas.

## 5. Riesgos

| Riesgo | Qué hacemos |
| --- | --- |
| Cobrar sin revisión legal | Fase 1. Si se retrasa, la beta arranca sin cobro. |
| Momios viejos o un marcador equivocado frente a un usuario que paga | Alertas de «Salud de datos» y la regla de no mostrar momios de más de 72 horas. |
| El modelo se equivoca en partidos visibles | Es normal. El récord íntegro con n es lo que lo vuelve creíble. No se borra nada. |
| El fundador sigue construyendo en vez de vender | El alcance congelado de §2. Cada tarea nueva necesita una razón de la beta. |
| La conversión por SPEI es baja porque transferir cuesta más que pagar con tarjeta | Preguntarlo en las entrevistas. Si es la razón principal, Stripe entra antes de la fase 3. |

## 6. Qué cambió respecto al plan de noviembre

- El cobro es por SPEI manual, no por pasarela.
- Ya no se piden «4 semanas de momios» ni «14 días en staging» antes de lanzar: el producto ya está en producción.
- Las métricas de éxito pasan de porcentajes sobre miles de usuarios a números absolutos de una beta de 30 a 50 personas.
- `PRE_MVP.md` queda como registro histórico.

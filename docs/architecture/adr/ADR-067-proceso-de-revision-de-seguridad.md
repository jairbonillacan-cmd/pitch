# ADR-067 · Proceso de revisión de seguridad con la skill `security-audit`

- **Estado:** Aceptada. El proceso rige desde su publicación. De las acciones, la única urgente es confirmar que el PIN beta está apagado en producción (P0.3 del PRD).
- **Fecha:** 2026-12-13 · **Revisada:** 2026-12-14
- **Complementa:** `ADR-050` (portabilidad), `ADR-057` (ciberseguridad), `ADR-061` (cierre de `ADR-057`)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md`

## Contexto

`ADR-057` define los controles de seguridad, pero no cómo se revisan. El 2026-12-13 se hizo una revisión enfocada, leyendo solo el código, de tres superficies. Salieron dos riesgos que dependen de la configuración del despliegue, no del código:

- **S1 · PIN beta** (`/api/beta/unlock`).
  - Son 4 dígitos, con 5 intentos cada 15 minutos por IP.
  - Si la IP del cliente se lee mal detrás del proxy (`PITCHLAB_TRUSTED_PROXY`), un atacante puede cambiarla en cada intento. No hay un tope global.
  - **Qué lo limita:** con cuentas activas, el código apaga el PIN en producción, salvo que `PITCHLAB_ALLOW_BETA_PIN_IN_PROD` valga `1` (`isBetaPinEnabled` en `beta-auth.ts`). El riesgo solo existe si esa variable está encendida.
- **S2 · CSP de las páginas públicas.** Las rutas fuera del `matcher` del middleware (`/`, `/resultados`, `/motores`, `/blog`, `/legal`, `/verificacion`) permiten `script-src 'unsafe-inline'`. No se encontró ningún punto donde un atacante pueda inyectar un script. Es endurecimiento, no una vulnerabilidad.

El verificador de recibos (`VerificationSurface.tsx`) se revisó sin hallazgos: corre solo en el navegador de quien lo usa y no inserta HTML.

## Decisión

1. **Dos modos de revisión.**
   - **Guía**, por defecto: revisión enfocada en el mismo PR cuando cambia una ruta API, la autenticación, los pagos o las cabeceras. No genera reportes.
   - **Completo:** antes de promover PitchLab fuera de la beta (fase 3 del MVP) y cuando el fundador lo pida. Los reportes se guardan fuera del repositorio.
2. **Qué cuenta como hallazgo.** Hace falta un atacante concreto, un control que se salta, algo afectado y un resultado que se pueda observar. Lo que depende del despliegue se anota como «por validar», sin severidad. Las pruebas se hacen en local, nunca contra producción.
3. **Acciones de S1, en orden:**
   1. Confirmar en Vercel que `PITCHLAB_ALLOW_BETA_PIN_IN_PROD` no vale `1`. Es una revisión de un minuto, antes de la beta con cobro.
   2. Si el PIN tiene que seguir encendido en algún entorno público: agregar un tope global de intentos y subir a 6 dígitos. Al cambiar a 6 dígitos se actualizan el valor de desarrollo `2026`, `AGENTS.md`, las E2E que escriben el PIN y las pruebas `ola1-security`, `ola3-security` y `ola7-security-regressions`.
   3. Documentar el valor de `PITCHLAB_TRUSTED_PROXY` por proveedor en `docs/product/GUIA_CUENTAS_Y_DESPLIEGUE.md`.
4. **Acción de S2:** evaluar hashes SHA-256 de los scripts en línea para quitar `'unsafe-inline'` de esas rutas. No se usa `nonce`, porque obligaría a renderizar en cada visita y se perdería el caché (`ADR-051`). Prioridad baja.

## Alternativas descartadas

- **Auditoría completa en cada PR:** demasiado cara para un equipo de una persona.
- **Escáneres contra producción:** prueban el entorno de los usuarios y no ven el código.

## Cómo se comprueba

| Acción | Prueba |
| --- | --- |
| PIN apagado en producción | Variable revisada en Vercel |
| Tope global, si aplica | Prueba unitaria: intentos desde IP distintas agotan el tope y reciben `429` |
| PIN de 6 dígitos, si aplica | Prueba unitaria: `1234` se rechaza por formato |
| Proxy documentado | La guía de despliegue lista el valor por proveedor |
| CSP pública | Nota con los scripts en línea de esas rutas y sus hashes |

## Consecuencias

- Cada riesgo que depende del despliegue tiene una persona responsable y una forma de comprobarlo.
- Esta revisión no cubre pagos SPEI, canje de cupones ni sesiones. Entran en la auditoría completa antes de promover PitchLab fuera de la beta.

# ADR-067 · Proceso de revisión de seguridad con la skill `security-audit`

- **Estado:** Propuesta
- **Fecha:** 2026-12-13
- **Complementa:** `ADR-050` (portabilidad), `ADR-057` (ciberseguridad nivel alto), `ADR-061` (cierre de `ADR-057`)
- **PRD:** `docs/product/PRD_CALIDAD_VOZ_MOVIMIENTO_PLATAFORMA_SEGURIDAD.md` (R4)

## Contexto

`ADR-057` define los controles: `api-guards.ts`, límite de tasa en PostgreSQL, CSP con `nonce` y el trigger inmutable de `sealed_picks`. Lo que no define es cómo se revisan. Una revisión enfocada del 2026-12-13 con la skill `security-audit` (modo guía, solo lectura del código, sin ejecutar nada) produjo dos hipótesis que dependen de hechos fuera del repositorio:

- **S1 · PIN beta (`/api/beta/unlock`, `apps/web/src/server/beta-auth.ts`).**
  - El PIN es de 4 dígitos (`/^\d{4}$/`, 10,000 combinaciones). Se compara por HMAC en tiempo constante, con límite de 5 intentos cada 15 minutos por IP.
  - La IP sale de `trustedClientIp`: `xff-last` en producción, configurable con `PITCHLAB_TRUSTED_PROXY`.
  - Si el proxy real no coincide con ese modo, la clave del límite se puede falsear. No hay tope global contra intentos distribuidos.
  - Mitigaciones existentes:
    - El PIN se apaga en producción cuando hay cuentas, salvo `PITCHLAB_ALLOW_BETA_PIN_IN_PROD=1`.
    - La cookie se firma con una clave derivada del PIN, así que rotarlo invalida las sesiones.
- **S2 · CSP de rutas públicas.**
  - Las rutas fuera del `matcher` de `apps/web/middleware.ts` (`/`, `/resultados`, `/motores`, `/blog/*`, `/legal/*`, `/verificacion`) reciben la CSP de `next.config.mjs` con `script-src 'self' 'unsafe-inline'`.
  - Las rutas del matcher usan `nonce` más `'strict-dynamic'`.
  - No se encontró un punto de inyección.
- **Revisado sin hallazgo:**
  - El verificador de recibos (`VerificationSurface.tsx`) corre solo en el cliente, solo afecta al propio usuario y limita la profundidad de canonicalización (`MAX_CANONICAL_DEPTH = 32`).
  - No usa `dangerouslySetInnerHTML`, `innerHTML` ni `eval`.

## Decisión

1. **Dos modos de revisión:**
   - **Modo guía (por defecto):** revisión enfocada de una superficie que cambia (ruta API nueva, autenticación, pagos, cabeceras). Se hace en el mismo PR y no genera artefactos.
   - **Modo completo:** antes de cada lanzamiento público y cuando el fundador lo pida explícitamente. Seis fases, `findings.json` validado y reportes fuera del repositorio (`~/security-audit-skill/pitchlab/run-<N>`).
2. **Criterio de evidencia:**
   - Un hallazgo confirmado necesita principal de menor confianza, control que se cruza, recurso afectado y resultado observable.
   - Lo que depende del proxy, del proveedor o de la configuración de despliegue se registra como «necesita validación», sin severidad, con el dato faltante y un plan de verificación local.
   - Nunca se prueba contra entornos desplegados (`ADR-050`).
3. **Acciones para S1, antes del lanzamiento público:**
   - Tope global por ventana en el *bucket* del PIN, además del tope por IP.
   - PIN de 6 dígitos o más (`/^\d{6,}$/`).
   - `PITCHLAB_TRUSTED_PROXY` documentado como obligatorio por proveedor en `docs/product/GUIA_CUENTAS_Y_DESPLIEGUE.md`, con `/api/health` reportando el modo activo sin revelar cabeceras.
4. **Acción para S2:**
   - Evaluar hashes SHA-256 de los scripts en línea (o SRI de Next) para retirar `'unsafe-inline'` de `script-src` en rutas estáticas, sin perder `revalidate` ni `Cache-Control` (`ADR-051`).
   - Se descarta el `nonce` en esas rutas porque obliga a renderizado dinámico.

## Alternativas descartadas

- **Auditoría completa en cada PR:** demasiado costosa. El modo guía cubre el cambio y el modo completo cubre el lanzamiento.
- **Escáneres externos contra producción:** violan la regla de no probar entornos compartidos y no ven el código, que es donde está la evidencia.

## Consecuencias

- Cada riesgo que dependa del despliegue tiene dueño y verificación escrita.
- La skill `security-audit` (Cloudflare, instalada en `~/.claude/skills`) es la referencia de método para agentes y personas.

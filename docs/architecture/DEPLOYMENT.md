# Despliegue y entornos

> **Propósito:** cómo se construye, prueba y publica PitchLab en pitchlab.mx.
> **Consumidores:** el owner de F4, CI y los agentes (cada PR genera un preview).
> **Revisión del 2026-12-13** · Producción y las sondas se detallan en §2. Los entornos auxiliares y servicios previstos requieren confirmación independiente.

## 1. Entornos

| Entorno | URL | DB | Datos | Uso |
|---|---|---|---|---|
| Local | `localhost:9990` (ejemplo, enlace exclusivo a `127.0.0.1`) | PGlite o Postgres de prueba | Seeds demo y fixtures de proveedores grabados | Desarrollo |
| Preview (por PR) | `*.vercel.app` (protegido) | **Branch Neon por PR** (creado y borrado en CI) | Seeds demo | Revisión de cada agente y Storybook |
| Staging | `staging.pitchlab.mx` | Neon branch `staging` | Ingestas reales (fuentes gratuitas) | QA, E2E y SLA de frescura (MVP §4) |
| Producción | `pitchlab.mx` | Neon `main` | Ingestas reales | Usuarios |

## 2. CI/CD (GitHub Actions)

| Workflow | Disparador | Pasos |
|---|---|---|
| `ci.yml` | PR y push | install (pnpm, caché) → lint (ESLint, boundaries, solo tokens, sin `catch {}`) → typecheck → Vitest → build → Storybook build y test (interacción y axe) → snapshots visuales de Playwright → E2E sobre el preview → gitleaks → `pnpm audit` |
| `db-migrate.yml` | Push a `main` que toca `packages/db/migrations/**`, o manual | Guardián de migraciones → estado → `drizzle-kit migrate` sobre Neon `main` (secreto `NEON_DATABASE_URL` en el entorno `production`) → confirma `0` pendientes. Las operaciones destructivas las frena antes `ci.yml` (`scripts/check-migrations.mjs`) salvo `PITCHLAB_ALLOW_DESTRUCTIVE_MIGRATION=1`. Sin secreto, avisa y no migra (usar `scripts/migrate-prod.ps1`). |
| `prod-smoke.yml` | Estado `Vercel` = `success` en un commit de `main`, o manual | Verifica salud, revisión, cabeceras, login, respuestas privadas y rechazo de escritura anónima. El modo estricto falla ante un desafío del borde. Con `PITCHLAB_SMOKE_SESSION_COOKIE` añade lecturas autenticadas. |
| `odds-refresh.yml` | Horarios UTC del workflow o manual | Tras publicar, `sync-crons.mjs` exige el servicio y SHA esperados. Hasta 34 intentos de salud con pausas de 10 s para errores transitorios o revisión pendiente. Una denegación o redirección detiene la operación. Exige acuses separados de liquidación y alertas, sin repetir escrituras. |
| `ingest-*.yml` | cron (`DATA_ARCHITECTURE.md` §2) | Jobs de ingesta con presupuesto y registro en `ingestion_run` |
| `models-*.yml` | cron / manual | Predicción, evaluación y backtests (Python con uv) |
| `backup.yml` | Diario | `pg_dump` a R2 |
| `lint-prompts.yml` | PR que toca `prompts/` | Linter de prompts (F5) |

### Acceso de automatización

Vercel publica desde `main`. Verificar por separado CI, estado de Vercel y coincidencia de `/api/health` con el SHA publicado. La protección de Cloudflare se mantiene en el dominio público.

1. Verificar que el alias HTTPS estable de producción sirve `pitchlab-web` y la misma revisión que el sitio público. Usar el [acceso oficial de automatización](https://vercel.com/docs/deployment-protection/methods-to-bypass-deployment-protection/protection-bypass-automation) del proyecto, sin token personal.
2. En los secretos de Actions, guardar primero `PITCHLAB_AUTOMATION_HEADER` con la cabecera completa `x-vercel-protection-bypass: <valor>` y después `PITCHLAB_AUTOMATION_ORIGIN` con el origen HTTPS sin ruta. La cabecera solo se usa con ese origen. La URL manual en Actions debe quedar vacía o coincidir exactamente. No se siguen redirecciones. La autenticación de cron sigue dependiendo de `CRON_SECRET`.
3. Comprobar la sonda estricta sobre la revisión actual y, en la próxima ejecución programada de momios, los dos acuses y su hora. Verificar también el dominio público por separado. El éxito del despliegue por sí solo no acredita las liquidaciones.
4. Para revertir, retirar primero el origen, después la cabecera y revocar su valor en el proveedor. Sin origen se usan `PITCHLAB_SMOKE_URL` (por defecto `https://pitchlab.mx`) y `PITCHLAB_SITE_URL` sin la cabecera. Si el borde bloquea al runner, la ejecución queda fallida.

## 3. Variables de entorno (nombres; los valores nunca van al repo)

| Variable | Dónde |
|---|---|
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Vercel y Actions |
| `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://pitchlab.mx` | Vercel |
| `GOOGLE_CLIENT_ID/SECRET` (Apple no se usa: cobra) | Vercel |
| `ODDS_API_KEY`, `API_FOOTBALL_KEY` | Actions (los jobs). **Nunca en Vercel cliente.** |
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Actions y Vercel (servidor) |
| `UPSTASH_REDIS_REST_URL/TOKEN` | Vercel |
| `RESEND_API_KEY`, `EMAIL_FROM=no-reply@pitchlab.mx` | Vercel |
| `NEXT_PUBLIC_POSTHOG_KEY`, `POSTHOG_PERSONAL_API_KEY` (flags en el servidor) | Vercel |
| `SENTRY_DSN`, `SENTRY_AUTH_TOKEN` | Vercel y Actions |
| `BILLING_PROVIDER`, `STRIPE_*` o `MERCADOPAGO_*` | Vercel (cuando se decida FD-06) |
| `OPENROUTER_API_KEY`, `AI_MODEL_DEFAULT`, `AI_MODEL_ESCALATION?` | Vercel (W5) |

`packages/config/env.ts` valida todas las variables con Zod al arrancar, y la app no inicia si falta una obligatoria.

## 4. Dominio y correo (pitchlab.mx)

- **DNS:** Cloudflare (gestión) con `pitchlab.mx` y `www` → Vercel. `www` redirige con un 301 al apex. `staging.pitchlab.mx` → Vercel (protegido).
- **Correo transaccional:** subdominio de envío (por ejemplo, `send.pitchlab.mx`) en Resend con SPF, DKIM y DMARC (`p=quarantine` tras 2 semanas en `p=none`).
- **Correo humano** (soporte@, privacidad@ y legal@): proveedor a elegir por el fundador. Las direcciones se publican en Legal y en el aviso de privacidad.
- **HTTPS** automático (Vercel) y HSTS tras validar.

## 5. Presupuestos de rendimiento (gate de CI y Lighthouse CI)

| Ruta | JS inicial (gzip) | LCP de laboratorio |
|---|---:|---:|
| `/`, `/pricing`, `/u/*`, `/p/*` | ≤ 120 KB | ≤ 2.0 s (móvil simulado) |
| `/app/*` | ≤ 220 KB por ruta | ≤ 2.5 s |

En producción: Core Web Vitals en p75 (LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1) vía Vercel Speed Insights o PostHog web vitals, separados de las métricas de laboratorio.

## Plan de hosting y portabilidad (`ADR-050`)

Decisión del fundador (2026-11-20): **PitchLab no depende de Vercel, Google Cloud ni Cloudflare**. Toda la aplicación se empaqueta sobre estándares abiertos (contenedor OCI en `Dockerfile` + Node.js 22 `standalone`, PostgreSQL 15+ estándar vía `postgres.js`, almacenamiento de objetos S3-compatible con SigV4, crons HTTP con `Authorization: Bearer $CRON_SECRET`, proxy TLS estándar con `Host` + `x-forwarded-proto` y anti-abuso desacoplable vía `PITCHLAB_CAPTCHA_PROVIDER`).

- Los adaptadores de Vercel (`apps/web/vercel.json`, `BLOB_READ_WRITE_TOKEN`), Google Cloud (`deploy-cloud-run.yml`, `scripts/setup-google-cloud.sh`, `GCS_AVATAR_BUCKET`) o Cloudflare (`Turnstile`) son **opcionales y desactivables por entorno**; la migración a Google Cloud Run queda pausada para después mientras continúa el desarrollo del producto.
- La matriz completa de migración entre proveedores (VPS/Docker/Coolify, Fly.io, Railway, Render, AWS ECS, Azure, Cloud Run o Vercel) está documentada en `docs/architecture/adr/ADR-050-arquitectura-agnostica-de-proveedor-y-portabilidad.md`.

## 6. Acciones del fundador para F4 (no las puede hacer un agente)

1. Crear las cuentas de servicio (con 2FA): Vercel, Neon, Cloudflare (DNS y R2), Upstash, PostHog, Sentry, Resend y GitHub (repo privado y Actions). Más adelante, The Odds API, API-Football, la pasarela y OpenRouter (W5, con límite de gasto mensual).
2. Apuntar los nameservers de pitchlab.mx a Cloudflare (o crear allí los registros que indique Vercel).
3. Cargar los secretos en Vercel y en GitHub Actions (ningún agente debe manejar claves en texto plano).
4. Elegir el proveedor de correo humano.

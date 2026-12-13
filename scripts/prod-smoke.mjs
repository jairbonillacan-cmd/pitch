import { pathToFileURL } from "node:url";
import { deploymentHeaders, deploymentOrigin } from "./deployment-access.mjs";
export { parseExtraHeader } from "./deployment-access.mjs";

const PRIVATE_API_PATHS = ["/api/me/notifications", "/api/social/blocks"];

function check(results, name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
}

const EDGE_HEADERS = ["server", "x-vercel-id", "x-vercel-cache", "cf-ray", "cf-mitigated", "x-vercel-mitigated"];

export function describeEdge(headers) {
  const parts = EDGE_HEADERS.map((name) => [name, headers.get(name)])
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}=${value}`);
  return parts.length > 0 ? parts.join(" ") : "sin cabeceras de borde";
}

export function smokeTarget(requested, env) {
  const configured = deploymentOrigin(env.PITCHLAB_AUTOMATION_ORIGIN || env.PITCHLAB_SMOKE_URL || "https://pitchlab.mx");
  const base = deploymentOrigin(requested || configured);
  if (base !== configured && env.GITHUB_ACTIONS === "true") {
    throw new Error("El origen manual no coincide con el despliegue configurado.");
  }
  return {
    base,
    sessionCookie: base === configured ? env.PITCHLAB_SMOKE_SESSION_COOKIE ?? "" : "",
    extraHeaders: deploymentHeaders(base, env),
  };
}

export async function runSmoke(baseUrl, { fetchImpl = fetch, sessionCookie = "", extraHeaders = {}, expectedRevision = "" } = {}) {
  const base = baseUrl.replace(/\/+$/, "");
  const results = [];
  const rawFetch = fetchImpl;
  fetchImpl = (url, init = {}) => rawFetch(url, { ...init, signal: AbortSignal.timeout(20000), headers: { ...extraHeaders, ...(init.headers ?? {}) } });

  const health = await fetchImpl(`${base}/api/health`, { redirect: "manual" });
  const edge = describeEdge(health.headers);
  const mitigation = health.headers.get("x-vercel-mitigated") ?? health.headers.get("cf-mitigated");
  if (health.status === 403 && mitigation) {
    return { blockedByEdge: `${mitigation} (${edge})`, edge, results };
  }
  const healthBody = await health.json().catch(() => null);
  check(results, "GET /api/health", health.status === 200 && healthBody?.ok === true, `status=${health.status}`);

  if (expectedRevision) {
    check(results, "Revisión desplegada", healthBody?.revision === expectedRevision, "revisión esperada del despliegue");
  }
  if (results.some((result) => !result.ok)) return { blockedByEdge: null, edge, results };
  const home = await fetchImpl(`${base}/`, { redirect: "manual" });
  check(results, "GET / responde 200", home.status === 200, `status=${home.status}`);
  check(results, "HSTS", Boolean(home.headers.get("strict-transport-security")), "strict-transport-security");
  check(results, "X-Content-Type-Options", home.headers.get("x-content-type-options") === "nosniff", "nosniff");
  check(results, "X-Frame-Options", home.headers.get("x-frame-options") === "DENY", "DENY");
  check(results, "CSP", Boolean(home.headers.get("content-security-policy")), "content-security-policy");

  const notifPage = await fetchImpl(`${base}/app/notifications`, { redirect: "manual" });
  const location = notifPage.headers.get("location") ?? "";
  check(
    results,
    "GET /app/notifications anonimo redirige a login",
    notifPage.status >= 300 && notifPage.status < 400 && location.includes("/login"),
    `status=${notifPage.status}`,
  );

  for (const apiPath of PRIVATE_API_PATHS) {
    const res = await fetchImpl(`${base}${apiPath}`, { redirect: "manual" });
    const cacheControl = res.headers.get("cache-control") ?? "";
    check(
      results,
      `GET ${apiPath} anonimo es 401 privado`,
      res.status === 401 && cacheControl.includes("no-store"),
      `status=${res.status}`,
    );
  }

  const preset = await fetchImpl(`${base}/api/me/avatar/preset`, {
    method: "PUT",
    redirect: "manual",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ presetId: "pl-01" }),
  });
  check(results, "PUT /api/me/avatar/preset sin Origin es 403", preset.status === 403, `status=${preset.status}`);

  if (sessionCookie) {
    for (const apiPath of PRIVATE_API_PATHS) {
      const res = await fetchImpl(`${base}${apiPath}`, { redirect: "manual", headers: { cookie: sessionCookie } });
      check(results, `GET ${apiPath} con sesion es 200`, res.status === 200, `status=${res.status}`);
    }
  }

  return { blockedByEdge: null, edge, results };
}

async function main() {
  const { base, sessionCookie, extraHeaders } = smokeTarget(process.argv[2], process.env);
  const { blockedByEdge, edge, results } = await runSmoke(base, {
    expectedRevision: process.env.EXPECTED_REVISION ?? "",
    sessionCookie,
    extraHeaders,
  });
  if (blockedByEdge) {
    const message = `La protección del despliegue bloqueó la sonda (${blockedByEdge}). Resultado no concluyente. Revisar PITCHLAB_AUTOMATION_ORIGIN y el acceso de automatización.`;
    process.stdout.write(process.env.GITHUB_ACTIONS === "true" ? `::warning::${message}\n` : `AVISO: ${message}\n`);
    process.exitCode = process.env.PITCHLAB_SMOKE_STRICT === "1" ? 1 : 0;
    return;
  }
  for (const result of results) {
    process.stdout.write(`${result.ok ? "OK  " : "FALLA"} ${result.name} (${result.detail})\n`);
  }
  process.stdout.write(`Borde: ${edge}\n`);
  const failed = results.filter((result) => !result.ok).length;
  process.stdout.write(`${results.length - failed}/${results.length} comprobaciones en verde.\n`);
  if (failed > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    const reason = error instanceof TypeError ? "Error de red" : error instanceof Error ? error.message : "error desconocido";
    process.stderr.write(`La prueba de humo no pudo completarse: ${reason}\n`);
    process.exitCode = 1;
  });
}

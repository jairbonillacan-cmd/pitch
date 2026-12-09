import { pathToFileURL } from "node:url";

const PRIVATE_API_PATHS = ["/api/me/notifications", "/api/social/blocks"];

function check(results, name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
}

export async function runSmoke(baseUrl, { fetchImpl = fetch, sessionCookie = "" } = {}) {
  const base = baseUrl.replace(/\/+$/, "");
  const results = [];

  const health = await fetchImpl(`${base}/api/health`, { redirect: "manual" });
  const healthBody = await health.json().catch(() => null);
  check(results, "GET /api/health", health.status === 200 && healthBody?.ok === true, `status=${health.status}`);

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

  return results;
}

async function main() {
  const baseUrl = process.argv[2] ?? process.env.PITCHLAB_SMOKE_URL ?? "https://pitchlab.mx";
  const results = await runSmoke(baseUrl, { sessionCookie: process.env.PITCHLAB_SMOKE_SESSION_COOKIE ?? "" });
  for (const result of results) {
    process.stdout.write(`${result.ok ? "OK  " : "FALLA"} ${result.name} (${result.detail})\n`);
  }
  const failed = results.filter((result) => !result.ok).length;
  process.stdout.write(`${results.length - failed}/${results.length} comprobaciones en verde.\n`);
  if (failed > 0) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    process.stderr.write(`La prueba de humo no pudo completarse: ${error instanceof Error ? error.message : "error desconocido"}\n`);
    process.exitCode = 1;
  });
}

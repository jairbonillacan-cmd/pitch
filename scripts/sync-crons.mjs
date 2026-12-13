import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";
import { deploymentHeaders, deploymentOrigin } from "./deployment-access.mjs";

class Retryable extends Error {}

export async function dispatch({ base, revision, token, attempts = 34, fetchImpl = fetch, wait = sleep, env = {} }) {
  if (!token || !/^[a-f0-9]{40}$/i.test(revision ?? "") || !Number.isSafeInteger(attempts) || attempts < 1) {
    throw new Error("Falta configuración de origen, revisión o cron.");
  }
  const origin = deploymentOrigin(base);
  const access = deploymentHeaders(origin, env);
  const get = async (path, credentials = {}) => {
    const headers = { ...access, ...credentials };
    const response = await fetchImpl(new URL(path, origin), { redirect: "manual", cache: "no-store", headers, signal: AbortSignal.timeout(headers.Authorization ? 90000 : 5000) });
    if (response.status === 403 && (response.headers.has("cf-mitigated") || response.headers.has("x-vercel-mitigated"))) {
      throw new Error("HTTP 403 de la protección del despliegue. Revisar acceso de automatización.");
    }
    if ([408, 429, 500, 502, 503, 504].includes(response.status)) throw new Retryable("HTTP " + response.status);
    if (response.status !== 200) throw new Error("HTTP " + response.status);
    if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("Respuesta no JSON");
    const body = await response.json().catch(() => null);
    if (body?.ok !== true || body.partial) throw new Error("Respuesta incompleta");
    return body;
  };
  for (let i = 0; i < attempts; i++) {
    try {
      const health = await get("/api/health");
      if (health.service !== "pitchlab-web") throw new Error("Servicio inesperado");
      if (health.revision === revision) break;
      throw new Retryable("Revisión pendiente");
    } catch (error) {
      const transient = error instanceof Retryable || error.name === "TimeoutError" || error instanceof TypeError;
      if (!transient || i + 1 === attempts) {
        const reason = error instanceof TypeError ? "Error de red" : error.message;
        throw new Error("No se acreditó la revisión. " + reason);
      }
      await wait(10000);
    }
  }
  const reports = [];
  const failures = [];
  for (const name of ["settle-picks", "push-alerts"]) {
    try {
      const start = Date.now();
      const body = await get("/api/cron/" + name, { Authorization: "Bearer " + token });
      const count = name === "settle-picks" ? body.checkedPending : body.prematchGamesChecked;
      const disabled = name === "push-alerts" && body.configured === false;
      if (!Number.isFinite(Date.parse(body.ranAtUtc)) || (!disabled && (!Number.isSafeInteger(count) || count < 0))) throw new Error("Acuse inválido");
      reports.push(name + ": " + (disabled ? "desactivado" : count) + " · " + body.ranAtUtc + " · " + (Date.now() - start) + " ms");
    } catch (error) {
      const reason = error instanceof TypeError ? "Error de red" : error.message;
      failures.push(name + ": " + (error.name === "TimeoutError" ? "tiempo agotado" : reason));
    }
  }
  if (failures.length) throw new Error([...failures, ...reports].join(" · "));
  return reports;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const base = process.env.PITCHLAB_AUTOMATION_ORIGIN || process.env.PITCHLAB_SITE_URL;
    const results = await dispatch({ base, revision: process.env.EXPECTED_REVISION, token: process.env.CRON_SECRET, env: process.env });
    for (const result of results) process.stdout.write(result + "\n");
  } catch (error) {
    process.stderr.write("::error::" + error.message + "\n");
    process.exitCode = 1;
  }
}

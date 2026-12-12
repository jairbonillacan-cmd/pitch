import { pathToFileURL } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

export async function dispatch({ base, revision, token, attempts = 24, fetchImpl = fetch }) {
  if (!token || !/^[a-f0-9]{40}$/i.test(revision ?? "") || !URL.canParse(base) ||
    new URL(base).protocol !== "https:" || !Number.isSafeInteger(attempts) || attempts < 1) {
    throw new Error("Falta configuración de origen, revisión o cron.");
  }
  const get = async (path, headers = {}) => {
    const response = await fetchImpl(new URL(path, base), { redirect: "manual", cache: "no-store", headers, signal: AbortSignal.timeout(headers.Authorization ? 90000 : 5000) });
    if (response.status !== 200) throw new Error("HTTP " + response.status);
    if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("Respuesta no JSON");
    const body = await response.json().catch(() => null);
    if (body?.ok !== true || body.partial) throw new Error("Respuesta incompleta");
    return body;
  };
  for (let i = 0; i < attempts; i++) {
    try {
      const health = await get("/api/health");
      if (health.service === "pitchlab-web" && health.revision === revision) break;
      throw new Error("Revisión pendiente");
    } catch (error) {
      if (i + 1 === attempts) throw new Error("No se acreditó la revisión. " + error.message);
      await sleep(10000);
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
      failures.push(name + ": " + (error.name === "TimeoutError" ? "tiempo agotado" : error.message));
    }
  }
  if (failures.length) throw new Error([...failures, ...reports].join(" · "));
  return reports;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const results = await dispatch({ base: process.env.PITCHLAB_SITE_URL, revision: process.env.EXPECTED_REVISION, token: process.env.CRON_SECRET });
    for (const result of results) process.stdout.write(result + "\n");
  } catch (error) {
    process.stderr.write("::error::" + error.message + "\n");
    process.exitCode = 1;
  }
}

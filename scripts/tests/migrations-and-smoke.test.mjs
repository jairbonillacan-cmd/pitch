import assert from "node:assert/strict";
import test from "node:test";

import { auditMigrations } from "../check-migrations.mjs";
import { computePending } from "../db-migration-status.mjs";
import { parseExtraHeader, runSmoke, smokeTarget } from "../prod-smoke.mjs";

function journal(tags, start = 1000) {
  return tags.map((tag, idx) => ({ idx, tag, when: start + idx }));
}

function bodiesOf(map) {
  return new Map(Object.entries(map));
}

test("auditMigrations acepta un historial consistente sin base", () => {
  const result = auditMigrations({
    entries: journal(["0000_inicial", "0001_extra"]),
    bodies: bodiesOf({ "0000_inicial": "CREATE TABLE a (id int);", "0001_extra": "ALTER TABLE a ADD COLUMN b int;" }),
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.warnings.length, 1);
});

test("auditMigrations detecta SQL fuera del journal y entradas sin archivo", () => {
  const result = auditMigrations({
    entries: journal(["0000_inicial", "0001_falta"]),
    bodies: bodiesOf({ "0000_inicial": "SELECT 1;", "0002_huerfana": "SELECT 2;" }),
  });
  assert.ok(result.errors.some((error) => error.includes("0001_falta.sql")));
  assert.ok(result.errors.some((error) => error.includes("0002_huerfana.sql no esta en _journal.json")));
});

test("auditMigrations exige when creciente e idx secuencial", () => {
  const result = auditMigrations({
    entries: [
      { idx: 0, tag: "0000_a", when: 2000 },
      { idx: 2, tag: "0001_b", when: 1500 },
    ],
    bodies: bodiesOf({ "0000_a": "SELECT 1;", "0001_b": "SELECT 2;" }),
  });
  assert.ok(result.errors.some((error) => error.includes("idx=2")));
  assert.ok(result.errors.some((error) => error.includes("fuera de orden")));
});

test("auditMigrations bloquea editar una migracion ya publicada y tolera CRLF", () => {
  const base = bodiesOf({ "0000_inicial": "CREATE TABLE a (id int);\n" });
  const edited = auditMigrations({
    entries: journal(["0000_inicial"]),
    bodies: bodiesOf({ "0000_inicial": "CREATE TABLE a (id bigint);\n" }),
    baseBodies: base,
  });
  assert.ok(edited.errors.some((error) => error.includes("fue modificada")));

  const same = auditMigrations({
    entries: journal(["0000_inicial"]),
    bodies: bodiesOf({ "0000_inicial": "CREATE TABLE a (id int);\n" }),
    baseBodies: base,
  });
  assert.deepEqual(same.errors, []);
});

test("auditMigrations frena operaciones destructivas nuevas salvo permiso explicito", () => {
  const input = {
    entries: journal(["0000_inicial", "0001_borra"]),
    bodies: bodiesOf({ "0000_inicial": "CREATE TABLE a (id int, b int);", "0001_borra": "ALTER TABLE a DROP COLUMN b;" }),
    baseBodies: bodiesOf({ "0000_inicial": "CREATE TABLE a (id int, b int);" }),
  };
  const blocked = auditMigrations(input);
  assert.deepEqual(blocked.added, ["0001_borra"]);
  assert.ok(blocked.errors.some((error) => error.includes("drop-column")));

  const allowed = auditMigrations({ ...input, allowDestructive: true });
  assert.deepEqual(allowed.errors, []);
  assert.ok(allowed.warnings.some((warning) => warning.includes("drop-column")));
});

test("auditMigrations no confunde RENAME CONSTRAINT con renombrar tablas", () => {
  const result = auditMigrations({
    entries: journal(["0000_a", "0001_b"]),
    bodies: bodiesOf({ "0000_a": "SELECT 1;", "0001_b": 'ALTER TABLE "t" RENAME CONSTRAINT "x" TO "y";' }),
    baseBodies: bodiesOf({ "0000_a": "SELECT 1;" }),
  });
  assert.deepEqual(result.errors, []);
});

test("computePending usa el ultimo created_at aplicado", () => {
  const entries = [
    { tag: "0000_a", when: 100, hash: "h0" },
    { tag: "0001_b", when: 200, hash: "h1" },
    { tag: "0002_c", when: 300, hash: "h2" },
  ];
  assert.deepEqual(computePending(entries, []), ["0000_a", "0001_b", "0002_c"]);
  assert.deepEqual(computePending(entries, [{ hash: "h1", created_at: "200" }, { hash: "h0", created_at: "100" }]), ["0002_c"]);
  assert.deepEqual(computePending(entries, [{ hash: "h2", created_at: "300" }]), []);
});

function fakeResponse(status, headers = {}, body = null) {
  return {
    status,
    headers: new Headers(headers),
    json: async () => body,
  };
}

function fakeFetch(overrides = {}) {
  const calls = [];
  const impl = async (url, init = {}) => {
    const { pathname } = new URL(url);
    calls.push({ pathname, init });
    const key = `${init.method ?? "GET"} ${pathname}${init.headers?.cookie ? " +cookie" : ""}`;
    if (overrides[key]) return overrides[key]();
    if (pathname === "/api/health") return fakeResponse(200, {}, { ok: true });
    if (pathname === "/") {
      return fakeResponse(200, {
        "strict-transport-security": "max-age=63072000",
        "x-content-type-options": "nosniff",
        "x-frame-options": "DENY",
        "content-security-policy": "default-src 'self'",
      });
    }
    if (pathname === "/app/notifications") return fakeResponse(307, { location: "/login?next=%2Fapp%2Fnotifications" });
    if (pathname === "/api/me/avatar/preset") return fakeResponse(403);
    if (init.headers?.cookie) return fakeResponse(200);
    return fakeResponse(401, { "cache-control": "private, no-store" });
  };
  return { impl, calls };
}

test("la URL manual nunca redirige el secreto ni la sesión del entorno a otro destino", () => {
  const env = {
    GITHUB_ACTIONS: "true",
    PITCHLAB_AUTOMATION_ORIGIN: "https://deployed.test/",
    PITCHLAB_SMOKE_URL: "https://public.test",
    PITCHLAB_SMOKE_SESSION_COOKIE: "session=fixture",
    PITCHLAB_AUTOMATION_HEADER: "X-Test-Access: fixture",
  };
  const target = smokeTarget("", env);
  assert.deepEqual(target, {
    base: "https://deployed.test", sessionCookie: "session=fixture", extraHeaders: { "x-test-access": "fixture" },
  });
  assert.deepEqual(smokeTarget("https://deployed.test", env), target);
  for (const url of ["https://public.test", "https://deployed.test:8443", "https://user@deployed.test", "http://deployed.test", "https://deployed.test/path"]) {
    assert.throws(() => smokeTarget(url, env));
  }
  assert.deepEqual(smokeTarget("https://public.test", { ...env, GITHUB_ACTIONS: "" }), {
    base: "https://public.test", sessionCookie: "", extraHeaders: {},
  });
  assert.deepEqual(smokeTarget("", { ...env, PITCHLAB_AUTOMATION_ORIGIN: "" }).extraHeaders, {});
});

test("rechaza configuraciones incompletas y cabeceras que alteren la identidad de la petición", () => {
  for (const header of ["", "Authorization: fixture", "Cookie: fixture", "X-Forwarded-For: fixture", "X-Test: ok\r\nX-Other: fixture"]) {
    assert.throws(() => smokeTarget("", {
      PITCHLAB_AUTOMATION_ORIGIN: "https://deployed.test",
      PITCHLAB_AUTOMATION_HEADER: header,
    }), /automatización/);
  }
});

test("una revisión anterior no habilita las sondas con sesión ni el PUT de prueba", async () => {
  const { impl, calls } = fakeFetch({ "GET /api/health": () => fakeResponse(200, {}, { ok: true, revision: "b".repeat(40) }) });
  const { results } = await runSmoke("https://ejemplo.test", {
    fetchImpl: impl, sessionCookie: "session=fixture", expectedRevision: "a".repeat(40),
  });
  assert.equal(results.at(-1).ok, false);
  assert.deepEqual(calls.map((c) => c.pathname), ["/api/health"]);
  assert.equal(calls[0].init.headers.cookie, undefined);
});

test("runSmoke pasa contra un despliegue sano y omite la parte con sesion sin cookie", async () => {
  const { impl, calls } = fakeFetch();
  const { blockedByEdge, results } = await runSmoke("https://ejemplo.test/", { fetchImpl: impl });
  assert.equal(blockedByEdge, null);
  assert.equal(results.filter((result) => !result.ok).length, 0);
  assert.equal(calls.some((call) => call.init.headers?.cookie), false);
});

test("runSmoke reconoce el bloqueo del firewall de Vercel y no lo confunde con una caida", async () => {
  const { impl, calls } = fakeFetch({ "GET /api/health": () => fakeResponse(403, { "x-vercel-mitigated": "challenge" }) });
  const { blockedByEdge, results } = await runSmoke("https://ejemplo.test", { fetchImpl: impl });
  assert.equal(blockedByEdge, "challenge (x-vercel-mitigated=challenge)");
  assert.deepEqual(results, []);
  assert.equal(calls.length, 1);

  const down = fakeFetch({ "GET /api/health": () => fakeResponse(403) });
  const outcome = await runSmoke("https://ejemplo.test", { fetchImpl: down.impl });
  assert.equal(outcome.blockedByEdge, null);
  assert.equal(outcome.results[0].ok, false);
});

test("runSmoke envia la cabecera de bypass en todas las sondas", async () => {
  const { impl, calls } = fakeFetch();
  await runSmoke("https://ejemplo.test", { fetchImpl: impl, extraHeaders: parseExtraHeader("x-bypass: abc123") });
  assert.ok(calls.length >= 6);
  assert.ok(calls.every((call) => call.init.headers?.["x-bypass"] === "abc123"));
  assert.deepEqual(parseExtraHeader("sin-separador"), {});
  assert.deepEqual(parseExtraHeader(": vacio"), {});
});

test("runSmoke marca falla si una API privada responde sin no-store", async () => {
  const { impl } = fakeFetch({ "GET /api/social/blocks": () => fakeResponse(401, { "cache-control": "public, max-age=60" }) });
  const { results } = await runSmoke("https://ejemplo.test", { fetchImpl: impl });
  const failed = results.filter((result) => !result.ok).map((result) => result.name);
  assert.deepEqual(failed, ["GET /api/social/blocks anonimo es 401 privado"]);
});

test("runSmoke valida las rutas privadas con cookie de sesion", async () => {
  const { impl } = fakeFetch({ "GET /api/me/notifications +cookie": () => fakeResponse(401) });
  const { results } = await runSmoke("https://ejemplo.test", { fetchImpl: impl, sessionCookie: "s=1" });
  const failed = results.filter((result) => !result.ok).map((result) => result.name);
  assert.deepEqual(failed, ["GET /api/me/notifications con sesion es 200"]);
});

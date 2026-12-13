import test from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../sync-crons.mjs";

const base = "https://test.invalid";
const revision = "a".repeat(40);
const now = new Date().toISOString();
const options = { base, revision, token: "fixture", attempts: 1 };
const health = { service: "pitchlab-web", ok: true, revision };
const ok = { ok: true, ranAtUtc: now };

test("admite una publicación que tarda 280 segundos sin adelantar las escrituras", async () => {
  let elapsed = 0;
  const writes = [];
  await dispatch({
    base, revision, token: "fixture", wait: async (ms) => { elapsed += ms; },
    fetchImpl: async (url) => {
      if (url.pathname === "/api/health") return Response.json(elapsed < 280000 ? { ...health, revision: "old" } : health);
      writes.push([url.pathname, elapsed]);
      return Response.json({ ...ok, checkedPending: 0, configured: false });
    },
  });
  assert.deepEqual(writes, [["/api/cron/settle-picks", 280000], ["/api/cron/push-alerts", 280000]]);
});

test("detiene accesos denegados antes de enviar el token o agotar la espera de publicación", async () => {
  for (const status of [302, 401, 403]) {
    const calls = [];
    const headers = status === 403 ? { "cf-mitigated": "challenge" } : {};
    await assert.rejects(dispatch({
      ...options, attempts: 2, wait: async () => assert.fail("Acceso definitivo"),
      fetchImpl: async (url, init) => {
        calls.push([url.pathname, init.headers.Authorization, init.redirect]);
        return new Response(null, { status, headers });
      },
    }), status === 403 ? /403.*protección/ : new RegExp("HTTP " + status));
    assert.deepEqual(calls, [["/api/health", undefined, "manual"]]);
  }
});

test("reintenta una caída temporal y una revisión antigua sin repetir la liquidación", async () => {
  const waits = [];
  const paths = [];
  const replies = [
    new Response(null, { status: 503 }), Response.json({ ...health, revision: "b".repeat(40) }),
    Response.json(health), Response.json({ ...ok, checkedPending: 1 }), Response.json({ ...ok, configured: false }),
  ];
  await dispatch({
    ...options, attempts: 3, wait: async (ms) => waits.push(ms),
    fetchImpl: async (url) => { paths.push(url.pathname); return replies.shift(); },
  });
  assert.deepEqual(waits, [10000, 10000]);
  assert.deepEqual(paths, ["/api/health", "/api/health", "/api/health", "/api/cron/settle-picks", "/api/cron/push-alerts"]);
});

test("la cabecera de automatización queda vinculada al origen configurado y separada del token de cron", async () => {
  for (const origin of [base + "/", "https://other.invalid"]) {
    const env = { PITCHLAB_AUTOMATION_ORIGIN: origin, PITCHLAB_AUTOMATION_HEADER: "X-Test-Access: fixture", PITCHLAB_SMOKE_SESSION_COOKIE: "session=fixture" };
    const replies = [Response.json(health), Response.json({ ...ok, checkedPending: 0 }), Response.json({ ...ok, configured: false })];
    const calls = [];
    await dispatch({ ...options, env, fetchImpl: async (url, init) => {
      calls.push(new Headers(init.headers));
      return replies.shift();
    } });
    assert.equal(calls.length, 3);
    for (const headers of calls) {
      assert.equal(headers.get("x-test-access"), origin === base + "/" ? "fixture" : null);
      assert.equal(headers.get("cookie"), null);
    }
    assert.deepEqual(calls.map((h) => h.get("authorization")), [null, "Bearer fixture", "Bearer fixture"]);
  }
});

test("no ejecuta tareas sobre una revisión anterior o una página de bloqueo", async () => {
  for (const response of [Response.json({ ...health, revision: "old" }), new Response("<html>")]) {
    let calls = 0;
    await assert.rejects(dispatch({ ...options, fetchImpl: async () => { calls++; return response; } }));
    assert.equal(calls, 1);
  }
});

test("registra los dos resultados aunque la primera llamada falle y no repite escrituras", async () => {
  for (const failure of [new Response("", { status: 401 }), new Response("", { status: 503 }), Response.json({ ...ok, partial: true }), new Response("<html>")]) {
    const replies = [Response.json(health), failure, Response.json({ ...ok, configured: false })];
    await assert.rejects(dispatch({ ...options, fetchImpl: async () => replies.shift() }), /settle-picks/);
    assert.equal(replies.length, 0);
  }
});

test("acepta ejecución sin pendientes y distingue push desactivado", async () => {
  const replies = [Response.json(health), Response.json({ ...ok, checkedPending: 0 }), Response.json({ ...ok, configured: false })];
  const records = await dispatch({ ...options, fetchImpl: async () => replies.shift() });
  assert.ok(records[0].startsWith("settle-picks: 0 · " + now));
  assert.ok(records[1].startsWith("push-alerts: desactivado · " + now));
});

test("no repite el cron agotado ni omite la tarea siguiente", async () => {
  let calls = 0;
  await assert.rejects(dispatch({
    ...options,
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return Response.json(health);
      if (calls === 2) throw new DOMException("timeout", "TimeoutError");
      return Response.json({ ...ok, prematchGamesChecked: 0 });
    },
  }), /tiempo agotado/);
  assert.equal(calls, 3);
});

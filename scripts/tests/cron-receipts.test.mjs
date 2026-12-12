import test from "node:test";
import assert from "node:assert/strict";
import { dispatch } from "../sync-crons.mjs";

const base = "https://test.invalid";
const revision = "a".repeat(40);
const now = new Date().toISOString();
const options = { base, revision, token: "fixture", attempts: 1 };
const health = { service: "pitchlab-web", ok: true, revision };
const ok = { ok: true, ranAtUtc: now };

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

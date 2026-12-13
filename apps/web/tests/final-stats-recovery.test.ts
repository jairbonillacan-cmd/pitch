import { describe, expect, it } from "vitest";
import { createFinalStatsRecovery } from "../src/server/final-stats-recovery";
import { memoryLiveStore, type LiveDeps } from "../src/server/live";

const event = {
  id: 602407, league_id: 19, home_team_id: 309, away_team_id: 317, event_date: "2026-11-14T23:00:00Z",
  status: "finished", home_score: 1, away_score: 2, home_score_ht: 0, away_score_ht: 1,
};
const score = {
  gameId: "qro", home: 1, away: 2, observedAt: null,
  fixture: {
    league: "liga-mx", homeTeam: "liga-mx.queretaro", awayTeam: "liga-mx.monterrey",
    kickoff: Date.parse(event.event_date), ids: ["qro", "previous"],
  },
};
const raw = { event_id: event.id, stats: { home: { corner_kicks: 5 }, away: { corner_kicks: 4 } } };

function scenario(overrides: { events?: object[]; stats?: object; status?: number; elapsed?: number; next?: string } = {}) {
  const calls: string[] = [];
  let clock = Date.parse("2026-11-15T12:00:00Z");
  const feed: LiveDeps = {
    store: memoryLiveStore(), budget: { dailyMax: 500, reserve: 5 }, candidates: () => [],
    now: () => new Date(clock),
    fetch: async (url) => {
      calls.push(url);
      clock += overrides.elapsed ?? 0;
      const events = overrides.events ?? [event];
      const body = url.endsWith("/stats/") ? overrides.stats ?? raw
          : url.includes("?") ? { results: url.includes("league=20") ? [] : events, next: overrides.next }
        : events[0];
      return { body, status: overrides.status ?? 200, remaining: 400 };
    },
  };
  return { calls, feed, ...createFinalStatsRecovery(feed) };
}

describe("captura automática de finales", () => {
  it("reconstruye la identidad publicada de Champions sin depender del catálogo de escudos", async () => {
    const gameId = "champions-league-2026-11-14-ajax-benfica-bq7xyj";
    const fixture = { ...score.fixture, league: "champions-league", homeTeam: "champions-league.ajax",
      awayTeam: "champions-league.benfica", ids: [gameId] };
    const match = { ...event, league_id: 7, home_team: "Ajax", away_team: "Benfica" };
    for (const change of [{}, { home_team: "Ajax B" }, { id: 602408 }, { away_team: "Porto" }]) {
      const run = scenario({ events: [{ ...match, ...change }], stats: { ...raw, event_id: change.id ?? event.id } });
      expect(await run.recover({ ...score, gameId, fixture }, "corners_total")).toBe(!Object.keys(change).length);
      expect(run.calls.filter((url) => url.endsWith("/stats/"))).toHaveLength(Object.keys(change).length ? 0 : 1);
    }
  });

  it.each([
    { league_id: 3 }, { status: "inprogress" }, { home_score: 0 }, { home_team_id: 317 },
    { away_team_id: 309 }, { event_date: "2026-11-14T23:01:00Z" }, { extra_time_score: { home: 1, away: 1 } },
    { penalty_shootout: { home: 5, away: 4 } },
  ])("no consulta estadísticas para un evento incompatible %j", async (change) => {
    const run = scenario({ events: [{ ...event, ...change }] });
    expect(await run.recover(score, "corners_total")).toBe(false);
    expect(run.calls.some((url) => url.endsWith("/stats/"))).toBe(false);
    expect((await run.feed.store.links(score.fixture.ids)).size).toBe(0);
  });

  it.each([
    { events: [event, { ...event, id: 602408 }] }, { next: "/events/?offset=100" },
    { stats: { ...raw, event_id: 602408 } }, { stats: { stats: raw.stats } },
    { events: [{ ...event, home_score_ht: 2 }] },
  ])("no vincula datos ambiguos, incompletos o imposibles %j", async (overrides) => {
    const run = scenario(overrides);
    expect(await run.recover(score, "shots_total")).toBe(false);
    expect(await run.feed.store.read("live:stats-recovered:qro", run.feed.now())).toBeNull();
    expect((await run.feed.store.links(score.fixture.ids)).size).toBe(0);
  });

  it("respeta el vínculo de un alias y evita consultas repetidas entre ejecuciones", async () => {
    const run = scenario();
    await run.feed.store.saveLinks([{ gameId: "previous", providerEventId: "602407", method: "kickoff+teams" }], run.feed.now());
    expect(await run.recover(score, "shots_total")).toBe(true);
    expect(await run.recover(score, "corners_team")).toBe(false);
    expect(await createFinalStatsRecovery(run.feed).recover(score, "shots_total")).toBe(false);
    expect(run.calls).toEqual(["/events/602407/", "/events/602407/stats/"]);
    expect(await run.feed.store.read("live:stats-recovered:previous", run.feed.now())).not.toBeNull();
  });

  it("elige un alias válido cuando la clave histórica no se puede vincular en PostgreSQL", async () => {
    const run = scenario();
    const gameId = "old:mx:qro-mty";
    const legacy = { ...score, gameId, fixture: { ...score.fixture, ids: [gameId] } };
    expect(await run.recover(legacy, "corners_total")).toBe(false);
    expect(run.calls).toEqual([]);
    const fixture = { ...legacy.fixture, ids: [gameId, "valid-mx"] };
    expect(await run.recover({ ...legacy, fixture }, "corners_total")).toBe(true);
    expect(await run.feed.store.links(fixture.ids)).toEqual(new Map([["valid-mx", "602407"]]));
  });

  it("no consume llamadas en mercados de marcador, props, partidos futuros o sin identidad", async () => {
    const run = scenario();
    for (const market of ["h2h", "totals", "player_props", "mlb_f5"]) {
      expect(await run.recover(score, market)).toBe(false);
    }
    for (const fixture of [undefined, { ...score.fixture, homeTeam: "missing" },
      { ...score.fixture, kickoff: Date.parse("2026-12-15T12:00:00Z") }]) {
      expect(await run.recover({ ...score, fixture }, "corners_total")).toBe(false);
    }
    expect(run.calls).toEqual([]);
  });

  it("detiene consultas al vencer el presupuesto y respeta la reserva del lector en vivo", async () => {
    const slow = scenario({ elapsed: 12_001 });
    expect(await slow.recover(score, "corners_total")).toBe(false);
    expect(slow.calls).toHaveLength(1);
    expect(slow.report.deferred).toBe(1);
    const quota = scenario();
    await quota.feed.store.countRequest(quota.feed.now(), 4);
    expect(await quota.recover(score, "corners_total")).toBe(false);
    expect(quota.calls).toEqual([]);
    expect(quota.report.requests).toBe(0);
    expect(quota.report.failed).toBe(1);
  });

  it("limita las peticiones en toda la ejecución y corta ante una respuesta 429", async () => {
    for (const status of [200, 429]) {
      const run = scenario({ status, events: [] });
      for (let i = 0; i < 20; i++) {
        const gameId = "g-" + i;
        const fixture = { ...score.fixture, ids: [gameId], kickoff: score.fixture.kickoff - i * 86_400_000 };
        await run.recover({ ...score, gameId, fixture }, "corners_total");
      }
      expect(run.calls.length).toBe(status === 200 ? 12 : 1);
      expect(run.report.deferred).toBeGreaterThan(0);
      expect(run.report.failed).toBe(status === 200 ? 0 : 1);
    }
  });
});

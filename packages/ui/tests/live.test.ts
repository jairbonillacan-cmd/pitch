import { formatConfirmedScore } from "../src/platform/club/home/home-view-helpers";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { LiveMatchDetail, LiveScoreboardEntry } from "@pitchlab/contracts";
import { createPollingStore } from "../src/platform/live/live-store";
import { LiveMatchPanelView } from "../src/platform/live/LiveMatchCenter";
import { buildLiveNotifications, type LiveAlertRow, type PlatformGame } from "../src/index";

/** Reloj y temporizadores falsos: permiten ver cuántas lecturas agenda el navegador. */
function harness(responses: { nextPollSeconds: number | null }[]) {
  let now = 0;
  let visible = true;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 1;
  const calls: string[] = [];
  let visibilityFn: (() => void) | null = null;
  const store = createPollingStore<{ nextPollSeconds: number | null }>("/api/live/scoreboard", {
    now: () => now,
    isVisible: () => visible,
    onVisibilityChange: (fn) => {
      visibilityFn = fn;
      return () => {
        visibilityFn = null;
      };
    },
    setTimer: (fn, ms) => {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return id;
    },
    clearTimer: (id) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    fetchImpl: (async (url: string) => {
      calls.push(url);
      const body = responses[Math.min(calls.length - 1, responses.length - 1)]!;
      return { ok: true, json: async () => body } as Response;
    }) as unknown as typeof fetch,
  });
  const flush = () => new Promise((r) => setTimeout(r, 0));
  /** Avanza el reloj y dispara lo vencido (sin contar los tiempos límite de 8 s ya resueltos). */
  const advance = async (ms: number) => {
    now += ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      due.fn();
      await flush();
    }
  };
  return {
    store,
    calls,
    advance,
    flush,
    pending: () => timers.length,
    hide: () => {
      visible = false;
      visibilityFn?.();
    },
    show: () => {
      visible = true;
      visibilityFn?.();
    },
  };
}

describe("sondeo del navegador a nuestra API", () => {
  it("una sola lectura aunque haya varios suscriptores, y sigue la cadencia que dicta el servidor", async () => {
    const h = harness([{ nextPollSeconds: 15 }, { nextPollSeconds: 15 }, { nextPollSeconds: null }]);
    const off1 = h.store.subscribe(() => undefined);
    const off2 = h.store.subscribe(() => undefined);
    await h.flush();
    expect(h.calls).toHaveLength(1);
    await h.advance(15_000);
    expect(h.calls).toHaveLength(2);
    await h.advance(15_000);
    expect(h.calls).toHaveLength(3);
    // El servidor dijo `null` (partido terminado): no queda nada agendado.
    await h.advance(600_000);
    expect(h.calls).toHaveLength(3);
    expect(h.pending()).toBe(0);
    off1();
    off2();
  });

  it("se pausa con la pestaña oculta y al volver pregunta una sola vez", async () => {
    const h = harness([{ nextPollSeconds: 15 }]);
    const off = h.store.subscribe(() => undefined);
    await h.flush();
    h.hide();
    await h.advance(120_000);
    expect(h.calls).toHaveLength(1);
    h.show();
    await h.flush();
    expect(h.calls).toHaveLength(2);
    off();
  });

  it("al quedar sin suscriptores no deja temporizadores vivos", async () => {
    const h = harness([{ nextPollSeconds: 15 }]);
    const off = h.store.subscribe(() => undefined);
    await h.flush();
    off();
    expect(h.pending()).toBe(0);
    await h.advance(60_000);
    expect(h.calls).toHaveLength(1);
  });

  it("nunca pregunta más seguido que cada 10 s aunque el servidor pida menos", async () => {
    const h = harness([{ nextPollSeconds: 1 }]);
    const off = h.store.subscribe(() => undefined);
    await h.flush();
    await h.advance(9_000);
    expect(h.calls).toHaveLength(1);
    await h.advance(1_000);
    expect(h.calls).toHaveLength(2);
    off();
  });
});

const NOW = new Date("2026-11-14T23:40:00Z");
const GAME = {
  id: "mx-qro-mty",
  league: "liga-mx",
  leagueLabel: "Liga MX",
  sport: "football",
  kickoffUtc: "2026-11-14T23:00:00Z",
  home: { slug: "queretaro", name: "Querétaro", shortName: "Querétaro", code: "QRO", record: "" },
  away: { slug: "monterrey", name: "Rayados de Monterrey", shortName: "Monterrey", code: "MTY", record: "" },
} as unknown as PlatformGame;

const entry: LiveScoreboardEntry = {
  gameId: GAME.id,
  league: "liga-mx",
  phase: "live",
  clock: "34",
  minute: 34,
  score: { home: 0, away: 1 },
  htScore: null,
  redCards: null,
  kickoffUtc: "2026-11-14T23:00:00Z",
};

describe("avisos de «Siguiendo» en la campana", () => {
  const alerts: LiveAlertRow[] = [
    { id: "a1", gameId: GAME.id, kind: "kickoff", side: null, minute: 1, homeScore: 0, awayScore: 0, occurredAtIso: "2026-11-14T23:01:00Z" },
    { id: "a2", gameId: GAME.id, kind: "goal", side: "away", minute: 34, homeScore: 0, awayScore: 1, occurredAtIso: "2026-11-14T23:35:00Z" },
  ];

  it("con cuenta usa los avisos del servidor, con minuto y quién anotó", () => {
    const items = buildLiveNotifications({
      alerts,
      entries: [],
      games: [GAME],
      watchlistGameIds: [GAME.id],
      followAlerts: {},
      now: NOW,
    });
    expect(items.map((n) => n.title)).toEqual(["Gol de Monterrey · Querétaro 0–1 Monterrey", "Empezó Querétaro vs Monterrey"]);
    expect(items[0]).toMatchObject({ priority: "urgent" });
    expect(items[0]!.href).toMatch(/^\/app\/liga-mx\/g\/[a-z0-9-]+-vs-[a-z0-9-]+-[a-z0-9]{6}$/);
    expect(items[0]!.context.text).toContain("Minuto 34");
  });

  it("respeta los avisos que el socio apagó", () => {
    const items = buildLiveNotifications({
      alerts,
      entries: [],
      games: [GAME],
      watchlistGameIds: [GAME.id],
      followAlerts: { [GAME.id]: { kickoff: true, goals: false, final: true } },
      now: NOW,
    });
    expect(items.map((n) => n.title)).toEqual(["Empezó Querétaro vs Monterrey"]);
  });

  it("solo avisa de partidos seguidos", () => {
    expect(
      buildLiveNotifications({ alerts, entries: [entry], games: [GAME], watchlistGameIds: [], followAlerts: {}, now: NOW }),
    ).toEqual([]);
  });

  it("con PIN los deriva del marcador con el mismo id que el servidor", () => {
    const local = buildLiveNotifications({
      alerts: null,
      entries: [entry],
      games: [GAME],
      watchlistGameIds: [GAME.id],
      followAlerts: {},
      now: NOW,
    });
    const server = buildLiveNotifications({
      alerts,
      entries: [],
      games: [GAME],
      watchlistGameIds: [GAME.id],
      followAlerts: {},
      now: NOW,
    });
    expect(local.map((n) => n.id).sort()).toEqual(server.map((n) => n.id).sort());
  });
});

describe("LiveMatchPanelView enriquecido (Bzzoiro Fase 1)", () => {
  it("renderiza pestañas WAI-ARIA (Minuto a minuto, Narración, Jugadores), stats extendidas y TV México", () => {
    const richDetail: LiveMatchDetail = {
      gameId: GAME.id,
      generatedAt: "2026-11-14T23:40:00Z",
      sourceFetchedAt: "2026-11-14T23:39:40Z",
      entry,
      incidents: [
        {
          order: 3400,
          kind: "goal",
          side: "away",
          minute: 34,
          addedTime: null,
          player: "Sergio Canales",
          secondary: null,
          score: { home: 0, away: 1 },
          note: null,
        },
      ],
      stats: {
        home: {
          xg: 0.92,
          shots: 9,
          shotsOnTarget: 3,
          corners: 4,
          possessionPct: 54,
          fouls: 6,
          yellowCards: 1,
          redCards: 0,
          offsides: 1,
          bigChances: 1,
          goalsPrevented: 0.35,
          touchesInBox: 18,
          passAccuracyPct: 81,
        },
        away: {
          xg: 1.24,
          shots: 11,
          shotsOnTarget: 5,
          corners: 3,
          possessionPct: 46,
          fouls: 5,
          yellowCards: 2,
          redCards: 0,
          offsides: 0,
          bigChances: 2,
          goalsPrevented: -0.1,
          touchesInBox: 21,
          passAccuracyPct: 85,
        },
      },
      xgEstimated: false,
      momentum: [{ minute: 34, value: -35 }],
      xgTimeline: [{ minute: 34, home: 0.92, away: 1.24 }],
      shots: [],
      commentary: [
        {
          id: "c1",
          order: 3400,
          minute: 34,
          addedTime: null,
          text: "¡Gol de Sergio Canales desde el borde del área!",
          isImportant: true,
          side: "away",
        },
      ],
      playerStats: [
        {
          player: "Sergio Canales",
          side: "away",
          position: "AM",
          minutes: 34,
          rating: 8.2,
          goals: 1,
          assists: 0,
          shots: 3,
          shotsOnTarget: 2,
          keyPasses: 2,
          xg: 0.52,
          xa: 0.14,
          tackles: 1,
          saves: 0,
        },
      ],
      broadcastsMx: ["Caliente TV", "TUDN"],
      nextPollSeconds: 20,
      notice: null,
      attribution: "Datos en vivo: Bzzoiro Sports Data",
    };

    const html = renderToStaticMarkup(
      React.createElement(LiveMatchPanelView, {
        game: GAME,
        detail: richDetail,
        showFollow: false,
      }),
    );

    expect(html).toContain("Goles evitados");
    expect(html).toContain("Toques en área");
    expect(html).toContain("Pases precisos");
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-selected="true"');
    expect(html).toContain("Narración");
    expect(html).toContain("Jugadores");
    expect(html).toContain('role="region"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain("Sergio Canales");
    expect(html).toContain("TV México: Caliente TV · TUDN");
    expect(html).toContain("data-live-telemetry");
    expect(html).toContain("0.92");
    expect(html).toContain("1.24");
    expect(html).toContain("54%");
    expect(html).toContain("46%");
    expect(html).toContain("Tiros a puerta");
    expect(html).toContain("Posesión");
  });
});

it("distingue empate sin goles, marcador parcial y ausencia de datos", () => {
  expect(formatConfirmedScore({ home: 0, away: 0 })).toBe("0 - 0");
  expect(formatConfirmedScore({ home: 2, away: NaN })).toBeNull();
  expect(formatConfirmedScore(null)).toBeNull();
});

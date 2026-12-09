import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ESPN_LIGA_MX_SCOREBOARD,
  fetchEspnLigaMxSeason,
  normalizeEspnLigaMx,
  resolveSafeEspnCachePath,
  type EspnLigaMxEvent,
} from "../src/adapters/espn-liga-mx-schedule.js";

function ev(
  id: string,
  date: string,
  home: string,
  away: string,
  score?: [number, number],
): EspnLigaMxEvent {
  return {
    id,
    date,
    status: { type: { name: score ? "STATUS_FULL_TIME" : "STATUS_SCHEDULED", completed: Boolean(score) } },
    competitions: [
      {
        venue: { fullName: "Estadio de prueba" },
        competitors: [
          { homeAway: "home", score: score ? String(score[0]) : "0", team: { displayName: home } },
          { homeAway: "away", score: score ? String(score[1]) : "0", team: { displayName: away } },
        ],
      },
    ],
  };
}

describe("Liga MX desde ESPN", () => {
  const events = [
    ev("1", "2026-11-01T01:00Z", "Santos", "Toluca", [1, 2]),
    ev("2", "2026-11-01T03:00Z", "América", "Guadalajara", [0, 0]),
    ev("3", "2026-11-08T01:00Z", "Toluca", "América", [3, 1]),
    ev("4", "2026-11-14T23:00Z", "Guadalajara", "Santos"),
  ];

  it("usa partidos reales de la temporada actual, sin inventar estados", () => {
    const norm = normalizeEspnLigaMx({ seasonYear: 2026, events }, { referenceDate: "2026-11-10" });
    expect(norm.seasonLabel).toBe("Apertura 2026");
    expect(norm.allGames).toHaveLength(4);
    expect(norm.allGames[0]!.status).toBe("final");
    expect(norm.allGames[0]!.result).toMatchObject({ home: 1, away: 2, source: "espn" });
    expect(norm.allGames[3]!.status).toBe("scheduled");
    expect(norm.allGames[3]!.result).toBeUndefined();
    // La jornada es el número de partido de cada equipo.
    expect(norm.allGames[2]!.week).toBe(2);
    // Ventana activa: lo jugado hace pocos días y lo que viene.
    expect(norm.activeRoundGames.map((g) => g.startTime)).toEqual([
      "2026-11-08T01:00Z",
      "2026-11-14T23:00Z",
    ]);
    expect(norm.allGames.every((g) => g.startTime.startsWith("2026"))).toBe(true);
  });

  it("calcula tasas de goles solo con partidos jugados antes del corte", () => {
    const norm = normalizeEspnLigaMx({ seasonYear: 2026, events }, { referenceDate: "2026-11-05" });
    const toluca = norm.teamRateInputs.find((t) => t.teamId === "liga-mx.toluca")!;
    expect(toluca).toMatchObject({ goalsFor: 2, goalsAgainst: 1, gamesPlayed: 1 });
  });

  it("descarga cada fecha del calendario hasta el horizonte", async () => {
    const urls: string[] = [];
    const fetchJson = async (url: string) => {
      urls.push(url);
      if (url === ESPN_LIGA_MX_SCOREBOARD) {
        return {
          leagues: [
            {
              season: { year: 2026, displayName: "2026-27" },
              calendar: ["2026-11-01T07:00Z", "2026-11-14T08:00Z", "2026-12-30T08:00Z"],
            },
          ],
          events: [],
        };
      }
      if (url.endsWith("dates=20261101")) return { events: [events[0], events[1]] };
      if (url.endsWith("dates=20261114")) return { events: [events[3]] };
      return { events: [] };
    };
    const season = await fetchEspnLigaMxSeason({
      cacheDir: mkdtempSync(join(tmpdir(), "espn-mx-")),
      referenceDate: "2026-11-10",
      fetchJson,
    });
    expect(season.seasonYear).toBe(2026);
    expect(season.events.map((e) => e.id)).toEqual(["1", "2", "4"]);
    // La fecha del 30 de diciembre queda fuera del horizonte de 21 días.
    expect(urls.some((u) => u.endsWith("dates=20261230"))).toBe(false);
  });

  it("SEC-13: rechaza escape de directorio en rutas de caché y descarta entradas de calendario o IDs no numéricos", async () => {
    const cacheDir = mkdtempSync(join(tmpdir(), "espn-mx-sec-"));
    expect(() => resolveSafeEspnCachePath(cacheDir, "../../fuera.json")).toThrow();
    expect(() => resolveSafeEspnCachePath(cacheDir, "../escape/20261101.json")).toThrow();

    const urls: string[] = [];
    const season = await fetchEspnLigaMxSeason({
      cacheDir,
      referenceDate: "2026-11-10",
      fetchJson: async (url) => {
        urls.push(url);
        if (url === ESPN_LIGA_MX_SCOREBOARD) {
          return {
            leagues: [
              {
                season: { year: 2026, displayName: "2026-27" },
                calendar: ["../../etc/passwd", "2026-11-01T07:00Z"],
              },
            ],
            events: [],
          };
        }
        return {
          events: [
            ev("../malicioso", "2026-11-01T01:00Z", "Santos", "Toluca", [1, 2]),
            ev("401", "2026-11-01T03:00Z", "América", "Guadalajara", [2, 0]),
          ],
        };
      },
    });
    expect(urls).toEqual([ESPN_LIGA_MX_SCOREBOARD, `${ESPN_LIGA_MX_SCOREBOARD}?dates=20261101`]);
    expect(season.events.map((e) => e.id)).toEqual(["401"]);
  });

  it("retiene todas las rondas de Liguilla cuando la fase avanza mas alla de la ventana de 5 dias", () => {
    const regularEvents: EspnLigaMxEvent[] = [];
    for (let j = 1; j <= 17; j++) {
      const day = String(j).padStart(2, "0");
      regularEvents.push(ev(`reg-${j}`, `2026-10-${day}T01:00Z`, "América", "Toluca", [1, 1]));
    }
    const qf1 = ev("qf-1", "2026-11-26T01:00Z", "América", "Toluca", [2, 0]);
    const sf1 = ev("sf-1", "2026-12-03T01:00Z", "América", "Toluca", [1, 0]);
    const finalLeg = ev("fn-1", "2026-12-10T01:00Z", "Toluca", "América");
    const norm = normalizeEspnLigaMx(
      { seasonYear: 2026, events: [...regularEvents, qf1, sf1, finalLeg] },
      { referenceDate: "2026-12-08" },
    );
    expect(norm.periodLabel).toBe("Liguilla");
    const activeIds = norm.activeRoundGames.map((g) => g.id);
    expect(activeIds.some((id) => id.endsWith("-qf-1"))).toBe(true);
    expect(activeIds.some((id) => id.endsWith("-sf-1"))).toBe(true);
    expect(activeIds.some((id) => id.endsWith("-fn-1"))).toBe(true);
  });

  it("detecta Clausura dinamicamente en primer semestre y aisla jornadas respecto a Apertura", () => {
    const aperturaEvents: EspnLigaMxEvent[] = [];
    for (let j = 1; j <= 17; j++) {
      const day = String(j).padStart(2, "0");
      aperturaEvents.push(ev(`ap-${j}`, `2026-09-${day}T01:00Z`, "América", "Toluca", [1, 0]));
    }
    const clausuraEvents = [
      ev("cl-1", "2027-01-12T01:00Z", "América", "Toluca", [2, 1]),
      ev("cl-2", "2027-02-14T01:00Z", "Toluca", "América", [1, 1]),
      ev("cl-3", "2027-02-20T01:00Z", "América", "Guadalajara"),
    ];
    const norm = normalizeEspnLigaMx(
      { seasonYear: 2026, events: [...aperturaEvents, ...clausuraEvents] },
      { referenceDate: "2027-02-15" },
    );
    expect(norm.seasonId).toBe("liga-mx-2027-clausura");
    expect(norm.seasonLabel).toBe("Clausura 2027");
    expect(norm.allGames).toHaveLength(3);
    expect(norm.allGames[0]!.week).toBe(1);
    expect(norm.allGames[0]!.round).toBe("Jornada 1");
    expect(norm.allGames[0]!.id.startsWith("mx-2027-j1-")).toBe(true);
    expect(norm.periodLabel).toBe("Jornada 3");
  });

  it("en frontera de julio sin partidos de Apertura conserva el torneo Clausura mas reciente", () => {
    const mayClausura = [
      ev("may-1", "2026-05-15T01:00Z", "Santos", "Toluca", [0, 1]),
      ev("may-2", "2026-05-24T01:00Z", "Toluca", "Santos", [2, 1]),
    ];
    const norm = normalizeEspnLigaMx(
      { seasonYear: 2025, events: mayClausura },
      { referenceDate: "2026-07-01" },
    );
    expect(norm.seasonId).toBe("liga-mx-2026-clausura");
    expect(norm.seasonLabel).toBe("Clausura 2026");
    expect(norm.allGames).toHaveLength(2);
  });
});

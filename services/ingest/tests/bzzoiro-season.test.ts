import { writeSeasonResultsFile } from "../src/pipeline.js";
import { GameDTOSchema, LeagueSnapshotSchema, SeasonFinalSchema } from "@pitchlab/contracts";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  fetchBzzoiroSeasonEvents,
  keepCurrentSeason,
  mapBzzoiroStatus,
  normalizeBzzoiroSeason,
  type BzSeasonEvent,
  type BzzoiroSeasonConfig,
} from "../src/adapters/bzzoiro-season.js";
import { ligaMxConfigFor, loadCoreSeasonFromBzzoiro } from "../src/core-league-bzzoiro.js";

let seq = 1000;
function ev(partial: Partial<BzSeasonEvent> & Pick<BzSeasonEvent, "home_team" | "away_team" | "event_date">): BzSeasonEvent {
  seq += 1;
  return {
    id: seq,
    season_id: 1309,
    status: "notstarted",
    home_score: null,
    away_score: null,
    round_number: 1,
    round_name: null,
    stage_name: "League phase",
    ...partial,
  };
}

const LIGA_MX: BzzoiroSeasonConfig = {
  league: "liga-mx",
  seasonId: "liga-mx-2026-apertura",
  seasonLabel: "Apertura 2026",
  idStyle: { kind: "liga-mx", prefix: "mx-2026" },
  playoffPeriodLabel: "Liguilla",
  defaultVenue: "México",
};

function ligaMxEvents(): BzSeasonEvent[] {
  return [
    ev({ home_team: "CD Guadalajara", away_team: "Cruz Azul", event_date: "2026-11-22T23:07:00Z", status: "finished", home_score: 1, away_score: 0, round_number: 17 }),
    ev({ home_team: "CD Toluca", away_team: "Cruz Azul", event_date: "2026-12-03T02:00:00Z", status: "finished", home_score: 2, away_score: 1, round_number: 28, round_name: "Semifinals", stage_name: "Semifinals" }),
    ev({ home_team: "CF Monterrey", away_team: "CD Guadalajara", event_date: "2026-12-04T03:00:00Z", status: "finished", home_score: 0, away_score: 0, round_number: 28, round_name: "Semifinals", stage_name: "Semifinals" }),
    ev({ home_team: "Cruz Azul", away_team: "CD Guadalajara", event_date: "2026-12-11T02:00:00Z", round_number: 29, round_name: "Final", stage_name: "Final" }),
    ev({ home_team: "CD Guadalajara", away_team: "Cruz Azul", event_date: "2026-12-14T02:05:00Z", round_number: 29, round_name: "Final", stage_name: "Final" }),
  ];
}

describe("normalizeBzzoiroSeason", () => {
  it("Liga MX: llega a la Final de Liguilla, etiqueta fases en español y conserva IDs ya publicados", () => {
    const { season, report } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, {
      referenceDate: "2026-12-09",
      knownGames: [
        { id: "mx-2026-j17-chivas-cruz-azul-401877062", homeId: "liga-mx.chivas", awayId: "liga-mx.cruz-azul", startTime: "2026-11-22T23:00Z" },
        { id: "mx-2026-bad:id", homeId: "liga-mx.toluca", awayId: "liga-mx.cruz-azul", startTime: "2026-12-03T02:00:00Z" },
      ],
    });
    expect(report.unmappedTeams).toEqual([]);
    expect(report.reusedIds).toBe(1);
    expect(season.activeMatchday).toBe(29);
    expect(season.periodLabel).toBe("Liguilla · Final");
    expect(season.activeRoundGames.map((g) => g.round)).toEqual(["Final", "Final"]);
    expect(season.activeRoundGames.every((g) => g.status === "scheduled" && !g.result)).toBe(true);

    const regular = season.allGames[0]!;
    expect(regular.id).toBe("mx-2026-j17-chivas-cruz-azul-401877062");
    expect(String(regular.home.id)).toBe("liga-mx.chivas");
    expect(regular.result).toMatchObject({ home: 1, away: 0, source: "bzzoiro" });

    const semi = season.allGames[1]!;
    expect(semi.round).toBe("Semifinales");
    expect(String(semi.id)).toMatch(/^mx-2026-lg-toluca-cruz-azul-bz\d+$/);
  });

  it("ligas europeas: ID por jornada idéntico al de openfootball y el catálogo manda sobre nombres históricos", () => {
    const config: BzzoiroSeasonConfig = {
      league: "serie-a",
      seasonId: "serie-a-2026-27",
      seasonLabel: "2026/27",
      idStyle: { kind: "matchday", prefix: "serie-a-2026-27" },
      defaultVenue: "Italia",
    };
    const { season } = normalizeBzzoiroSeason(
      [
        ev({ season_id: 1, home_team: "Inter", away_team: "Torino", event_date: "2026-12-13T14:00:00Z", round_number: 15, stage_name: "Regular season" }),
      ],
      config,
      { referenceDate: "2026-12-09" },
    );
    const game = season.allGames[0]!;
    expect(String(game.home.id)).toBe("serie-a.internazionale-milano");
    expect(game.id).toBe("serie-a-2026-27-md15-internazionale-milano-torino");
    expect(game.round).toBe("Jornada 15");
    expect(season.periodLabel).toBe("Jornada 15");
  });

  it("resuelve alias de Bzzoiro sin ambigüedad (Borussia M'gladbach)", () => {
    const { season, report } = normalizeBzzoiroSeason(
      [ev({ season_id: 1, home_team: "Borussia M'gladbach", away_team: "Borussia Dortmund", event_date: "2026-12-12T17:30:00Z", round_number: 13, stage_name: "Regular season" })],
      { league: "bundesliga", seasonId: "bundesliga-2026-27", seasonLabel: "2026/27", idStyle: { kind: "matchday", prefix: "bundesliga-2026-27" }, defaultVenue: "Alemania" },
      { referenceDate: "2026-12-09" },
    );
    expect(report.unmappedTeams).toEqual([]);
    expect(String(season.allGames[0]!.home.id)).toBe("bundesliga.borussia-monchengladbach");
  });

  it("descarta y reporta equipos que no existen en el catálogo", () => {
    const { season, report } = normalizeBzzoiroSeason(
      [...ligaMxEvents(), ev({ home_team: "Equipo Inventado FC", away_team: "Cruz Azul", event_date: "2026-12-20T02:00:00Z", round_number: 30 })],
      LIGA_MX,
      { referenceDate: "2026-12-09" },
    );
    expect(report.unmappedTeams).toEqual(["Equipo Inventado FC"]);
    expect(report.games).toBe(5);
    expect(season.allGames).toHaveLength(5);
  });

  it("las tasas por equipo solo usan partidos terminados antes de la fecha de referencia", () => {
    const { season } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, { referenceDate: "2026-12-09" });
    const cruzAzul = season.teamRateInputs.find((t) => String(t.teamId) === "liga-mx.cruz-azul")!;
    expect(cruzAzul.gamesPlayed).toBe(2);
    expect(cruzAzul.goalsFor).toBe(1);
    expect(cruzAzul.goalsAgainst).toBe(3);
  });

  it("falla si Bzzoiro no trae partidos", () => {
    expect(() => normalizeBzzoiroSeason([], LIGA_MX, { referenceDate: "2026-12-09" })).toThrow();
  });
});

describe("estados y temporada vigente", () => {
  it("mapea estados de Bzzoiro sin inventar marcadores", () => {
    const base = { home_team: "A", away_team: "B", event_date: "2026-12-01T00:00:00Z" };
    expect(mapBzzoiroStatus(ev({ ...base, status: "finished", home_score: 2, away_score: 1 }))).toBe("final");
    expect(mapBzzoiroStatus(ev({ ...base, status: "finished" }))).toBeNull();
    expect(mapBzzoiroStatus(ev({ ...base, status: "unknown" }))).toBeNull();
    expect(mapBzzoiroStatus(ev({ ...base, status: "postponed" }))).toBe("postponed");
    expect(mapBzzoiroStatus(ev({ ...base, status: "canceled" }))).toBe("canceled");
    expect(mapBzzoiroStatus(ev({ ...base, status: "inprogress" }))).toBe("in_progress");
    expect(mapBzzoiroStatus(ev({ ...base, status: "notstarted" }))).toBe("scheduled");
  });

  it("se queda solo con la temporada del partido más cercano a la fecha de referencia", () => {
    const events = [
      ev({ season_id: 1, home_team: "A", away_team: "B", event_date: "2026-05-01T00:00:00Z" }),
      ev({ season_id: 2, home_team: "A", away_team: "B", event_date: "2026-12-05T00:00:00Z" }),
      ev({ season_id: 2, home_team: "B", away_team: "A", event_date: "2026-12-12T00:00:00Z" }),
    ];
    const kept = keepCurrentSeason(events, Date.parse("2026-12-09T12:00:00Z"));
    expect(kept.map((e) => e.season_id)).toEqual([2, 2]);
  });

  it("Liga MX distingue Apertura y Clausura por la fecha de inicio", () => {
    expect(ligaMxConfigFor("2026-07-17T01:00:00Z")).toMatchObject({ seasonId: "liga-mx-2026-apertura", seasonLabel: "Apertura 2026" });
    const clausura = ligaMxConfigFor("2027-01-09T01:00:00Z");
    expect(clausura).toMatchObject({ seasonId: "liga-mx-2027-clausura", seasonLabel: "Clausura 2027" });
    expect(clausura.idStyle).toEqual({ kind: "liga-mx", prefix: "mx-2027-cl" });
  });
});

describe("fetchBzzoiroSeasonEvents", () => {
  it("sigue la paginación y rechaza URLs fuera del dominio de Bzzoiro", async () => {
    const calls: string[] = [];
    const pages: Record<string, unknown> = {};
    const fetchJson = async (url: string) => {
      calls.push(url);
      if (url.includes("page=2")) return pages.second;
      return { results: [ev({ home_team: "A", away_team: "B", event_date: "2026-12-05T00:00:00Z" })], next: "https://sports.bzzoiro.com/api/v2/events/?page=2" };
    };
    pages.second = { results: [ev({ home_team: "B", away_team: "A", event_date: "2026-12-12T00:00:00Z" })], next: null };
    const events = await fetchBzzoiroSeasonEvents({ leagueIds: [19], referenceDate: "2026-12-09", fetchJson });
    expect(events).toHaveLength(2);
    expect(calls).toHaveLength(2);

    const hostile = async () => ({ results: [], next: "https://evil.example/api" });
    const hostileFirst = async (url: string) =>
      url.includes("evil") ? hostile() : { results: [ev({ home_team: "A", away_team: "B", event_date: "2026-12-05T00:00:00Z" })], next: "https://evil.example/api" };
    await expect(fetchBzzoiroSeasonEvents({ leagueIds: [19], referenceDate: "2026-12-09", fetchJson: hostileFirst })).rejects.toThrow(/dominio/);
  });
});

describe("loadCoreSeasonFromBzzoiro", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
  function emptyRoot(): string {
    const d = mkdtempSync(join(tmpdir(), "pl-bz-core-"));
    dirs.push(d);
    return d;
  }
  const opts = (fetchJson: (url: string) => Promise<unknown>) => ({
    snapshotsRoot: emptyRoot(),
    referenceDate: "2026-12-09",
    observedAt: "2026-12-09T12:00:00Z",
    fetchJson,
  });

  it("usa Bzzoiro cuando mapea los partidos", async () => {
    const out = await loadCoreSeasonFromBzzoiro("liga-mx", opts(async () => ({ results: ligaMxEvents(), next: null })));
    expect(out?.source).toBe("bzzoiro");
    expect(out?.season.periodLabel).toBe("Liguilla · Final");
    expect(out?.season.seasonLabel).toBe("Apertura 2026");
  });

  it("cae al respaldo si menos del 90 % de los partidos se pueden mapear", async () => {
    const junk = Array.from({ length: 5 }, (_, i) =>
      ev({ home_team: `Club Fantasma ${i}`, away_team: "Cruz Azul", event_date: "2026-12-12T02:00:00Z", round_number: 29 }),
    );
    const out = await loadCoreSeasonFromBzzoiro("liga-mx", opts(async () => ({ results: [...ligaMxEvents(), ...junk], next: null })));
    expect(out).toBeNull();
  });

  it("cae al respaldo si Bzzoiro falla", async () => {
    const out = await loadCoreSeasonFromBzzoiro("premier-league", opts(async () => {
      throw new Error("timeout");
    }));
    expect(out).toBeNull();
  });
});

it("conserva finales ausentes de un corte parcial sin mezclar ediciones ni aceptar IDs reasignados", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-partial-"));
  try {
    const { season } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, { referenceDate: "2026-12-09" });
    const first = season.allGames[0]!;
    const second = season.allGames[1]!;
    const third = season.allGames[2]!;
    const options = { league: LIGA_MX.league, season: LIGA_MX.seasonId, updatedAt: "2026-12-09T00:00:00Z" };
    const output = writeSeasonResultsFile(root, { ...options, games: [first, second] });
    const read = () => readFileSync(output, "utf8");
    writeSeasonResultsFile(root, { ...options, games: [second, third] });
    expect(JSON.parse(read()).matches.map((row: { id: string }) => row.id)).toEqual([first.id, second.id, third.id]);
    const saved = read();
    expect(() => writeSeasonResultsFile(root, { ...options, games: [] })).toThrow(/sin finales/);
    expect(() => writeSeasonResultsFile(root, { ...options, games: [{ ...third, id: first.id }] })).toThrow(/identidad/i);
    expect(() => writeSeasonResultsFile(root, { ...options, games: [second], updatedAt: "2026-12-08T00:00:00Z" })).toThrow(/anterior/i);
    expect(read()).toBe(saved);
    writeSeasonResultsFile(root, { ...options, season: "otra", games: [] });
    expect(JSON.parse(read()).matches).toEqual([]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("actualiza la hora de una jornada de Liga MX aun al cruzar medianoche y exige el mismo ID y marcador", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-kickoff-"));
  try {
    const { season } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, { referenceDate: "2026-12-09" });
    const first = season.allGames[0]!;
    const options = { league: LIGA_MX.league, season: LIGA_MX.seasonId, updatedAt: "2026-12-09T00:00:00Z" };
    const output = writeSeasonResultsFile(root, { ...options, games: [first] });
    const moved = { ...first, startTime: "2026-11-23T01:00:00.000Z" };
    const saved = readFileSync(output, "utf8");
    for (const suspect of [
      { ...moved, id: season.allGames[1]!.id },
      { ...moved, round: "Jornada 16" },
      { ...moved, result: { ...first.result!, home: 4 } },
      { ...moved, startTime: "2026-11-24T01:00:00.000Z" },
    ]) {
      expect(() => writeSeasonResultsFile(root, { ...options, games: [suspect] })).toThrow();
      expect(readFileSync(output, "utf8")).toBe(saved);
    }
    writeSeasonResultsFile(root, { ...options, games: [moved] });
    expect(JSON.parse(readFileSync(output, "utf8")).matches).toEqual([
      expect.objectContaining({ id: first.id, startTime: moved.startTime, date: "2026-11-23" }),
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("sustituye el mediodía histórico por el horario de la jornada europea una sola vez y conserva el alias", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-noon-"));
  try {
    const config: BzzoiroSeasonConfig = {
      league: "serie-a", seasonId: "serie-a-2026-27", seasonLabel: "2026/27",
      idStyle: { kind: "matchday", prefix: "serie-a-2026-27" }, defaultVenue: "Italia",
    };
    const { season } = normalizeBzzoiroSeason([
      ev({ home_team: "Inter", away_team: "Torino", event_date: "2026-12-13T18:30:00Z", round_number: 15,
        status: "finished", home_score: 2, away_score: 0 }),
    ], config, { referenceDate: "2026-12-14" });
    const game = season.allGames[0]!;
    const options = { league: config.league, season: config.seasonId, updatedAt: "2026-12-14T00:00:00Z", games: [game] };
    const output = writeSeasonResultsFile(root, options);
    const file = JSON.parse(readFileSync(output, "utf8"));
    const legacy = "serie-a:2026-27:inter:torino";
    file.matches[0].id = legacy;
    file.matches[0].startTime = "2026-12-13T12:00:00Z";
    const saved = JSON.stringify(file);
    writeFileSync(output, saved);
    const conflict = { ...game, result: { ...game.result!, away: 3 } };
    expect(() => writeSeasonResultsFile(root, { ...options, games: [conflict] })).toThrow(/incompatibles/);
    expect(() => writeSeasonResultsFile(root, { ...options, games: [game, { ...game, startTime: "2026-12-13T19:00:00Z" }] })).toThrow();
    expect(readFileSync(output, "utf8")).toBe(saved);
    writeSeasonResultsFile(root, options);
    writeSeasonResultsFile(root, options);
    expect(JSON.parse(readFileSync(output, "utf8")).matches).toEqual([
      expect.objectContaining({ id: game.id, startTime: game.startTime, aliases: [legacy] }),
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("mantiene separados los dos juegos de una doble cartelera MLB con iguales equipos, fecha y resultado", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-doubleheader-"));
  try {
    const options = { league: "mlb", season: "mlb-2026", updatedAt: "2026-08-12T00:00:00Z" };
    const game = (id: string, startTime: string) => GameDTOSchema.parse({
      ...options, id, startTime, status: "final", neutralSite: false, round: "Jornada 10",
      home: { id: "mlb.nyy", league: "mlb", name: "Yankees", shortName: "Yankees", code: "NYY" },
      away: { id: "mlb.bos", league: "mlb", name: "Red Sox", shortName: "Red Sox", code: "BOS" },
      result: { home: 3, away: 2, source: "fixture", observedAt: options.updatedAt },
    });
    const early = game("mlb-early", "2026-08-11T16:00:00Z");
    const late = game("mlb-late", "2026-08-11T20:00:00Z");
    const output = writeSeasonResultsFile(root, { ...options, games: [early] });
    writeSeasonResultsFile(root, { ...options, games: [late] });
    expect(JSON.parse(readFileSync(output, "utf8")).matches.map((row: { id: string }) => row.id)).toEqual([early.id, late.id]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("retiene la fase precisa al cambiar de proveedor y rechaza un marcador incompatible", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-round-"));
  try {
    const { season } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, { referenceDate: "2026-12-09" });
    const semi = season.allGames[1]!;
    const options = { league: LIGA_MX.league, season: LIGA_MX.seasonId, updatedAt: "2026-12-09T00:00:00Z" };
    const output = writeSeasonResultsFile(root, { ...options, games: [semi] });
    const changed = { ...semi, id: season.allGames[0]!.id, round: "Liguilla" };
    writeSeasonResultsFile(root, { ...options, games: [changed] });
    const file = readFileSync(output, "utf8");
    const row = SeasonFinalSchema.parse(JSON.parse(file).matches[0]);
    expect(row.round).toBe("Semifinales");
    expect(row.aliases).toEqual([semi.id]);
    const conflict = { ...changed, result: { ...semi.result!, home: 6 } };
    expect(() => writeSeasonResultsFile(root, { ...options, games: [conflict] })).toThrow(/incompatibles/);
    expect(readFileSync(output, "utf8")).toBe(file);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("retiene el reglamentario confirmado si un corte anterior incluyó la prórroga", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-extra-"));
  try {
    const { season } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, { referenceDate: "2026-12-09" });
    const game = season.allGames[1]!;
    const options = { league: LIGA_MX.league, season: LIGA_MX.seasonId, updatedAt: "2026-12-09T00:00:00Z" };
    const output = writeSeasonResultsFile(root, { ...options, games: [game] });
    const regulation = { ...game, result: { ...game.result!, home: 1, away: 1 } };
    expect(() => writeSeasonResultsFile(root, { ...options, games: [regulation] })).toThrow(/incompatibles/);
    writeSeasonResultsFile(root, { ...options, games: [regulation], extraTimeById: new Map([[game.id, { home: 1, away: 0 }]]) });
    writeSeasonResultsFile(root, { ...options, games: [regulation] });
    const { matches } = JSON.parse(readFileSync(output, "utf8"));
    expect(matches[0]).toMatchObject({ homeScore: 1, awayScore: 1, extraTimeScore: { home: 1, away: 0 } });
    expect(() => writeSeasonResultsFile(root, { ...options, games: [game] })).toThrow(/incompatibles/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("recupera el ID publicado solo al coincidir edición, rivales, inicio y resultado", () => {
  const root = mkdtempSync(join(tmpdir(), "pl-published-"));
  try {
    const { season } = normalizeBzzoiroSeason(ligaMxEvents(), LIGA_MX, { referenceDate: "2026-12-09" });
    const game = season.allGames[1]!;
    const options = { league: LIGA_MX.league, season: LIGA_MX.seasonId, updatedAt: "2026-12-09T00:00:00Z", games: [game] };
    const output = writeSeasonResultsFile(root, options);
    const latest = join(root, LIGA_MX.league, "latest.json");
    const publish = (changes: object) => writeFileSync(latest, JSON.stringify({
      ...options, schemaVersion: 1, leagueName: "Liga MX", seasonLabel: "Apertura", periodLabel: "Liguilla",
      source: "test-fixture", provenance: "provider", isDemo: false, teamRates: {}, analyses: {},
      games: [{ ...game, id: "published", ...changes }],
    }));
    for (const change of [{ startTime: "2026-12-03T03:00:00Z" }, { season: "other" }, { home: game.away }]) {
      publish(change);
      writeSeasonResultsFile(root, options);
      expect(JSON.parse(readFileSync(output, "utf8")).matches[0].aliases).toBeUndefined();
    }
    publish({ result: { ...game.result!, home: 4 } });
    expect(() => writeSeasonResultsFile(root, options)).toThrow(/incompatibles/);
    const candidate = LeagueSnapshotSchema.parse(JSON.parse(readFileSync(latest, "utf8")));
    publish({});
    const saved = readFileSync(output, "utf8");
    expect(() => writeSeasonResultsFile(root, { ...options, candidate })).toThrow(/incompatibles/);
    expect(readFileSync(output, "utf8")).toBe(saved);
    writeSeasonResultsFile(root, options);
    expect(JSON.parse(readFileSync(output, "utf8")).matches[0].aliases).toEqual(["published"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

import { describe, expect, it } from "vitest";
import { formatLiveClock } from "@pitchlab/contracts";
import {
  espnDateKey,
  espnScoreboardPath,
  matchEspnEvent,
  parseEspnScoreboard,
  toUsScoreboardEntry,
  type UsLiveCandidate,
} from "../src/server/espn-live";
import { getLiveScoreboard, memoryLiveStore, type LiveDeps, type UsLiveFetch } from "../src/server/live";

function competitor(homeAway: "home" | "away", abbreviation: string, displayName: string, score: string) {
  return { homeAway, score, team: { abbreviation, displayName } };
}

function event(
  date: string,
  home: ReturnType<typeof competitor>,
  away: ReturnType<typeof competitor>,
  status: Record<string, unknown>,
) {
  return { date, competitions: [{ date, competitors: [home, away], status }] };
}

const BUF_GB: UsLiveCandidate = {
  gameId: "nfl-2026-w14-buffalo-bills-green-bay-packers",
  league: "nfl",
  kickoffUtc: "2026-12-14T01:20:00.000Z",
  homeName: "Green Bay Packers",
  awayName: "Buffalo Bills",
  homeCode: "GB",
  awayCode: "BUF",
};

const PIT_JAX: UsLiveCandidate = {
  gameId: "nfl-2026-w14-pittsburgh-steelers-jacksonville-jaguars",
  league: "nfl",
  kickoffUtc: "2026-12-15T01:15:00.000Z",
  homeName: "Jacksonville Jaguars",
  awayName: "Pittsburgh Steelers",
  homeCode: "JAX",
  awayCode: "PIT",
};

const nflBoard = (status: Record<string, unknown>, homeScore = "17", awayScore = "14") => ({
  events: [
    event(
      "2026-12-14T01:20Z",
      competitor("home", "GB", "Green Bay Packers", homeScore),
      competitor("away", "BUF", "Buffalo Bills", awayScore),
      status,
    ),
  ],
});

const IN_PROGRESS = { period: 3, displayClock: "8:42", type: { name: "STATUS_IN_PROGRESS", state: "in", completed: false } };
const FINAL = { period: 4, displayClock: "0:00", type: { name: "STATUS_FINAL", state: "post", completed: true } };

describe("lector ESPN para deportes de EE. UU.", () => {
  it("traduce periodo y reloj en vivo, medio tiempo, fin de periodo, prórroga y final", () => {
    const [live] = parseEspnScoreboard("nfl", nflBoard(IN_PROGRESS));
    expect(live).toMatchObject({ phase: "live", clock: "C3 8:42", startUtc: "2026-12-14T01:20:00.000Z" });
    expect(live?.home).toEqual({ name: "Green Bay Packers", abbreviation: "GB", score: 17 });

    const [half] = parseEspnScoreboard("nba", nflBoard({ period: 2, type: { name: "STATUS_HALFTIME", state: "in" } }));
    expect(half).toMatchObject({ phase: "halftime", clock: null });

    const [end] = parseEspnScoreboard("nhl", nflBoard({ period: 2, displayClock: "0:00", type: { name: "STATUS_END_PERIOD", state: "in" } }));
    expect(end?.clock).toBe("Fin P2");

    const [ot] = parseEspnScoreboard("nfl", nflBoard({ period: 5, displayClock: "6:10", type: { name: "STATUS_IN_PROGRESS", state: "in" } }));
    expect(ot?.clock).toBe("TE 6:10");

    const [done] = parseEspnScoreboard("nfl", nflBoard(FINAL, "24", "27"));
    expect(done).toMatchObject({ phase: "final", clock: null });
    expect(done?.away.score).toBe(27);
  });

  it("muestra la entrada de béisbol en español y no inventa marcador antes del inicio", () => {
    const [mlb] = parseEspnScoreboard("mlb", nflBoard({ period: 5, type: { name: "STATUS_IN_PROGRESS", state: "in", shortDetail: "Bot 5th" } }));
    expect(mlb?.clock).toBe("Baja 5");
    const [pre] = parseEspnScoreboard("nfl", nflBoard({ period: 0, type: { name: "STATUS_SCHEDULED", state: "pre" } }, "0", "0"));
    expect(pre).toMatchObject({ phase: "scheduled", clock: null });
    expect(pre?.home.score).toBeNull();
    const [postponed] = parseEspnScoreboard("mlb", nflBoard({ type: { name: "STATUS_POSTPONED", state: "post", completed: true } }));
    expect(postponed?.phase).toBe("postponed");
  });

  it("ignora respuestas malformadas sin romper el resto", () => {
    expect(parseEspnScoreboard("nfl", null)).toEqual([]);
    expect(parseEspnScoreboard("nfl", { events: [{ date: "x" }, 4, { competitions: [] }] })).toEqual([]);
    const board = nflBoard(IN_PROGRESS);
    board.events.push(event("2026-12-14T01:20Z", competitor("home", "", "", "1"), competitor("away", "X", "X", "1"), IN_PROGRESS));
    expect(parseEspnScoreboard("nfl", board)).toHaveLength(1);
  });

  it("empareja por nombre, siglas o apodo, exige ambos equipos y una hora cercana", () => {
    const events = parseEspnScoreboard("nfl", nflBoard(IN_PROGRESS));
    expect(matchEspnEvent(BUF_GB, events)).not.toBeNull();
    expect(matchEspnEvent({ ...BUF_GB, homeName: "Packers de Green Bay", homeCode: "GB" }, events)).not.toBeNull();
    expect(matchEspnEvent({ ...BUF_GB, homeName: "LA Packers", homeCode: null }, events)).not.toBeNull();
    expect(matchEspnEvent({ ...BUF_GB, homeName: "Buffalo Bills", awayName: "Green Bay Packers", homeCode: "BUF", awayCode: "GB" }, events)).toBeNull();
    expect(matchEspnEvent({ ...BUF_GB, kickoffUtc: "2026-12-14T12:00:00.000Z" }, events)).toBeNull();
    expect(matchEspnEvent({ ...BUF_GB, homeName: "Detroit Lions", homeCode: "DET" }, events)).toBeNull();
  });

  it("consulta el día de juego en hora del Este y no expone identificadores del proveedor", () => {
    expect(espnDateKey("2026-12-14T01:20:00.000Z")).toBe("20261213");
    expect(espnScoreboardPath("nhl", "20261213")).toBe("/apis/site/v2/sports/hockey/nhl/scoreboard?dates=20261213");
    const entry = toUsScoreboardEntry(BUF_GB, parseEspnScoreboard("nfl", nflBoard(IN_PROGRESS))[0] ?? null);
    expect(entry).toEqual({
      gameId: BUF_GB.gameId,
      league: "nfl",
      phase: "live",
      clock: "C3 8:42",
      minute: null,
      score: { home: 17, away: 14 },
      htScore: null,
      redCards: null,
      kickoffUtc: BUF_GB.kickoffUtc,
    });
    expect(JSON.stringify(entry)).not.toMatch(/espn|http/i);
  });

  it("solo añade el apóstrofo a minutos de fútbol", () => {
    expect(formatLiveClock("67")).toBe("67'");
    expect(formatLiveClock("45+2")).toBe("45+2'");
    expect(formatLiveClock("C3 8:42")).toBe("C3 8:42");
    expect(formatLiveClock("Baja 5")).toBe("Baja 5");
  });
});

function usDeps(at: string, fetch: UsLiveFetch | null, candidates: UsLiveCandidate[]) {
  let clock = Date.parse(at);
  const deps: LiveDeps = {
    store: memoryLiveStore(),
    fetch: null,
    budget: { dailyMax: 2500, reserve: 300 },
    now: () => new Date(clock),
    candidates: () => [],
    us: { fetch, candidates: () => candidates },
  };
  return { deps, advance: (ms: number) => (clock += ms) };
}

function fakeEspn(body: () => unknown, status = 200) {
  const calls: string[] = [];
  const fetch: UsLiveFetch = async (path) => {
    calls.push(path);
    return { status, body: status === 200 ? body() : null };
  };
  return { calls, fetch };
}

describe("marcador en vivo de EE. UU. dentro del marcador del día", () => {
  it("publica marcador y reloj en vivo, comparte la caché y marca el final sin esperar al corte", async () => {
    let status: Record<string, unknown> = IN_PROGRESS;
    const espn = fakeEspn(() => nflBoard(status));
    const { deps, advance } = usDeps("2026-12-14T02:30:00Z", espn.fetch, [BUF_GB, PIT_JAX]);

    const first = await getLiveScoreboard(deps);
    expect(espn.calls).toEqual(["/apis/site/v2/sports/football/nfl/scoreboard?dates=20261213"]);
    expect(first.entries.find((e) => e.gameId === BUF_GB.gameId)).toMatchObject({ phase: "live", clock: "C3 8:42", score: { home: 17, away: 14 } });
    expect(first.entries.find((e) => e.gameId === PIT_JAX.gameId)).toMatchObject({ phase: "scheduled", score: null });
    expect(first.nextPollSeconds).toBe(15);

    await getLiveScoreboard(deps);
    expect(espn.calls).toHaveLength(1);

    status = FINAL;
    advance(30_000);
    const after = await getLiveScoreboard(deps);
    expect(espn.calls).toHaveLength(2);
    expect(after.entries.find((e) => e.gameId === BUF_GB.gameId)).toMatchObject({ phase: "final", score: { home: 17, away: 14 } });
  });

  it("conserva lo último visto si ESPN falla y no pinta como pendiente un partido ya iniciado", async () => {
    let ok = true;
    const calls: string[] = [];
    const fetch: UsLiveFetch = async (path) => {
      calls.push(path);
      return ok ? { status: 200, body: nflBoard(IN_PROGRESS) } : { status: 503, body: null };
    };
    const { deps, advance } = usDeps("2026-12-14T02:30:00Z", fetch, [BUF_GB]);
    await getLiveScoreboard(deps);
    ok = false;
    advance(30_000);
    const board = await getLiveScoreboard(deps);
    expect(calls).toHaveLength(2);
    expect(board.entries).toEqual([expect.objectContaining({ gameId: BUF_GB.gameId, phase: "live", clock: "C3 8:42" })]);

    const cold = usDeps("2026-12-14T02:30:00Z", fakeEspn(() => null, 503).fetch, [BUF_GB]);
    expect((await getLiveScoreboard(cold.deps)).entries).toEqual([]);
  });

  it("no consulta ESPN fuera de la ventana de juego ni sin lector configurado", async () => {
    const espn = fakeEspn(() => nflBoard(IN_PROGRESS));
    const early = usDeps("2026-12-13T18:00:00Z", espn.fetch, [BUF_GB]);
    const board = await getLiveScoreboard(early.deps);
    expect(espn.calls).toEqual([]);
    expect(board.entries).toEqual([expect.objectContaining({ gameId: BUF_GB.gameId, phase: "scheduled" })]);

    const offline = usDeps("2026-12-14T02:30:00Z", null, [BUF_GB]);
    expect((await getLiveScoreboard(offline.deps)).entries).toEqual([]);
  });
});

import { isOverdueEvent, readMarketLinesOddsInput } from "@pitchlab/contracts";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  computeDataAgeHours,
  DATA_FRESHNESS_THRESHOLDS_HOURS,
  DataHealthReportSchema,
  evaluateFreshnessStatus,
  TIER1_LEAGUE_IDS,
  TIER2_LEAGUE_IDS,
} from "@pitchlab/contracts";
import {
  collectAndWriteLeagueInjuries,
  parseEspnInjuriesPayload,
  parseNflverseInjuriesCsv,
} from "../src/adapters/injuries.js";
import { collectBzzoiroCoreFootballInjuries } from "../src/adapters/bzzoiro-core-injuries.js";
import { mergePreservedSquadEnrichment } from "../src/adapters/espn-squads.js";
import { isCleanPublicGameId } from "../src/core-league-bzzoiro.js";
import { evaluatePreparedLineupsSlot } from "../src/adapters/lineups.js";
import {
  evaluateAndReportDataHealth,
  type AlertEmailPayload,
} from "../src/health/health-monitor.js";

const REPO_ROOT = resolve(import.meta.dirname, "../../..");

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("Parte 2 y Parte 4 · Bajas grabadas, alineaciones apagadas, frescura y alertas sin repetición", () => {
  it("parsea bajas grabadas de nflverse CSV y ESPN JSON, y conserva injuries.json previo ante fallas HTTP 500", async () => {
    const observedAt = "2026-11-14T16:30:00Z";
    const csvSample = [
      "season,week,team,full_name,position,report_primary_injury,report_status,date_modified",
      "2026,10,BUF,Dalton Kincaid,TE,Knee,Out,2026-11-14T15:00:00Z",
      "2026,10,MIN,Justin Jefferson,WR,Hamstring,Questionable,2026-11-14T15:10:00Z",
    ].join("\n");

    const parsedNfl = parseNflverseInjuriesCsv({
      csvText: csvSample,
      targetWeek: 10,
      observedAtIso: observedAt,
    });
    expect(parsedNfl).toHaveLength(2);
    expect(parsedNfl[0]?.teamId).toBe("nfl.buffalo-bills");
    expect(parsedNfl[0]?.status).toBe("Baja");
    expect(parsedNfl[0]?.detail).toBe("Rodilla");
    expect(parsedNfl[1]?.teamId).toBe("nfl.minnesota-vikings");
    expect(parsedNfl[1]?.status).toBe("Duda");
    expect(parsedNfl[1]?.detail).toBe("Isquiotibiales");

    const parsedEspn = parseEspnInjuriesPayload({
      league: "premier-league",
      observedAtIso: observedAt,
      payload: {
        injuries: [
          {
            displayName: "Arsenal",
            injuries: [
              {
                athlete: { displayName: "Martin Odegaard", position: { abbreviation: "MID" } },
                status: "Out",
                details: { type: "Ankle" },
                date: "2026-11-14T12:00:00Z",
              },
            ],
          },
        ],
      },
    });
    expect(parsedEspn).toHaveLength(1);
    expect(parsedEspn[0]?.teamId).toBe("premier-league.arsenal");
    expect(parsedEspn[0]?.detail).toBe("Tobillo");

    // Prueba de preservación: escribe primero un archivo válido y luego simula HTTP 500
    const tmp = mkdtempSync(join(tmpdir(), "pl-inj-"));
    tempDirs.push(tmp);
    cpSync(resolve(REPO_ROOT, "data/snapshots/nfl"), join(tmp, "nfl"), { recursive: true });
    rmSync(join(tmp, "nfl", "injuries.json"), { force: true });

    const nflSnap = JSON.parse(readFileSync(join(tmp, "nfl", "latest.json"), "utf8")) as {
      games?: Array<{ status?: string; week?: number }>;
    };
    const activeWeek =
      nflSnap.games?.find((g) => g.status !== "final" && typeof g.week === "number")?.week ??
      nflSnap.games?.[0]?.week ??
      10;
    const csvForActiveWeek = csvSample.replaceAll("2026,10,", `2026,${activeWeek},`);

    const firstWrite = await collectAndWriteLeagueInjuries({
      snapshotsRoot: tmp,
      league: "nfl",
      observedAtIso: observedAt,
      fetcher: {
        async fetchText() {
          return { status: 200, body: csvForActiveWeek };
        },
      },
    });
    expect(firstWrite.ok).toBe(true);
    expect(firstWrite.wroteFile).toBe(true);
    expect(firstWrite.entriesCount).toBe(2);

    const savedJson = readFileSync(join(tmp, "nfl", "injuries.json"), "utf8");

    const failedSecond = await collectAndWriteLeagueInjuries({
      snapshotsRoot: tmp,
      league: "nfl",
      observedAtIso: "2026-11-14T18:00:00Z",
      fetcher: {
        async fetchText() {
          return { status: 503, body: "Service Unavailable" };
        },
      },
    });
    expect(failedSecond.ok).toBe(false);
    expect(failedSecond.wroteFile).toBe(false);
    expect(readFileSync(join(tmp, "nfl", "injuries.json"), "utf8")).toBe(savedJson);
  });

  it("mantiene la ranura de alineaciones estrictamente apagada sin llamadas ni escritura", () => {
    const slot = evaluatePreparedLineupsSlot("liga-mx", "2026-11-14T18:00:00Z");
    expect(slot.enabled).toBe(false);
    expect(slot.wroteFile).toBe(false);
    expect(slot.payload.enabled).toBe(false);
    expect(slot.payload.entries).toEqual([]);
  });

  it("calcula frescura exacta contra los umbrales X por tipo de dato", () => {
    const nowMs = Date.parse("2026-11-14T18:00:00Z");
    expect(computeDataAgeHours("2026-11-14T12:00:00Z", nowMs)).toBe(6);
    expect(
      evaluateFreshnessStatus({
        ageHours: 6,
        warningHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.warningHours,
        staleHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.staleHours,
      }),
    ).toBe("ok");

    expect(
      evaluateFreshnessStatus({
        ageHours: 26,
        warningHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.warningHours,
        staleHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.staleHours,
      }),
    ).toBe("warning");

    expect(
      evaluateFreshnessStatus({
        ageHours: 32,
        warningHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.warningHours,
        staleHours: DATA_FRESHNESS_THRESHOLDS_HOURS.calendario.staleHours,
      }),
    ).toBe("stale");

    expect(
      evaluateFreshnessStatus({
        ageHours: null,
        warningHours: null,
        staleHours: null,
        disabled: true,
      }),
    ).toBe("disabled");
  });

  it("envía correo al fundador en la primera falla, NO lo repite en corridas consecutivas y vuelve a avisar solo tras recuperarse y volver a fallar", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-health-"));
    tempDirs.push(tmp);

    // Preparamos una liga aislada (liga-mx) con datos al día (calendario, bajas y momios frescos)
    const snapDir = join(tmp, "data", "snapshots", "liga-mx");
    mkdirSync(snapDir, { recursive: true });
    cpSync(resolve(REPO_ROOT, "data/snapshots/liga-mx/latest.json"), join(snapDir, "latest.json"));

    const snap = JSON.parse(readFileSync(join(snapDir, "latest.json"), "utf8")) as {
      updatedAt: string;
      games: Array<{ status: string }>;
    };
    snap.updatedAt = "2026-11-14T16:00:00Z";
    snap.games = snap.games.map((g) => ({ ...g, status: "final" }));
    writeFileSync(join(snapDir, "latest.json"), JSON.stringify(snap, null, 2), "utf8");

    writeFileSync(
      join(snapDir, "injuries.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          league: "liga-mx",
          observedAt: "2026-11-14T16:30:00Z",
          source: "espn-public-mex.1",
          coverageStatus: "no_public_feed",
          entries: [],
        },
        null,
        2,
      ),
      "utf8",
    );

    const oddsDir = join(tmp, "data", "odds_timeseries");
    mkdirSync(oddsDir, { recursive: true });
    writeFileSync(
      join(oddsDir, "quotes_latest.json"),
      JSON.stringify(
        {
          schema_version: "quotes_latest_v1.0.0",
          updated_at_utc: "2026-11-14T17:00:00Z",
          max_quote_age_hours: 72,
          active_sources: ["the_odds_api"],
          ticks: [
            {
              event_id: "ws:football:liga-mx:20261115:queretaro:monterrey",
              sport: "football",
              league: "MEX",
              market: "1x2",
              line: null,
              selection: "home",
              book: "pinnacle",
              price_decimal: 2.45,
              ts_captured: "2026-11-14T17:00:00Z",
              ts_event_start: "2026-11-15T23:00:00Z",
              source: "scraped_ws",
            },
          ],
        },
        null,
        2,
      ),
      "utf8",
    );

    const sentEmails: AlertEmailPayload[] = [];
    const mockSendEmail = async (payload: AlertEmailPayload) => {
      sentEmails.push(payload);
      return { sent: true, id: `email-${sentEmails.length}` };
    };

    const mockEnv = {
      RESEND_API_KEY: "re_test_offline_fixture",
      EMAIL_FROM: "PitchLab <hola@pitchlab.mx>",
      PITCHLAB_ADMIN_EMAILS: "fundador@pitchlab.mx",
      THE_ODDS_API_KEY: "odds_test_key",
    };

    // Corrida 1: falla el workflow odds-refresh -> manda 1 correo con qué falló y desde cuándo
    const run1 = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: ["liga-mx"],
      nowIso: "2026-11-14T18:00:00Z",
      env: mockEnv,
      sendEmailFn: mockSendEmail,
      workflowUpdate: {
        workflowId: "odds-refresh",
        status: "failed",
        runAtUtc: "2026-11-14T18:00:00Z",
        durationMs: 1200,
        errorMessage: "The Odds API respondió HTTP 429 (límite alcanzado).",
        errorSource: "the_odds_api",
      },
    });

    expect(run1.emailSent).toBe(true);
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.to).toEqual(["fundador@pitchlab.mx"]);
    expect(sentEmails[0]?.text).toContain("HTTP 429");
    expect(run1.newlyNotifiedIncidents).toHaveLength(1);

    // Corrida 2 (30 min después): sigue la MISMA falla -> NO repite el correo
    const run2 = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: ["liga-mx"],
      nowIso: "2026-11-14T18:30:00Z",
      env: mockEnv,
      sendEmailFn: mockSendEmail,
      workflowUpdate: {
        workflowId: "odds-refresh",
        status: "failed",
        runAtUtc: "2026-11-14T18:30:00Z",
        durationMs: 950,
        errorMessage: "The Odds API respondió HTTP 429 (límite alcanzado).",
        errorSource: "the_odds_api",
      },
    });

    expect(run2.emailSent).toBe(false);
    expect(sentEmails).toHaveLength(1);
    expect(run2.ledger.openIncidents["workflow::odds-refresh"]?.occurrences).toBe(2);
    // Conserva el failingSinceUtc original de cuando empezó la falla
    expect(run2.ledger.openIncidents["workflow::odds-refresh"]?.failingSinceUtc).toBe(
      "2026-11-14T18:00:00Z",
    );

    // Corrida 3: el workflow se recupera -> limpia la incidencia abierta sin enviar correo
    const run3 = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: ["liga-mx"],
      nowIso: "2026-11-14T19:00:00Z",
      env: mockEnv,
      sendEmailFn: mockSendEmail,
      clearTransientScopes: ["odds"],
      workflowUpdate: {
        workflowId: "odds-refresh",
        status: "ok",
        runAtUtc: "2026-11-14T19:00:00Z",
        durationMs: 880,
      },
    });

    expect(run3.emailSent).toBe(false);
    expect(run3.report.overallStatus).toBe("ok");
    expect(Object.keys(run3.ledger.openIncidents)).toHaveLength(0);

    // Corrida 4 (2 días después sin actualizar calendario -> supera umbral X = 30 h) -> envía nuevo aviso
    const run4 = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: ["liga-mx"],
      nowIso: "2026-11-16T02:00:00Z",
      env: mockEnv,
      sendEmailFn: mockSendEmail,
    });

    expect(run4.emailSent).toBe(true);
    expect(sentEmails).toHaveLength(2);
    expect(run4.report.leagues[0]?.cells.calendario.status).toBe("stale");
  });
});

describe("Salud de datos · 15 ligas Tier 1, resumen Tier 2 y alineaciones reales", () => {
  function seedLeague(root: string, league: string, files: Record<string, unknown>): void {
    const dir = join(root, "data", "snapshots", league);
    mkdirSync(dir, { recursive: true });
    for (const [name, payload] of Object.entries(files)) {
      writeFileSync(join(dir, name), JSON.stringify(payload));
    }
  }

  it("cubre por defecto las 15 ligas Tier 1 del contrato de capacidades", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-health-t1-"));
    tempDirs.push(tmp);
    const result = await evaluateAndReportDataHealth({
      rootDir: tmp,
      nowIso: "2026-12-08T12:00:00Z",
      env: {},
      persistFiles: false,
    });
    const ids = result.report.leagues.map((row) => row.league);
    expect(ids).toHaveLength(TIER1_LEAGUE_IDS.length);
    expect(ids).toEqual([...TIER1_LEAGUE_IDS]);
    for (const required of ["nba", "nhl", "mlb", "champions-league", "europa-league", "libertadores"]) {
      expect(ids).toContain(required);
    }
    const nba = result.report.leagues.find((row) => row.league === "nba");
    expect(nba?.leagueLabel).not.toBe("nba");
    expect(nba?.cells.bajas.status).toBe("pending_source");
    expect(nba?.cells.alineaciones.status).toBe("disabled");
    expect(result.report.activeIncidents.some((inc) => inc.dataType === "bajas" && inc.league === "nba")).toBe(false);
    expect(result.report.activeIncidents.some((inc) => inc.dataType === "momios" && inc.league === "nba")).toBe(false);
    expect(result.report.tier2Summary?.totalLeagues).toBe(TIER2_LEAGUE_IDS.length);
    expect(result.report.tier2Summary?.healthyLeagues).toBe(0);
  });

  it("evalúa alineaciones desde squads.json y momios desde market-lines.json", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-health-lineups-"));
    tempDirs.push(tmp);
    seedLeague(tmp, "champions-league", {
      "squads.json": { observedAt: "2026-12-07T12:00:00Z", teams: [{}, {}, {}] },
      "market-lines.json": { updatedAt: "2026-12-08T10:00:00Z", lines: [{}, {}] },
    });
    seedLeague(tmp, "premier-league", {
      "squads.json": { observedAt: "2026-11-01T12:00:00Z", teams: [{}] },
    });
    const result = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: ["champions-league", "premier-league"],
      nowIso: "2026-12-08T12:00:00Z",
      env: {},
      persistFiles: false,
    });
    const ucl = result.report.leagues.find((row) => row.league === "champions-league");
    expect(ucl?.cells.alineaciones.status).toBe("ok");
    expect(ucl?.cells.alineaciones.recordsCount).toBe(3);
    expect(ucl?.cells.momios.status).toBe("ok");
    expect(ucl?.cells.momios.recordsCount).toBe(2);
    const epl = result.report.leagues.find((row) => row.league === "premier-league");
    expect(epl?.cells.alineaciones.status).toBe("stale");
    expect(result.report.thresholdsHours.alineaciones).toBeGreaterThan(0);
  });

  it("cuenta Tier 2 saludables sin generar incidencias ni correos", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-health-t2-"));
    tempDirs.push(tmp);
    const [healthy, stale] = TIER2_LEAGUE_IDS;
    seedLeague(tmp, healthy!, { "latest.json": { updatedAt: "2026-12-08T08:00:00Z", games: [{}, {}] } });
    seedLeague(tmp, stale!, { "latest.json": { updatedAt: "2026-11-01T08:00:00Z", games: [{}] } });
    const sent: AlertEmailPayload[] = [];
    const result = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: [],
      nowIso: "2026-12-08T12:00:00Z",
      env: { PITCHLAB_ADMIN_EMAILS: "ops@example.com" },
      sendEmailFn: async (payload) => {
        sent.push(payload);
        return { sent: true };
      },
      persistFiles: false,
    });
    expect(result.report.tier2Summary?.healthyLeagues).toBe(1);
    expect(result.report.tier2Summary?.hiddenLeagues).toContain(stale);
    expect(result.report.tier2Summary?.hiddenLeagues).not.toContain(healthy);
    expect(sent).toHaveLength(0);
    expect(DataHealthReportSchema.safeParse(result.report).success).toBe(true);
  });

  it("trata competencias fuera de temporada (0 partidos proximos y calendario fresco) sin falsas alertas stale en bajas, momios ni alineaciones", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-health-offseason-"));
    tempDirs.push(tmp);
    seedLeague(tmp, "libertadores", {
      "latest.json": {
        updatedAt: "2026-12-08T11:00:00Z",
        source: "bzzoiro",
        periodLabel: "Final",
        games: [{ id: "lib-final", status: "final", startTime: "2026-11-28T20:00:00Z" }],
      },
      "injuries.json": {
        schemaVersion: 1,
        league: "libertadores",
        observedAt: "2026-11-28T18:00:00Z",
        source: "bzzoiro",
        coverageStatus: "ok",
        entries: [{ teamId: "libertadores.palmeiras", player: "Jugador Test", status: "Baja", detail: "Rodilla", reportedAt: "2026-11-28T18:00:00Z" }],
      },
      "market-lines.json": {
        updatedAt: "2026-11-28T19:00:00Z",
        lines: [{ gameId: "lib-final" }],
      },
      "squads.json": {
        observedAt: "2026-11-28T18:00:00Z",
        teams: [{}, {}, {}],
      },
    });
    const result = await evaluateAndReportDataHealth({
      rootDir: tmp,
      leagues: ["libertadores"],
      nowIso: "2026-12-08T12:00:00Z",
      env: {},
      persistFiles: false,
    });
    const lib = result.report.leagues.find((row) => row.league === "libertadores");
    expect(lib?.cells.calendario.status).toBe("ok");
    expect(lib?.cells.bajas.status).toBe("ok");
    expect(lib?.cells.momios.status).toBe("ok");
    expect(lib?.cells.momios.recordsCount).toBe(0);
    expect(lib?.cells.alineaciones.status).toBe("ok");
    expect(result.report.activeIncidents).toHaveLength(0);
  });

  it("preserva retratos, entrenador y disponibilidad en squads.json y recolecta bajas Bzzoiro en futbol core", async () => {
    const existing = {
      schemaVersion: 1 as const,
      league: "premier-league" as const,
      seasonLabel: "2026-27",
      observedAt: "2026-11-18T20:00:00Z",
      teams: [
        {
          teamId: "premier-league.arsenal" as never,
          teamSlug: "arsenal",
          teamName: "Arsenal",
          coachName: "Mikel Arteta",
          coach: { name: "Mikel Arteta", photoKey: "pl-m:1820", preferredFormation: "4-3-3" },
          updatedAt: "2026-11-18T20:00:00Z",
          players: [
            {
              id: "p1",
              slug: "bukayo-saka",
              name: "Bukayo Saka",
              shortName: "B. Saka",
              jersey: "7",
              positionGroup: "FWD" as const,
              positionLabel: "Delantero",
              age: 25,
              heightCm: 178,
              weightKg: 72,
              nationality: "Inglaterra",
              nationalityCode: "ENG",
              photoKey: "pl-p:795",
              availability: "injured" as const,
              injuryDetail: "Isquiotibiales",
              expectedReturn: "2026-12-20",
              stats: {
                appearances: 14,
                starts: 14,
                subIns: 0,
                minutes: 1200,
                goals: 7,
                assists: 8,
                shots: 38,
                shotsOnTarget: 18,
                yellowCards: 2,
                redCards: 0,
                foulsCommitted: 11,
                foulsSuffered: 19,
                offsides: 4,
                saves: 0,
                shotsFaced: 0,
                goalsConceded: 0,
                goalsPer90: 0.52,
                shotsPer90: 2.85,
                shotsOnTargetPer90: 1.35,
                cardsPer90: 0.15,
              },
              candidatePicks: [],
            },
          ],
        },
      ],
    };
    const fresh = {
      ...existing,
      observedAt: "2026-12-08T12:00:00Z",
      teams: [
        {
          ...existing.teams[0]!,
          coach: undefined,
          players: [
            {
              ...existing.teams[0]!.players[0]!,
              photoKey: undefined,
              availability: undefined,
              injuryDetail: undefined,
              expectedReturn: undefined,
            },
          ],
        },
      ],
    };
    const existingWithDroppedTeam = {
      ...existing,
      teams: [
        ...existing.teams,
        {
          ...existing.teams[0]!,
          teamId: "premier-league.chelsea",
          teamSlug: "chelsea",
          teamName: "Chelsea",
          coachName: "Enzo Maresca",
        },
      ],
    };
    const merged = mergePreservedSquadEnrichment(fresh as never, existingWithDroppedTeam as never);
    expect(merged.teams.length).toBe(2);
    expect(merged.teams.find((t) => t.teamId === "premier-league.arsenal")?.coach?.photoKey).toBe("pl-m:1820");
    expect(merged.teams.find((t) => t.teamId === "premier-league.arsenal")?.players[0]?.photoKey).toBe("pl-p:795");
    expect(merged.teams.find((t) => t.teamId === "premier-league.arsenal")?.players[0]?.availability).toBe("injured");
    expect(merged.teams.find((t) => t.teamId === "premier-league.chelsea")?.coachName).toBe("Enzo Maresca");

    expect(isCleanPublicGameId("laliga-2026-27-md15-alaves-espanyol")).toBe(true);
    expect(isCleanPublicGameId("laliga-espn-401882786")).toBe(false);
    expect(isCleanPublicGameId("liga-mx-sofascore-123")).toBe(false);

    const bzEntries = await collectBzzoiroCoreFootballInjuries({
      league: "premier-league",
      observedAtIso: "2026-12-08T12:00:00Z",
      concurrency: 2,
      fetcher: async (providerTeamId) =>
        providerTeamId > 0
          ? [
              {
                name: `Jugador ${providerTeamId}`,
                position: "MID",
                availability: "injured",
                injury_type: "Hamstring",
                injury_expected_return: "2026-12-22",
              },
            ]
          : [],
    });
    expect(bzEntries.length).toBeGreaterThan(0);
    expect(bzEntries[0]?.status).toBe("Baja");
    expect(bzEntries[0]?.returnDate).toBe("2026-12-22");
  });
});
it("separa un resultado atrasado de aplazamientos y juegos reprogramados", () => {
  const now = Date.parse("2026-12-11T20:00Z");
  const start = "2026-12-11T15:00Z";
  expect(isOverdueEvent("amistosos", "scheduled", start, now)).toBe(true);
  expect(isOverdueEvent("mlb", "in_progress", start, now)).toBe(false);
  expect(isOverdueEvent("uefa-nations", "postponed", start, now)).toBe(false);
  expect(isOverdueEvent("saudi-pro-league", "scheduled", "2026-12-12T15:00Z", now)).toBe(false);
});

it("distingue cuotas vacías de un archivo ausente", () => {
  expect(readMarketLinesOddsInput(null)).toBeNull();
  expect(readMarketLinesOddsInput({ updatedAt: "2026-12-10T12:00Z", lines: [] })).toMatchObject({ linesCount: 0 });
});

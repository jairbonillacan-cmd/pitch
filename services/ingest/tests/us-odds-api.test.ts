import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CleanHttpTransport } from "../src/odds/legal-registry.js";
import {
  parseTheOddsApiUsMarketLines,
  TheOddsApiAdapter,
  US_LEAGUE_TO_THE_ODDS_SPORT_KEY,
  writeUsMarketLinesSnapshotFile,
  type UsSnapshotGameTarget,
} from "../src/odds/the-odds-api.js";

const tempDirs: string[] = [];
afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("The Odds API · deportes US (NBA, NHL, MLB)", () => {
  it("mapea NBA, NHL, MLB y NFL a sus sport keys oficiales", () => {
    expect(US_LEAGUE_TO_THE_ODDS_SPORT_KEY).toEqual({
      nba: "basketball_nba",
      nhl: "icehockey_nhl",
      mlb: "baseball_mlb",
      nfl: "americanfootball_nfl",
    });
  });

  it("parsea h2h, spreads y totals de NBA y filtra casas no permitidas", () => {
    const targets: UsSnapshotGameTarget[] = [
      {
        id: "nba-2026-11-16-lal-lac",
        startTime: "2026-11-16T03:30:00Z",
        home: { id: "nba.los-angeles-clippers", name: "Los Angeles Clippers" },
        away: { id: "nba.los-angeles-lakers", name: "Los Angeles Lakers" },
      },
    ];
    const payload = [
      {
        home_team: "LA Clippers",
        away_team: "Los Angeles Lakers",
        commence_time: "2026-11-16T03:30:00Z",
        bookmakers: [
          {
            key: "draftkings",
            markets: [
              {
                key: "h2h",
                outcomes: [
                  { name: "LA Clippers", price: 1.85 },
                  { name: "Los Angeles Lakers", price: 2.02 },
                ],
              },
              {
                key: "spreads",
                outcomes: [
                  { name: "LA Clippers", price: 1.91, point: -2.5 },
                  { name: "Los Angeles Lakers", price: 1.91, point: 2.5 },
                ],
              },
              {
                key: "totals",
                outcomes: [
                  { name: "Over", price: 1.92, point: 224.5 },
                  { name: "Under", price: 1.9, point: 224.5 },
                ],
              },
            ],
          },
          {
            key: "caliente",
            markets: [
              {
                key: "h2h",
                outcomes: [
                  { name: "LA Clippers", price: 1.9 },
                  { name: "Los Angeles Lakers", price: 1.95 },
                ],
              },
            ],
          },
        ],
      },
    ];

    const lines = parseTheOddsApiUsMarketLines({
      eventsPayload: payload,
      league: "nba",
      targetGames: targets,
      capturedAtIso: "2026-11-15T20:00:00Z",
    });

    expect(lines).toHaveLength(6);
    expect(lines.every((l) => l.book === "draftkings")).toBe(true);
    expect(lines.every((l) => l.gameId === "nba-2026-11-16-lal-lac")).toBe(true);
    expect(lines.find((l) => l.market === "spread" && l.outcome === "home")?.line).toBe(-2.5);
    expect(lines.find((l) => l.market === "spread" && l.outcome === "away")?.line).toBe(2.5);
    expect(lines.find((l) => l.market === "totals" && l.outcome === "over")?.line).toBe(224.5);
  });

  it("resuelve aliases de NHL y MLB correctamente", () => {
    const nhlLines = parseTheOddsApiUsMarketLines({
      eventsPayload: [
        {
          home_team: "Utah Hockey Club",
          away_team: "Montreal Canadiens",
          commence_time: "2026-11-17T02:00:00Z",
          bookmakers: [
            {
              key: "pinnacle",
              markets: [
                {
                  key: "h2h",
                  outcomes: [
                    { name: "Utah Hockey Club", price: 1.78 },
                    { name: "Montreal Canadiens", price: 2.15 },
                  ],
                },
              ],
            },
          ],
        },
      ],
      league: "nhl",
      targetGames: [
        {
          id: "nhl-2026-11-17-mtl-uta",
          startTime: "2026-11-17T02:00:00Z",
          home: { id: "nhl.utah-mammoth", name: "Utah Mammoth" },
          away: { id: "nhl.montreal-canadiens", name: "Montréal Canadiens" },
        },
      ],
      capturedAtIso: "2026-11-16T18:00:00Z",
    });
    expect(nhlLines).toHaveLength(2);
    expect(nhlLines[0]?.book).toBe("pinnacle");

    const mlbLines = parseTheOddsApiUsMarketLines({
      eventsPayload: [
        {
          home_team: "New York Yankees",
          away_team: "Boston Red Sox",
          commence_time: "2026-07-04T19:05:00Z",
          bookmakers: [
            {
              key: "fanduel",
              markets: [
                {
                  key: "totals",
                  outcomes: [
                    { name: "Over", price: 1.95, point: 8.5 },
                    { name: "Under", price: 1.87, point: 8.5 },
                  ],
                },
              ],
            },
          ],
        },
      ],
      league: "mlb",
      targetGames: [
        {
          id: "mlb-2026-07-04-bos-nyy",
          startTime: "2026-07-04T19:05:00Z",
          home: { id: "mlb.new-york-yankees", name: "New York Yankees" },
          away: { id: "mlb.boston-red-sox", name: "Boston Red Sox" },
        },
      ],
      capturedAtIso: "2026-07-04T12:00:00Z",
    });
    expect(mlbLines).toHaveLength(2);
    expect(mlbLines[0]?.book).toBe("fanduel");
    expect(mlbLines[0]?.line).toBe(8.5);
  });

  it("omite ligas US fuera de temporada sin gastar creditos y consulta solo ligas con partidos", async () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-us-odds-"));
    tempDirs.push(tmp);
    const budgetPath = join(tmp, "budget.json");
    const calls: string[] = [];

    const transport = new CleanHttpTransport({
      rateLimitRps: 1000,
      requester: async (req) => {
        calls.push(req.url);
        if (req.url.includes("/events")) {
          return {
            url: req.url,
            status: 200,
            headers: {} as Record<string, string>,
            bodyText: '[{"id":"ev-1"}]',
            sha256: "",
          };
        }
        return {
          url: req.url,
          status: 200,
          headers: {
            "x-requests-remaining": "497",
            "x-requests-used": "3",
            "x-requests-last": "3",
          } as Record<string, string>,
          bodyText: JSON.stringify([
            {
              home_team: "Boston Celtics",
              away_team: "Miami Heat",
              commence_time: "2026-11-16T00:30:00Z",
              bookmakers: [
                {
                  key: "betmgm",
                  markets: [
                    {
                      key: "h2h",
                      outcomes: [
                        { name: "Boston Celtics", price: 1.52 },
                        { name: "Miami Heat", price: 2.6 },
                      ],
                    },
                  ],
                },
              ],
            },
          ]),
          sha256: "",
        };
      },
    });

    const adapter = new TheOddsApiAdapter({
      env: { THE_ODDS_API_KEY: "test_key" },
      transport,
      budgetPath,
    });

    const res = await adapter.fetchUsMarketLines({
      capturedAtIso: "2026-11-15T18:00:00Z",
      targetsByLeague: {
        nba: [
          {
            id: "nba-2026-11-16-mia-bos",
            startTime: "2026-11-16T00:30:00Z",
            home: { id: "nba.boston-celtics", name: "Boston Celtics" },
            away: { id: "nba.miami-heat", name: "Miami Heat" },
          },
        ],
        mlb: [],
      },
    });

    expect(res.fetched).toEqual(["basketball_nba"]);
    expect(res.skipped).toEqual({ baseball_mlb: "sin_partidos_en_snapshot" });
    expect(calls.some((u) => u.includes("baseball_mlb"))).toBe(false);
    expect(res.linesByLeague.nba).toHaveLength(2);
  });

  it("fusiona lineas vigentes sin pisar otras casas y limpia market-lines.json expirado en off-season", () => {
    const tmp = mkdtempSync(join(tmpdir(), "pl-us-write-"));
    tempDirs.push(tmp);
    const nbaDir = join(tmp, "nba");
    mkdirSync(nbaDir, { recursive: true });
    writeFileSync(
      join(nbaDir, "market-lines.json"),
      JSON.stringify({
        schemaVersion: 1,
        league: "nba",
        updatedAt: "2026-11-15T16:00:00Z",
        lines: [
          {
            gameId: "nba-2026-11-16-mia-bos",
            homeName: "Boston Celtics",
            awayName: "Miami Heat",
            market: "moneyline",
            outcome: "home",
            line: null,
            book: "pinnacle",
            decimal: 1.54,
            capturedAtUtc: "2026-11-15T16:00:00Z",
          },
        ],
      }),
      "utf8",
    );

    const mergeRes = writeUsMarketLinesSnapshotFile({
      snapshotsRoot: tmp,
      league: "nba",
      incomingLines: [
        {
          gameId: "nba-2026-11-16-mia-bos",
          homeName: "Boston Celtics",
          awayName: "Miami Heat",
          market: "moneyline",
          outcome: "home",
          line: null,
          book: "draftkings",
          decimal: 1.55,
          capturedAtUtc: "2026-11-15T18:00:00Z",
        },
      ],
      activeGameIds: new Set(["nba-2026-11-16-mia-bos"]),
      updatedAtIso: "2026-11-15T18:00:00Z",
    });
    expect(mergeRes.wrote).toBe(true);
    expect(mergeRes.totalLines).toBe(2);

    const clearRes = writeUsMarketLinesSnapshotFile({
      snapshotsRoot: tmp,
      league: "nba",
      incomingLines: [],
      activeGameIds: new Set(),
      updatedAtIso: "2026-11-25T18:00:00Z",
    });
    expect(clearRes.wrote).toBe(true);
    expect(clearRes.totalLines).toBe(0);
    expect(clearRes.clearedExpired).toBe(true);
    const afterClear = JSON.parse(readFileSync(join(nbaDir, "market-lines.json"), "utf8")) as {
      lines: unknown[];
    };
    expect(afterClear.lines).toEqual([]);
  });
});

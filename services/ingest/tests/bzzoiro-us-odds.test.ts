import { describe, expect, it } from "vitest";
import {
  fetchBzzoiroNbaOdds,
  flattenBzzoiroUsOddsEnvelope,
  parseBzzoiroNbaOdds,
  type BzUsOddsEnvelope,
} from "../src/providers/bzzoiro-nba-rich.js";
import {
  collectBzzoiroNhlMarketLines,
  parseBzzoiroNhlOdds,
} from "../src/providers/bzzoiro-nhl-odds.js";
import type { ProviderClient } from "../src/providers/http.js";

function makeStubClient(routes: Readonly<Record<string, unknown>>): ProviderClient {
  return {
    stats: { requests: 0, cacheHits: 0 },
    isCached(): boolean {
      return false;
    },
    async get<T>(path: string): Promise<T | null> {
      const hit = routes[path];
      return (hit ?? null) as T | null;
    },
  };
}

describe("Bzzoiro V2 NBA y NHL odds (formato markets/bookmakers)", () => {
  const NBA_V2_PAYLOAD: BzUsOddsEnvelope = {
    event_id: 11440,
    bookmakers: [
      {
        bookmaker: "Bet365",
        bookmaker_slug: "bet365",
        odds_home: 2.52,
        movement_home: "DRIFTING",
        odds_away: 1.549,
        movement_away: "SHORTENING",
        updated_at: "2026-12-09T01:37:23Z",
      },
    ],
    markets: [
      {
        market_kind: "WINNER",
        market_family: "WINNER",
        market_line: null,
        market_period: "FT",
        selections: ["HOME", "AWAY"],
        bookmakers: [
          {
            bookmaker: "Bet365",
            bookmaker_slug: "bet365",
            prices: {
              HOME: { price: 2.52, movement: "DRIFTING" },
              AWAY: { price: 1.549, movement: "SHORTENING" },
            },
            updated_at: "2026-12-09T01:37:23Z",
          },
          {
            bookmaker: "Betway",
            bookmaker_slug: "betway",
            prices: {
              HOME: { price: 2.6, movement: null },
              AWAY: { price: 1.52, movement: null },
            },
            updated_at: "2026-12-09T01:37:23Z",
          },
          {
            bookmaker: "Novibet",
            bookmaker_slug: "novibet",
            prices: {
              HOME: { price: 2.65, movement: null },
              AWAY: { price: 1.5, movement: null },
            },
            updated_at: "2026-12-09T01:37:23Z",
          },
          {
            bookmaker: "OddsSafari Consensus",
            bookmaker_slug: "oddssafari-consensus",
            prices: {
              HOME: { price: 2.62, movement: null },
              AWAY: { price: 1.51, movement: null },
            },
            updated_at: "2026-12-09T01:37:23Z",
          },
          {
            bookmaker: "1xBet",
            bookmaker_slug: "1xbet",
            prices: {
              HOME: { price: 2.73, movement: null },
              AWAY: { price: 1.49, movement: null },
            },
            updated_at: "2026-12-09T01:37:23Z",
          },
        ],
      },
      {
        market_kind: "AH",
        market_family: "AH",
        market_line: 4.5,
        market_period: "FT",
        selections: ["HOME", "AWAY"],
        bookmakers: [
          {
            bookmaker: "Bet365",
            bookmaker_slug: "bet365",
            prices: {
              HOME: { price: 1.884, movement: null },
              AWAY: { price: 1.934, movement: null },
            },
            updated_at: "2026-12-09T01:37:25Z",
          },
          {
            bookmaker: "Unibet",
            bookmaker_slug: "unibet",
            prices: {
              HOME: { price: 1.9, movement: null },
              AWAY: { price: 1.91, movement: null },
            },
            updated_at: "2026-12-09T01:37:25Z",
          },
        ],
      },
      {
        market_kind: "OU",
        market_family: "OU",
        market_line: 214.5,
        market_period: "FT",
        selections: ["OVER", "UNDER"],
        bookmakers: [
          {
            bookmaker: "Bet365",
            bookmaker_slug: "bet365",
            prices: {
              OVER: { price: 1.892, movement: null },
              UNDER: { price: 1.925, movement: null },
            },
            updated_at: "2026-12-09T01:37:58Z",
          },
        ],
      },
      {
        market_kind: "OU",
        market_family: "OU",
        market_line: 54.5,
        market_period: "1Q",
        selections: ["OVER", "UNDER"],
        bookmakers: [
          {
            bookmaker: "Bet365",
            bookmaker_slug: "bet365",
            prices: {
              OVER: { price: 1.9, movement: null },
              UNDER: { price: 1.9, movement: null },
            },
            updated_at: "2026-12-09T01:37:58Z",
          },
        ],
      },
    ],
  };

  it("extrae WINNER, AH (perspectiva local) y OU FT de NBA rechazando casas no permitidas y periodos parciales", async () => {
    const client = makeStubClient({
      "/basketball/api/v2/events/11440/odds/": NBA_V2_PAYLOAD,
    });
    const res = await fetchBzzoiroNbaOdds(client, {
      providerEventId: 11440,
      homeTeamRaw: "Atlanta Hawks",
      awayTeamRaw: "Boston Celtics",
      kickoffUtc: "2026-12-09T00:00:00Z",
      capturedAtUtc: "2026-12-09T02:00:00Z",
    });

    const books = new Set(res.snapshotRows.map((r) => r.book));
    expect(books).toEqual(new Set(["bet365", "betway", "novibet", "unibet"]));
    expect(books.has("oddssafari-consensus")).toBe(false);
    expect(books.has("1xbet")).toBe(false);

    const spreads = res.snapshotRows.filter((r) => r.market === "spread");
    expect(spreads.length).toBe(4);
    expect(spreads.every((r) => r.line === 4.5)).toBe(true);

    const totals = res.snapshotRows.filter((r) => r.market === "totals");
    expect(totals.length).toBe(2);
    expect(totals.every((r) => r.line === 214.5)).toBe(true);
    expect(totals.some((r) => r.line === 54.5)).toBe(false);
  });

  it("poda líneas alternativas de NBA conservando las más líquidas", () => {
    const manyAh: BzUsOddsEnvelope = {
      event_id: 99,
      markets: Array.from({ length: 12 }, (_, idx) => ({
        market_kind: "AH",
        market_period: "FT",
        market_line: idx - 5.5,
        bookmakers:
          idx === 10
            ? [
                {
                  bookmaker_slug: "bet365",
                  prices: { HOME: { price: 1.9 }, AWAY: { price: 1.91 } },
                },
                {
                  bookmaker_slug: "unibet",
                  prices: { HOME: { price: 1.89 }, AWAY: { price: 1.92 } },
                },
                {
                  bookmaker_slug: "betway",
                  prices: { HOME: { price: 1.91 }, AWAY: { price: 1.9 } },
                },
              ]
            : [
                {
                  bookmaker_slug: "unibet",
                  prices: { HOME: { price: 1.3 }, AWAY: { price: 3.4 } },
                },
              ],
      })),
    };
    const flat = flattenBzzoiroUsOddsEnvelope(manyAh, { sport: "nba", maxSpreadLines: 3 });
    const parsed = parseBzzoiroNbaOdds({
      homeTeamRaw: "Atlanta Hawks",
      awayTeamRaw: "Boston Celtics",
      kickoffUtc: "2026-12-09T00:00:00Z",
      capturedAtUtc: "2026-12-09T02:00:00Z",
      odds: flat,
    });
    const distinctLines = new Set(parsed.map((r) => r.line));
    expect(distinctLines.size).toBe(3);
    expect(distinctLines.has(4.5)).toBe(true);
  });

  it("parsea DNB como moneyline 2-vías y AH ±1.5 en NHL sin filtrar 1X2 de 3 vías", async () => {
    const nhlPayload: BzUsOddsEnvelope = {
      match_id: 20780,
      markets: [
        {
          market_kind: "1X2",
          market_period: "FT",
          market_line: null,
          bookmakers: [
            {
              bookmaker_slug: "bet365",
              prices: {
                HOME: { price: 2.05 },
                DRAW: { price: 4.1 },
                AWAY: { price: 2.75 },
              },
            },
          ],
        },
        {
          market_kind: "DNB",
          market_period: "FT",
          market_line: null,
          bookmakers: [
            {
              bookmaker_slug: "unibet",
              prices: {
                HOME: { price: 1.68, movement: "DRIFTING" },
                AWAY: { price: 2.18, movement: "SHORTENING" },
              },
              updated_at: "2026-12-09T01:44:21Z",
            },
            {
              bookmaker_slug: "novibet",
              prices: {
                HOME: { price: 1.71, movement: null },
                AWAY: { price: 2.12, movement: null },
              },
              updated_at: "2026-12-09T01:44:21Z",
            },
            {
              bookmaker_slug: "1xbet",
              prices: { HOME: { price: 1.73 }, AWAY: { price: 2.13 } },
              updated_at: "2026-12-09T01:44:21Z",
            },
          ],
        },
        {
          market_kind: "AH",
          market_period: "FT",
          market_line: -1.5,
          bookmakers: [
            {
              bookmaker_slug: "novibet",
              prices: {
                HOME: { price: 2.78 },
                AWAY: { price: 1.44 },
              },
              updated_at: "2026-12-09T01:44:18Z",
            },
          ],
        },
      ],
    };

    const rows = parseBzzoiroNhlOdds({
      homeTeamRaw: "Florida Panthers",
      awayTeamRaw: "Boston Bruins",
      kickoffUtc: "2026-12-09T00:00:00Z",
      capturedAtUtc: "2026-12-09T02:00:00Z",
      raw: nhlPayload,
    });

    const ml = rows.filter((r) => r.market === "moneyline");
    expect(ml.length).toBe(4);
    expect(ml.some((r) => r.price_decimal === 2.05)).toBe(false);
    expect(new Set(ml.map((r) => r.book))).toEqual(new Set(["unibet", "novibet"]));

    const puck = rows.filter((r) => r.market === "spread");
    expect(puck.length).toBe(2);
    expect(puck.every((r) => r.line === -1.5 && r.book === "novibet")).toBe(true);

    const client = makeStubClient({ "/hockey/api/v2/matches/20780/odds/": nhlPayload });
    const collected = await collectBzzoiroNhlMarketLines({
      client,
      upcomingEvents: [
        {
          providerMatchId: 20780,
          gameId: "nhl-2026-12-09-bos-fla",
          homeTeamName: "Florida Panthers",
          awayTeamName: "Boston Bruins",
          kickoffUtc: "2026-12-09T00:00:00Z",
        },
      ],
      nowIso: "2026-12-09T02:00:00Z",
    });
    expect(collected.length).toBe(6);
    expect(collected.every((c) => c.gameId === "nhl-2026-12-09-bos-fla")).toBe(true);
  });
});

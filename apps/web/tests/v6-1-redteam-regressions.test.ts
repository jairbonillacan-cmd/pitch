import { describe, expect, it, afterEach } from "vitest";
import { asLeagueId, asMarketKey, type MatchAnalysis } from "@pitchlab/contracts";
import type { PlatformGame, PlatformMarketRow, SpacetimeSignal } from "@pitchlab/ui/types";
import {
  extractSoccerMarketAnchorFromPulseV61,
  extractUsMarketAnchorFromPulseOrSignalV61,
  extractUsMarketAnchorFromRowsV61,
} from "../src/server/market-anchor-v61";
import {
  applyOutlook,
  clearPureModelPreKickoffCacheForTests,
  getPureModelPreKickoffAnchorV6,
} from "../src/server/outlook";
import { buildServerMatchPicksCatalog } from "../src/server/picks-catalog";

function makeMarketRow(
  overrides: Pick<PlatformMarketRow, "market" | "selection" | "label" | "p" | "fairDecimal"> &
    Partial<PlatformMarketRow>,
): PlatformMarketRow {
  return {
    group: "Mercado",
    fairAmerican: 100,
    openDecimal: null,
    currentDecimal: null,
    edgePts: null,
    ...overrides,
  };
}

describe("Spacetime v6.1 · Regresiones Red-Team P0/P1 (Polymarket price, Cero-Circularidad, No Doble Calibración y Coherencia US)", () => {
  afterEach(() => {
    clearPureModelPreKickoffCacheForTests();
  });

  it("C-01: extractSoccerMarketAnchorFromPulseV61 y US usan side.price (jamás share de volumen) y rechazan mercados thin", () => {
    const arsenalPulse: MatchAnalysis["marketPulse"] = {
      unit: "usd",
      observedAt: "2026-12-13T06:35:51.940Z",
      totalVolume: 102661,
      thin: false,
      sides: [
        { side: "home", volume: 19512.6, share: 0.19, price: 0.595 },
        { side: "draw", volume: 1070.1, share: 0.0104, price: 0.235 },
        { side: "away", volume: 82078.3, share: 0.7995, price: 0.175 },
      ],
    };
    const socAnchor = extractSoccerMarketAnchorFromPulseV61(arsenalPulse);
    expect(socAnchor).not.toBeNull();
    expect(socAnchor!.source).toBe("polymarket");
    expect(socAnchor!.x12![0]).toBeGreaterThan(0.58);
    expect(socAnchor!.x12![2]).toBeLessThan(0.19);

    const thinPulse: MatchAnalysis["marketPulse"] = { ...arsenalPulse, thin: true };
    expect(extractSoccerMarketAnchorFromPulseV61(thinPulse)).toBeNull();

    const nflPulse: MatchAnalysis["marketPulse"] = {
      unit: "contracts",
      observedAt: "2026-12-13T06:35:51.940Z",
      totalVolume: 510000,
      thin: false,
      sides: [
        { side: "home", volume: 100000, share: 0.196, price: 0.62 },
        { side: "away", volume: 410000, share: 0.804, price: 0.39 },
      ],
    };
    const usAnchor = extractUsMarketAnchorFromPulseOrSignalV61({ pulse: nflPulse });
    expect(usAnchor).not.toBeNull();
    expect(usAnchor!.pHomeMarket!).toBeCloseTo(0.62 / 1.01, 4);
  });

  it("A-04: extractUsMarketAnchorFromRowsV61 ignora filas sintéticas sin cuota y selecciona línea principal (no alt -15.5)", () => {
    const nowIso = "2026-12-14T15:00:00Z";
    const syntheticOnly: PlatformMarketRow[] = [
      makeMarketRow({ market: "spread", selection: "home_-15.5", label: "Home -15.5", line: -15.5, p: 0.15, fairDecimal: 6.67 }),
      makeMarketRow({ market: "spread", selection: "away_+15.5", label: "Away +15.5", line: 15.5, p: 0.85, fairDecimal: 1.18 }),
    ];
    expect(extractUsMarketAnchorFromRowsV61(syntheticOnly, nowIso)).toBeNull();

    const withAltAndMain: PlatformMarketRow[] = [
      makeMarketRow({
        market: "spread",
        selection: "home_-15.5",
        label: "Home -15.5",
        line: -15.5,
        p: 0.18,
        fairDecimal: 5.56,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 5.2, capturedAtUtc: nowIso }],
      }),
      makeMarketRow({
        market: "spread",
        selection: "away_+15.5",
        label: "Away +15.5",
        line: 15.5,
        p: 0.82,
        fairDecimal: 1.22,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 1.16, capturedAtUtc: nowIso }],
      }),
      makeMarketRow({
        market: "spread",
        selection: "home_-3.5",
        label: "Home -3.5",
        line: -3.5,
        p: 0.51,
        fairDecimal: 1.96,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 1.93, capturedAtUtc: nowIso }],
      }),
      makeMarketRow({
        market: "spread",
        selection: "away_+3.5",
        label: "Away +3.5",
        line: 3.5,
        p: 0.49,
        fairDecimal: 2.04,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 1.95, capturedAtUtc: nowIso }],
      }),
    ];
    const picked = extractUsMarketAnchorFromRowsV61(withAltAndMain, nowIso);
    expect(picked).not.toBeNull();
    expect(picked!.marketSpreadHome).toBe(-3.5);
  });

  it("C-02 y C-03: applyOutlook separa pModel puro de pPublished (0 circularidad en EV) y elimina doble calibración", () => {
    const nowIso = "2026-12-14T15:00:00Z";
    const baseMatch: MatchAnalysis = {
      id: "rt-mx-circularity-1",
      league: asLeagueId("liga-mx"),
      leagueLabel: "Liga MX",
      sport: "football",
      round: "Jornada 15",
      day: "2026-12-16",
      dayLabel: "Mié 16 dic",
      kickoffUtc: "2026-12-16T03:00:00Z",
      kickoffLocal: "21:00",
      venue: "Estadio Nemesio Diez",
      status: "NS",
      home: { slug: "toluca", name: "Toluca", shortName: "Toluca", code: "TOL", record: "9-4-2" },
      away: { slug: "tigres-uanl", name: "Tigres UANL", shortName: "Tigres", code: "TIG", record: "8-4-3" },
      x12: [0.58, 0.23, 0.19],
      projection: { home: 1.85, away: 1.05, total: 2.9, margin: 0.8 },
      outcomes: [
        { key: "home", label: "Toluca", probability: 0.58, fairOdds: { decimal: 1.72, american: -138 } },
        { key: "draw", label: "Empate", probability: 0.23, fairOdds: { decimal: 4.35, american: 335 } },
        { key: "away", label: "Tigres", probability: 0.19, fairOdds: { decimal: 5.26, american: 426 } },
      ],
      marketGroups: [],
      factors: [],
      trace: [],
      picks: [],
    };
    const pinSignal: SpacetimeSignal = {
      engineName: "spacetime-v6.1",
      sportsEngineName: "tachyon-v6.1",
      probs: { home: 0.58, draw: 0.23, away: 0.19 },
      market: {
        bookLabel: "Pinnacle",
        asOfUtc: nowIso,
        overround: 1.044,
        odds: { home: 2.08, draw: 3.45, away: 3.65 },
        noVig: { home: 0.46, draw: 0.28, away: 0.26 },
      },
      value: [],
      expectedTotal: 2.9,
      expectedMargin: 0.8,
      drivers: [],
      availability: {
        homeInjured: null,
        awayInjured: null,
        homeMissingValuePct: null,
        awayMissingValuePct: null,
      },
      stadium: { name: "Estadio Nemesio Diez", elevationM: 2660 },
    };

    const unanchored = applyOutlook({ ...baseMatch, id: "rt-mx-unanchored" }, null, Date.parse(nowIso));
    const anchored = applyOutlook({ ...baseMatch, id: "rt-mx-anchored" }, pinSignal, Date.parse(nowIso));

    expect(anchored.match.x12![0]).toBeLessThan(unanchored.match.x12![0] - 0.02);

    const pureUn = getPureModelPreKickoffAnchorV6("rt-mx-unanchored");
    const pureAn = getPureModelPreKickoffAnchorV6("rt-mx-anchored");
    expect(pureUn).not.toBeNull();
    expect(pureAn).not.toBeNull();
    expect(pureAn!.x12[0]).toBeCloseTo(pureUn!.x12[0], 4);

    const markets: PlatformMarketRow[] = [
      makeMarketRow({
        group: "Resultado 1X2",
        market: "1x2",
        selection: "home",
        label: "Toluca gana",
        p: pureAn!.x12[0],
        fairDecimal: 1 / pureAn!.x12[0],
        currentDecimal: 2.08,
        quoteBookLabel: "Pinnacle",
        quoteCapturedAtUtc: nowIso,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 2.08, capturedAtUtc: nowIso, isBest: true }],
      }),
      makeMarketRow({
        group: "Resultado 1X2",
        market: "1x2",
        selection: "draw",
        label: "Empate",
        p: pureAn!.x12[1],
        fairDecimal: 1 / pureAn!.x12[1],
        currentDecimal: 3.45,
        quoteBookLabel: "Pinnacle",
        quoteCapturedAtUtc: nowIso,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 3.45, capturedAtUtc: nowIso, isBest: true }],
      }),
      makeMarketRow({
        group: "Resultado 1X2",
        market: "1x2",
        selection: "away",
        label: "Tigres gana",
        p: pureAn!.x12[2],
        fairDecimal: 1 / pureAn!.x12[2],
        currentDecimal: 3.65,
        quoteBookLabel: "Pinnacle",
        quoteCapturedAtUtc: nowIso,
        bookQuotes: [{ book: "pinnacle", bookLabel: "Pinnacle", decimal: 3.65, capturedAtUtc: nowIso, isBest: true }],
      }),
    ];

    const toPlatformGame = (m: MatchAnalysis): PlatformGame => ({
      id: m.id,
      league: asLeagueId("liga-mx"),
      leagueLabel: "Liga MX",
      sport: "football",
      round: m.round,
      dayId: m.day,
      dayLabel: m.dayLabel,
      kickoffUtc: m.kickoffUtc,
      kickoffLocal: "21:00",
      venue: m.venue,
      status: "NS",
      home: { slug: m.home.slug, name: m.home.name, shortName: m.home.shortName, code: m.home.code ?? "TOL", record: m.home.record },
      away: { slug: m.away.slug, name: m.away.name, shortName: m.away.shortName, code: m.away.code ?? "TIG", record: m.away.record },
      x12: m.x12 ?? null,
      projection: m.projection ?? null,
      hasForecast: true,
      confidenceScore: 70,
      confidenceLevel: "media",
      preGame: {
        cortexSynthesis: "",
        tacticalKeys: [],
        lineupStatusLabel: "",
        lineupsConfirmed60m: false,
        matchContext: {},
        absences: [],
        moneyFlow: null,
      },
      markets,
      picks: [],
      factors: [],
      headToHead: [],
      updatedAtLabel: "Hoy",
      spacetime: null,
    });

    const catUn = buildServerMatchPicksCatalog(toPlatformGame(unanchored.match), { fullAccess: true, markets, nowIso });
    const catAn = buildServerMatchPicksCatalog(toPlatformGame(anchored.match), { fullAccess: true, markets, nowIso });
    const pHomeUn = catUn.picks.find((p) => p.family === "1x2" && p.selectionKey === "home");
    const pHomeAn = catAn.picks.find((p) => p.family === "1x2" && p.selectionKey === "home");
    expect(pHomeUn).toBeDefined();
    expect(pHomeAn).toBeDefined();
    expect(pHomeAn!.pricing.p).toBeCloseTo(pHomeUn!.pricing.p, 4);
    expect(pHomeAn!.pricing.p).toBeCloseTo(pureAn!.x12[0], 3);
    expect(Math.abs((pHomeAn!.pricing.evPct ?? 0) - (pHomeUn!.pricing.evPct ?? 0))).toBeLessThan(0.05);
  });

  it("C-05: applyOutlook reconstruye marketGroups US en coherencia exacta con x12 y projection", () => {
    const nowIso = "2026-12-14T15:00:00Z";
    const nbaMatch: MatchAnalysis = {
      id: "rt-nba-coherence-1",
      league: asLeagueId("nba"),
      leagueLabel: "NBA",
      sport: "basketball",
      round: "Temporada Regular",
      day: "2026-12-15",
      dayLabel: "Mar 15 dic",
      kickoffUtc: "2026-12-15T01:00:00Z",
      kickoffLocal: "19:00",
      venue: "TD Garden",
      status: "NS",
      home: { slug: "boston-celtics", name: "Boston Celtics", shortName: "Celtics", code: "BOS", record: "18-5" },
      away: { slug: "miami-heat", name: "Miami Heat", shortName: "Heat", code: "MIA", record: "12-11" },
      x12: [0.78, 0, 0.22],
      projection: { home: 120, away: 108, total: 228, margin: 12 },
      outcomes: [
        { key: "home", label: "Celtics", probability: 0.78, fairOdds: { decimal: 1.28, american: -355 } },
        { key: "away", label: "Heat", probability: 0.22, fairOdds: { decimal: 4.55, american: 355 } },
      ],
      marketGroups: [
        {
          group: "Ganador",
          rows: [
            { market: asMarketKey("moneyline"), selection: "home", label: "Celtics", p: 0.78, fairOdds: 1.28 },
            { market: asMarketKey("moneyline"), selection: "away", label: "Heat", p: 0.22, fairOdds: 4.55 },
          ],
        },
      ],
      factors: [],
      trace: [],
      picks: [],
    };
    const res = applyOutlook(nbaMatch, null, Date.parse(nowIso));
    const mlRow = (res.match.marketGroups ?? [])
      .flatMap((g) => g.rows)
      .find((r) => r.market === "moneyline" && r.selection === "home");
    expect(mlRow).toBeDefined();
    expect(mlRow!.p).toBeCloseTo(res.match.x12![0], 4);
  });

  it("A-01 (v6.2): applyOutlook registra ancla pModel puro incluso en partidos Big-5/NFL servidos por live-outlooks.json", () => {
    const nowIso = "2026-12-15T15:00:00Z";
    const eplMatch: MatchAnalysis = {
      id: "rt-epl-a01-1",
      league: asLeagueId("premier-league"),
      leagueLabel: "Premier League",
      sport: "football",
      round: "Jornada 17",
      day: "2026-12-19",
      dayLabel: "Sáb 19 dic",
      kickoffUtc: "2026-12-19T15:00:00Z",
      kickoffLocal: "09:00",
      venue: "Emirates Stadium",
      status: "NS",
      home: { slug: "arsenal", name: "Arsenal", shortName: "Arsenal", code: "ARS", record: "11-3-2" },
      away: { slug: "everton", name: "Everton", shortName: "Everton", code: "EVE", record: "4-6-6" },
      x12: [0.65, 0.21, 0.14],
      projection: { home: 2.1, away: 0.7, total: 2.8, margin: 1.4 },
      outcomes: [
        { key: "home", label: "Arsenal", probability: 0.65, fairOdds: { decimal: 1.54, american: -186 } },
        { key: "draw", label: "Empate", probability: 0.21, fairOdds: { decimal: 4.76, american: 376 } },
        { key: "away", label: "Everton", probability: 0.14, fairOdds: { decimal: 7.14, american: 614 } },
      ],
      marketGroups: [],
      factors: [],
      trace: [],
      picks: [],
    };
    const res = applyOutlook(eplMatch, null, Date.parse(nowIso));
    const pureAnchor = getPureModelPreKickoffAnchorV6("rt-epl-a01-1");
    expect(pureAnchor).not.toBeNull();
    expect(pureAnchor!.calibratedByV61).toBe(true);
    expect(pureAnchor!.x12[0] + pureAnchor!.x12[1] + pureAnchor!.x12[2]).toBeCloseTo(1, 3);
    expect(res.match.x12![0] + res.match.x12![1] + res.match.x12![2]).toBeCloseTo(1, 2);
  });
});

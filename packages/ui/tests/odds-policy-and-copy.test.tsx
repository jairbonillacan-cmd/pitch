import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { asLeagueId, asMarketKey, type MatchAnalysis } from "@pitchlab/contracts";
import { AtomicFormStrip, parseAtomicForm } from "../src/platform/atomic/AtomicFormStrip";
import { HomeMatchDetailPanel } from "../src/platform/club/home/HomeMatchDetailPanel";
import { OddsCompareClubView } from "../src/platform/club/OddsCompareView";
import { ParlayBuilderClubView } from "../src/platform/club/ParlayAndQuantViews";
import { BookmakerComparePill } from "../src/platform/club/picks/BookmakerComparePill";
import { RecordPicksTab } from "../src/platform/club/record/RecordPicksTab";
import { PickComposerModal } from "../src/platform/components/PickComposerModal";
import {
  isActiveLiveTrackedPick,
  parseLiveTrackedPicksResponse,
  type LiveTrackedPickSnapshot,
} from "../src/platform/live/use-live-tracked-picks";
import { buildEnrichedMatchPicks } from "../src/platform/match-evidence";
import { buildPlatformDataset } from "../src/platform/match-picks-engine";
import {
  BARE_TOTAL_RE,
  HAS_UNIT_RE,
  MAX_DEVIG_PROB_DIVERGENCE,
  MAX_FUTURE_SKEW_MS,
  MAX_QUOTE_AGE_MS,
  MAX_SHARP_EV_PCT,
  MAX_SOFT_EV_PCT,
  SHARP_BOOK_TOKENS,
  buildMatchPicksCatalog,
  evaluatePolicyAuditableEv,
  isPermittedBookKey,
  isQuoteTimestampFresh,
  isSharpBookLabel,
  resolveEvCapPct,
  type GamePreviewPayload,
} from "../src/platform/picks-catalog";
import { OverlayStateContext } from "../src/platform/platform-contexts";
import { PlatformProvider } from "../src/platform/platform-provider";
import type { BookQuoteItem, MatchPick, PlatformDataset, PlatformGame } from "../src/platform/types";

const NOW_ISO = "2030-11-14T18:00:00Z";
const QUOTE_FRESH_ISO = "2030-11-14T16:00:00Z";
const QUOTE_STALE_ISO = "2030-11-10T10:00:00Z";

function makeMatchAnalysis(overrides?: Partial<MatchAnalysis>): MatchAnalysis {
  return {
    id: overrides?.id ?? "mx-test-odds-1",
    league: overrides?.league ?? asLeagueId("liga-mx"),
    leagueLabel: overrides?.leagueLabel ?? "Liga MX",
    sport: overrides?.sport ?? "football",
    round: overrides?.round ?? "Jornada 16",
    day: overrides?.day ?? "2030-11-14",
    dayLabel: overrides?.dayLabel ?? "jueves",
    kickoffUtc: overrides?.kickoffUtc ?? "2030-11-14T23:00:00Z",
    kickoffLocal: overrides?.kickoffLocal ?? "17:00",
    venue: overrides?.venue ?? "Estadio Azteca",
    referee: overrides?.referee,
    status: overrides?.status ?? "NS",
    score: overrides?.score,
    home: overrides?.home ?? {
      slug: "america",
      name: "Club América",
      shortName: "América",
      code: "AME",
      record: "9G-4E-2P",
    },
    away: overrides?.away ?? {
      slug: "chivas",
      name: "Chivas",
      shortName: "Chivas",
      code: "GDL",
      record: "7G-4E-4P",
    },
    x12: overrides?.x12 ?? [0.6, 0.22, 0.18],
    projection: overrides?.projection ?? { home: 1.9, away: 0.9, total: 2.8 },
    outcomes: overrides?.outcomes ?? [
      { key: "home", label: "América gana", probability: 0.6 },
      { key: "draw", label: "Empate", probability: 0.22 },
      { key: "away", label: "Chivas gana", probability: 0.18 },
    ],
    marketGroups: overrides?.marketGroups ?? [
      {
        group: "Resultado",
        rows: [
          {
            market: asMarketKey("1x2"),
            selection: "home",
            label: "América gana",
            p: 0.6,
            fairOdds: 1.67,
          },
          {
            market: asMarketKey("1x2"),
            selection: "draw",
            label: "Empate",
            p: 0.22,
            fairOdds: 4.55,
          },
          {
            market: asMarketKey("1x2"),
            selection: "away",
            label: "Chivas gana",
            p: 0.18,
            fairOdds: 5.56,
          },
        ],
      },
      {
        group: "Totales",
        rows: [
          {
            market: asMarketKey("totals"),
            selection: "over_2_5",
            label: "Más de 2.5 goles",
            line: 2.5,
            p: 0.56,
            fairOdds: 1.79,
          },
        ],
      },
    ],
    factors: overrides?.factors ?? [],
    trace: overrides?.trace ?? [],
    headToHead: overrides?.headToHead ?? [],
  };
}

function buildDatasetWithQuote(quote: BookQuoteItem): {
  dataset: PlatformDataset;
  game: PlatformGame;
  pick: MatchPick;
} {
  const base = buildPlatformDataset([
    {
      league: asLeagueId("liga-mx"),
      leagueLabel: "Liga MX",
      sport: "football",
      season: "Apertura",
      roundLabel: "Jornada 16",
      generatedAt: NOW_ISO,
      games: [makeMatchAnalysis()],
      standings: [],
    },
  ]);
  const rawGame = base.games[0]!;
  const updatedPicks: MatchPick[] = rawGame.picks.map((pk, idx) =>
    idx === 0
      ? {
          ...pk,
          p: 0.6,
          fairDecimal: 1.67,
          marketDecimal: quote.decimal,
          marketBookLabel: quote.bookLabel,
          marketCapturedAtUtc: quote.capturedAtUtc,
          bookQuotes: [quote],
        }
      : pk,
  );
  const game: PlatformGame = {
    ...rawGame,
    picks: updatedPicks,
  };
  const dataset: PlatformDataset = {
    ...base,
    serverNowUtc: NOW_ISO,
    generatedAt: NOW_ISO,
    games: [game],
  };
  return { dataset, game, pick: updatedPicks[0]! };
}

describe("Fase 0 · Motor único Anti-EV (odds-policy.ts)", () => {
  it("expone los topes canónicos y clasifica casas sharp, soft y permitidas de forma única", () => {
    expect(MAX_SHARP_EV_PCT).toBe(18);
    expect(MAX_SOFT_EV_PCT).toBe(22);
    expect(MAX_DEVIG_PROB_DIVERGENCE).toBe(0.12);
    expect(MAX_QUOTE_AGE_MS).toBe(72 * 60 * 60 * 1000);
    expect(MAX_FUTURE_SKEW_MS).toBe(6 * 60 * 60 * 1000);

    expect(SHARP_BOOK_TOKENS.has("pinnacle")).toBe(true);
    expect(SHARP_BOOK_TOKENS.has("betcris")).toBe(true);
    expect(SHARP_BOOK_TOKENS.has("betonline")).toBe(true);
    expect(SHARP_BOOK_TOKENS.has("matchbook")).toBe(true);
    expect(SHARP_BOOK_TOKENS.has("smarkets")).toBe(true);
    expect(SHARP_BOOK_TOKENS.has("circa")).toBe(true);

    expect(isSharpBookLabel("Pinnacle")).toBe(true);
    expect(isSharpBookLabel("BetOnline.ag")).toBe(true);
    expect(isSharpBookLabel("betonlineag")).toBe(true);
    expect(isSharpBookLabel("Betcris · 12:00")).toBe(true);
    expect(isSharpBookLabel("Circa Sports")).toBe(true);
    expect(isSharpBookLabel("Matchbook")).toBe(true);
    expect(isSharpBookLabel("Bet365")).toBe(false);
    expect(isSharpBookLabel("Codere")).toBe(false);
    expect(isSharpBookLabel("DraftKings")).toBe(false);

    expect(resolveEvCapPct("Pinnacle")).toBe(18);
    expect(resolveEvCapPct("BetOnline")).toBe(18);
    expect(resolveEvCapPct("Bet365")).toBe(22);
    expect(resolveEvCapPct("Codere")).toBe(22);

    expect(isPermittedBookKey("codere")).toBe(true);
    expect(isPermittedBookKey("bet365")).toBe(true);
    expect(isPermittedBookKey("pinnacle")).toBe(true);
    expect(isPermittedBookKey("betonlineag")).toBe(true);
    expect(isPermittedBookKey("williamhill")).toBe(true);
    expect(isPermittedBookKey("caliente")).toBe(false);
    expect(isPermittedBookKey("betfair")).toBe(false);
    expect(isPermittedBookKey("demo")).toBe(false);

    expect(HAS_UNIT_RE.test("Más de 2.5 goles")).toBe(true);
    expect(HAS_UNIT_RE.test("Más de 2.5")).toBe(false);
    expect(BARE_TOTAL_RE.test("Más de 2.5")).toBe(true);
    expect(BARE_TOTAL_RE.test("Menos de 210.5")).toBe(true);
    expect(BARE_TOTAL_RE.test("Más de 2.5 goles")).toBe(false);

    const anchorMs = Date.parse(NOW_ISO);
    expect(isQuoteTimestampFresh(QUOTE_FRESH_ISO, anchorMs)).toBe(true);
    expect(isQuoteTimestampFresh(QUOTE_STALE_ISO, anchorMs)).toBe(false);
    expect(isQuoteTimestampFresh("2030-11-15T05:00:00Z", anchorMs)).toBe(false);
  });

  it("alinea BookmakerComparePill, OddsCompareView y ParlayBuilderClubView para el mismo pick y casa", () => {
    const softQuote: BookQuoteItem = {
      book: "bet365",
      bookLabel: "Bet365",
      decimal: 2.02,
      capturedAtUtc: QUOTE_FRESH_ISO,
      isBest: true,
    };
    const sharpQuote: BookQuoteItem = {
      book: "betonline",
      bookLabel: "BetOnline",
      decimal: 2.02,
      capturedAtUtc: QUOTE_FRESH_ISO,
      isBest: true,
    };

    const softEval = evaluatePolicyAuditableEv({
      probability: 0.6,
      houseDecimal: 2.02,
      bookKeyOrLabel: "Bet365",
    });
    expect(softEval.evPct).toBe(21.2);
    expect(softEval.isOutlierEv).toBe(false);

    const sharpEval = evaluatePolicyAuditableEv({
      probability: 0.6,
      houseDecimal: 2.02,
      bookKeyOrLabel: "BetOnline",
    });
    expect(sharpEval.evPct).toBeNull();
    expect(sharpEval.isOutlierEv).toBe(true);

    const deVigBlocked = evaluatePolicyAuditableEv({
      probability: 0.6,
      houseDecimal: 1.85,
      bookKeyOrLabel: "Bet365",
      deVigProb: 0.45,
    });
    expect(deVigBlocked.evPct).toBeNull();
    expect(deVigBlocked.isDeVigDivergent).toBe(true);

    const softPillHtml = renderToStaticMarkup(
      <BookmakerComparePill
        probability={0.6}
        fairDecimal={1.67}
        houseDecimal={2.02}
        houseBookLabel="Bet365"
        capturedAtUtc={QUOTE_FRESH_ISO}
        referenceNowUtc={NOW_ISO}
        oddsFormat="decimal"
      />,
    );
    expect(softPillHtml).toContain("Valor +21.2 %");
    expect(softPillHtml).toContain('data-ev-positive="true"');

    const sharpPillHtml = renderToStaticMarkup(
      <BookmakerComparePill
        probability={0.6}
        fairDecimal={1.67}
        houseDecimal={2.02}
        houseBookLabel="BetOnline"
        capturedAtUtc={QUOTE_FRESH_ISO}
        referenceNowUtc={NOW_ISO}
        oddsFormat="decimal"
      />,
    );
    expect(sharpPillHtml).not.toContain("Valor +21.2 %");
    expect(sharpPillHtml).toContain("Divergencia");
    expect(sharpPillHtml).toContain('data-ev-outlier="true"');

    const softDs = buildDatasetWithQuote(softQuote);
    const softOddsHtml = renderToStaticMarkup(
      <PlatformProvider dataset={softDs.dataset} initialRole="member">
        <OddsCompareClubView />
      </PlatformProvider>,
    );
    expect(softOddsHtml).toContain("Valor +21.2 %");

    const sharpDs = buildDatasetWithQuote(sharpQuote);
    const sharpOddsHtml = renderToStaticMarkup(
      <PlatformProvider dataset={sharpDs.dataset} initialRole="member">
        <OddsCompareClubView />
      </PlatformProvider>,
    );
    expect(sharpOddsHtml).not.toContain("Valor +21.2 %");

    const parlayHtml = renderToStaticMarkup(
      <PlatformProvider dataset={softDs.dataset} initialRole="member">
        <ParlayBuilderClubView />
      </PlatformProvider>,
    );
    expect(parlayHtml).toContain('data-pl-sf-ev="positive">+21.2%');
    expect(parlayHtml).not.toContain(">Builder<");

    const sharpParlayHtml = renderToStaticMarkup(
      <PlatformProvider dataset={sharpDs.dataset} initialRole="member">
        <ParlayBuilderClubView />
      </PlatformProvider>,
    );
    expect(sharpParlayHtml).not.toContain('data-pl-sf-ev="positive">+21.2%');
  });
});

describe("Fase 0 · Parser único de /api/me/live-picks (use-live-tracked-picks.ts)", () => {
  it("parsea respuestas válidas, descarta entradas/href inválidos y detecta picks activos", () => {
    const parsed = parseLiveTrackedPicksResponse({
      nextPollSeconds: 20,
      items: [
        {
          id: "live-1",
          pickId: "pick-1",
          gameId: "game-1",
          pickKind: "parlay",
          phase: "live",
          matchLabel: "América vs Chivas",
          pickLabel: "Más de 2.5 goles",
          href: "/app/liga-mx/m/america-vs-chivas",
          clockLabel: "64'",
          actualValue: 2,
          targetLine: 2.5,
          unitLabel: "goles",
          direction: "over",
          projectedFinal: 2.8,
          asianState: "won_half",
          starterAlert: "titular_en_banca",
          starterAlertDetail: "Henry Martín inició en banca",
          hitLocked: true,
          legs: [
            {
              pickId: "leg-1",
              gameId: "game-1",
              phase: "live",
              matchLabel: "América vs Chivas",
              pickLabel: "Más de 2.5 goles",
              clockLabel: "64'",
              actualValue: 2,
              targetLine: 2.5,
              unitLabel: "goles",
              direction: "over",
              projectedFinal: 2.8,
              asianState: "won_half",
              starterAlert: null,
              starterAlertDetail: null,
            },
            {
              pickId: "",
              gameId: "game-bad",
              pickLabel: "Sin id",
              actualValue: 1,
              targetLine: 2,
            },
          ],
        },
        {
          id: "live-unsafe-href",
          pickId: "pick-2",
          gameId: "game-2",
          pickKind: "single",
          phase: "scheduled",
          matchLabel: "Lakers vs Celtics",
          pickLabel: "Menos de 220.5 puntos",
          href: "//evil.example/steal",
          clockLabel: "Previa",
          actualValue: 0,
          targetLine: 220.5,
          unitLabel: "pts",
          direction: "under",
          projectedFinal: null,
          asianState: "invalid_state",
          starterAlert: null,
          starterAlertDetail: null,
        },
        {
          id: "bad-nan",
          pickLabel: "Sin número",
          actualValue: "NaN",
          targetLine: 2.5,
        },
      ],
    });

    expect(parsed).not.toBeNull();
    expect(parsed?.nextPollSeconds).toBe(20);
    expect(parsed?.items).toHaveLength(2);

    const first = parsed!.items[0]!;
    expect(first.pickKind).toBe("parlay");
    expect(first.href).toBe("/app/liga-mx/m/america-vs-chivas");
    expect(first.asianState).toBe("won_half");
    expect(first.starterAlert).toBe("titular_en_banca");
    expect(first.legs).toHaveLength(1);
    expect(isActiveLiveTrackedPick(first)).toBe(true);

    const second = parsed!.items[1]!;
    expect(second.href).toBeNull();
    expect(second.asianState).toBeNull();
    expect(second.direction).toBe("under");
    expect(isActiveLiveTrackedPick(second)).toBe(false);

    expect(parseLiveTrackedPicksResponse(null)).toBeNull();
    expect(parseLiveTrackedPicksResponse({ items: "nope" })).toBeNull();
  });
});

describe("Fase 0 · Purga de jerga, G/E/P uniforme y ruido sin dato", () => {
  it("elimina los 4 literales Motor Spacetime y usa publicEngineLabel en el motor", () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../..");
    const files = [
      "packages/ui/src/platform/club/CoreMatchViews.tsx",
      "packages/ui/src/platform/club/match/MatchMarketsGrid.tsx",
      "packages/ui/src/platform/match-evidence.ts",
      "packages/ui/src/platform/match-picks-engine.ts",
    ];
    for (const rel of files) {
      const src = fs.readFileSync(path.join(repoRoot, rel), "utf8");
      expect(src, `${rel} no debe contener Motor Spacetime`).not.toContain("Motor Spacetime");
      expect(src, `${rel} debe usar publicEngineLabel`).toContain("publicEngineLabel");
    }

    const ds = buildPlatformDataset([
      {
        league: asLeagueId("liga-mx"),
        leagueLabel: "Liga MX",
        sport: "football",
        season: "Apertura",
        roundLabel: "Jornada 16",
        generatedAt: NOW_ISO,
        games: [makeMatchAnalysis()],
        standings: [],
      },
    ]);
    const game = ds.games[0]!;
    const enriched = buildEnrichedMatchPicks(game, game.markets);
    for (const item of enriched) {
      expect(item.pick.engineName).not.toContain("Motor Spacetime");
      expect(item.pick.engineName.toLowerCase()).not.toContain("spacetime");
    }
  });

  it("usa notación uniforme en español G/E/P en AtomicFormStrip para NBA, NFL, NHL y MLB", () => {
    const sports = ["football", "basketball", "american-football", "ice-hockey", "baseball"] as const;
    for (const sport of sports) {
      const parsed = parseAtomicForm("W-T-L-W-L", { sport });
      expect(parsed.map((e) => e.glyph)).toEqual(["G", "E", "P", "G", "P"]);
      const html = renderToStaticMarkup(<AtomicFormStrip form="WWLWL" sport={sport} />);
      expect(html).toContain(">G<");
      expect(html).toContain(">P<");
      expect(html).not.toContain(">W<");
      expect(html).not.toContain(">L<");
    }
  });

  it("limpia Push->Reembolso, oculta Árbitro por confirmar sin proveedor y venue genérico Arena, y usa Ver evidencia en HomeMatchDetailPanel", () => {
    const nhlDs = buildPlatformDataset([
      {
        league: asLeagueId("nhl"),
        leagueLabel: "NHL",
        sport: "ice-hockey",
        season: "2026-27",
        roundLabel: "Temporada Regular",
        generatedAt: NOW_ISO,
        games: [
          makeMatchAnalysis({
            id: "nhl-clean-1",
            league: asLeagueId("nhl"),
            leagueLabel: "NHL",
            sport: "ice-hockey",
            venue: "Arena",
            status: "FT",
            score: { home: 3, away: 3 },
            home: { slug: "bruins", name: "Bruins", shortName: "Bruins", code: "BOS", record: "10G-4P" },
            away: { slug: "rangers", name: "Rangers", shortName: "Rangers", code: "NYR", record: "11G-3P" },
          }),
        ],
        standings: [],
      },
    ]);
    const nhlGame = nhlDs.games[0]!;
    const catalog = buildMatchPicksCatalog(nhlGame, { markets: nhlGame.markets });
    const catalogWithPush = {
      ...catalog,
      picks: catalog.picks.map((item, idx) =>
        idx === 0 ? { ...item, settlement: "push" as const } : item,
      ),
    };
    const nhlPreview: GamePreviewPayload = {
      ok: true,
      gameId: nhlGame.id,
      fullAccess: true,
      game: {
        id: nhlGame.id,
        slug: nhlGame.id,
        league: nhlGame.league,
        leagueLabel: nhlGame.leagueLabel,
        sport: nhlGame.sport,
        status: nhlGame.status,
        kickoffUtc: nhlGame.kickoffUtc,
        kickoffLocal: nhlGame.kickoffLocal,
        canonicalHref: `/app/nhl/m/${nhlGame.id}`,
        venueName: "Arena",
        refereeName: null,
        refereeSlug: null,
        score: nhlGame.score ?? null,
        projection: nhlGame.projection ?? null,
        x12: nhlGame.x12 ?? [0.55, 0, 0.45],
        home: {
          slug: nhlGame.home.slug,
          name: nhlGame.home.name,
          shortName: nhlGame.home.shortName,
          form: ["W", "L", "W"],
        },
        away: {
          slug: nhlGame.away.slug,
          name: nhlGame.away.name,
          shortName: nhlGame.away.shortName,
          form: ["L", "W", "W"],
        },
      },
      detail: {
        markets: nhlGame.markets,
        factors: nhlGame.factors,
        headToHead: nhlGame.headToHead,
        picksCatalog: catalogWithPush,
      },
      standings: null,
      injuries: [],
    };

    const nhlHtml = renderToStaticMarkup(
      <PlatformProvider dataset={nhlDs} initialRole="member">
        <HomeMatchDetailPanel game={nhlGame} previewOverride={nhlPreview} />
      </PlatformProvider>,
    );
    expect(nhlHtml).toContain("Reembolso");
    expect(nhlHtml).not.toContain(">Push<");
    expect(nhlHtml).not.toContain("Árbitro por confirmar");
    expect(nhlHtml).not.toContain("Árbitro no reportado");
    expect(nhlHtml).not.toContain(">Arena<");
    expect(nhlHtml).toContain("Ver evidencia");
    expect(nhlHtml).not.toContain("Abrir en Bet Lab");

    const mxDs = buildPlatformDataset([
      {
        league: asLeagueId("liga-mx"),
        leagueLabel: "Liga MX",
        sport: "football",
        season: "Apertura",
        roundLabel: "Jornada 16",
        generatedAt: NOW_ISO,
        games: [makeMatchAnalysis({ venue: "Estadio Azteca", referee: undefined })],
        standings: [],
      },
    ]);
    const mxGame = mxDs.games[0]!;
    const mxHtml = renderToStaticMarkup(
      <PlatformProvider dataset={mxDs} initialRole="member">
        <HomeMatchDetailPanel game={mxGame} previewOverride={null} />
      </PlatformProvider>,
    );
    expect(mxHtml).toContain("Estadio Azteca");
    expect(mxHtml).toContain("Árbitro por confirmar");

    const nbaDs = buildPlatformDataset([
      {
        league: asLeagueId("nba"),
        leagueLabel: "NBA",
        sport: "basketball",
        season: "2026-27",
        roundLabel: "Temporada Regular",
        generatedAt: NOW_ISO,
        games: [
          makeMatchAnalysis({
            id: "nba-no-ref-1",
            league: asLeagueId("nba"),
            leagueLabel: "NBA",
            sport: "basketball",
            venue: "Kia Center",
            referee: undefined,
            status: "NS",
            home: { slug: "magic", name: "Orlando Magic", shortName: "Magic", code: "ORL", record: "12G-6P" },
            away: { slug: "76ers", name: "Philadelphia 76ers", shortName: "76ers", code: "PHI", record: "10G-8P" },
          }),
          makeMatchAnalysis({
            id: "nba-with-ref-2",
            league: asLeagueId("nba"),
            leagueLabel: "NBA",
            sport: "basketball",
            venue: "TD Garden",
            referee: "Scott Foster",
            status: "NS",
            home: { slug: "celtics", name: "Boston Celtics", shortName: "Celtics", code: "BOS", record: "14G-4P" },
            away: { slug: "heat", name: "Miami Heat", shortName: "Heat", code: "MIA", record: "9G-9P" },
          }),
        ],
        standings: [],
      },
    ]);
    const nbaNoRefGame = nbaDs.games[0]!;
    const nbaNoRefHtml = renderToStaticMarkup(
      <PlatformProvider dataset={nbaDs} initialRole="member">
        <HomeMatchDetailPanel game={nbaNoRefGame} previewOverride={null} />
      </PlatformProvider>,
    );
    expect(nbaNoRefHtml).toContain("Kia Center");
    expect(nbaNoRefHtml).not.toContain("Árbitro por confirmar");
    expect(nbaNoRefHtml).not.toContain("Árbitro no reportado");
    expect(nbaNoRefHtml).not.toContain("data-home-md-referee-pending");

    const nbaWithRefGame = nbaDs.games[1]!;
    const nbaWithRefHtml = renderToStaticMarkup(
      <PlatformProvider dataset={nbaDs} initialRole="member">
        <HomeMatchDetailPanel game={nbaWithRefGame} previewOverride={null} />
      </PlatformProvider>,
    );
    expect(nbaWithRefHtml).toContain("Scott Foster");
    expect(nbaWithRefHtml).not.toContain("Árbitro por confirmar");

    const nflDs = buildPlatformDataset([
      {
        league: asLeagueId("nfl"),
        leagueLabel: "NFL",
        sport: "american-football",
        season: "2026",
        roundLabel: "Semana 14",
        generatedAt: NOW_ISO,
        games: [
          makeMatchAnalysis({
            id: "nfl-no-ref-1",
            league: asLeagueId("nfl"),
            leagueLabel: "NFL",
            sport: "american-football",
            venue: "Arrowhead Stadium",
            referee: undefined,
            status: "FT",
            score: { home: 27, away: 20 },
            home: { slug: "chiefs", name: "Kansas City Chiefs", shortName: "Chiefs", code: "KC", record: "11G-2P" },
            away: { slug: "bills", name: "Buffalo Bills", shortName: "Bills", code: "BUF", record: "10G-3P" },
          }),
        ],
        standings: [],
      },
    ]);
    const nflNoRefHtml = renderToStaticMarkup(
      <PlatformProvider dataset={nflDs} initialRole="member">
        <HomeMatchDetailPanel game={nflDs.games[0]!} previewOverride={null} />
      </PlatformProvider>,
    );
    expect(nflNoRefHtml).not.toContain("Árbitro por confirmar");
    expect(nflNoRefHtml).not.toContain("Árbitro no reportado");
  });

  it("elimina vigilancia en RecordPicksTab y consume LiveTrackedPickSnapshot compartido", () => {
    const { dataset, game } = buildDatasetWithQuote({
      book: "bet365",
      bookLabel: "Bet365",
      decimal: 1.9,
      capturedAtUtc: QUOTE_FRESH_ISO,
    });
    const liveItems: readonly LiveTrackedPickSnapshot[] = [
      {
        id: "live-rec-1",
        pickId: "p-rec-1",
        gameId: game.id,
        pickKind: "single",
        phase: "live",
        matchLabel: "América vs Chivas",
        pickLabel: "Más de 2.5 goles",
        href: "/app/liga-mx/m/america-vs-chivas",
        clockLabel: "58'",
        actualValue: 2,
        targetLine: 2.5,
        unitLabel: "goles",
        direction: "over",
        projectedFinal: 3.1,
        asianState: null,
        starterAlert: null,
        starterAlertDetail: null,
        legs: [],
      },
    ];

    const html = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <RecordPicksTab
          journal={[]}
          oddsFormat="decimal"
          watchedGames={[game, { ...game, id: "mx-test-odds-2" }]}
          suggestedUpcoming={[game]}
          onToggleWatchlist={() => undefined}
          onNavigateHome={() => undefined}
          onOpenWinningEntry={() => undefined}
          onOpenShareTicket={() => undefined}
          overrideLiveTrackedPicks={liveItems}
        />
      </PlatformProvider>,
    );

    expect(html).toContain("Partidos en seguimiento");
    expect(html).toContain("Limpiar seguimiento");
    expect(html).toContain("+ Seguir");
    expect(html).toContain("Tus picks en vivo (1)");
    expect(html.toLowerCase()).not.toContain("vigilancia");
    expect(html.toLowerCase()).not.toContain("vigilar");
  });

  it("muestra la línea clara de sellado y unidades en PickComposerModal", () => {
    const { dataset, pick } = buildDatasetWithQuote({
      book: "bet365",
      bookLabel: "Bet365",
      decimal: 1.9,
      capturedAtUtc: QUOTE_FRESH_ISO,
    });

    const html = renderToStaticMarkup(
      <PlatformProvider dataset={dataset} initialRole="member">
        <OverlayStateContext.Provider
          value={{
            composerPick: pick,
            shareTicket: null,
            cmdkOpen: false,
            betaPinOpen: false,
            betaPinNextPath: "/app",
            toasts: [],
          }}
        >
          <PickComposerModal />
        </OverlayStateContext.Provider>
      </PlatformProvider>,
    );

    expect(html).toContain('data-composer-seal-hint=""');
    expect(html).toContain("hora exacta");
    expect(html).toContain("sin poder editarse");
    expect(html).toContain("1u representa tu apuesta base");
  });
});

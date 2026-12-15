import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { asLeagueId } from "@pitchlab/contracts";
import { PlatformProvider, usePlatformCore } from "@pitchlab/ui/platform-provider";
import { PlatformGamesSupplement } from "@pitchlab/ui/games-supplement";
import type { PlatformDataset, PlatformGame } from "@pitchlab/ui/types";

const mocks = vi.hoisted(() => ({
  headersMap: new Map<string, string>(),
  getViewerAccess: vi.fn(),
  loadMonth1Flag: vi.fn(),
  loadClubPlatformState: vi.fn(),
  loadInitialShellDatasetForAccess: vi.fn(),
  loadParlayStreamSupplementForAccess: vi.fn(),
  loadServerPicksCatalogsForScreener: vi.fn(),
  loadGameSummary: vi.fn(),
  loadLeagueSnapshotEnvelope: vi.fn(),
  redirect: vi.fn((to: string): never => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  permanentRedirect: vi.fn((to: string): never => {
    throw new Error(`NEXT_PERMANENT_REDIRECT:${to}`);
  }),
  notFound: vi.fn((): never => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/headers", () => ({
  headers: async () => ({
    get: (name: string) => mocks.headersMap.get(name.toLowerCase()) ?? null,
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
  permanentRedirect: mocks.permanentRedirect,
  notFound: mocks.notFound,
}));

vi.mock("../src/server/viewer-access", () => ({
  getViewerAccess: mocks.getViewerAccess,
}));

vi.mock("../src/server/platform-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/server/platform-data")>();
  return {
    ...actual,
    loadMonth1Flag: mocks.loadMonth1Flag,
    loadClubPlatformState: mocks.loadClubPlatformState,
    loadInitialShellDatasetForAccess: mocks.loadInitialShellDatasetForAccess,
    loadParlayStreamSupplementForAccess: mocks.loadParlayStreamSupplementForAccess,
    loadServerPicksCatalogsForScreener: mocks.loadServerPicksCatalogsForScreener,
    loadGameSummary: mocks.loadGameSummary,
  };
});

vi.mock("../src/server/snapshots", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/server/snapshots")>();
  return {
    ...actual,
    loadLeagueSnapshotEnvelope: mocks.loadLeagueSnapshotEnvelope,
  };
});

vi.mock("../src/client/platform-client-bridge", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/client/platform-client-bridge")>();
  return {
    ...actual,
    PlatformClientBridge: (props: Record<string, unknown>) =>
      React.createElement("div", { "data-mock-bridge": "1" }, props.children as React.ReactNode),
  };
});

vi.mock("../src/client/club-shell-bridge", () => ({
  ClubShellBridge: (props: Record<string, unknown>) =>
    React.createElement("div", { "data-mock-shell": "1" }, props.children as React.ReactNode),
}));

vi.mock("../app/club-legacy.css", () => ({}));
vi.mock("../app/shell-ergonomics.css", () => ({}));
vi.mock("../app/club-home.css", () => ({}));
vi.mock("../app/record-v2.css", () => ({}));
vi.mock("../app/live.css", () => ({}));
vi.mock("../app/atomic-core.css", () => ({}));
vi.mock("../app/atomic-table.css", () => ({}));
vi.mock("../app/atomic-pitch.css", () => ({}));
vi.mock("../app/atomic-betlab.css", () => ({}));
vi.mock("../app/atomic-livebar.css", () => ({}));
vi.mock("../app/alerts.css", () => ({}));
vi.mock("../app/referees.css", () => ({}));
vi.mock("../app/standings-brackets.css", () => ({}));
vi.mock("../app/match-deep-panels.css", () => ({}));
vi.mock("../app/picks-screener.css", () => ({}));
vi.mock("../app/picks-evidence.css", () => ({}));
vi.mock("../app/parlays-builder.css", () => ({}));

import ClubAppLayout from "../app/app/layout";
import CanonicalMatchPage from "../app/app/[league]/g/[gameSlug]/page";
import ClubHomePage from "../app/app/page";
import ClubParlaysPage from "../app/app/parlays/page";
import ClubPicksPage from "../app/app/picks/page";
import { mergeShellExtension } from "../src/client/platform-client-bridge";
import {
  buildEmptyClubShellDataset,
  loadClubShellViewerState,
  shouldDeferLayoutDataset,
  yieldForStreamFlush,
} from "../src/server/club-shell-viewer";
import { PRODUCT_LEAGUES } from "../src/server/snapshots-config";
import type { ViewerAccess } from "../src/server/viewer-access";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = path.resolve(TESTS_DIR, "..");

const ACCESS_BETA: ViewerAccess = {
  via: "beta",
  signupComplete: true,
  fullAccess: true,
  isAdmin: false,
  isTipster: false,
  profile: null,
};

const ACCESS_ACCOUNT_MEMBER: ViewerAccess = {
  via: "account",
  signupComplete: true,
  fullAccess: true,
  isAdmin: false,
  isTipster: false,
  profile: {
    handle: "sofia_member",
    displayName: "Sofía Member",
    initials: "SM",
    avatarUrl: null,
    referralCode: "SOFIA1",
    suggestedHandle: null,
  },
};

const ACCESS_EXPIRED_VISITOR: ViewerAccess = {
  via: "account",
  signupComplete: true,
  fullAccess: false,
  isAdmin: false,
  isTipster: false,
  profile: {
    handle: "expired_user",
    displayName: "Expired User",
    initials: "EU",
    avatarUrl: null,
    referralCode: null,
    suggestedHandle: null,
  },
};

function makeSampleGame(id: string, league: "premier-league" | "liga-mx" = "premier-league"): PlatformGame {
  const leagueId = asLeagueId(league);
  return {
    id,
    league: leagueId,
    leagueLabel: league === "premier-league" ? "Premier League" : "Liga MX",
    sport: "football",
    round: "Jornada 1",
    dayId: "2026-11-24",
    dayLabel: "Hoy",
    kickoffUtc: "2026-11-24T20:00:00Z",
    kickoffLocal: "14:00",
    venue: "Estadio Test",
    status: "NS",
    home: { slug: "home-fc", name: "Home FC", shortName: "HOM", code: "HOM", record: "1-0-0" },
    away: { slug: "away-fc", name: "Away FC", shortName: "AWY", code: "AWY", record: "0-1-0" },
    x12: [0.45, 0.28, 0.27],
    projection: { home: 1.5, away: 1.1, total: 2.6 },
    confidenceScore: 72,
    confidenceLevel: "media",
    picks: [],
    preGame: {
      cortexSynthesis: "",
      tacticalKeys: [],
      lineupStatusLabel: "",
      lineupsConfirmed60m: false,
      confirmedLineups: null,
      absences: [],
      moneyFlow: null,
    },
    markets: [],
    factors: [],
    headToHead: [],
    updatedAtLabel: "hace 5 min",
    spacetime: null,
  };
}

function DatasetProbe(): React.JSX.Element {
  const { dataset } = usePlatformCore();
  return React.createElement("div", {
    "data-games-count": String(dataset.games.length),
    "data-leagues-count": String(dataset.leagues.length),
    "data-daily-promo": dataset.dailyPromoPickId,
    "data-game-ids": dataset.games.map((g) => g.id).join(","),
    "data-pl-total": String(
      dataset.leagues.find((l) => l.league === asLeagueId("premier-league"))?.totalGames ?? -1,
    ),
  });
}

describe("Streaming RSC inmediato en /app/**, club-shell-viewer y diferimiento de /api/shell/extend", () => {
  afterEach(() => {
    mocks.headersMap.clear();
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("un enlace de NHL vuelve a la liga al vencer la cita y conserva la ficha si ya hay resultado", async () => {
    const kickoffUtc = "2026-12-12T20:30:00.000Z";
    const limit = Date.parse(kickoffUtc) + 4 * 3_600_000;
    vi.useFakeTimers({ toFake: ["Date"], now: limit });
    const open = (status: "NS" | "LIVE" | "FT") => {
      mocks.loadLeagueSnapshotEnvelope.mockReturnValueOnce({
        state: "ready",
        data: { games: [{ id: "nhl-test", status, kickoffUtc }] },
      });
      return CanonicalMatchPage({ params: Promise.resolve({ league: "nhl", gameSlug: "nhl-test" }) });
    };
    await expect(open("NS")).resolves.toMatchObject({ type: React.Suspense });
    vi.setSystemTime(limit + 1);
    await expect(open("NS")).rejects.toThrow("NEXT_REDIRECT:/app/nhl");
    await expect(open("LIVE")).rejects.toThrow("NEXT_REDIRECT:/app/nhl");
    await expect(open("FT")).resolves.toMatchObject({ type: React.Suspense });
    expect(mocks.loadGameSummary).not.toHaveBeenCalled();
  });

  it("shouldDeferLayoutDataset distingue rutas con streaming/payload propio vs rutas secundarias SSR", () => {
    expect(shouldDeferLayoutDataset("/app")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/")).toBe(true);
    expect(shouldDeferLayoutDataset("/app?match=g1")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/picks")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/picks?tab=settled")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/premier-league")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/premier-league/g/arsenal-vs-chelsea")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/liga-mx/t/monterrey")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/liga-mx/t/monterrey/p/player-1")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/liga-mx/arbitros")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/historial")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/account?tab=referrals")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/admin")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/canjear")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/tech")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/props")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/comparar")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/alertas")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/notifications")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/juego-responsable")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/u/sofia_nfl")).toBe(true);

    expect(shouldDeferLayoutDataset("/app/parlays")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/social")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/lab")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/momios")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/tipster")).toBe(true);
    expect(shouldDeferLayoutDataset("/app/ruta-no-diferida")).toBe(false);
  });

  it("loadClubShellViewerState resuelve identidad y emptyShellDataset en < 20 ms sin construir Stage-1 ni filtrar datos a visitantes", async () => {
    const coldStartMs = performance.now();
    const coldWarmup = buildEmptyClubShellDataset(true);
    const coldElapsedMs = performance.now() - coldStartMs;
    expect(coldElapsedMs).toBeLessThan(250);
    expect(coldWarmup.games).toEqual([]);

    const startMs = performance.now();
    const memberState = await loadClubShellViewerState("member", {
      access: ACCESS_ACCOUNT_MEMBER,
      serverMonth1NoCardMode: false,
    });
    const elapsedMs = performance.now() - startMs;

    expect(elapsedMs).toBeLessThan(20);
    expect(elapsedMs).toBeLessThan(5);
    expect(memberState.hasActiveSession).toBe(true);
    expect(memberState.initialRole).toBe("member");
    expect(memberState.viewerVia).toBe("account");
    expect(memberState.viewerIdentity?.handle).toBe("sofia_member");
    expect(memberState.dataset.games).toEqual([]);
    expect(memberState.dataset.leagues.length).toBe(PRODUCT_LEAGUES.length);
    expect(memberState.dataset.isServerRedactedForVisitor).toBe(false);
    expect(mocks.loadLeagueSnapshotEnvelope).not.toHaveBeenCalled();

    const premierSummary = memberState.dataset.leagues.find(
      (l) => l.league === asLeagueId("premier-league"),
    );
    expect(premierSummary?.totalGames).toBeGreaterThan(0);
    expect(premierSummary?.upcomingCount).toBeGreaterThan(0);
    expect(premierSummary?.standings).toEqual([]);
    expect(memberState.dataset.leagues.some((l) => l.activeInWindow === true)).toBe(true);

    const bundesligaSummary = memberState.dataset.leagues.find(
      (l) => l.league === asLeagueId("bundesliga"),
    );
    expect(bundesligaSummary?.logoUrl).toMatch(/^https:\/\/sports\.bzzoiro\.com\/img\/league\//);

    const visitorState = await loadClubShellViewerState("member", {
      access: ACCESS_EXPIRED_VISITOR,
      serverMonth1NoCardMode: true,
    });
    expect(visitorState.hasActiveSession).toBe(false);
    expect(visitorState.initialRole).toBe("visitor");
    expect(visitorState.allowRoleSimulation).toBe(false);
    expect(visitorState.dataset.games).toEqual([]);
    expect(visitorState.dataset.isServerRedactedForVisitor).toBe(true);
    expect(visitorState.dataset.leagues.every((l) => l.standings.length === 0)).toBe(true);
  });

  it("ClubAppLayout evita loadClubPlatformState en rutas streaming y evita doble lectura de loadLeagueSnapshotEnvelope", async () => {
    mocks.getViewerAccess.mockResolvedValue(ACCESS_BETA);
    mocks.loadMonth1Flag.mockResolvedValue(false);
    mocks.loadClubPlatformState.mockResolvedValue(
      await loadClubShellViewerState("member", {
        access: ACCESS_BETA,
        serverMonth1NoCardMode: false,
      }),
    );
    mocks.loadLeagueSnapshotEnvelope.mockReturnValue({
      state: "ready",
      data: {
        schemaVersion: 1,
        league: asLeagueId("premier-league"),
        leagueLabel: "Premier League",
        sport: "football",
        season: "2026-27",
        roundLabel: "Jornada 1",
        generatedAt: "2026-11-24T12:00:00Z",
        days: [],
        games: [
          {
            id: "pl-g-test",
            league: asLeagueId("premier-league"),
            leagueLabel: "Premier League",
            sport: "football",
            dayId: "2026-11-24",
            dayLabel: "Hoy",
            kickoffUtc: "2026-11-24T20:00:00Z",
            kickoffLocal: "14:00",
            home: { id: "premier-league.arsenal", slug: "arsenal", name: "Arsenal", shortName: "ARS", code: "ARS" },
            away: { id: "premier-league.chelsea", slug: "chelsea", name: "Chelsea", shortName: "CHE", code: "CHE" },
            status: "scheduled",
            x12: [0.5, 0.25, 0.25],
            projection: { home: 1.5, away: 1.0, total: 2.5 },
            confidence: "alta",
            markets: [],
            factors: [],
            picks: [],
            headToHead: [],
          },
        ],
        standings: [],
      },
    });

    for (const streamingPath of [
      "/app",
      "/app/picks",
      "/app/premier-league",
      "/app/premier-league/g/pl-g-test",
    ]) {
      mocks.loadClubPlatformState.mockClear();
      mocks.headersMap.set("x-pitchlab-club-path", streamingPath);
      const element = await ClubAppLayout({
        children: React.createElement("div", { "data-child": streamingPath }),
      });
      expect(mocks.loadClubPlatformState).not.toHaveBeenCalled();
      const bridgeProps = element.props as {
        dataset: PlatformDataset;
        deferredShellExtend?: boolean;
      };
      expect(bridgeProps.deferredShellExtend).toBe(true);
      expect(bridgeProps.dataset.games).toEqual([]);
      expect(bridgeProps.dataset.leagues.length).toBe(PRODUCT_LEAGUES.length);
      expect(bridgeProps.dataset.isServerRedactedForVisitor).toBe(false);
    }

    mocks.loadLeagueSnapshotEnvelope.mockClear();
    mocks.headersMap.set("x-pitchlab-club-path", "/app/premier-league/games/pl-g-test");
    await expect(
      ClubAppLayout({
        children: React.createElement("div"),
      }),
    ).rejects.toThrow(/^NEXT_PERMANENT_REDIRECT:\/app\/premier-league\/g\//);
    expect(mocks.loadLeagueSnapshotEnvelope).toHaveBeenCalledTimes(1);

    for (const deferredToolPath of [
      "/app/parlays",
      "/app/social",
      "/app/lab",
      "/app/momios",
      "/app/tipster",
    ]) {
      mocks.loadClubPlatformState.mockClear();
      mocks.headersMap.set("x-pitchlab-club-path", deferredToolPath);
      const element = await ClubAppLayout({
        children: React.createElement("div"),
      });
      expect(mocks.loadClubPlatformState).not.toHaveBeenCalled();
      const bridgeProps = element.props as {
        dataset: PlatformDataset;
        deferredShellExtend?: boolean;
      };
      expect(bridgeProps.deferredShellExtend).toBe(true);
      expect(bridgeProps.dataset.games).toEqual([]);
      expect(bridgeProps.dataset.isServerRedactedForVisitor).toBe(false);
    }

    mocks.getViewerAccess.mockResolvedValue(ACCESS_EXPIRED_VISITOR);
    mocks.loadClubPlatformState.mockClear();
    mocks.headersMap.set("x-pitchlab-club-path", "/app/parlays");
    const visitorParlaysEl = await ClubAppLayout({
      children: React.createElement("div"),
    });
    expect(mocks.loadClubPlatformState).not.toHaveBeenCalled();
    const visitorParlaysProps = visitorParlaysEl.props as {
      dataset: PlatformDataset;
      deferredShellExtend?: boolean;
    };
    expect(visitorParlaysProps.deferredShellExtend).toBe(true);
    expect(visitorParlaysProps.dataset.isServerRedactedForVisitor).toBe(true);
    mocks.getViewerAccess.mockResolvedValue(ACCESS_BETA);
  });

  it("ClubHomePage y ClubPicksPage exponen Suspense con esqueletos geométricos y propagan Stage-1 vía PlatformGamesSupplement", async () => {
    const homeEl = ClubHomePage();
    expect(homeEl.type).toBe(React.Suspense);

    const picksEl = ClubPicksPage();
    expect(picksEl.type).toBe(React.Suspense);

    const sampleGames = [makeSampleGame("pl-1", "premier-league")];
    const emptyDataset = buildEmptyClubShellDataset(true, "2026-11-24T12:00:00Z");

    const html = renderToStaticMarkup(
      React.createElement(PlatformProvider, {
        dataset: emptyDataset,
        initialRole: "member",
        children: React.createElement(PlatformGamesSupplement, {
          games: sampleGames,
          dailyPromoPickId: "pick-promo-1",
          leagues: [
            {
              league: asLeagueId("premier-league"),
              label: "Premier League",
              sport: "football",
              season: "2026-27",
              roundLabel: "Jornada 1",
              generatedAt: "2026-11-24T12:00:00Z",
              totalGames: 10,
              upcomingCount: 6,
              finishedCount: 4,
              standings: [],
            },
          ],
          children: React.createElement(DatasetProbe),
        }),
      }),
    );

    expect(html).toContain('data-games-count="1"');
    expect(html).toContain(`data-leagues-count="${PRODUCT_LEAGUES.length}"`);
    expect(html).toContain('data-daily-promo="pick-promo-1"');
    expect(html).toContain('data-game-ids="pl-1"');
    expect(html).toContain('data-pl-total="10"');

    mocks.getViewerAccess.mockResolvedValue(ACCESS_BETA);
    const sampleStage1: PlatformDataset = {
      ...emptyDataset,
      games: sampleGames,
      dailyPromoPickId: "pick-promo-1",
    };
    mocks.loadInitialShellDatasetForAccess.mockReturnValue(sampleStage1);
    mocks.loadServerPicksCatalogsForScreener.mockResolvedValue({});

    const homeInnerEl = (homeEl.props as { children: React.ReactElement }).children;
    const HomeStreamComponent = homeInnerEl.type as () => Promise<React.ReactElement>;
    const homeStreamResult = await HomeStreamComponent();
    expect(mocks.loadInitialShellDatasetForAccess).toHaveBeenCalledWith(true);
    expect((homeStreamResult.props as { games: PlatformGame[] }).games).toEqual(sampleGames);

    const picksInnerEl = (picksEl.props as { children: React.ReactElement }).children;
    const PicksStreamComponent = picksInnerEl.type as () => Promise<React.ReactElement>;
    const picksStreamResult = await PicksStreamComponent();
    expect(mocks.loadServerPicksCatalogsForScreener).toHaveBeenCalledWith({ fullAccess: true });
    expect((picksStreamResult.props as { games: PlatformGame[] }).games).toEqual(sampleGames);

    const events: string[] = [];
    const flushPromise = yieldForStreamFlush().then(() => {
      events.push("flush");
    });
    Promise.resolve().then(() => {
      events.push("microtask");
    });
    await flushPromise;
    expect(events).toEqual(["microtask", "flush"]);
  });

  it("PlatformClientBridge elimina el fallback 80 ms, aplica scope=parlays y C4 (sin scrollTo síncrono + viewerVia)", () => {
    const bridgeSrc = fs.readFileSync(
      path.join(WEB_ROOT, "src/client/platform-client-bridge.tsx"),
      "utf8",
    );
    expect(bridgeSrc).toContain("requestAnimationFrame");
    expect(bridgeSrc).toContain("requestIdleCallback");
    expect(bridgeSrc).not.toContain(", 80);");
    expect(bridgeSrc).not.toContain("scheduleIdle, 80");
    expect(bridgeSrc).not.toContain("window.scrollTo(");
    expect(bridgeSrc).toContain("viewerVia");
    expect(bridgeSrc).toContain('priority: background ? "low" : "auto"');
    expect(bridgeSrc).toContain("extendedPayloadRef");
    expect(bridgeSrc).toContain("parlaysPayloadRef");
    expect(bridgeSrc).toContain("startBackgroundTransition");
    expect(bridgeSrc).toContain("requiresImmediateShellExtend");
    expect(bridgeSrc).toContain("requiresParlayScope");
    expect(bridgeSrc).toContain("hasDedicatedEndpointRoute");

    const propsPageSrc = fs.readFileSync(
      path.join(WEB_ROOT, "app/app/props/page.tsx"),
      "utf8",
    );
    expect(propsPageSrc).toContain("<Suspense fallback={<PropsSkeleton />}>");
    expect(propsPageSrc).toContain("yieldForStreamFlush");
  });

  it("mergeShellExtension fusiona home.form/away.form y record sin descartar rachas cuando faltan en base", () => {
    const baseGame = makeSampleGame("ext-1", "premier-league");
    const baseWithoutForm: PlatformGame = {
      ...baseGame,
      home: { ...baseGame.home, record: "", form: undefined },
      away: { ...baseGame.away, record: "", form: undefined },
    };
    const extendedGame: PlatformGame = {
      ...baseGame,
      home: { ...baseGame.home, record: "12G-2E-1P", form: ["W", "W", "D", "W", "L"] },
      away: { ...baseGame.away, record: "6G-4E-5P", form: ["L", "D", "W", "L", "W"] },
    };
    const emptyBase: PlatformDataset = {
      ...buildEmptyClubShellDataset(true, "2026-11-27T12:00:00Z"),
      games: [baseWithoutForm],
    };
    const merged = mergeShellExtension(emptyBase, [extendedGame], []);
    expect(merged.games[0]?.home.form).toEqual(["W", "W", "D", "W", "L"]);
    expect(merged.games[0]?.away.form).toEqual(["L", "D", "W", "L", "W"]);
    expect(merged.games[0]?.home.record).toBe("12G-2E-1P");
    expect(merged.games[0]?.away.record).toBe("6G-4E-5P");
  });

  it("ClubParlaysPage hace SSR streaming con ParlaysSkeleton y PlatformGamesSupplement respetando Cero-Fuga", async () => {
    const parlaysEl = ClubParlaysPage();
    expect(parlaysEl.type).toBe(React.Suspense);

    const sampleGames = [makeSampleGame("pl-parlay-1", "premier-league")];
    mocks.getViewerAccess.mockResolvedValue(ACCESS_BETA);
    mocks.loadParlayStreamSupplementForAccess.mockReturnValue({
      games: sampleGames,
      teams: [],
      dailyPromoPickId: "pick-promo-parlay",
      tipsterWeeklyPickId: "",
      tipsterWeeklySlug: "",
      isRedactedForVisitor: false,
    });

    const innerEl = (parlaysEl.props as { children: React.ReactElement }).children;
    const ParlaysStreamComponent = innerEl.type as () => Promise<React.ReactElement>;
    const memberResult = await ParlaysStreamComponent();
    expect(mocks.loadParlayStreamSupplementForAccess).toHaveBeenCalledWith(true);
    const memberProps = memberResult.props as {
      games: PlatformGame[];
      dailyPromoPickId: string;
    };
    expect(memberProps.games).toEqual(sampleGames);
    expect(memberProps.dailyPromoPickId).toBe("pick-promo-parlay");

    mocks.getViewerAccess.mockResolvedValue(ACCESS_EXPIRED_VISITOR);
    mocks.loadParlayStreamSupplementForAccess.mockReturnValue({
      games: [{ ...sampleGames[0]!, x12: [0, 0, 0] }],
      teams: [],
      dailyPromoPickId: "pick-promo-parlay",
      tipsterWeeklyPickId: "",
      tipsterWeeklySlug: "",
      isRedactedForVisitor: true,
    });
    const visitorResult = await ParlaysStreamComponent();
    expect(mocks.loadParlayStreamSupplementForAccess).toHaveBeenCalledWith(false);
    expect((visitorResult.props as { games: PlatformGame[] }).games[0]?.x12).toEqual([0, 0, 0]);
  });

  it("ClubPicksPage omite leagues/teams redundantes y deduplica picks de partidos ya cubiertos por initialCatalogs", async () => {
    const baseGame1 = makeSampleGame("pl-cat-1", "premier-league");
    const baseGame2 = makeSampleGame("pl-noncat-2", "premier-league");
    const samplePick1 = {
      id: "pl-cat-1__p1",
      gameId: "pl-cat-1",
      league: asLeagueId("premier-league"),
      leagueLabel: "Premier League",
      matchLabel: "HOM vs AWY",
      kickoffLocal: "14:00",
      gameStatus: "NS" as const,
      slotIndex: 0,
      category: "principal" as const,
      categoryLabel: "Pick principal",
      risk: "medio" as const,
      engineKey: "tachyon" as const,
      engineName: "Spacetime",
      marketGroup: "Resultado",
      selectionKey: "home",
      market: "h2h",
      conflictGroup: "home_side" as const,
      label: "HOM gana",
      rationale: "",
      p: 0.62,
      fairDecimal: 1.61,
      fairAmerican: -164,
      marketDecimal: 1.75,
      marketAmerican: -133,
      edgePts: 4.8,
      confidenceScore: 74,
      suggestedUnits: 1,
    };
    const samplePick2a = { ...samplePick1, id: "pl-noncat-2__p1", gameId: "pl-noncat-2" };
    const samplePick2b = {
      ...samplePick1,
      id: "pl-noncat-2__p2",
      gameId: "pl-noncat-2",
      slotIndex: 1,
      label: "Más de 2.5 goles",
    };

    const emptyDataset = buildEmptyClubShellDataset(true, "2026-11-24T12:00:00Z");
    mocks.getViewerAccess.mockResolvedValue(ACCESS_BETA);
    mocks.loadInitialShellDatasetForAccess.mockReturnValue({
      ...emptyDataset,
      games: [
        { ...baseGame1, picks: [samplePick1] },
        { ...baseGame2, picks: [samplePick2a, samplePick2b] },
      ],
      teams: [
        {
          league: asLeagueId("premier-league"),
          slug: "home-fc",
          name: "Home FC",
          shortName: "HOM",
          code: "HOM",
        },
      ],
    });
    mocks.loadServerPicksCatalogsForScreener.mockResolvedValue({
      "pl-cat-1": {
        gameId: "pl-cat-1",
        league: asLeagueId("premier-league"),
        sport: "football",
        generatedAtUtc: "2026-11-24T12:00:00Z",
        totalPicks: 1,
        availableFamilies: ["1x2"],
        familyCounts: { "1x2": 1 },
        picks: [
          {
            id: "pl-cat-1__cat__1x2__home",
            gameId: "pl-cat-1",
            league: asLeagueId("premier-league"),
            leagueLabel: "Premier League",
            sport: "football",
            matchLabel: "HOM vs AWY",
            kickoffUtc: "2026-11-24T20:00:00Z",
            kickoffLocal: "14:00",
            gameStatus: "NS",
            family: "1x2",
            familyLabel: "Resultado 1X2",
            category: "resultado",
            axis: "result",
            selectionKey: "home",
            label: "HOM gana",
            line: null,
            direction: "home",
            pricing: {
              p: 0.62,
              fairOdds: 1.61,
              fairAmerican: -164,
              marketDecimal: 1.75,
              marketAmerican: -133,
              marketBookLabel: "Pinnacle",
              marketCapturedAtUtc: "2026-11-24T11:30:00Z",
              deVigMarketProb: 0.56,
              deVigMethod: "proportional",
              overroundPct: 3.1,
              evPct: 8.5,
              edgePts: 4.8,
              noVigEdgePts: 6.0,
              valueLabel: "Valor +8.5 %",
              hasPositiveValue: true,
            },
            evidence: {
              windows: [
                { key: "l5", label: "L5", hits: 4, total: 5, ratePct: 80, detail: "4/5" },
                { key: "l10", label: "L10", hits: 7, total: 10, ratePct: 70, detail: "7/10" },
                { key: "home_away", label: "Local", hits: 4, total: 5, ratePct: 80, detail: "4/5" },
              ],
              xgSignal: null,
              refereeSignal: null,
              bullets: [
                { label: "Bullet 1", ratePct: 80, tone: "high" },
                { label: "Bullet 2 redundante", ratePct: 70, tone: "high" },
              ],
              avgObservedRatePct: 77,
            },
            settlement: "pending",
            engineName: "PitchLab Spacetime",
            isPrimaryModelPick: true,
            isDerived: false,
            conflictGroup: "home_side",
            playerMeta: null,
            isRedacted: false,
          },
        ],
      },
    });

    const picksEl = ClubPicksPage();
    const picksInnerEl = (picksEl.props as { children: React.ReactElement }).children;
    const PicksStreamComponent = picksInnerEl.type as () => Promise<React.ReactElement>;
    const result = await PicksStreamComponent();
    const supplementProps = result.props as {
      games: PlatformGame[];
      leagues?: unknown;
      teams?: unknown;
      children: React.ReactElement;
    };
    expect(supplementProps.leagues).toBeUndefined();
    expect(supplementProps.teams).toBeUndefined();
    expect(supplementProps.games.find((g) => g.id === "pl-cat-1")?.picks).toEqual([]);
    expect(supplementProps.games.find((g) => g.id === "pl-noncat-2")?.picks).toHaveLength(1);
    const viewProps = supplementProps.children.props as {
      initialCatalogs: Record<string, { picks: Array<{ evidence: { bullets: unknown[] } }> }>;
    };
    expect(viewProps.initialCatalogs["pl-cat-1"]?.picks[0]?.evidence.bullets).toHaveLength(1);
  });
});

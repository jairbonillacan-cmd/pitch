import fs from "node:fs";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  SquadPlayerEntrySchema,
  type LeagueSnapshot,
} from "@pitchlab/contracts";
import type { GamePreviewPayload } from "@pitchlab/ui/picks-catalog";
import type { PlatformDataset, PlatformGame } from "@pitchlab/ui/types";
import { GET as extendGET } from "../app/api/shell/extend/route";
import { GET as screenerGET } from "../app/api/picks/screener/route";
import { resetScrapingVelocityForTests } from "../src/server/api-guards";
import {
  shouldDeferLayoutDataset,
  yieldForStreamFlush,
} from "../src/server/club-shell-viewer";
import {
  LEAGUE_NEWS_SSR_MAX_WAIT_MS,
  clearEspnNewsCacheForTest,
  fetchEspnLeagueNews,
  type NewsFetcher,
} from "../src/server/espn-news";
import {
  clearLeagueNewsCachesForTests,
  loadLeagueNews,
} from "../src/server/league-news";
import {
  clearPlatformDataCachesForTests,
  getPlatformDataFilesStamp,
  hasWarmInitialShellCache,
  hasWarmParlayStreamCache,
  hasWarmSingleLeagueCache,
  loadExtendedShellSerializedBuffer,
  loadGamePreviewSerializedJson,
  loadInitialShellDatasetForAccess,
  loadParlayStreamSupplementForAccess,
  loadScreenerApiSerializedBuffer,
  type ScreenerExtendedApiResponse,
} from "../src/server/platform-data";
import {
  loadLeagueRefereeRanking,
  resetRefereesCacheForTests,
} from "../src/server/referees";
import {
  clearTeamProfileCachesForTests,
  hasWarmLeagueStandingsMetaCache,
  loadLeagueStandingsMeta,
} from "../src/server/team-profile";
import {
  buildRivalDefenseIndexCached,
  clearPropsExplorerCachesForTests,
  loadPlayerPropStreakCards,
} from "../src/server/props-explorer";
import {
  clearPublicSiteMemoForTests,
  loadLandingViewProps,
} from "../src/server/public-site-data";
import { resetRateLimitsForTests } from "../src/server/request-security";
import {
  clearSnapshotCausalityCachesForTests,
  invalidateSnapshotsStampCache,
  loadRawLeagueSnapshot,
  setSnapshotsStampTtlMsForTests,
} from "../src/server/snapshots";
import {
  loadLeagueHubEnrichment,
  resetStandingsBracketsCacheForTests,
} from "../src/server/standings-brackets";
import type { ViewerAccess } from "../src/server/viewer-access";

const mocks = vi.hoisted(() => ({
  getViewerAccess: vi.fn(),
  resolveServerFrozenMainPick: vi.fn(),
}));

vi.mock("../src/server/viewer-access", () => ({
  getViewerAccess: mocks.getViewerAccess,
}));

vi.mock("../src/server/frozen-picks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/server/frozen-picks")>()),
  resolveServerFrozenMainPick: mocks.resolveServerFrozenMainPick,
}));

const ACCESS_VISITOR: ViewerAccess = {
  via: "account",
  signupComplete: true,
  fullAccess: false,
  isAdmin: false,
  isTipster: false,
  profile: null,
};

const ACCESS_MEMBER: ViewerAccess = {
  via: "account",
  signupComplete: true,
  fullAccess: true,
  isAdmin: false,
  isTipster: false,
  profile: null,
};

interface ExtendWireBody {
  games: PlatformGame[];
  teams: NonNullable<PlatformDataset["teams"]>;
  isRedactedForVisitor: boolean;
}

describe("Frente A · Server, SSR y API performance optimizations", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    setSnapshotsStampTtlMsForTests(null);
    resetRateLimitsForTests();
    resetScrapingVelocityForTests();
    clearEspnNewsCacheForTest();
    clearLeagueNewsCachesForTests();
    resetStandingsBracketsCacheForTests();
  });

  afterAll(() => {
    setSnapshotsStampTtlMsForTests(null);
    clearSnapshotCausalityCachesForTests();
    clearPlatformDataCachesForTests();
    clearPropsExplorerCachesForTests();
    clearEspnNewsCacheForTest();
    clearLeagueNewsCachesForTests();
    resetStandingsBracketsCacheForTests();
    clearPublicSiteMemoForTests();
  });

  it("caches getPlatformDataFilesStamp within TTL with 0 fs.statSync calls and invalidates cleanly", () => {
    setSnapshotsStampTtlMsForTests(5_000);
    const firstStamp = getPlatformDataFilesStamp();
    expect(firstStamp.length).toBeGreaterThan(0);

    const statSpy = vi.spyOn(fs, "statSync");
    for (let i = 0; i < 5; i += 1) {
      expect(getPlatformDataFilesStamp()).toBe(firstStamp);
    }
    expect(statSpy).not.toHaveBeenCalled();

    invalidateSnapshotsStampCache();
    const afterInvalidate = getPlatformDataFilesStamp();
    expect(afterInvalidate).toBe(firstStamp);
    expect(statSpy.mock.calls.length).toBeGreaterThan(0);
  });

  it("checks previewWireCache before building preview payload and preserves Cero-Fuga", async () => {
    setSnapshotsStampTtlMsForTests(600_000);
    mocks.resolveServerFrozenMainPick.mockResolvedValue(null);
    const initial = loadInitialShellDatasetForAccess(true);
    const upcoming = initial.games.find((g) => g.status !== "FT");
    expect(upcoming).toBeDefined();
    if (!upcoming) return;

    const coldMemberJson = await loadGamePreviewSerializedJson(upcoming.id, true);
    expect(coldMemberJson).not.toBeNull();
    if (!coldMemberJson) return;

    const warmedMemberJson = await loadGamePreviewSerializedJson(upcoming.id, true);
    expect(warmedMemberJson).toBe(coldMemberJson);

    const stringifySpy = vi.spyOn(JSON, "stringify");
    const statSpy = vi.spyOn(fs, "statSync");
    const warmMemberJson = await loadGamePreviewSerializedJson(upcoming.id, true);
    expect(warmMemberJson).toBe(coldMemberJson);
    expect(stringifySpy).not.toHaveBeenCalled();
    expect(statSpy).not.toHaveBeenCalled();

    stringifySpy.mockRestore();
    const visitorJson = await loadGamePreviewSerializedJson(upcoming.id, false);
    expect(visitorJson).not.toBeNull();
    if (!visitorJson) return;
    expect(visitorJson).not.toBe(coldMemberJson);
    const visitorParsed = JSON.parse(visitorJson) as GamePreviewPayload;
    expect(visitorParsed.fullAccess).toBe(false);
    expect(visitorParsed.game.x12).toEqual([0, 0, 0]);
  });

  it("keeps /api/shell/extend?scope=parlays under 300 KB raw, caches pre-encoded buffer and enforces Cero-Fuga", async () => {
    const memberBuf1 = loadExtendedShellSerializedBuffer(true, "parlays");
    const memberBuf2 = loadExtendedShellSerializedBuffer(true, "parlays");
    expect(memberBuf2).toBe(memberBuf1);
    expect(memberBuf1.byteLength).toBeGreaterThan(1_000);
    expect(memberBuf1.byteLength).toBeLessThan(300_000);

    const decoded = JSON.parse(
      new TextDecoder().decode(memberBuf1),
    ) as ExtendWireBody;
    expect(decoded.isRedactedForVisitor).toBe(false);
    expect(decoded.games.length).toBeGreaterThan(0);
    expect(decoded.teams.length).toBeGreaterThan(0);

    const visitorBuf = loadExtendedShellSerializedBuffer(false, "parlays");
    expect(visitorBuf).not.toBe(memberBuf1);
    expect(visitorBuf.byteLength).toBeLessThan(300_000);
    const visitorDecoded = JSON.parse(
      new TextDecoder().decode(visitorBuf),
    ) as ExtendWireBody;
    expect(visitorDecoded.isRedactedForVisitor).toBe(true);
    const visitorLocked = visitorDecoded.games.find(
      (g) =>
        g.status !== "FT" &&
        !g.picks.some((p) => Boolean(p.isDailyOpenPromo || p.isTipsterWeeklyOpen)),
    );
    expect(visitorLocked).toBeDefined();
    if (visitorLocked) {
      expect(visitorLocked.x12).toEqual([0, 0, 0]);
      expect(visitorLocked.parlayCandidates).toBeUndefined();
      expect(visitorLocked.picks.every((pk) => pk.isRedacted === true)).toBe(true);
    }

    mocks.getViewerAccess.mockResolvedValue(ACCESS_MEMBER);
    const res = await extendGET(
      new Request("https://pitchlab.mx/api/shell/extend?scope=parlays"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const bodyText = await res.text();
    expect(Buffer.byteLength(bodyText, "utf8")).toBeLessThan(300_000);
  });

  it("caches /api/picks/screener serialized buffer on repeat queries and enforces Cero-Fuga", async () => {
    const query = {
      fullAccess: true,
      tab: "all" as const,
      league: "all",
      pageSize: 20,
      page: 1,
    };
    const buf1 = loadScreenerApiSerializedBuffer(query);
    const buf2 = loadScreenerApiSerializedBuffer(query);
    expect(buf2).toBe(buf1);

    const parsedMember = JSON.parse(
      new TextDecoder().decode(buf1),
    ) as ScreenerExtendedApiResponse;
    expect(parsedMember.fullAccess).toBe(true);

    mocks.getViewerAccess.mockResolvedValue(ACCESS_VISITOR);
    const res = await screenerGET(
      new Request("https://pitchlab.mx/api/picks/screener?tab=all&pageSize=12&page=1"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("server-timing")).toMatch(/^screener;dur=/);
    const text = await res.text();
    expect(text.toLowerCase()).not.toContain("sofascore");
    const parsedVisitor = JSON.parse(text) as ScreenerExtendedApiResponse;
    expect(parsedVisitor.fullAccess).toBe(false);
  });

  it("keeps ESPN news SSR non-blocking under <= 180 ms via SWR and caches local league signals", async () => {
    expect(LEAGUE_NEWS_SSR_MAX_WAIT_MS).toBeLessThanOrEqual(180);
    const snapshot = loadRawLeagueSnapshot("premier-league");
    expect(snapshot).not.toBeNull();
    if (!snapshot) return;

    const fakeArticlePayload = {
      articles: [
        {
          id: 9901,
          headline: "Arsenal actualiza reporte de entrenamiento previo al partido",
          description: "Plantilla casi completa antes del fin de semana.",
          published: "2026-11-24T10:00:00Z",
          type: "Story",
          links: { web: { href: "https://www.espn.com/soccer/story/_/id/9901" } },
        },
      ],
    };

    let fetchCount = 0;
    const pendingResolvers: Array<() => void> = [];
    const deferredFetcher: NewsFetcher = async () => {
      fetchCount += 1;
      await new Promise<void>((resolve) => {
        pendingResolvers.push(resolve);
      });
      return fakeArticlePayload;
    };

    const fastFallback = await fetchEspnLeagueNews(
      "premier-league",
      snapshot,
      deferredFetcher,
      { maxWaitMs: 25, nowMs: 1_000_000 },
    );
    expect(fastFallback).toEqual([]);
    expect(fetchCount).toBe(1);

    pendingResolvers.shift()?.();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));

    const t1 = performance.now();
    const warmItems = await fetchEspnLeagueNews(
      "premier-league",
      snapshot,
      deferredFetcher,
      { maxWaitMs: 25, nowMs: 1_000_200 },
    );
    const elapsedWarm = performance.now() - t1;
    expect(warmItems.length).toBeGreaterThan(0);
    expect(elapsedWarm).toBeLessThan(250);
    expect(fetchCount).toBe(1);

    const staleItems = await fetchEspnLeagueNews(
      "premier-league",
      snapshot,
      deferredFetcher,
      { maxWaitMs: 25, nowMs: 1_000_000 + 20 * 60 * 1000 },
    );
    expect(staleItems.length).toBeGreaterThan(0);
    expect(fetchCount).toBe(2);
    pendingResolvers.shift()?.();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));

    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new Error("sin red en prueba");
    }));
    const readSpy = vi.spyOn(fs, "readFileSync");
    const firstNews = await loadLeagueNews("premier-league", false);
    const readsAfterFirst = readSpy.mock.calls.length;
    const secondNews = await loadLeagueNews("premier-league", false);
    expect(secondNews.length).toBe(firstNews.length);
    expect(readSpy.mock.calls.length).toBe(readsAfterFirst);
  });

  it("reads season-results.json at most once inside loadLeagueHubEnrichment", () => {
    resetStandingsBracketsCacheForTests();
    const readSpy = vi.spyOn(fs, "readFileSync");
    const enrichment = loadLeagueHubEnrichment("premier-league", false);
    expect(enrichment.standingsSplits).not.toBeNull();
    const seasonResultsReads = readSpy.mock.calls.filter(([fileArg]) => {
      const normalized = String(fileArg).replace(/\\/g, "/");
      return normalized.endsWith("/premier-league/season-results.json");
    });
    expect(seasonResultsReads.length).toBeLessThanOrEqual(1);
  });

  it("defers the 5 club tool routes and fast-paths yieldForStreamFlush when Stage-1 is warm", async () => {
    for (const deferredPath of [
      "/app/parlays",
      "/app/social",
      "/app/lab",
      "/app/momios",
      "/app/tipster",
    ]) {
      expect(shouldDeferLayoutDataset(deferredPath)).toBe(true);
    }

    loadInitialShellDatasetForAccess(true);
    expect(hasWarmInitialShellCache()).toBe(true);

    const events: string[] = [];
    const t0 = performance.now();
    const flushPromise = yieldForStreamFlush().then(() => {
      events.push("flush");
    });
    Promise.resolve().then(() => {
      events.push("microtask");
    });
    await flushPromise;
    const elapsed = performance.now() - t0;
    expect(events).toEqual(["microtask", "flush"]);
    expect(elapsed).toBeLessThan(15);
  });

  it("avoids hot-loop SquadPlayerEntrySchema.safeParse and fs.statSync in props-explorer and uses selective preview on landing", async () => {
    setSnapshotsStampTtlMsForTests(60_000);
    const firstCards = loadPlayerPropStreakCards(36);
    expect(firstCards.length).toBeGreaterThan(0);

    const zodSpy = vi.spyOn(SquadPlayerEntrySchema, "safeParse");
    const statSpy = vi.spyOn(fs, "statSync");
    const secondCards = loadPlayerPropStreakCards(36);
    expect(secondCards.length).toBe(firstCards.length);
    expect(zodSpy).not.toHaveBeenCalled();
    expect(statSpy).not.toHaveBeenCalled();

    const largerCards = loadPlayerPropStreakCards(64);
    expect(largerCards.length).toBeGreaterThanOrEqual(firstCards.length);
    expect(zodSpy).not.toHaveBeenCalled();

    const rival1 = buildRivalDefenseIndexCached(["premier-league", "nba"]);
    const rival2 = buildRivalDefenseIndexCached(["premier-league", "nba"]);
    expect(Object.keys(rival2).length).toBe(Object.keys(rival1).length);

    clearPublicSiteMemoForTests();
    clearPlatformDataCachesForTests();
    const landing = await loadLandingViewProps();
    expect(landing.heroCards.length).toBeGreaterThan(0);
    expect(landing.parlayDemo.isExample).toBe(true);
  });

  it("keeps /resultados ISR config without SSR cookies and compact board projection limit", () => {
    const resultadosSrc = fs.readFileSync(
      path.join(process.cwd(), "app", "resultados", "page.tsx"),
      "utf8",
    );
    expect(resultadosSrc).toContain("export const revalidate = 300;");
    expect(resultadosSrc).not.toContain("cookies(");
    expect(resultadosSrc).toContain("selectProjectedResultadosBoard");
    expect(resultadosSrc).toContain("RESULTADOS_INITIAL_BOARD_LIMIT = 36");
  });

  it("loads liga-mx referee ranking in O(1 league), caches standingsMeta, and forces macrotask flush when hub cache is cold", async () => {
    resetRefereesCacheForTests();
    clearTeamProfileCachesForTests();

    const readSpy = vi.spyOn(fs, "readFileSync");
    const ranking = loadLeagueRefereeRanking("liga-mx");
    expect(ranking).not.toBeNull();
    expect(ranking!.referees.length).toBeGreaterThan(0);

    const otherLeagueReads = readSpy.mock.calls.filter(([fileArg]) => {
      const normalized = String(fileArg).replace(/\\/g, "/");
      return (
        normalized.includes("/premier-league/") ||
        normalized.includes("/la-liga/") ||
        normalized.includes("/serie-a/")
      );
    });
    expect(otherLeagueReads).toHaveLength(0);

    const readsAfterFirstRef = readSpy.mock.calls.length;
    const rankingCached = loadLeagueRefereeRanking("liga-mx");
    expect(rankingCached?.referees.length).toBe(ranking?.referees.length);
    expect(readSpy.mock.calls.length).toBe(readsAfterFirstRef);

    expect(hasWarmLeagueStandingsMetaCache("liga-mx")).toBe(false);
    const meta1 = loadLeagueStandingsMeta("liga-mx");
    expect(hasWarmLeagueStandingsMetaCache("liga-mx")).toBe(true);
    const readsAfterMeta1 = readSpy.mock.calls.length;
    const meta2 = loadLeagueStandingsMeta("liga-mx");
    expect(meta2).toEqual(meta1);
    expect(readSpy.mock.calls.length).toBe(readsAfterMeta1);

    loadInitialShellDatasetForAccess(true);
    expect(hasWarmInitialShellCache()).toBe(true);
    expect(hasWarmSingleLeagueCache("liga-mx")).toBe(false);

    const order: string[] = [];
    const forcedFlush = yieldForStreamFlush({ force: true, warm: false }).then(() => {
      order.push("forced-flush");
    });
    Promise.resolve().then(() => {
      order.push("microtask-1");
      return Promise.resolve().then(() => {
        order.push("microtask-2");
      });
    });
    await forcedFlush;
    expect(order).toEqual(["microtask-1", "microtask-2", "forced-flush"]);
  });

  it("builds hydrated <= 280 KB parlay stream supplement with caching and Cero-Fuga for visitors", () => {
    clearPlatformDataCachesForTests();
    expect(hasWarmParlayStreamCache(true)).toBe(false);

    const memberSup = loadParlayStreamSupplementForAccess(true);
    expect(hasWarmParlayStreamCache(true)).toBe(true);
    expect(memberSup.isRedactedForVisitor).toBe(false);
    expect(memberSup.games.length).toBeGreaterThan(0);

    const memberBytes = Buffer.byteLength(JSON.stringify(memberSup), "utf8");
    expect(memberBytes).toBeLessThanOrEqual(280 * 1024);

    const sampleGame = memberSup.games[0]!;
    expect(Array.isArray(sampleGame.markets)).toBe(true);
    expect(Array.isArray(sampleGame.factors)).toBe(true);
    if (sampleGame.picks[0]) {
      expect(sampleGame.picks[0].gameId).toBe(sampleGame.id);
      expect(typeof sampleGame.picks[0].fairAmerican).toBe("number");
      expect(sampleGame.picks[0].matchLabel.length).toBeGreaterThan(0);
    }

    const memberSupCached = loadParlayStreamSupplementForAccess(true);
    expect(memberSupCached).toBe(memberSup);

    const visitorSup = loadParlayStreamSupplementForAccess(false);
    expect(visitorSup.isRedactedForVisitor).toBe(true);
    const visitorBytes = Buffer.byteLength(JSON.stringify(visitorSup), "utf8");
    expect(visitorBytes).toBeLessThanOrEqual(280 * 1024);

    for (const g of visitorSup.games) {
      if (g.status === "FT") continue;
      const hasOpenPromo = g.picks.some(
        (p) => Boolean(p.isDailyOpenPromo) || Boolean(p.isTipsterWeeklyOpen),
      );
      if (!hasOpenPromo && g.x12) {
        expect(g.x12).toEqual([0, 0, 0]);
      }
    }
  });
});

export type { LeagueSnapshot };

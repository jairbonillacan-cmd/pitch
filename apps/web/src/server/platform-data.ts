import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { cache } from "react";
import {
  COMPETITION_BY_ID,
  FORBIDDEN_PROVIDER_TOKENS,
  canonicalGameHref,
  canonicalGameSlug,
  cleanTeamRouteSlug,
  getLeagueCapability,
  isOverdueEvent,
  isTier1League,
  isSafePublicLabel,
  parseCanonicalPublicSlug,
  sportScoringUnit,
  type PlatformSport,
  type StandingRow,
} from "@pitchlab/contracts";
import { redactDatasetForVisitor } from "@pitchlab/ui/access-guard";
import {
  catalogCategoryToLegacyFilter,
  selectPicksOfTheDay,
  type CatalogPickItem,
  type GamePreviewPayload,
  type MarketFamilyId,
  type MatchPicksCatalog,
  type PickLabMatchBar,
  type PickLabResponsePayload,
  type ScreenerApiResponse,
} from "@pitchlab/ui/picks-catalog";
import { buildPlatformDataset, type RawLeagueInput } from "@pitchlab/ui/picks-engine";
import type { ViewerIdentity } from "@pitchlab/ui/platform-provider";
import type {
  MatchIntelligenceV5View,
  MatchOutlookSummary,
  MatchPick,
  PaymentMode,
  PlatformDataset,
  PlatformGame,
  PlatformGameDetail,
  PlatformMarketRow,
  PlayerPropItem,
  ViewerRole,
  ViewerVia,
} from "@pitchlab/ui/types";
import { paymentMode } from "./billing/payment-mode";
import {
  CORE_SHELL_LEAGUES,
  collectPromoGameIds,
  compareLeagueKickoffPriority,
  compareShellGamePriority,
  projectBaseExtendGame,
  projectParlayExtendPayload,
  projectShellGame,
  splitInitialShellDataset,
  withoutGameDetail,
  type ExtendedShellGameWire,
  type ExtendedShellPayload,
  type ExtendedShellPickWire,
} from "./platform-shell-projection";

export {
  splitInitialShellDataset,
  withoutGameDetail,
  type ExtendedShellPayload,
};
import { getViewerAccess, type ViewerAccess } from "./viewer-access";
import { buildSpacetimeSignals, resolveLiveOutlooksFilePath } from "./spacetime";
import { buildMatchDetailV5 } from "./spacetime-v5";
import { resolveServerFrozenMainPick } from "./frozen-picks";
import {
  applyOutlook,
  clearPureModelPreKickoffCacheForTests,
  outlookDetailFor,
} from "./outlook";
import {
  BoundedStampCache,
  getCachedFileMtimeGeneration,
  getCachedFileMtimeMsWithTtl,
  getEffectiveStampTtlMs,
  mxDayId,
} from "./perf-cache";
import {
  clearShellExtendDiskCache,
  getShellExtendDiskPath,
  readShellExtendDiskCache,
  writeShellExtendDiskCache,
} from "./shell-extend-disk-cache";
import {
  buildDerivedFootballFallbackRows,
  buildDerivedUsSportRows,
} from "./outlook-derived-rows";
import {
  enrichDatasetWithBookQuotes,
  enrichMarketRowsWithBookQuotes,
} from "./book-quotes";
import { buildServerMatchPicksCatalog } from "./picks-catalog";
import { loadLeagueRefereeRanking, slugifyRefereeName } from "./referees";
import { buildLeagueStandingsSplits } from "./standings-brackets";
import {
  buildAvailableLines,
  historyToLabBars,
  historyToRecentRows,
  normalizeSearchToken,
  playerRecentGamesToLabBars,
  type CachedTeamHistoryEntry,
} from "./pick-lab-bars";
import { eq, publicWeeklyPicks } from "@pitchlab/db";
import { resolveSpacetimeDataDir } from "./snapshots-config";
import {
  findLeagueForGameIdInSnapshots,
  getCachedFileMtimeMs,
  getSnapshotsRootStamp,
  invalidateSnapshotsStampCache,
  loadAllActiveLeagueSnapshots,
  loadLeagueSnapshotEnvelope,
  loadSelectedLeagueSnapshots,
  PRODUCT_LEAGUES,
  readShellCalendarIndexFast,
  resolveSnapshotsRoot,
  type CachedShellCalendarIndexEntry,
  type ProductLeague,
  type ShellCalendarGame,
  type ShellCalendarLeagueEntry,
  type SnapshotEnvelope,
} from "./snapshots";
import {
  buildEnrichedMatchInjuries,
  buildEnrichedMatchLineups,
  buildMatchEnfrentamientos,
  buildMatchPlayerPicks,
} from "./match-enrichment";
import {
  buildTeamsDirectoryFromEnvelopes,
  loadLeaguePlayerProps,
} from "./team-profile";
import {
  accountsEnabled,
  invalidateMonth1FlagCache,
  loadMonth1Flag,
  previewToolsEnabled,
  registerWarmInitialShellProbe,
  runRegisteredPropsExplorerCacheClearers,
} from "./runtime-flags";
import { serverDb } from "./session-user";
import { clearSnapshotSidecarsCachesForTests } from "./snapshot-sidecars";
import {
  SAFE_ENTITY_ID_RE,
  buildTeamLabelLookup,
  canonicalTeamSlugKey,
  clearPlatformHistoryCandidateCaches,
  extractFootballCandidatesForGame,
  extractNbaCandidatesForGame,
  findSquadTeamEntry,
  loadCachedLeagueInjuries,
  loadCachedLeagueSquads,
  loadTeamHistoryForGame,
  sanitizeServerPhotoKey,
} from "./platform-history-candidates";

export {
  accountsEnabled,
  invalidateMonth1FlagCache,
  loadMonth1Flag,
  previewToolsEnabled,
  PRODUCT_LEAGUES,
  type ProductLeague,
};

export interface LoadedPlatformState {
  dataset: PlatformDataset;
  initialRole: ViewerRole;
  hasActiveSession: boolean;
  allowRoleSimulation: boolean;
  accountsEnabled: boolean;
  viewerVia: ViewerVia;
  paymentMode: PaymentMode;
  serverMonth1NoCardMode?: boolean;
  viewerIdentity: ViewerIdentity | null;
  publicPickResolved?: boolean;
}

export async function loadViewerIdentity(): Promise<ViewerIdentity | null> {
  const { profile } = await getViewerAccess();
  if (!profile?.handle) return null;
  return {
    handle: profile.handle,
    displayName: profile.displayName,
    initials: profile.initials,
    avatarUrl: profile.avatarUrl,
    referralCode: profile.referralCode,
  };
}

const DATASET_WINDOW_MS = 15 * 60 * 1000;
const MAX_SCREENER_PAGE_SIZE = 40;
const DEFAULT_SCREENER_PAGE_SIZE = 16;

interface EnrichedGameMarketsBundle {
  readonly markets: PlatformMarketRow[];
  readonly v5: MatchIntelligenceV5View | null;
  readonly outlook: MatchOutlookSummary | null;
}

export type ShellExtendScope = "base" | "parlays";
export type ScreenerTabFilter = "upcoming" | "live" | "settled" | "all";
export type ScreenerSortFilter =
  | "recomendados"
  | "ev"
  | "p"
  | "movimiento"
  | "hora"
  | "relevancia"
  | "momio";
export type ScreenerPickTypeFilter = "all" | "player" | "team_match";
export type ScreenerBandFilter = "all" | "alta" | "media" | "baja";

export interface ScreenerExtendedApiResponse extends ScreenerApiResponse {
  readonly tabCounts: {
    readonly upcoming: number;
    readonly live: number;
    readonly settled: number;
  };
  readonly leagueFacets: readonly {
    readonly league: string;
    readonly label: string;
    readonly sport: PlatformSport;
    readonly count: number;
  }[];
  readonly games: Readonly<Record<string, PlatformGame>>;
}


interface ScreenerCachedEntry {
  readonly game: PlatformGame;
  readonly catalog: MatchPicksCatalog;
  readonly gameSearchToken: string;
  unlockedPickTokens: readonly string[] | null;
}

interface ScreenerBaseIndex {
  readonly entries: readonly ScreenerCachedEntry[];
  readonly unfilteredPicksOfTheDay: readonly CatalogPickItem[];
}

export interface ParlayStreamSupplement {
  readonly games: readonly PlatformGame[];
  readonly teams: NonNullable<PlatformDataset["teams"]>;
  readonly dailyPromoPickId: string;
  readonly tipsterWeeklyPickId: string;
  readonly tipsterWeeklySlug: string;
  readonly isRedactedForVisitor: boolean;
}

interface DatasetMemoBundle {
  value: PlatformDataset;
  stamp: string;
  mxDay: string;
  isFullDataset: boolean;
  envelopesByLeague: Partial<Record<ProductLeague, SnapshotEnvelope>>;
  gamesById: Map<string, PlatformGame>;
  leaguesById: Map<string, PlatformDataset["leagues"][number]>;
  redactedValue: PlatformDataset | null;
  redactedGamesById: Map<string, PlatformGame> | null;
  slimMemberShell: PlatformDataset | null;
  slimVisitorShell: PlatformDataset | null;
  extendBaseMemberPayload: ExtendedShellPayload | null;
  extendBaseVisitorPayload: ExtendedShellPayload | null;
  extendMemberPayload: ExtendedShellPayload | null;
  extendVisitorPayload: ExtendedShellPayload | null;
  parlayStreamMember: ParlayStreamSupplement | null;
  parlayStreamVisitor: ParlayStreamSupplement | null;
  extendBaseMemberJson: string | null;
  extendBaseVisitorJson: string | null;
  slimMemberShellJson: string | null;
  slimVisitorShellJson: string | null;
  extendBaseMemberBytes: Uint8Array<ArrayBuffer> | null;
  extendBaseVisitorBytes: Uint8Array<ArrayBuffer> | null;
  slimMemberShellBytes: Uint8Array<ArrayBuffer> | null;
  slimVisitorShellBytes: Uint8Array<ArrayBuffer> | null;
  initialMemberShell: PlatformDataset | null;
  initialVisitorShell: PlatformDataset | null;
  shellPlayerPropsMember: PlayerPropItem[] | null;
  playerPropsLoaded: boolean;
  playerPropsByGameId: Map<string, readonly PlayerPropItem[]> | null;
  openPromoPickIds: ReadonlySet<string>;
  openPromoGameIds: ReadonlySet<string>;
  screenerMemberCatalogsByMaxGames: Map<number, Record<string, MatchPicksCatalog>>;
  screenerVisitorCatalogsByMaxGames: Map<number, Record<string, MatchPicksCatalog>>;
  screenerBaseIndexMember: ScreenerBaseIndex | null;
  screenerBaseIndexVisitor: ScreenerBaseIndex | null;
  memberLeagueHubGamesByLeague: Map<string, readonly PlatformGame[]>;
  visitorLeagueHubGamesByLeague: Map<string, readonly PlatformGame[]>;
  standingsByLeague: Map<string, StandingRow[]>;
  teamHistoryIndexByLeague: Map<string, Map<string, readonly CachedTeamHistoryEntry[]>>;
  enrichedMarketsByGameId: Map<string, EnrichedGameMarketsBundle>;
  memberFullCatalogByGameId: Map<string, MatchPicksCatalog>;
  visitorFullCatalogByGameId: Map<string, MatchPicksCatalog>;
  teamLabelByLeagueAndCanon: Map<string, { readonly slug: string; readonly name: string; readonly shortName: string }>;
  resolvedTeamFormByKey: Map<string, readonly string[] | null>;
  at: number;
}


function getOrBuildEnrichedGameMarkets(
  bundle: DatasetMemoBundle,
  game: PlatformGame,
): EnrichedGameMarketsBundle {
  const cached = bundle.enrichedMarketsByGameId.get(game.id);
  if (cached) return cached;

  const leagueGeneratedAt =
    bundle.leaguesById.get(game.league)?.generatedAt ??
    bundle.value.generatedAt;
  const v32 =
    game.status !== "FT" ? outlookDetailFor(game, undefined, leagueGeneratedAt) : null;
  const countMarkets = game.markets.filter(
    (row) =>
      row.market === "corners_total" ||
      row.market === "fouls_total" ||
      row.market === "yellow_total",
  );
  const derivedFallbackRows =
    !v32 && game.status !== "FT"
      ? game.sport === "football"
        ? buildDerivedFootballFallbackRows(
            game,
            !game.markets.some((row) => row.market === "correct_score"),
          )
        : game.sport === "basketball" || game.sport === "ice-hockey" || game.sport === "baseball"
          ? buildDerivedUsSportRows({
              home: game.home,
              away: game.away,
              projection: game.projection,
              sport: game.sport,
              existingMarkets: game.markets,
            })
          : []
      : [];
  const rawBaseMarkets = v32
    ? [...v32.markets, ...countMarkets]
    : [...game.markets, ...derivedFallbackRows];
  const v5Detail =
    game.status !== "FT"
      ? buildMatchDetailV5(game, {
          hasV32Outlook: Boolean(v32),
          existingMarkets: rawBaseMarkets,
        })
      : null;
  const rawMarkets = v5Detail ? [...rawBaseMarkets, ...v5Detail.extraMarkets] : rawBaseMarkets;
  const markets = enrichMarketRowsWithBookQuotes(game, rawMarkets);

  const built: EnrichedGameMarketsBundle = {
    markets,
    v5: v5Detail?.v5 ?? null,
    outlook: v32?.outlook ?? v5Detail?.fallbackOutlook ?? null,
  };
  bundle.enrichedMarketsByGameId.set(game.id, built);
  return built;
}

const PRODUCT_LEAGUE_BY_ID: ReadonlyMap<string, ProductLeague> = new Map(
  PRODUCT_LEAGUES.map((id) => [id, id]),
);

function toProductLeagueKey(raw: string): ProductLeague | null {
  return PRODUCT_LEAGUE_BY_ID.get(raw) ?? null;
}

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder();

function encodeUtf8Bytes(text: string): Uint8Array<ArrayBuffer> {
  return UTF8_ENCODER.encode(text);
}

const MAX_PLATFORM_STAMP_ENTRIES = 64;
const MAX_SIDECAR_PATH_ROOTS = 16;

interface PlatformStampCacheEntry {
  readonly snapStamp: string;
  readonly mtimeGen: number;
  readonly expiresAtMs: number;
  readonly stamp: string;
}

interface LeagueSidecarPaths {
  readonly dir: string;
  readonly lines: string;
  readonly squads: string;
  readonly sr: string;
}

const platformDataStampCache = new Map<string, PlatformStampCacheEntry>();
const leagueSidecarPathsByRoot = new Map<string, Map<ProductLeague, LeagueSidecarPaths>>();

function getLeagueSidecarPaths(root: string, leagueKey: ProductLeague): LeagueSidecarPaths {
  let byLeague = leagueSidecarPathsByRoot.get(root);
  if (!byLeague) {
    if (leagueSidecarPathsByRoot.size >= MAX_SIDECAR_PATH_ROOTS) {
      leagueSidecarPathsByRoot.clear();
    }
    byLeague = new Map<ProductLeague, LeagueSidecarPaths>();
    leagueSidecarPathsByRoot.set(root, byLeague);
  }
  const existing = byLeague.get(leagueKey);
  if (existing) return existing;
  const dir = path.join(root, leagueKey);
  const created: LeagueSidecarPaths = {
    dir,
    lines: path.join(dir, "market-lines.json"),
    squads: path.join(dir, "squads.json"),
    sr: path.join(dir, "season-results.json"),
  };
  byLeague.set(leagueKey, created);
  return created;
}

export function getPlatformDataFilesStamp(
  leagues: readonly ProductLeague[] = PRODUCT_LEAGUES,
): string {
  const ttlMs = getEffectiveStampTtlMs();
  const nowMs = Date.now();
  const root = resolveSnapshotsRoot();
  const snapStamp = getSnapshotsRootStamp(leagues);
  const mtimeGen = getCachedFileMtimeGeneration();
  const cacheKey = `${root}|${leagues === PRODUCT_LEAGUES ? "__ALL__" : leagues.join(",")}`;
  if (ttlMs > 0) {
    const cached = platformDataStampCache.get(cacheKey);
    if (
      cached &&
      cached.snapStamp === snapStamp &&
      cached.mtimeGen === mtimeGen &&
      nowMs < cached.expiresAtMs
    ) {
      return cached.stamp;
    }
  }
  const quotesMtime = getCachedQuotesMtimeMs(nowMs, ttlMs);
  const outlooksMtime = getCachedLiveOutlooksMtimeMs(nowMs, ttlMs);
  let liveCausalMtime = 0;
  try {
    liveCausalMtime = getCachedFileMtimeMsWithTtl(
      path.join(resolveSpacetimeDataDir(), "live_causal_state_v6_1.json"),
      nowMs,
      ttlMs,
    );
  } catch (err) {
    void err;
  }
  const includeNbaProps = leagues === PRODUCT_LEAGUES || leagues.includes("nba");
  const nbaPropsMtime = includeNbaProps ? getCachedNbaPlayerPropsMtimeMs(nowMs, ttlMs) : 0;
  const sidecarParts: string[] = [];
  for (const leagueKey of leagues) {
    const sidecars = getLeagueSidecarPaths(root, leagueKey);
    if (getCachedFileMtimeMsWithTtl(sidecars.dir, nowMs, ttlMs) <= 0) {
      continue;
    }
    const linesM = getCachedFileMtimeMsWithTtl(sidecars.lines, nowMs, ttlMs);
    const squadsM = getCachedFileMtimeMsWithTtl(sidecars.squads, nowMs, ttlMs);
    const srM = getCachedFileMtimeMsWithTtl(sidecars.sr, nowMs, ttlMs);
    sidecarParts.push(`${leagueKey}:${linesM}:${squadsM}:${srM}`);
  }
  const stamp = `${snapStamp}|q:${quotesMtime}|o:${outlooksMtime}|lcs:${liveCausalMtime}|np:${nbaPropsMtime}|sc:${sidecarParts.join(",")}`;
  if (ttlMs > 0) {
    if (platformDataStampCache.size >= MAX_PLATFORM_STAMP_ENTRIES) {
      platformDataStampCache.clear();
    }
    platformDataStampCache.set(cacheKey, {
      snapStamp,
      mtimeGen,
      expiresAtMs: nowMs + ttlMs,
      stamp,
    });
  }
  return stamp;
}

export function invalidatePlatformDataStampCache(): void {
  platformDataStampCache.clear();
  invalidateSnapshotsStampCache();
}

function eligibleCalendarGames<
  TGame extends { readonly status: "NS" | "FT" | "LIVE"; readonly kickoffUtc: string },
>(
  data: {
    readonly league: NonNullable<SnapshotEnvelope["data"]>["league"];
    readonly generatedAt: string;
    readonly games: readonly TGame[];
  },
  nowMs: number,
): TGame[] {
  const threshold = getLeagueCapability(data.league)?.minFreshnessHours;
  const age = (nowMs - Date.parse(data.generatedAt)) / 3_600_000;
  const stale = !isTier1League(data.league) && (threshold == null || !Number.isFinite(age) || age > threshold);
  return data.games.filter((g) => g.status === "FT" || (!stale && !isOverdueEvent(data.league, g.status, g.kickoffUtc, nowMs)));
}

function buildSingleLeagueInput(envData: NonNullable<SnapshotEnvelope["data"]>, nowMs: number): RawLeagueInput {
  const snapshotGeneratedAt = envData.generatedAt;
  const eligible = eligibleCalendarGames(envData, nowMs);
  const signals = buildSpacetimeSignals(eligible);
  const games = eligible.map((g) => {
    const applied = applyOutlook(
      g,
      signals[g.id] ?? null,
      undefined,
      snapshotGeneratedAt,
    );
    if (applied.signal) signals[g.id] = applied.signal;
    else delete signals[g.id];
    return applied.match;
  });
  return {
    league: envData.league,
    leagueLabel: envData.leagueLabel,
    leagueLogoUrl: envData.logoUrl,
    sport: envData.sport,
    season: envData.season,
    roundLabel: envData.roundLabel,
    generatedAt: envData.generatedAt,
    games,
    standings: envData.standings,
    spacetime: signals,
  };
}

function getCachedQuotesMtimeMs(
  nowMs: number = Date.now(),
  ttlMs: number = getEffectiveStampTtlMs(),
): number {
  return getCachedFileMtimeMsWithTtl(
    path.resolve(resolveSnapshotsRoot(), "..", "odds_timeseries", "quotes_latest.json"),
    nowMs,
    ttlMs,
  );
}

function getCachedLiveOutlooksMtimeMs(
  nowMs: number = Date.now(),
  ttlMs: number = getEffectiveStampTtlMs(),
): number {
  return getCachedFileMtimeMsWithTtl(resolveLiveOutlooksFilePath(), nowMs, ttlMs);
}

function getCachedNbaPlayerPropsMtimeMs(
  nowMs: number = Date.now(),
  ttlMs: number = getEffectiveStampTtlMs(),
): number {
  return getCachedFileMtimeMsWithTtl(
    path.join(resolveSnapshotsRoot(), "nba", "player-props.json"),
    nowMs,
    ttlMs,
  );
}

interface PerLeagueBuiltEntry {
  readonly at: number;
  readonly leagueSummary: PlatformDataset["leagues"][number];
  readonly games: readonly PlatformGame[];
  readonly generatedAt: string;
}

const perLeagueBuiltCache = new BoundedStampCache<PerLeagueBuiltEntry>(96);

function stripPromoFlagsFromGame(g: PlatformGame): PlatformGame {
  let changed = false;
  for (const p of g.picks) {
    if (p.isDailyOpenPromo || p.isTipsterWeeklyOpen || p.tipsterSlug) {
      changed = true;
      break;
    }
  }
  if (!changed) return g;
  return {
    ...g,
    picks: g.picks.map((p) => {
      if (!p.isDailyOpenPromo && !p.isTipsterWeeklyOpen && !p.tipsterSlug) return p;
      const next = { ...p };
      delete next.isDailyOpenPromo;
      delete next.isTipsterWeeklyOpen;
      delete next.tipsterSlug;
      return next;
    }),
  };
}

function buildPerLeagueStamp(
  root: string,
  leagueKey: ProductLeague,
  envData: NonNullable<SnapshotEnvelope["data"]>,
  quotesMtime: number,
  liveOutlooksMtime: number,
  mxDay: string,
  enrichQuotes: boolean,
): string {
  const snapStamp = getSnapshotsRootStamp([leagueKey]);
  const linesM = enrichQuotes
    ? getCachedFileMtimeMs(path.join(root, leagueKey, "market-lines.json"))
    : 0;
  return `${enrichQuotes ? "q" : "nq"}|${snapStamp}|${envData.generatedAt}|${linesM}|${enrichQuotes ? quotesMtime : 0}|${liveOutlooksMtime}|${mxDay}`;
}

function getOrBuildSingleLeagueGamesEntry(
  leagueKey: ProductLeague,
  envData: NonNullable<SnapshotEnvelope["data"]>,
  nowMs: number,
  mxDay: string,
  root: string,
  quotesMtime: number,
  liveOutlooksMtime: number,
  enrichQuotes: boolean,
): PerLeagueBuiltEntry {
  const cacheKey = `${leagueKey}|${enrichQuotes ? "q" : "nq"}`;
  const stamp = buildPerLeagueStamp(
    root,
    leagueKey,
    envData,
    quotesMtime,
    liveOutlooksMtime,
    mxDay,
    enrichQuotes,
  );
  const cached = perLeagueBuiltCache.get(cacheKey, stamp);
  if (cached && nowMs - cached.at < DATASET_WINDOW_MS) {
    return cached;
  }
  const input = buildSingleLeagueInput(envData, nowMs);
  const builtRaw = buildPlatformDataset([input]);
  const built = enrichQuotes ? enrichDatasetWithBookQuotes(builtRaw, nowMs) : builtRaw;
  const entry: PerLeagueBuiltEntry = {
    at: nowMs,
    leagueSummary: built.leagues[0]!,
    games: built.games.map(stripPromoFlagsFromGame),
    generatedAt: envData.generatedAt,
  };
  perLeagueBuiltCache.set(cacheKey, stamp, entry);
  return entry;
}

function buildPlatformDatasetFromCachedLeagues(
  envelopes: Readonly<Partial<Record<ProductLeague, SnapshotEnvelope>>>,
  leaguesToBuild: readonly ProductLeague[],
  nowMs: number,
  enrichQuotes = true,
): PlatformDataset {
  const root = resolveSnapshotsRoot();
  const mxDay = mxDayId(nowMs);
  const quotesMtime = enrichQuotes ? getCachedQuotesMtimeMs() : 0;
  const liveOutlooksMtime = getCachedLiveOutlooksMtimeMs();
  const leagues: PlatformDataset["leagues"][number][] = [];
  const games: PlatformGame[] = [];
  let latestGen = "";

  for (const leagueKey of leaguesToBuild) {
    const envData = envelopes[leagueKey]?.data;
    if (!envData) continue;
    const entry = getOrBuildSingleLeagueGamesEntry(
      leagueKey,
      envData,
      nowMs,
      mxDay,
      root,
      quotesMtime,
      liveOutlooksMtime,
      enrichQuotes,
    );
    leagues.push(entry.leagueSummary);
    for (const g of entry.games) {
      games.push({ ...g });
    }
    if (entry.generatedAt > latestGen) {
      latestGen = entry.generatedAt;
    }
  }

  let promoIdx = -1;
  let tipsterIdx = -1;
  let firstWithPick = -1;
  let secondUpcomingIdx = -1;
  for (let i = 0; i < games.length; i += 1) {
    const g = games[i]!;
    if (firstWithPick < 0) firstWithPick = i;
    if (g.status === "FT" || g.picks.length === 0) continue;
    if (promoIdx < 0) {
      promoIdx = i;
      continue;
    }
    if (secondUpcomingIdx < 0) secondUpcomingIdx = i;
    if (tipsterIdx < 0 && g.league === "nfl") {
      tipsterIdx = i;
    }
  }
  if (promoIdx < 0) promoIdx = firstWithPick;
  if (tipsterIdx < 0) tipsterIdx = secondUpcomingIdx >= 0 ? secondUpcomingIdx : promoIdx;

  let dailyPromoPickId = "";
  let tipsterWeeklyPickId = "";
  if (promoIdx >= 0) {
    const promoGame = games[promoIdx]!;
    if (promoGame.picks[0]) {
      const clonedPicks = promoGame.picks.slice();
      clonedPicks[0] = { ...clonedPicks[0]!, isDailyOpenPromo: true };
      games[promoIdx] = { ...promoGame, picks: clonedPicks };
      dailyPromoPickId = clonedPicks[0]!.id;
    }
  }
  if (tipsterIdx >= 0) {
    const tipsterGame = games[tipsterIdx]!;
    const slot = tipsterIdx === promoIdx ? 1 : 0;
    if (tipsterGame.picks[slot]) {
      const clonedPicks = tipsterGame.picks.slice();
      clonedPicks[slot] = {
        ...clonedPicks[slot]!,
        isTipsterWeeklyOpen: true,
        tipsterSlug: "sofia-sem",
      };
      games[tipsterIdx] = { ...tipsterGame, picks: clonedPicks };
      tipsterWeeklyPickId = clonedPicks[slot]!.id;
    }
  }

  return {
    generatedAt: latestGen || new Date(nowMs).toISOString(),
    leagues,
    games,
    dailyPromoPickId,
    tipsterWeeklyPickId,
    tipsterWeeklySlug: "sofia-sem",
    isServerRedactedForVisitor: false,
  };
}

function createDatasetMemoBundle(params: {
  readonly value: PlatformDataset;
  readonly stamp: string;
  readonly mxDay: string;
  readonly isFullDataset: boolean;
  readonly envelopesByLeague: Partial<Record<ProductLeague, SnapshotEnvelope>>;
  readonly at: number;
}): DatasetMemoBundle {
  const gamesById = new Map<string, PlatformGame>();
  const leaguesById = new Map<string, PlatformDataset["leagues"][number]>();
  for (const lg of params.value.leagues) {
    if (!leaguesById.has(lg.league)) {
      leaguesById.set(lg.league, lg);
    }
  }
  const openPromoPickIds = new Set<string>();
  const openPromoGameIds = new Set<string>();
  if (params.value.dailyPromoPickId) openPromoPickIds.add(params.value.dailyPromoPickId);
  if (params.value.tipsterWeeklyPickId) openPromoPickIds.add(params.value.tipsterWeeklyPickId);
  for (const g of params.value.games) {
    gamesById.set(g.id, g);
    if (
      g.picks.some(
        (p) =>
          p.isDailyOpenPromo ||
          p.isTipsterWeeklyOpen ||
          openPromoPickIds.has(p.id),
      )
    ) {
      openPromoGameIds.add(g.id);
    }
  }
  return {
    value: params.value,
    stamp: params.stamp,
    mxDay: params.mxDay,
    isFullDataset: params.isFullDataset,
    envelopesByLeague: params.envelopesByLeague,
    gamesById,
    leaguesById,
    redactedValue: null,
    redactedGamesById: null,
    slimMemberShell: null,
    slimVisitorShell: null,
    extendBaseMemberPayload: null,
    extendBaseVisitorPayload: null,
    extendMemberPayload: null,
    extendVisitorPayload: null,
    parlayStreamMember: null,
    parlayStreamVisitor: null,
    extendBaseMemberJson: null,
    extendBaseVisitorJson: null,
    slimMemberShellJson: null,
    slimVisitorShellJson: null,
    extendBaseMemberBytes: null,
    extendBaseVisitorBytes: null,
    slimMemberShellBytes: null,
    slimVisitorShellBytes: null,
    initialMemberShell: null,
    initialVisitorShell: null,
    shellPlayerPropsMember: null,
    playerPropsLoaded: false,
    playerPropsByGameId: null,
    openPromoPickIds,
    openPromoGameIds,
    screenerMemberCatalogsByMaxGames: new Map(),
    screenerVisitorCatalogsByMaxGames: new Map(),
    screenerBaseIndexMember: null,
    screenerBaseIndexVisitor: null,
    memberLeagueHubGamesByLeague: new Map(),
    visitorLeagueHubGamesByLeague: new Map(),
    standingsByLeague: new Map(),
    teamHistoryIndexByLeague: new Map(),
    enrichedMarketsByGameId: new Map(),
    memberFullCatalogByGameId: new Map(),
    visitorFullCatalogByGameId: new Map(),
    teamLabelByLeagueAndCanon: buildTeamLabelLookup(params.value),
    resolvedTeamFormByKey: new Map(),
    at: params.at,
  };
}

let datasetMemo: DatasetMemoBundle | null = null;
let screenerSelectiveBundleMemo: DatasetMemoBundle | null = null;
const screenerApiFastBundleCache = new BoundedStampCache<DatasetMemoBundle>(12);
const screenerSelectedLeaguesCache = new BoundedStampCache<readonly ProductLeague[]>(16);
const screenerApiWireCache = new BoundedStampCache<{
  readonly json: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
}>(128);
const singleLeagueBundleCache = new BoundedStampCache<DatasetMemoBundle>(24);
const finishedGamesCache = new BoundedStampCache<{
  readonly at: number;
  readonly games: PlatformGame[];
}>(64);
const finishedProjectedGamesCache = new BoundedStampCache<{
  readonly at: number;
  readonly games: PlatformGame[];
}>(64);
let stage1BaseSelectiveMemo: {
  readonly key: string;
  readonly at: number;
  readonly stage1Base: PlatformDataset;
  readonly miniBundle: DatasetMemoBundle;
} | null = null;
let stage1MemberSelectiveMemo: { readonly key: string; readonly at: number; readonly dataset: PlatformDataset } | null = null;
let stage1VisitorSelectiveMemo: { readonly key: string; readonly at: number; readonly dataset: PlatformDataset } | null = null;
let parlaySelectiveBundleMemo: DatasetMemoBundle | null = null;
let parlaySelectiveLeagues: readonly ProductLeague[] = [];
let parlaySelectiveLeaguesStamp = "";
let propsSelectiveMemo: {
  readonly key: string;
  readonly diskStamp: string;
  readonly selectedLeagues: readonly ProductLeague[];
  readonly selectedStamp: string;
  readonly sliceKey: string;
  readonly mxDay: string;
  readonly at: number;
  readonly items: PlayerPropItem[];
} | null = null;

function diskStampWithoutSealVersions(fullStamp: string): string {
  const parts = fullStamp.split("|");
  for (let i = 2; i < parts.length; i += 1) {
    const seg = parts[i]!;
    if (seg.startsWith("q:")) break;
    const lastColon = seg.lastIndexOf(":");
    if (lastColon > 0) {
      parts[i] = seg.slice(0, lastColon);
    }
  }
  return parts.join("|");
}
const COMPACT_CATALOG_CACHE_MAX = 512;
const sharedMemberCompactCatalogCache = new BoundedStampCache<MatchPicksCatalog>(
  COMPACT_CATALOG_CACHE_MAX,
);
const sharedVisitorCompactCatalogCache = new BoundedStampCache<MatchPicksCatalog>(
  COMPACT_CATALOG_CACHE_MAX,
);

type CompactCatalogAccessMode = "m" | "v";

interface CompactCatalogDiskRecord {
  readonly stamp: string;
  readonly catalog: unknown;
}

interface CompactCatalogDiskShard {
  readonly root: string;
  readonly entries: Map<string, CompactCatalogDiskRecord>;
  dirty: boolean;
}

const compactCatalogDiskShards: Record<CompactCatalogAccessMode, CompactCatalogDiskShard | null> = {
  m: null,
  v: null,
};
interface DerivedCompactCatalogShard {
  readonly filePath: string;
  readonly size: number;
  readonly mtimeMs: number;
  readonly entries: ReadonlyMap<string, CompactCatalogDiskRecord>;
}
const derivedCompactCatalogShards: Record<
  CompactCatalogAccessMode,
  DerivedCompactCatalogShard | null
> = {
  m: null,
  v: null,
};
const derivedFileSigCache = new Map<
  string,
  {
    readonly mtimeMs: number;
    readonly mtimeGen: number;
    readonly expiresAtMs: number;
    readonly sig: string;
  }
>();
const DERIVED_FILE_SIG_CACHE_MAX = 512;
const FORBIDDEN_ENTRY_KEYS: ReadonlySet<string> = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);
const SHELL_BUILT_AT_HEADER_RE = /"builtAt"\s*:\s*"([^"]+)"/;
const SNAPSHOT_UPDATED_AT_HEADER_RE = /"updatedAt"\s*:\s*"([^"]+)"/;
const QUOTES_UPDATED_AT_HEADER_RE = /"updated_at_utc"\s*:\s*"([^"]+)"/;
const OUTLOOKS_UPDATED_AT_HEADER_RE =
  /"(?:updatedAt|generatedAt|generated_at|generated_at_utc)"\s*:\s*"([^"]+)"/;
let derivedCatalogCaptureMap: Map<string, CompactCatalogDiskRecord> | null = null;
let derivedCatalogCaptureMode: CompactCatalogAccessMode | null = null;
const touchedCompactCatalogRoots = new Set<string>();
let compactCatalogTmpSeq = 0;

function isPlainRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidCatalogSport(value: unknown): value is PlatformSport {
  return (
    value === "football" ||
    value === "basketball" ||
    value === "american-football" ||
    value === "ice-hockey" ||
    value === "baseball"
  );
}

function isValidCompactCatalogPick(
  value: unknown,
  expectedGameId: string,
  mustBeRedacted: boolean,
  gameHasOpenPromo: boolean,
  openPromoPickIds: ReadonlySet<string>,
): boolean {
  if (!isPlainRecordValue(value)) return false;
  if (
    typeof value.id !== "string" ||
    value.gameId !== expectedGameId ||
    typeof value.family !== "string" ||
    typeof value.familyLabel !== "string" ||
    typeof value.category !== "string" ||
    typeof value.label !== "string" ||
    typeof value.selectionKey !== "string" ||
    !isPlainRecordValue(value.pricing) ||
    typeof value.pricing.p !== "number" ||
    !Number.isFinite(value.pricing.p) ||
    typeof value.pricing.fairOdds !== "number" ||
    !Number.isFinite(value.pricing.fairOdds) ||
    !isPlainRecordValue(value.evidence)
  ) {
    return false;
  }
  if (mustBeRedacted && value.isRedacted !== true) {
    const isAllowedOpen =
      openPromoPickIds.has(value.id) ||
      (gameHasOpenPromo &&
        (value.isDailyOpenPromo === true || value.isTipsterWeeklyOpen === true));
    if (!isAllowedOpen) return false;
  }
  return true;
}

function isValidCompactCatalog(
  value: unknown,
  expectedGameId: string,
  expectedGameStatus: PlatformGame["status"],
  fullAccess: boolean,
  gameHasOpenPromo: boolean,
  openPromoPickIds: ReadonlySet<string>,
): value is MatchPicksCatalog {
  if (FORBIDDEN_ENTRY_KEYS.has(expectedGameId) || !isPlainRecordValue(value)) return false;
  const status = value.gameStatus;
  if (
    value.gameId !== expectedGameId ||
    typeof value.league !== "string" ||
    !isValidCatalogSport(value.sport) ||
    (status !== "NS" && status !== "FT" && status !== "LIVE") ||
    status !== expectedGameStatus ||
    typeof value.generatedAtUtc !== "string" ||
    value.engineVersion !== "spacetime-v5.1" ||
    typeof value.isRedactedForVisitor !== "boolean" ||
    typeof value.totalPicks !== "number" ||
    !Number.isInteger(value.totalPicks) ||
    value.totalPicks < 0 ||
    !Array.isArray(value.availableFamilies) ||
    !isPlainRecordValue(value.familyCounts) ||
    !Array.isArray(value.picks) ||
    value.picks.length !== value.totalPicks
  ) {
    return false;
  }
  const mustBeRedacted = !fullAccess && status !== "FT";
  if (mustBeRedacted && value.isRedactedForVisitor !== true) return false;
  if (!mustBeRedacted && value.isRedactedForVisitor !== false) return false;
  for (let i = 0; i < value.availableFamilies.length; i += 1) {
    if (typeof value.availableFamilies[i] !== "string") return false;
  }
  for (const count of Object.values(value.familyCounts)) {
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0) return false;
  }
  for (let i = 0; i < value.picks.length; i += 1) {
    if (
      !isValidCompactCatalogPick(
        value.picks[i],
        expectedGameId,
        mustBeRedacted,
        gameHasOpenPromo,
        openPromoPickIds,
      )
    ) {
      return false;
    }
  }
  return true;
}

function compactCatalogDiskPath(root: string, mode: CompactCatalogAccessMode): string {
  const workerId =
    process.env.VITEST_WORKER_ID ?? (process.env.VITEST === "true" ? String(process.pid) : "");
  const seed = workerId ? `${root}\0w:${workerId}` : root;
  const hash = createHash("sha256").update(seed).digest("hex").slice(0, 16);
  return path.join(os.tmpdir(), `pitchlab-compact-cat-v1-${mode}-${hash}.json`);
}

function derivedCompactCatalogPath(root: string, mode: CompactCatalogAccessMode): string {
  return path.resolve(root, "..", "derived", `compact-cat-v1-${mode}.json`);
}

export function getCompactCatalogDiskPathForTests(fullAccess: boolean): string {
  return compactCatalogDiskPath(resolveSnapshotsRoot(), fullAccess ? "m" : "v");
}

export function getDerivedCompactCatalogPathForTests(fullAccess: boolean): string {
  return derivedCompactCatalogPath(resolveSnapshotsRoot(), fullAccess ? "m" : "v");
}

function getOrLoadDerivedCompactCatalogShard(
  root: string,
  mode: CompactCatalogAccessMode,
): ReadonlyMap<string, CompactCatalogDiskRecord> | null {
  if (process.env.PITCHLAB_DISABLE_DERIVED_CATALOGS === "1") return null;
  const filePath = derivedCompactCatalogPath(root, mode);
  const nowMs = Date.now();
  const ttlMs = getEffectiveStampTtlMs();
  const mtimeMs = getCachedFileMtimeMsWithTtl(filePath, nowMs, ttlMs);
  if (mtimeMs <= 0) {
    derivedCompactCatalogShards[mode] = null;
    return null;
  }
  const cached = derivedCompactCatalogShards[mode];
  if (ttlMs > 0 && cached && cached.filePath === filePath && cached.mtimeMs === mtimeMs) {
    return cached.entries;
  }
  let exactSize = 0;
  let exactMtime = 0;
  try {
    const st = fs.statSync(filePath);
    exactSize = st.size;
    exactMtime = st.mtimeMs;
  } catch (err) {
    void err;
    derivedCompactCatalogShards[mode] = null;
    return null;
  }
  if (
    cached &&
    cached.filePath === filePath &&
    cached.mtimeMs === exactMtime &&
    cached.size === exactSize
  ) {
    return cached.entries;
  }
  const entries = new Map<string, CompactCatalogDiskRecord>();
  const expectedAccessMode = mode === "m" ? "member" : "visitor";
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(filePath, "utf8"));
    if (
      isPlainRecordValue(raw) &&
      raw.schemaVersion === 1 &&
      raw.accessMode === expectedAccessMode &&
      isPlainRecordValue(raw.entries)
    ) {
      for (const [gameId, rec] of Object.entries(raw.entries)) {
        if (entries.size >= COMPACT_CATALOG_CACHE_MAX) break;
        if (FORBIDDEN_ENTRY_KEYS.has(gameId)) continue;
        if (isPlainRecordValue(rec) && typeof rec.stamp === "string" && rec.catalog !== undefined) {
          entries.set(gameId, { stamp: rec.stamp, catalog: rec.catalog });
        }
      }
    }
  } catch (err) {
    void err;
  }
  derivedCompactCatalogShards[mode] = {
    filePath,
    size: exactSize,
    mtimeMs: exactMtime,
    entries,
  };
  return entries;
}

function readDerivedCompactCatalogFromDisk(
  root: string,
  mode: CompactCatalogAccessMode,
  gameId: string,
  expectedGameStatus: PlatformGame["status"],
  contentStamp: string,
  fullAccess: boolean,
  gameHasOpenPromo: boolean,
  openPromoPickIds: ReadonlySet<string>,
): MatchPicksCatalog | null {
  if (FORBIDDEN_ENTRY_KEYS.has(gameId)) return null;
  const entries = getOrLoadDerivedCompactCatalogShard(root, mode);
  if (!entries) return null;
  const rec = entries.get(gameId);
  if (!rec || rec.stamp !== contentStamp) return null;
  if (
    !isValidCompactCatalog(
      rec.catalog,
      gameId,
      expectedGameStatus,
      fullAccess,
      gameHasOpenPromo,
      openPromoPickIds,
    )
  ) {
    return null;
  }
  return rec.catalog;
}

function getOrLoadCompactCatalogDiskShard(
  root: string,
  mode: CompactCatalogAccessMode,
): CompactCatalogDiskShard {
  const cached = compactCatalogDiskShards[mode];
  if (cached && cached.root === root) return cached;
  const entries = new Map<string, CompactCatalogDiskRecord>();
  if (process.env.PITCHLAB_DISABLE_DISK_CACHE === "1") {
    return { root, entries, dirty: false };
  }
  const expectedAccessMode = mode === "m" ? "member" : "visitor";
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(compactCatalogDiskPath(root, mode), "utf8"));
    if (
      isPlainRecordValue(raw) &&
      raw.schemaVersion === 1 &&
      raw.accessMode === expectedAccessMode &&
      raw.root === root &&
      isPlainRecordValue(raw.entries)
    ) {
      for (const [gameId, rec] of Object.entries(raw.entries)) {
        if (entries.size >= COMPACT_CATALOG_CACHE_MAX) break;
        if (FORBIDDEN_ENTRY_KEYS.has(gameId)) continue;
        if (isPlainRecordValue(rec) && typeof rec.stamp === "string" && rec.catalog !== undefined) {
          entries.set(gameId, { stamp: rec.stamp, catalog: rec.catalog });
        }
      }
      touchedCompactCatalogRoots.add(root);
    }
  } catch (err) {
    void err;
  }
  const shard: CompactCatalogDiskShard = { root, entries, dirty: false };
  compactCatalogDiskShards[mode] = shard;
  return shard;
}

function readCompactCatalogFromDisk(
  root: string,
  mode: CompactCatalogAccessMode,
  gameId: string,
  expectedGameStatus: PlatformGame["status"],
  stamp: string,
  fullAccess: boolean,
  gameHasOpenPromo: boolean,
  openPromoPickIds: ReadonlySet<string>,
): MatchPicksCatalog | null {
  if (process.env.PITCHLAB_DISABLE_DISK_CACHE === "1" || FORBIDDEN_ENTRY_KEYS.has(gameId)) {
    return null;
  }
  const shard = getOrLoadCompactCatalogDiskShard(root, mode);
  const rec = shard.entries.get(gameId);
  if (!rec || rec.stamp !== stamp) return null;
  if (
    !isValidCompactCatalog(
      rec.catalog,
      gameId,
      expectedGameStatus,
      fullAccess,
      gameHasOpenPromo,
      openPromoPickIds,
    )
  ) {
    shard.entries.delete(gameId);
    return null;
  }
  shard.entries.delete(gameId);
  shard.entries.set(gameId, rec);
  return rec.catalog;
}

function flushCompactCatalogDiskCache(mode: CompactCatalogAccessMode): void {
  if (process.env.PITCHLAB_DISABLE_DISK_CACHE === "1") return;
  const shard = compactCatalogDiskShards[mode];
  if (!shard || !shard.dirty) return;
  const target = compactCatalogDiskPath(shard.root, mode);
  compactCatalogTmpSeq += 1;
  const tmp = `${target}.tmp-${process.pid}-${Date.now()}-${compactCatalogTmpSeq}`;
  const entriesObj: Record<string, CompactCatalogDiskRecord> = Object.create(null);
  for (const [gameId, rec] of shard.entries.entries()) {
    if (FORBIDDEN_ENTRY_KEYS.has(gameId)) continue;
    entriesObj[gameId] = rec;
  }
  try {
    fs.writeFileSync(
      tmp,
      JSON.stringify({
        schemaVersion: 1,
        accessMode: mode === "m" ? "member" : "visitor",
        root: shard.root,
        entries: entriesObj,
      }),
      "utf8",
    );
    fs.renameSync(tmp, target);
    touchedCompactCatalogRoots.add(shard.root);
    shard.dirty = false;
  } catch (err) {
    void err;
    try {
      fs.rmSync(tmp, { force: true });
    } catch (cleanupErr) {
      void cleanupErr;
    }
  }
}

function writeCompactCatalogToDisk(
  root: string,
  mode: CompactCatalogAccessMode,
  gameId: string,
  stamp: string,
  catalog: MatchPicksCatalog,
  deferFlush: boolean,
): void {
  if (process.env.PITCHLAB_DISABLE_DISK_CACHE === "1" || FORBIDDEN_ENTRY_KEYS.has(gameId)) return;
  const shard = getOrLoadCompactCatalogDiskShard(root, mode);
  shard.entries.delete(gameId);
  while (shard.entries.size >= COMPACT_CATALOG_CACHE_MAX) {
    const oldest = shard.entries.keys().next().value;
    if (oldest === undefined) break;
    shard.entries.delete(oldest);
  }
  shard.entries.set(gameId, { stamp, catalog });
  shard.dirty = true;
  if (!deferFlush) {
    flushCompactCatalogDiskCache(mode);
  }
}
const publicPreviewSelectiveCache = new BoundedStampCache<{
  readonly at: number;
  readonly dataset: PlatformDataset;
}>(12);
const previewStaticCache = new BoundedStampCache<Omit<GamePreviewPayload, "detail" | "ok"> & { readonly staticDetail: PlatformGameDetail }>(256);
const gameDetailStaticCache = new BoundedStampCache<PlatformGameDetail>(256);
const previewWireCache = new BoundedStampCache<string>(256);
const PICK_LAB_CACHE_TTL_MS = 5 * 60_000;
const pickLabCache = new BoundedStampCache<{
  readonly at: number;
  readonly payload: PickLabResponsePayload;
}>(256);
const WARMUP_INITIAL_DELAY_MS = 600;
const WARMUP_CHUNK_INTERVAL_MS = 250;
const WARMUP_IDLE_GUARD_MS = 500;
let backgroundFullDatasetWarmupScheduled = false;
let backgroundWarmupGeneration = 0;
let lastRequestActivityMs = 0;

function recordRequestActivity(nowMs: number = Date.now()): void {
  if (nowMs > lastRequestActivityMs) {
    lastRequestActivityMs = nowMs;
  }
}

export function hasWarmInitialShellCache(nowMs: number = Date.now()): boolean {
  if (datasetMemo && nowMs - datasetMemo.at < DATASET_WINDOW_MS) {
    return true;
  }
  if (stage1MemberSelectiveMemo && nowMs - stage1MemberSelectiveMemo.at < DATASET_WINDOW_MS) {
    return true;
  }
  if (stage1VisitorSelectiveMemo && nowMs - stage1VisitorSelectiveMemo.at < DATASET_WINDOW_MS) {
    return true;
  }
  return false;
}

registerWarmInitialShellProbe(hasWarmInitialShellCache);

export function hasWarmSingleLeagueCache(
  league: ProductLeague,
  nowMs: number = Date.now(),
): boolean {
  const mxDay = mxDayId(nowMs);
  if (datasetMemo && nowMs - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
    return true;
  }
  const entry = singleLeagueBundleCache.getAny(league);
  return Boolean(
    entry &&
      nowMs - entry.value.at < DATASET_WINDOW_MS &&
      entry.value.mxDay === mxDay,
  );
}

export function hasWarmParlayStreamCache(
  fullAccess: boolean,
  nowMs: number = Date.now(),
): boolean {
  const mxDay = mxDayId(nowMs);
  if (datasetMemo && nowMs - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
    return Boolean(fullAccess ? datasetMemo.parlayStreamMember : datasetMemo.parlayStreamVisitor);
  }
  if (
    parlaySelectiveBundleMemo &&
    nowMs - parlaySelectiveBundleMemo.at < DATASET_WINDOW_MS &&
    parlaySelectiveBundleMemo.mxDay === mxDay
  ) {
    return Boolean(
      fullAccess
        ? parlaySelectiveBundleMemo.parlayStreamMember
        : parlaySelectiveBundleMemo.parlayStreamVisitor,
    );
  }
  return false;
}

export function hasWarmScreenerCatalogsCache(
  fullAccess: boolean,
  nowMs: number = Date.now(),
): boolean {
  const mxDay = mxDayId(nowMs);
  if (datasetMemo && nowMs - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
    const map = fullAccess
      ? datasetMemo.screenerMemberCatalogsByMaxGames
      : datasetMemo.screenerVisitorCatalogsByMaxGames;
    return map.size > 0;
  }
  if (
    screenerSelectiveBundleMemo &&
    nowMs - screenerSelectiveBundleMemo.at < DATASET_WINDOW_MS &&
    screenerSelectiveBundleMemo.mxDay === mxDay
  ) {
    const map = fullAccess
      ? screenerSelectiveBundleMemo.screenerMemberCatalogsByMaxGames
      : screenerSelectiveBundleMemo.screenerVisitorCatalogsByMaxGames;
    return map.size > 0;
  }
  return false;
}

function scheduleBackgroundFullDatasetWarmup(): void {
  if (
    backgroundFullDatasetWarmupScheduled ||
    derivedCatalogCaptureMap !== null ||
    process.env.VITEST === "true" ||
    process.env.NODE_ENV === "test"
  ) {
    return;
  }
  const startNow = Date.now();
  if (datasetMemo && startNow - datasetMemo.at < DATASET_WINDOW_MS) {
    return;
  }
  backgroundFullDatasetWarmupScheduled = true;
  const generation = backgroundWarmupGeneration;
  const scheduleStep = (fn: () => void, delayMs: number): void => {
    const timer = setTimeout(fn, delayMs);
    if (typeof timer === "object" && timer !== null && "unref" in timer && typeof timer.unref === "function") {
      timer.unref();
    }
  };

  let cursor = 0;
  const runNextChunk = (): void => {
    if (generation !== backgroundWarmupGeneration) {
      backgroundFullDatasetWarmupScheduled = false;
      return;
    }
    let rescheduled = false;
    try {
      const nowMs = Date.now();
      const idleElapsed = nowMs - lastRequestActivityMs;
      if (lastRequestActivityMs > 0 && idleElapsed < WARMUP_IDLE_GUARD_MS) {
        rescheduled = true;
        scheduleStep(
          runNextChunk,
          Math.max(WARMUP_CHUNK_INTERVAL_MS, WARMUP_IDLE_GUARD_MS - idleElapsed),
        );
        return;
      }
      const mxDay = mxDayId(nowMs);
      if (datasetMemo && nowMs - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
        backgroundFullDatasetWarmupScheduled = false;
        return;
      }
      if (cursor < PRODUCT_LEAGUES.length) {
        const leagueKey = PRODUCT_LEAGUES[cursor]!;
        cursor += 1;
        const loaded = loadSelectedLeagueSnapshots([leagueKey]);
        const envData = loaded[leagueKey]?.data;
        if (envData) {
          getOrBuildSingleLeagueGamesEntry(
            leagueKey,
            envData,
            nowMs,
            mxDay,
            resolveSnapshotsRoot(),
            getCachedQuotesMtimeMs(),
            getCachedLiveOutlooksMtimeMs(),
            true,
          );
        }
        rescheduled = true;
        scheduleStep(runNextChunk, WARMUP_CHUNK_INTERVAL_MS);
        return;
      }
      getDatasetMemoBundle();
    } catch (err) {
      void err;
      backgroundFullDatasetWarmupScheduled = false;
    } finally {
      if (!rescheduled && (cursor >= PRODUCT_LEAGUES.length || generation !== backgroundWarmupGeneration)) {
        backgroundFullDatasetWarmupScheduled = false;
      }
    }
  };

  scheduleStep(runNextChunk, WARMUP_INITIAL_DELAY_MS);
}

export function clearPlatformDataCachesForTests(options?: {
  readonly preserveCompactCatalogDiskCache?: boolean;
  readonly preserveShellExtendDiskCache?: boolean;
}): void {
  datasetMemo = null;
  platformDataStampCache.clear();
  preBundleExtendCache.clear();
  screenerSelectiveBundleMemo = null;
  screenerApiFastBundleCache.clear();
  screenerSelectedLeaguesCache.clear();
  screenerApiWireCache.clear();
  singleLeagueBundleCache.clear();
  finishedGamesCache.clear();
  finishedProjectedGamesCache.clear();
  perLeagueBuiltCache.clear();
  stage1BaseSelectiveMemo = null;
  stage1MemberSelectiveMemo = null;
  stage1VisitorSelectiveMemo = null;
  parlaySelectiveBundleMemo = null;
  parlaySelectiveLeagues = [];
  parlaySelectiveLeaguesStamp = "";
  propsSelectiveMemo = null;
  sharedMemberCompactCatalogCache.clear();
  sharedVisitorCompactCatalogCache.clear();
  const activeRoots = new Set<string>(touchedCompactCatalogRoots);
  if (compactCatalogDiskShards.m) activeRoots.add(compactCatalogDiskShards.m.root);
  if (compactCatalogDiskShards.v) activeRoots.add(compactCatalogDiskShards.v.root);
  compactCatalogDiskShards.m = null;
  compactCatalogDiskShards.v = null;
  derivedCompactCatalogShards.m = null;
  derivedCompactCatalogShards.v = null;
  derivedFileSigCache.clear();
  if (!options?.preserveCompactCatalogDiskCache) {
    activeRoots.add(resolveSnapshotsRoot());
    for (const root of activeRoots) {
      for (const mode of ["m", "v"] as const) {
        try {
          fs.rmSync(compactCatalogDiskPath(root, mode), { force: true });
        } catch (err) {
          void err;
        }
      }
    }
    touchedCompactCatalogRoots.clear();
  }
  if (!options?.preserveShellExtendDiskCache) {
    clearShellExtendDiskCache(resolveSnapshotsRoot());
  }
  publicPreviewSelectiveCache.clear();
  previewStaticCache.clear();
  gameDetailStaticCache.clear();
  previewWireCache.clear();
  pickLabCache.clear();
  backgroundFullDatasetWarmupScheduled = false;
  backgroundWarmupGeneration += 1;
  lastRequestActivityMs = 0;
  invalidateSnapshotsStampCache();
  runRegisteredPropsExplorerCacheClearers();
  clearSnapshotSidecarsCachesForTests();
  clearPlatformHistoryCandidateCaches();
  clearPureModelPreKickoffCacheForTests();
}

function isDatasetMemoFresh(memo: DatasetMemoBundle | null, now: number, stamp: string, mxDay: string): memo is DatasetMemoBundle {
  return Boolean(
    memo &&
      memo.stamp === stamp &&
      memo.mxDay === mxDay &&
      now - memo.at < DATASET_WINDOW_MS,
  );
}

function getDatasetMemoBundle(): DatasetMemoBundle {
  const now = Date.now();
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) return datasetMemo;
  const built = buildServerRawPlatformDatasetUncachedWithEnvelopes();
  const resolvedStamp = getPlatformDataFilesStamp();
  const nextBundle = createDatasetMemoBundle({
    value: built.dataset,
    stamp: resolvedStamp,
    mxDay,
    isFullDataset: true,
    envelopesByLeague: built.envelopes,
    at: now,
  });
  if (
    parlaySelectiveBundleMemo &&
    parlaySelectiveBundleMemo.mxDay === mxDay &&
    parlaySelectiveLeagues.length > 0 &&
    (parlaySelectiveBundleMemo.stamp === resolvedStamp ||
      (diskStampWithoutSealVersions(parlaySelectiveBundleMemo.stamp) ===
        diskStampWithoutSealVersions(resolvedStamp) &&
        getPlatformDataFilesStamp(parlaySelectiveLeagues) === parlaySelectiveLeaguesStamp)) &&
    parlaySelectiveBundleMemo.value.dailyPromoPickId === nextBundle.value.dailyPromoPickId &&
    parlaySelectiveBundleMemo.value.tipsterWeeklyPickId === nextBundle.value.tipsterWeeklyPickId
  ) {
    if (parlaySelectiveBundleMemo.parlayStreamMember) {
      nextBundle.parlayStreamMember = parlaySelectiveBundleMemo.parlayStreamMember;
    }
    if (parlaySelectiveBundleMemo.parlayStreamVisitor) {
      nextBundle.parlayStreamVisitor = parlaySelectiveBundleMemo.parlayStreamVisitor;
    }
  }
  datasetMemo = nextBundle;
  return datasetMemo;
}

function ensureGameFormsForGames(
  bundle: DatasetMemoBundle,
  targetGames: readonly PlatformGame[],
): void {
  if (targetGames.length === 0) return;
  const formCache = new Map<string, readonly string[]>();

  let standingsIndexed = false;
  const indexStandingsRows = (league: string, standings: readonly StandingRow[] | undefined) => {
    if (!standings) return;
    for (const row of standings) {
      if (!row.form || row.form.length === 0) continue;
      const sliced = row.form.slice(0, 5);
      const keys = [
        canonicalTeamSlugKey(row.teamId),
        canonicalTeamSlugKey(cleanTeamRouteSlug(row.name)),
        canonicalTeamSlugKey(row.shortName),
      ];
      for (const k of keys) {
        if (k) formCache.set(`${league}|${k}`, sliced);
      }
    }
  };
  const ensureStandingsIndexed = () => {
    if (standingsIndexed) return;
    standingsIndexed = true;
    for (const leagueSummary of bundle.value.leagues) {
      indexStandingsRows(leagueSummary.league, leagueSummary.standings);
    }
    for (const [leagueKey, env] of Object.entries(bundle.envelopesByLeague)) {
      indexStandingsRows(leagueKey, env?.data?.standings);
    }
  };

  const resolveForm = (league: string, slug: string, shortName: string): readonly string[] | undefined => {
    ensureStandingsIndexed();
    const canonSlug = canonicalTeamSlugKey(slug);
    const cacheKey = `${league}|${canonSlug}`;
    const existing =
      formCache.get(cacheKey) ??
      formCache.get(`${league}|${canonicalTeamSlugKey(shortName)}`);
    if (existing) return existing;

    const history = loadTeamHistoryForGame(bundle, league, slug, 5);
    const derived = buildTeamFormTokens(history, 5);
    formCache.set(cacheKey, derived);
    return derived.length > 0 ? derived : undefined;
  };

  const resolveCachedTeamForm = (
    league: string,
    team: PlatformGame["home"],
  ): PlatformGame["home"] => {
    const key = `${league}|${team.slug}`;
    let resolved = bundle.resolvedTeamFormByKey.get(key);
    if (resolved === undefined) {
      const computed =
        team.form && team.form.length > 0
          ? team.form.slice(0, 5)
          : resolveForm(league, team.slug, team.shortName);
      resolved = computed && computed.length > 0 ? computed : null;
      bundle.resolvedTeamFormByKey.set(key, resolved);
    }
    if (!resolved || resolved.length === 0 || (team.form && team.form.length > 0)) {
      return team;
    }
    return { ...team, form: resolved };
  };

  for (const game of targetGames) {
    game.home = resolveCachedTeamForm(game.league, game.home);
    game.away = resolveCachedTeamForm(game.league, game.away);
  }
}

function computePropsSliceKey(games: readonly PlatformGame[]): string {
  const footballIds: string[] = [];
  const nbaIds: string[] = [];
  for (const g of games) {
    if (g.status === "FT") continue;
    if (g.sport === "football" && footballIds.length < 36) {
      footballIds.push(g.id);
    } else if (g.sport === "basketball" && g.league === "nba" && nbaIds.length < 24) {
      nbaIds.push(g.id);
    }
    if (footballIds.length >= 36 && nbaIds.length >= 24) break;
  }
  return `${footballIds.join(",")}|${nbaIds.join(",")}`;
}

function populateBundlePlayerProps(bundle: DatasetMemoBundle, items: PlayerPropItem[]): void {
  bundle.value.playerProps = items;
  bundle.shellPlayerPropsMember = items;
  bundle.playerPropsLoaded = true;
  const index = new Map<string, PlayerPropItem[]>();
  for (const prop of items) {
    const list = index.get(prop.gameId);
    if (list) list.push(prop);
    else index.set(prop.gameId, [prop]);
  }
  bundle.playerPropsByGameId = index;
}

function isPropsSelectiveMemoReusable(
  stamp: string,
  mxDay: string,
  nowMs: number,
  targetGames?: readonly PlatformGame[],
): PlayerPropItem[] | null {
  const memo = propsSelectiveMemo;
  if (!memo || memo.mxDay !== mxDay || nowMs - memo.at >= DATASET_WINDOW_MS) {
    return null;
  }
  const stampMatches =
    memo.key === `${stamp}|${mxDay}` ||
    (memo.diskStamp === diskStampWithoutSealVersions(stamp) &&
      getPlatformDataFilesStamp(memo.selectedLeagues) === memo.selectedStamp);
  if (!stampMatches) return null;
  if (targetGames && computePropsSliceKey(targetGames) !== memo.sliceKey) {
    return null;
  }
  return memo.items;
}

function ensureBundlePlayerProps(bundle: DatasetMemoBundle): PlayerPropItem[] {
  if (!bundle.playerPropsLoaded) {
    const reusable = bundle.isFullDataset
      ? isPropsSelectiveMemoReusable(bundle.stamp, bundle.mxDay, Date.now(), bundle.value.games)
      : null;
    populateBundlePlayerProps(bundle, reusable ?? loadLeaguePlayerProps(bundle.value.games));
  }
  return bundle.shellPlayerPropsMember ?? [];
}

function getRedactedMemo(bundle: DatasetMemoBundle): {
  dataset: PlatformDataset;
  gamesById: Map<string, PlatformGame>;
} {
  if (!bundle.redactedValue || !bundle.redactedGamesById) {
    const redacted = redactDatasetForVisitor(bundle.value);
    const map = new Map<string, PlatformGame>();
    for (const g of redacted.games) map.set(g.id, g);
    bundle.redactedValue = redacted;
    bundle.redactedGamesById = map;
  }
  return { dataset: bundle.redactedValue, gamesById: bundle.redactedGamesById };
}

function getSlimMemberShell(bundle: DatasetMemoBundle): PlatformDataset {
  if (!bundle.slimMemberShell) {
    const sliced = upcomingPlusRecentFinished(bundle.value, 12);
    ensureGameFormsForGames(bundle, sliced.games);
    bundle.slimMemberShell = withoutGameDetail(sliced);
  }
  return bundle.slimMemberShell;
}

function getSlimVisitorShell(bundle: DatasetMemoBundle): PlatformDataset {
  if (!bundle.slimVisitorShell) {
    ensureGameFormsForGames(bundle, upcomingPlusRecentFinished(bundle.value, 12).games);
    const { dataset } = getRedactedMemo(bundle);
    bundle.slimVisitorShell = withoutGameDetail(upcomingPlusRecentFinished(dataset, 12));
  }
  return bundle.slimVisitorShell;
}


function getInitialMemberShell(bundle: DatasetMemoBundle): PlatformDataset {
  if (!bundle.initialMemberShell) {
    bundle.initialMemberShell = splitInitialShellDataset(getSlimMemberShell(bundle));
  }
  return bundle.initialMemberShell;
}

function getInitialVisitorShell(bundle: DatasetMemoBundle): PlatformDataset {
  if (!bundle.initialVisitorShell) {
    bundle.initialVisitorShell = splitInitialShellDataset(getSlimVisitorShell(bundle));
  }
  return bundle.initialVisitorShell;
}

function buildStage1LeagueSummariesFromShellIndex(
  leaguesMap: Readonly<Record<string, ShellCalendarLeagueEntry>>,
  nowMs: number = Date.now(),
  eligibleByLeague?: ReadonlyMap<ProductLeague, readonly ShellCalendarGame[]>,
): PlatformDataset["leagues"] {
  const mxDay = mxDayId(nowMs);
  const startDate = new Date(`${mxDay}T00:00:00Z`);
  const validStart = !Number.isNaN(startDate.getTime());
  const yesterdayIso = validStart
    ? new Date(startDate.getTime() - 86_400_000).toISOString().slice(0, 10)
    : "";
  const endIso = validStart
    ? new Date(startDate.getTime() + 30 * 86_400_000).toISOString().slice(0, 10)
    : "";
  const summaries: PlatformDataset["leagues"][number][] = [];
  for (const leagueKey of PRODUCT_LEAGUES) {
    const env = leaguesMap[leagueKey];
    const data = env?.data;
    if (!data) continue;
    let upcomingCount = 0;
    let finishedCount = 0;
    let activeInWindow = false;
    const eligible = eligibleByLeague?.get(leagueKey) ?? eligibleCalendarGames(data, nowMs);
    for (const g of eligible) {
      if (g.status === "FT") {
        finishedCount += 1;
        continue;
      }
      upcomingCount += 1;
      if (g.status === "LIVE") {
        activeInWindow = true;
      } else if (!activeInWindow) {
        if (!validStart) {
          activeInWindow = true;
        } else {
          const day = g.day || (g.kickoffUtc ? g.kickoffUtc.slice(0, 10) : "");
          if (day && day >= yesterdayIso && day <= endIso) {
            activeInWindow = true;
          }
        }
      }
    }
    summaries.push({
      league: data.league,
      label: data.leagueLabel,
      ...(data.logoUrl ? { logoUrl: data.logoUrl } : {}),
      sport: data.sport,
      season: data.season,
      roundLabel: data.roundLabel,
      generatedAt: data.generatedAt,
      totalGames: upcomingCount + finishedCount,
      upcomingCount,
      finishedCount,
      activeInWindow,
      leaderName: data.leaderName,
      leaderPoints: data.leaderPoints,
      standings: [],
    });
  }
  return summaries;
}

function getOrBuildSelectiveStage1Base(
  nowMs: number,
  stamp: string,
  mxDay: string,
): {
  readonly key: string;
  readonly at: number;
  readonly stage1Base: PlatformDataset;
  readonly miniBundle: DatasetMemoBundle;
} | null {
  const memoKey = `${stamp}|${mxDay}`;
  if (
    stage1BaseSelectiveMemo &&
    stage1BaseSelectiveMemo.key === memoKey &&
    nowMs - stage1BaseSelectiveMemo.at < DATASET_WINDOW_MS
  ) {
    return stage1BaseSelectiveMemo;
  }
  const shellIndex = readShellCalendarIndexFast();
  if (!shellIndex) return null;

  const todayStr = mxDay;
  const tomorrowStr = mxDayId(nowMs + 86_400_000);
  const upcomingDaysSet = new Set<string>();
  const eligibleByLeague = new Map<ProductLeague, readonly ShellCalendarGame[]>();
  for (const lg of PRODUCT_LEAGUES) {
    const data = shellIndex.leagues[lg]?.data;
    if (!data) continue;
    const eligible = eligibleCalendarGames(data, nowMs);
    eligibleByLeague.set(lg, eligible);
    for (const g of eligible) {
      if (g.status !== "FT" && g.day) {
        upcomingDaysSet.add(g.day);
      }
    }
  }
  const upcomingDays = Array.from(upcomingDaysSet).sort();
  const primaryDay =
    upcomingDays.includes(todayStr)
      ? todayStr
      : (upcomingDays.find((d) => d >= todayStr) ?? upcomingDays[0] ?? todayStr);
  const secondaryDay =
    primaryDay === todayStr
      ? tomorrowStr
      : (upcomingDays.find((d) => d > primaryDay) ?? tomorrowStr);

  const selectedLeagueSet = new Set<ProductLeague>();
  let promoCandidatesAdded = 0;
  let firstNonEmptyLeague: ProductLeague | null = null;

  for (const lg of PRODUCT_LEAGUES) {
    const data = shellIndex.leagues[lg]?.data;
    if (!data || data.games.length === 0) continue;
    if (!firstNonEmptyLeague) firstNonEmptyLeague = lg;
    let hasUpcoming = false;
    let hasLive = false;
    let hasPrimary = false;
    let hasSecondaryTier12 = false;
    const isCoreOrTier12 =
      CORE_SHELL_LEAGUES.has(lg) || (COMPETITION_BY_ID[lg]?.prestigeTier ?? 4) <= 2;

    const eligible = eligibleByLeague.get(lg) ?? [];
    for (const g of eligible) {
      if (g.status === "FT") continue;
      hasUpcoming = true;
      if (g.status === "LIVE") hasLive = true;
      if (g.day === primaryDay) hasPrimary = true;
      if (isCoreOrTier12 && g.day === secondaryDay) hasSecondaryTier12 = true;
    }

    if (hasUpcoming && promoCandidatesAdded < 3) {
      selectedLeagueSet.add(lg);
      promoCandidatesAdded += 1;
    }
    if (lg === "nfl" && hasUpcoming) {
      selectedLeagueSet.add(lg);
    }
    if (hasLive || hasPrimary || hasSecondaryTier12) {
      selectedLeagueSet.add(lg);
    }
  }

  if (selectedLeagueSet.size === 0 && firstNonEmptyLeague) {
    selectedLeagueSet.add(firstNonEmptyLeague);
  }
  if (selectedLeagueSet.size === 0) return null;

  const selectedLeagues = PRODUCT_LEAGUES.filter((lg) => selectedLeagueSet.has(lg));
  const selectedEnvelopes = loadSelectedLeagueSnapshots(selectedLeagues);
  const rawSelected = buildPlatformDatasetFromCachedLeagues(selectedEnvelopes, selectedLeagues, nowMs, true);
  const stage1Base: PlatformDataset = {
    ...rawSelected,
    serverNowUtc: new Date(nowMs).toISOString(),
    leagues: buildStage1LeagueSummariesFromShellIndex(shellIndex.leagues, nowMs, eligibleByLeague),
    teams: buildTeamsDirectoryFromEnvelopes(selectedEnvelopes),
    playerProps: [],
  };

  const resolvedStamp = getPlatformDataFilesStamp();
  const miniBundle = createDatasetMemoBundle({
    value: stage1Base,
    stamp: resolvedStamp,
    mxDay,
    isFullDataset: false,
    envelopesByLeague: selectedEnvelopes,
    at: nowMs,
  });

  stage1BaseSelectiveMemo = {
    key: `${resolvedStamp}|${mxDay}`,
    at: nowMs,
    stage1Base,
    miniBundle,
  };
  return stage1BaseSelectiveMemo;
}

function buildSelectiveStage1ShellDataset(
  fullAccess: boolean,
  nowMs: number,
  stamp: string,
  mxDay: string,
): { readonly key: string; readonly dataset: PlatformDataset } | null {
  const baseEntry = getOrBuildSelectiveStage1Base(nowMs, stamp, mxDay);
  if (!baseEntry) return null;

  const accessDataset = fullAccess
    ? baseEntry.stage1Base
    : getRedactedMemo(baseEntry.miniBundle).dataset;
  const horizon = upcomingPlusRecentFinished(accessDataset, 12);
  const activeShellLeagues = new Set<string>([
    ...CORE_SHELL_LEAGUES,
    ...horizon.games.map((g) => g.league),
  ]);
  const filteredTeams = (horizon.teams ?? []).filter((t) => {
    if (CORE_SHELL_LEAGUES.has(t.league)) return true;
    if (!activeShellLeagues.has(t.league)) return false;
    return (COMPETITION_BY_ID[t.league]?.prestigeTier ?? 4) <= 2;
  });
  const stage1 = splitInitialShellDataset(
    { ...horizon, teams: filteredTeams },
    nowMs,
    {
      onBeforeBudget: (selectedGames) => {
        ensureGameFormsForGames(baseEntry.miniBundle, selectedGames);
      },
    },
  );
  return { key: baseEntry.key, dataset: stage1 };
}

export function loadInitialShellDatasetForAccess(fullAccess: boolean): PlatformDataset {
  const now = Date.now();
  recordRequestActivity(now);
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) {
    return fullAccess ? getInitialMemberShell(datasetMemo) : getInitialVisitorShell(datasetMemo);
  }
  const memoKey = `${stamp}|${mxDay}`;
  const cachedSelective = fullAccess ? stage1MemberSelectiveMemo : stage1VisitorSelectiveMemo;
  if (
    cachedSelective &&
    cachedSelective.key === memoKey &&
    now - cachedSelective.at < DATASET_WINDOW_MS
  ) {
    return cachedSelective.dataset;
  }

  const selective = buildSelectiveStage1ShellDataset(fullAccess, now, stamp, mxDay);
  if (selective) {
    if (fullAccess) {
      stage1MemberSelectiveMemo = { key: selective.key, at: now, dataset: selective.dataset };
    } else {
      stage1VisitorSelectiveMemo = { key: selective.key, at: now, dataset: selective.dataset };
    }
    return selective.dataset;
  }

  const bundle = getDatasetMemoBundle();
  return fullAccess ? getInitialMemberShell(bundle) : getInitialVisitorShell(bundle);
}


function getExtendedShellBaseBundlePayload(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
): ExtendedShellPayload {
  if (fullAccess) {
    if (!bundle.extendBaseMemberPayload) {
      const slim = getSlimMemberShell(bundle);
      bundle.extendBaseMemberPayload = {
        games: slim.games.map((g) => projectBaseExtendGame(g, bundle.at, false)),
        teams: [],
        isRedactedForVisitor: false,
      };
    }
    return bundle.extendBaseMemberPayload;
  }
  if (!bundle.extendBaseVisitorPayload) {
    const slim = getSlimVisitorShell(bundle);
    bundle.extendBaseVisitorPayload = {
      games: slim.games.map((g) => projectBaseExtendGame(g, bundle.at, true)),
      teams: [],
      isRedactedForVisitor: true,
    };
  }
  return bundle.extendBaseVisitorPayload;
}

function getExtendedShellBundlePayload(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
): ExtendedShellPayload {
  if (fullAccess) {
    if (!bundle.extendMemberPayload) {
      const slim = getSlimMemberShell(bundle);
      bundle.extendMemberPayload = projectParlayExtendPayload(slim, bundle.at);
    }
    return bundle.extendMemberPayload;
  }
  if (!bundle.extendVisitorPayload) {
    const slim = getSlimVisitorShell(bundle);
    bundle.extendVisitorPayload = projectParlayExtendPayload(slim, bundle.at);
  }
  return bundle.extendVisitorPayload;
}

const PARLAY_STREAM_MAX_BYTES = 280 * 1024;

function decimalToAmericanOrDefault(decimal: number): number {
  if (!Number.isFinite(decimal) || decimal <= 1.01) return 100;
  if (decimal >= 2) return Math.round((decimal - 1) * 100);
  return Math.round(-100 / (decimal - 1));
}

function hydrateExtendedShellPick(
  raw: MatchPick | ExtendedShellPickWire,
  g: PlatformGame | ExtendedShellGameWire,
): MatchPick {
  if ("gameId" in raw && typeof raw.gameId === "string") {
    return raw;
  }
  return {
    id: raw.id,
    gameId: g.id,
    league: g.league,
    leagueLabel: g.leagueLabel,
    matchLabel: `${g.home.shortName} vs ${g.away.shortName}`,
    kickoffLocal: g.kickoffLocal,
    gameStatus: g.status,
    slotIndex: raw.slotIndex,
    category: raw.category ?? "principal",
    categoryLabel: raw.categoryLabel ?? "Pick principal",
    risk: raw.risk ?? "medio",
    engineKey: raw.engineKey ?? "tachyon",
    engineName: raw.engineName ?? "Spacetime",
    marketGroup: raw.marketGroup ?? "",
    selectionKey: raw.selectionKey ?? "",
    ...(raw.market !== undefined ? { market: raw.market } : {}),
    ...(raw.line !== undefined ? { line: raw.line } : {}),
    conflictGroup: raw.conflictGroup ?? "independent",
    label: raw.label,
    rationale: "",
    p: raw.p,
    fairDecimal: raw.fairDecimal,
    fairAmerican: decimalToAmericanOrDefault(raw.fairDecimal),
    marketDecimal: raw.marketDecimal,
    marketAmerican:
      raw.marketDecimal !== null ? decimalToAmericanOrDefault(raw.marketDecimal) : null,
    ...(raw.marketBookLabel !== undefined ? { marketBookLabel: raw.marketBookLabel } : {}),
    ...(raw.marketCapturedAtUtc !== undefined
      ? { marketCapturedAtUtc: raw.marketCapturedAtUtc }
      : {}),
    ...(raw.bookQuotes !== undefined ? { bookQuotes: raw.bookQuotes } : {}),
    edgePts: raw.edgePts,
    confidenceScore: g.confidenceScore ?? 0,
    suggestedUnits: raw.suggestedUnits ?? 1,
    ...(raw.result !== undefined ? { result: raw.result } : {}),
    ...(raw.isDailyOpenPromo ? { isDailyOpenPromo: true } : {}),
    ...(raw.isTipsterWeeklyOpen ? { isTipsterWeeklyOpen: true } : {}),
    ...(raw.tipsterSlug ? { tipsterSlug: raw.tipsterSlug } : {}),
    ...(raw.isRedacted !== undefined ? { isRedacted: raw.isRedacted } : {}),
  };
}

function hydrateExtendedShellGame(raw: PlatformGame | ExtendedShellGameWire): PlatformGame {
  if ("markets" in raw && Array.isArray(raw.markets)) {
    return raw;
  }
  return {
    id: raw.id,
    league: raw.league,
    leagueLabel: raw.leagueLabel,
    ...(raw.leagueLogoUrl ? { leagueLogoUrl: raw.leagueLogoUrl } : {}),
    sport: raw.sport,
    round: "",
    dayId: raw.dayId,
    dayLabel: raw.dayId,
    kickoffUtc: raw.kickoffUtc,
    kickoffLocal: raw.kickoffLocal,
    venue: "",
    status: raw.status,
    ...(raw.score ? { score: raw.score } : {}),
    home: {
      slug: raw.home.slug,
      name: raw.home.name,
      shortName: raw.home.shortName,
      code: raw.home.code,
      ...(raw.home.logoUrl ? { logoUrl: raw.home.logoUrl } : {}),
      record: "",
      ...(raw.home.form ? { form: raw.home.form } : {}),
    },
    away: {
      slug: raw.away.slug,
      name: raw.away.name,
      shortName: raw.away.shortName,
      code: raw.away.code,
      ...(raw.away.logoUrl ? { logoUrl: raw.away.logoUrl } : {}),
      record: "",
      ...(raw.away.form ? { form: raw.away.form } : {}),
    },
    ...(raw.hasForecast !== undefined ? { hasForecast: raw.hasForecast } : {}),
    x12: raw.x12,
    projection: raw.projection ?? null,
    ...(raw.goalLine !== undefined ? { goalLine: raw.goalLine } : {}),
    confidenceScore: raw.confidenceScore,
    confidenceLevel: raw.confidenceLevel,
    picks: raw.picks.map((pk) => hydrateExtendedShellPick(pk, raw)),
    ...(raw.parlayCandidates !== undefined ? { parlayCandidates: raw.parlayCandidates } : {}),
    preGame: {
      ...(raw.preGame?.isRedacted ? { isRedacted: true } : {}),
      cortexSynthesis: "",
      tacticalKeys: [],
      lineupStatusLabel: "",
      lineupsConfirmed60m: Boolean(raw.preGame?.lineupsConfirmed60m),
      absences: [],
      moneyFlow: null,
    },
    markets: [],
    factors: [],
    headToHead: [],
    updatedAtLabel: "",
    spacetime: null,
  };
}

function buildParlayStreamSupplementFromSlim(
  slim: PlatformDataset,
  nowMs: number,
): ParlayStreamSupplement {
  const projected = projectParlayExtendPayload(slim, nowMs);
  const hydrated = projected.games.map((g) => hydrateExtendedShellGame(g));
  const promoGameIds = collectPromoGameIds(
    hydrated,
    slim.dailyPromoPickId,
    slim.tipsterWeeklyPickId,
  );
  const prioritized =
    promoGameIds.size > 0
      ? [
          ...hydrated.filter((g) => promoGameIds.has(g.id)),
          ...hydrated.filter((g) => !promoGameIds.has(g.id)),
        ]
      : hydrated;

  let gamesOut: readonly PlatformGame[] = prioritized;
  let supplement: ParlayStreamSupplement = {
    games: gamesOut,
    teams: [],
    dailyPromoPickId: slim.dailyPromoPickId,
    tipsterWeeklyPickId: slim.tipsterWeeklyPickId,
    tipsterWeeklySlug: slim.tipsterWeeklySlug,
    isRedactedForVisitor: projected.isRedactedForVisitor,
  };

  const overheadBytes = Buffer.byteLength(
    JSON.stringify({ ...supplement, games: [] }),
    "utf8",
  );
  const sizes: number[] = new Array<number>(gamesOut.length);
  let sumBytes = 0;
  for (let i = 0; i < gamesOut.length; i += 1) {
    const len = Buffer.byteLength(JSON.stringify(gamesOut[i]), "utf8");
    sizes[i] = len;
    sumBytes += len;
  }
  let totalBytes = overheadBytes + sumBytes + Math.max(0, gamesOut.length - 1);

  if (totalBytes > PARLAY_STREAM_MAX_BYTES) {
    const stripped: PlatformGame[] = new Array<PlatformGame>(gamesOut.length);
    sumBytes = 0;
    for (let i = 0; i < gamesOut.length; i += 1) {
      const g = gamesOut[i]!;
      let hasExtraQuotes = false;
      for (let j = 1; j < g.picks.length; j += 1) {
        if (g.picks[j]?.bookQuotes) {
          hasExtraQuotes = true;
          break;
        }
      }
      if (hasExtraQuotes) {
        const nextGame: PlatformGame = {
          ...g,
          picks: g.picks.map((pk, idx) =>
            idx >= 1 && pk.bookQuotes ? { ...pk, bookQuotes: undefined } : pk,
          ),
        };
        stripped[i] = nextGame;
        sizes[i] = Buffer.byteLength(JSON.stringify(nextGame), "utf8");
      } else {
        stripped[i] = g;
      }
      sumBytes += sizes[i]!;
    }
    gamesOut = stripped;
    supplement = { ...supplement, games: gamesOut };
    totalBytes = overheadBytes + sumBytes + Math.max(0, gamesOut.length - 1);
  }

  if (totalBytes > PARLAY_STREAM_MAX_BYTES && gamesOut.length > 0) {
    const minKeep = Math.min(Math.max(1, promoGameIds.size), gamesOut.length);
    let running = overheadBytes;
    let best = minKeep;
    for (let i = 0; i < sizes.length; i += 1) {
      running += sizes[i]! + (i > 0 ? 1 : 0);
      if (i + 1 >= minKeep) {
        if (running <= PARLAY_STREAM_MAX_BYTES) {
          best = i + 1;
        } else {
          break;
        }
      }
    }
    supplement = { ...supplement, games: gamesOut.slice(0, best) };
  }

  return supplement;
}

function getParlayStreamFromBundle(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
): ParlayStreamSupplement {
  if (fullAccess) {
    if (!bundle.parlayStreamMember) {
      bundle.parlayStreamMember = buildParlayStreamSupplementFromSlim(
        getSlimMemberShell(bundle),
        bundle.at,
      );
    }
    return bundle.parlayStreamMember;
  }
  if (!bundle.parlayStreamVisitor) {
    bundle.parlayStreamVisitor = buildParlayStreamSupplementFromSlim(
      getSlimVisitorShell(bundle),
      bundle.at,
    );
  }
  return bundle.parlayStreamVisitor;
}

const PARLAY_SELECTIVE_TARGET_GAMES = 160;

function getOrBuildSelectiveParlayBundle(
  nowMs: number,
  stamp: string,
  mxDay: string,
): DatasetMemoBundle | null {
  if (
    parlaySelectiveBundleMemo &&
    parlaySelectiveBundleMemo.mxDay === mxDay &&
    nowMs - parlaySelectiveBundleMemo.at < DATASET_WINDOW_MS &&
    (parlaySelectiveBundleMemo.stamp === stamp ||
      (parlaySelectiveLeagues.length > 0 &&
        diskStampWithoutSealVersions(parlaySelectiveBundleMemo.stamp) ===
          diskStampWithoutSealVersions(stamp) &&
        getPlatformDataFilesStamp(parlaySelectiveLeagues) === parlaySelectiveLeaguesStamp))
  ) {
    return parlaySelectiveBundleMemo;
  }
  const shellIndex = readShellCalendarIndexFast();
  if (!shellIndex) return null;

  const parlayHorizonMs = nowMs + 2 * 86_400_000;
  const extendedHorizonMs = nowMs + 7 * 86_400_000;
  const selectedLeagueSet = new Set<ProductLeague>();
  let promoCandidatesAdded = 0;
  const rankedCandidates: Array<{
    readonly league: ProductLeague;
    readonly live: number;
    readonly inWindow: number;
    readonly kickoffUtc: string;
  }> = [];

  for (const lg of PRODUCT_LEAGUES) {
    const data = shellIndex.leagues[lg]?.data;
    if (!data || data.games.length === 0) continue;
    const isCoreLeague = CORE_SHELL_LEAGUES.has(lg);
    let hasUpcoming = false;
    for (const g of eligibleCalendarGames(data, nowMs)) {
      if (g.status === "FT") continue;
      hasUpcoming = true;
      const kickoffMs = Date.parse(g.kickoffUtc);
      const isLive = g.status === "LIVE";
      const withinParlay = !Number.isFinite(kickoffMs) || kickoffMs <= parlayHorizonMs;
      const withinExtended = !Number.isFinite(kickoffMs) || kickoffMs <= extendedHorizonMs;
      if (!isLive && !withinExtended && !isCoreLeague) continue;
      rankedCandidates.push({
        league: lg,
        live: isLive ? 0 : 1,
        inWindow: withinParlay ? 0 : 1,
        kickoffUtc: g.kickoffUtc || "",
      });
    }
    if (hasUpcoming && promoCandidatesAdded < 3) {
      selectedLeagueSet.add(lg);
      promoCandidatesAdded += 1;
    }
    if (lg === "nfl" && hasUpcoming) {
      selectedLeagueSet.add(lg);
    }
  }

  rankedCandidates.sort((a, b) => {
    if (a.live !== b.live) return a.live - b.live;
    if (a.inWindow !== b.inWindow) return a.inWindow - b.inWindow;
    return compareLeagueKickoffPriority(a.league, a.kickoffUtc, b.league, b.kickoffUtc);
  });

  const targetSlice = rankedCandidates.slice(0, PARLAY_SELECTIVE_TARGET_GAMES);
  for (const item of targetSlice) {
    selectedLeagueSet.add(item.league);
  }

  if (selectedLeagueSet.size === 0) return null;
  const selectedLeagues = PRODUCT_LEAGUES.filter((lg) => selectedLeagueSet.has(lg));
  const selectedEnvelopes = loadSelectedLeagueSnapshots(selectedLeagues);
  const rawSelected = buildPlatformDatasetFromCachedLeagues(selectedEnvelopes, selectedLeagues, nowMs, true);
  const baseDataset: PlatformDataset = {
    ...rawSelected,
    serverNowUtc: new Date(nowMs).toISOString(),
    leagues: [],
    teams: [],
    playerProps: [],
  };
  const resolvedStamp = getPlatformDataFilesStamp();
  parlaySelectiveLeagues = selectedLeagues;
  parlaySelectiveLeaguesStamp = getPlatformDataFilesStamp(selectedLeagues);
  parlaySelectiveBundleMemo = createDatasetMemoBundle({
    value: baseDataset,
    stamp: resolvedStamp,
    mxDay,
    isFullDataset: false,
    envelopesByLeague: selectedEnvelopes,
    at: nowMs,
  });
  scheduleBackgroundFullDatasetWarmup();
  return parlaySelectiveBundleMemo;
}

export function loadParlayStreamSupplementForAccess(fullAccess: boolean): ParlayStreamSupplement {
  const now = Date.now();
  recordRequestActivity(now);
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) {
    return getParlayStreamFromBundle(datasetMemo, fullAccess);
  }
  const selectiveBundle = getOrBuildSelectiveParlayBundle(now, stamp, mxDay);
  if (selectiveBundle) {
    return getParlayStreamFromBundle(selectiveBundle, fullAccess);
  }
  const bundle = getDatasetMemoBundle();
  return getParlayStreamFromBundle(bundle, fullAccess);
}

export function loadExtendedShellPayload(
  fullAccess: boolean,
  scope: ShellExtendScope = "base",
): ExtendedShellPayload {
  const bundle = getDatasetMemoBundle();
  return scope === "parlays"
    ? getExtendedShellBundlePayload(bundle, fullAccess)
    : getExtendedShellBaseBundlePayload(bundle, fullAccess);
}

function getExtendedShellJsonForBundle(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
  scope: ShellExtendScope,
): string {
  if (scope === "parlays") {
    if (fullAccess) {
      return (bundle.slimMemberShellJson ??= JSON.stringify(
        getExtendedShellBundlePayload(bundle, true),
      ));
    }
    return (bundle.slimVisitorShellJson ??= JSON.stringify(
      getExtendedShellBundlePayload(bundle, false),
    ));
  }
  if (fullAccess) {
    return (bundle.extendBaseMemberJson ??= JSON.stringify(
      getExtendedShellBaseBundlePayload(bundle, true),
    ));
  }
  return (bundle.extendBaseVisitorJson ??= JSON.stringify(
    getExtendedShellBaseBundlePayload(bundle, false),
  ));
}

interface PreBundleExtendEntry {
  readonly key: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  json: string | null;
}

const preBundleExtendCache = new Map<string, PreBundleExtendEntry>();

export function getShellExtendDiskPathForTests(
  fullAccess: boolean,
  scope: ShellExtendScope = "base",
): string {
  return getShellExtendDiskPath(resolveSnapshotsRoot(), fullAccess, scope);
}

function readPreBundleExtendEntry(
  fullAccess: boolean,
  scope: ShellExtendScope,
  stamp: string,
  mxDay: string,
): PreBundleExtendEntry | null {
  const root = resolveSnapshotsRoot();
  const diskStamp = diskStampWithoutSealVersions(stamp);
  const slotKey = `${fullAccess ? "m" : "v"}:${scope}`;
  const entryKey = `${root}|${diskStamp}|${mxDay}`;
  const existing = preBundleExtendCache.get(slotKey);
  if (existing && existing.key === entryKey) {
    return existing;
  }
  const diskBytes = readShellExtendDiskCache({
    root,
    fullAccess,
    scope,
    stamp: diskStamp,
    mxDay,
  });
  if (!diskBytes) {
    return null;
  }
  const entry: PreBundleExtendEntry = { key: entryKey, bytes: diskBytes, json: null };
  preBundleExtendCache.set(slotKey, entry);
  return entry;
}

function persistExtendedShellToDisk(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
  scope: ShellExtendScope,
  payloadBytes: Uint8Array<ArrayBuffer>,
): void {
  writeShellExtendDiskCache({
    root: resolveSnapshotsRoot(),
    fullAccess,
    scope,
    stamp: diskStampWithoutSealVersions(bundle.stamp),
    mxDay: bundle.mxDay,
    payloadBytes,
  });
}

function getExtendedShellBytesForBundle(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
  scope: ShellExtendScope,
): Uint8Array<ArrayBuffer> {
  if (scope === "parlays") {
    if (fullAccess) {
      if (bundle.slimMemberShellBytes) return bundle.slimMemberShellBytes;
      const bytes = encodeUtf8Bytes(getExtendedShellJsonForBundle(bundle, true, scope));
      bundle.slimMemberShellBytes = bytes;
      persistExtendedShellToDisk(bundle, true, scope, bytes);
      return bytes;
    }
    if (bundle.slimVisitorShellBytes) return bundle.slimVisitorShellBytes;
    const bytes = encodeUtf8Bytes(getExtendedShellJsonForBundle(bundle, false, scope));
    bundle.slimVisitorShellBytes = bytes;
    persistExtendedShellToDisk(bundle, false, scope, bytes);
    return bytes;
  }
  if (fullAccess) {
    if (bundle.extendBaseMemberBytes) return bundle.extendBaseMemberBytes;
    const bytes = encodeUtf8Bytes(getExtendedShellJsonForBundle(bundle, true, scope));
    bundle.extendBaseMemberBytes = bytes;
    persistExtendedShellToDisk(bundle, true, scope, bytes);
    return bytes;
  }
  if (bundle.extendBaseVisitorBytes) return bundle.extendBaseVisitorBytes;
  const bytes = encodeUtf8Bytes(getExtendedShellJsonForBundle(bundle, false, scope));
  bundle.extendBaseVisitorBytes = bytes;
  persistExtendedShellToDisk(bundle, false, scope, bytes);
  return bytes;
}

export function loadExtendedShellSerializedJson(
  fullAccess: boolean,
  scope: ShellExtendScope = "base",
): string {
  const now = Date.now();
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) {
    const json = getExtendedShellJsonForBundle(datasetMemo, fullAccess, scope);
    getExtendedShellBytesForBundle(datasetMemo, fullAccess, scope);
    return json;
  }
  const pre = readPreBundleExtendEntry(fullAccess, scope, stamp, mxDay);
  if (pre) {
    return (pre.json ??= UTF8_DECODER.decode(pre.bytes));
  }
  const bundle = getDatasetMemoBundle();
  const json = getExtendedShellJsonForBundle(bundle, fullAccess, scope);
  getExtendedShellBytesForBundle(bundle, fullAccess, scope);
  return json;
}

export function loadExtendedShellSerializedBuffer(
  fullAccess: boolean,
  scope: ShellExtendScope = "base",
): Uint8Array<ArrayBuffer> {
  const now = Date.now();
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) {
    return getExtendedShellBytesForBundle(datasetMemo, fullAccess, scope);
  }
  const pre = readPreBundleExtendEntry(fullAccess, scope, stamp, mxDay);
  if (pre) {
    return pre.bytes;
  }
  return getExtendedShellBytesForBundle(getDatasetMemoBundle(), fullAccess, scope);
}

export const buildServerRawPlatformDataset = cache(function buildServerRawPlatformDatasetCached(): PlatformDataset {
  return getDatasetMemoBundle().value;
});

export function loadSelectivePublicPreviewDataset(
  preferredLeagues: readonly string[],
  maxLeagues = 4,
): PlatformDataset | null {
  const now = Date.now();
  const mxDay = mxDayId(now);
  if (datasetMemo) {
    const fullStamp = getPlatformDataFilesStamp();
    if (isDatasetMemoFresh(datasetMemo, now, fullStamp, mxDay)) {
      return datasetMemo.value;
    }
  }

  const shellIndex = readShellCalendarIndexFast();
  const validProductSet = new Set<string>(PRODUCT_LEAGUES);
  const candidateOrder: ProductLeague[] = [];
  const seen = new Set<ProductLeague>();
  for (const raw of preferredLeagues) {
    if (validProductSet.has(raw)) {
      const league = raw as ProductLeague;
      if (!seen.has(league)) {
        seen.add(league);
        candidateOrder.push(league);
      }
    }
  }
  for (const lg of PRODUCT_LEAGUES) {
    if (!seen.has(lg)) {
      seen.add(lg);
      candidateOrder.push(lg);
    }
  }

  const selectedLeagues: ProductLeague[] = [];
  if (shellIndex) {
    for (const lg of candidateOrder) {
      const data = shellIndex.leagues[lg]?.data;
      if (!data || data.games.length === 0) continue;
      const hasUsable = data.games.some(
        (g) => g.status === "FT" || Boolean(g.hasSignalOrPicks),
      );
      if (!hasUsable) continue;
      selectedLeagues.push(lg);
      if (selectedLeagues.length >= maxLeagues) break;
    }
  } else {
    for (const lg of candidateOrder) {
      selectedLeagues.push(lg);
      if (selectedLeagues.length >= maxLeagues) break;
    }
  }

  if (selectedLeagues.length === 0) return null;

  const stamp = getPlatformDataFilesStamp(selectedLeagues);
  const cacheKey = selectedLeagues.join(",");
  const cacheStamp = `${stamp}|${mxDay}`;
  const cachedSelective = publicPreviewSelectiveCache.get(cacheKey, cacheStamp);
  if (cachedSelective && now - cachedSelective.at < DATASET_WINDOW_MS) {
    return cachedSelective.dataset;
  }

  const selectedEnvelopes = loadSelectedLeagueSnapshots(selectedLeagues);
  const dataset = buildPlatformDatasetFromCachedLeagues(selectedEnvelopes, selectedLeagues, now, false);
  const result: PlatformDataset = {
    ...dataset,
    serverNowUtc: new Date(now).toISOString(),
    teams: [],
    playerProps: [],
  };
  const resolvedStamp = getPlatformDataFilesStamp(selectedLeagues);
  publicPreviewSelectiveCache.set(cacheKey, `${resolvedStamp}|${mxDay}`, {
    at: now,
    dataset: result,
  });
  return result;
}

function buildServerRawPlatformDatasetUncachedWithEnvelopes(): {
  readonly dataset: PlatformDataset;
  readonly envelopes: Record<ProductLeague, SnapshotEnvelope>;
} {
  const envelopes = loadAllActiveLeagueSnapshots();
  const dataset = buildPlatformDatasetFromCachedLeagues(envelopes, PRODUCT_LEAGUES, Date.now(), true);

  return {
    dataset: {
      ...dataset,
      serverNowUtc: new Date().toISOString(),
      teams: buildTeamsDirectoryFromEnvelopes(envelopes),
      playerProps: [],
    },
    envelopes,
  };
}

function getOrBuildSingleLeagueBundle(league: ProductLeague): DatasetMemoBundle {
  const now = Date.now();
  const fullStamp = datasetMemo ? getPlatformDataFilesStamp() : "";
  const mxDay = mxDayId(now);
  if (datasetMemo && isDatasetMemoFresh(datasetMemo, now, fullStamp, mxDay)) {
    return datasetMemo;
  }

  const leagueStamp = `${getPlatformDataFilesStamp([league])}|${mxDay}`;
  const cached = singleLeagueBundleCache.get(league, leagueStamp);
  if (cached && now - cached.at < DATASET_WINDOW_MS) {
    return cached;
  }

  const shellIndex = readShellCalendarIndexFast();
  if (!shellIndex) {
    return getDatasetMemoBundle();
  }

  const promoCandidates: ProductLeague[] = [];
  for (const lg of PRODUCT_LEAGUES) {
    const data = shellIndex.leagues[lg]?.data;
    if (!data) continue;
    if (data.games.some((g) => g.status !== "FT" && Boolean(g.hasSignalOrPicks))) {
      promoCandidates.push(lg);
      if (promoCandidates.length >= 2) break;
    }
  }
  const nflHasUpcoming = Boolean(
    shellIndex.leagues.nfl?.data?.games.some((g) => g.status !== "FT"),
  );
  const isPromoCandidateLeague =
    promoCandidates.includes(league) || (league === "nfl" && nflHasUpcoming);

  const leaguesToLoadSet = new Set<ProductLeague>([league]);
  if (isPromoCandidateLeague) {
    for (const pc of promoCandidates) leaguesToLoadSet.add(pc);
    if (nflHasUpcoming) leaguesToLoadSet.add("nfl");
  }
  const leaguesToLoad = PRODUCT_LEAGUES.filter((lg) => leaguesToLoadSet.has(lg));
  const selectedEnvelopes = loadSelectedLeagueSnapshots(leaguesToLoad);
  const rawBuilt = buildPlatformDatasetFromCachedLeagues(selectedEnvelopes, leaguesToLoad, now, true);

  const targetLeagueGames = rawBuilt.games.filter((g) => g.league === league);
  const scopedGames = isPromoCandidateLeague
    ? targetLeagueGames
    : targetLeagueGames.map((g) => ({
        ...g,
        picks: g.picks.map((p) =>
          p.isDailyOpenPromo || p.isTipsterWeeklyOpen
            ? { ...p, isDailyOpenPromo: false, isTipsterWeeklyOpen: false }
            : p,
        ),
      }));

  const targetDataset: PlatformDataset = {
    ...rawBuilt,
    dailyPromoPickId: isPromoCandidateLeague ? rawBuilt.dailyPromoPickId : "",
    tipsterWeeklyPickId: isPromoCandidateLeague ? rawBuilt.tipsterWeeklyPickId : "",
    serverNowUtc: new Date(now).toISOString(),
    leagues: rawBuilt.leagues.filter((l) => l.league === league),
    games: scopedGames,
    teams: buildTeamsDirectoryFromEnvelopes({ [league]: selectedEnvelopes[league] }),
    playerProps: [],
  };

  const resolvedLeagueStamp = `${getPlatformDataFilesStamp([league])}|${mxDay}`;
  const singleBundle = createDatasetMemoBundle({
    value: targetDataset,
    stamp: resolvedLeagueStamp,
    mxDay,
    isFullDataset: false,
    envelopesByLeague: { [league]: selectedEnvelopes[league] },
    at: now,
  });
  return singleLeagueBundleCache.set(league, resolvedLeagueStamp, singleBundle);
}
export function upcomingPlusRecentFinished(
  dataset: PlatformDataset,
  maxFinished = 12,
): PlatformDataset {
  const upcomingAll = dataset.games.filter((g) => g.status !== "FT");
  if (upcomingAll.length === 0) return dataset;
  const nowMs = Date.now();
  const maxExpansionHorizonMs = nowMs + 8 * 86_400_000;
  const perExpansionCount = new Map<string, number>();

  const upcoming = upcomingAll
    .slice()
    .sort((a, b) => (a.kickoffUtc || "").localeCompare(b.kickoffUtc || ""))
    .filter((g) => {
      if (g.status === "LIVE" || CORE_SHELL_LEAGUES.has(g.league)) return true;
      const ms = Date.parse(g.kickoffUtc);
      if (Number.isFinite(ms) && ms > maxExpansionHorizonMs) return false;
      const seen = perExpansionCount.get(g.league) ?? 0;
      if (seen >= 6) return false;
      perExpansionCount.set(g.league, seen + 1);
      return true;
    });

  const recentFinished = dataset.games
    .filter((g) => g.status === "FT")
    .sort((a, b) => (b.kickoffUtc || "").localeCompare(a.kickoffUtc || ""))
    .slice(0, maxFinished);
  return { ...dataset, games: [...upcoming, ...recentFinished] };
}

function getGamePlayerProps(
  bundle: DatasetMemoBundle,
  gameId: string,
  singleGameFallback?: PlatformGame,
  scopePlayerPropsToGame = false,
): readonly PlayerPropItem[] {
  const cachedForGame = bundle.playerPropsByGameId?.get(gameId);
  if (cachedForGame !== undefined) {
    return cachedForGame;
  }
  if (!bundle.playerPropsLoaded) {
    if (bundle.isFullDataset && !scopePlayerPropsToGame) {
      ensureBundlePlayerProps(bundle);
    } else if (singleGameFallback) {
      const scopedProps = loadLeaguePlayerProps([singleGameFallback]);
      if (!bundle.playerPropsByGameId) {
        bundle.playerPropsByGameId = new Map();
      }
      const matched = scopedProps.filter((p) => p.gameId === gameId);
      bundle.playerPropsByGameId.set(gameId, matched);
      return matched;
    } else {
      ensureBundlePlayerProps(bundle);
    }
  }
  return bundle.playerPropsByGameId?.get(gameId) ?? [];
}

export function loadLeagueStandings(league: ProductLeague): StandingRow[] {
  const bundle = getOrBuildSingleLeagueBundle(league);
  const existing = bundle.standingsByLeague.get(league);
  if (existing) return existing;
  const rows = bundle.leaguesById.get(league)?.standings ?? [];
  bundle.standingsByLeague.set(league, rows);
  return rows;
}

function slimBookQuotesCap<T extends { readonly isBest?: boolean }>(
  quotes: readonly T[] | undefined,
  cap = 2,
): T[] | undefined {
  if (!quotes || quotes.length <= cap) return quotes ? quotes.slice() : undefined;
  const bestIdx = quotes.findIndex((q) => Boolean(q.isBest));
  if (bestIdx <= 0) return quotes.slice(0, cap);
  const out: T[] = [quotes[bestIdx]!];
  for (let i = 0; i < quotes.length && out.length < cap; i += 1) {
    if (i !== bestIdx) out.push(quotes[i]!);
  }
  return out;
}

function isLeagueHubMoneylinePick(pk: MatchPick): boolean {
  const grp = pk.marketGroup.trim().toLowerCase();
  return (
    grp.includes("1x2") ||
    grp.includes("ganador") ||
    grp.includes("moneyline") ||
    grp.includes("resultado")
  );
}

function slimGameForLeagueHub(g: PlatformGame, hasSession: boolean): PlatformGame {
  const { parlayCandidates: _pc, counts: _cnt, confidenceDetail: _cd, ...rest } = g;
  void _pc;
  void _cnt;
  void _cd;
  const hasOpenPromo = g.picks.some(
    (p) => Boolean(p.isDailyOpenPromo || p.isTipsterWeeklyOpen),
  );
  const keepIntel = g.status !== "FT" && (hasSession || hasOpenPromo);
  const ref = g.preGame?.matchContext?.referee;
  const slimPreGame: PlatformGame["preGame"] = g.preGame
    ? {
        ...(g.preGame.isRedacted ? { isRedacted: true } : {}),
        cortexSynthesis: keepIntel ? g.preGame.cortexSynthesis : "",
        tacticalKeys: [],
        lineupStatusLabel: "",
        lineupsConfirmed60m: g.preGame.lineupsConfirmed60m,
        confirmedLineups: null,
        probableLineups: null,
        absences: keepIntel ? g.preGame.absences : [],
        moneyFlow: null,
        ...(ref ? { matchContext: { referee: ref } } : {}),
      }
    : g.preGame;
  const slimSpacetime = g.spacetime?.market
    ? { ...g.spacetime, drivers: [], value: [] }
    : null;
  const slimPicks = g.picks.map((pk) => ({
    ...pk,
    rationale: "",
    categoryLabel: "",
    bookQuotes: isLeagueHubMoneylinePick(pk) ? slimBookQuotesCap(pk.bookQuotes, 2) : undefined,
  }));
  return {
    ...rest,
    picks: slimPicks,
    preGame: slimPreGame,
    spacetime: slimSpacetime,
    markets: [],
    headToHead: [],
    factors: [],
  };
}

export async function loadLeagueHubGames(
  league: ProductLeague,
  fullAccessOverride?: boolean,
): Promise<PlatformGame[]> {
  recordRequestActivity();
  const [bundle, hasSession] = [
    getOrBuildSingleLeagueBundle(league),
    fullAccessOverride ?? (await hasAuthenticatedBetaSession()),
  ];
  const cacheMap = hasSession
    ? bundle.memberLeagueHubGamesByLeague
    : bundle.visitorLeagueHubGamesByLeague;
  const existing = cacheMap.get(league);
  if (existing) return existing.slice();
  const leagueRawGames = bundle.value.games.filter((g) => g.league === league);
  ensureGameFormsForGames(bundle, leagueRawGames);
  const dataset = hasSession ? bundle.value : getRedactedMemo(bundle).dataset;
  const games = dataset.games
    .filter((g) => g.league === league)
    .map((g) => slimGameForLeagueHub(g, hasSession));
  cacheMap.set(league, games);
  return games.slice();
}

export function loadFinishedPlatformGames(league?: ProductLeague): PlatformGame[] {
  const now = Date.now();
  const mxDay = mxDayId(now);
  const cacheKey = league ?? "__all__";
  if (datasetMemo && now - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
    const fullStamp = getPlatformDataFilesStamp();
    if (datasetMemo.stamp === fullStamp) {
      const warmStamp = `dm|${fullStamp}`;
      const warmHit = finishedGamesCache.get(cacheKey, warmStamp);
      if (warmHit) return warmHit.games;
      const filtered = datasetMemo.value.games.filter(
        (g) => g.status === "FT" && (!league || g.league === league),
      );
      finishedGamesCache.set(cacheKey, warmStamp, { at: now, games: filtered });
      return filtered;
    }
  }

  const snapStamp = league ? getSnapshotsRootStamp([league]) : getSnapshotsRootStamp();
  const cacheStamp = `${snapStamp}|${mxDay}`;
  const cached = finishedGamesCache.get(cacheKey, cacheStamp);
  if (cached && now - cached.at < DATASET_WINDOW_MS) {
    return cached.games;
  }

  const targetLeagues: readonly ProductLeague[] = league ? [league] : PRODUCT_LEAGUES;
  const envelopes: Readonly<Partial<Record<ProductLeague, SnapshotEnvelope>>> = league
    ? loadSelectedLeagueSnapshots([league])
    : loadAllActiveLeagueSnapshots();

  const inputs: RawLeagueInput[] = [];
  for (const lg of targetLeagues) {
    const data = envelopes[lg]?.data;
    if (!data || data.games.length === 0) continue;
    const ftGames = data.games.filter((g) => g.status === "FT");
    if (ftGames.length === 0) continue;
    inputs.push({
      league: data.league,
      leagueLabel: data.leagueLabel,
      leagueLogoUrl: data.logoUrl,
      sport: data.sport,
      season: data.season,
      roundLabel: data.roundLabel,
      generatedAt: data.generatedAt,
      games: ftGames,
      standings: data.standings,
      spacetime: {},
    });
  }

  const games =
    inputs.length > 0 ? buildPlatformDataset(inputs).games.map(stripPromoFlagsFromGame) : [];
  const resolvedStamp = `${league ? getSnapshotsRootStamp([league]) : getSnapshotsRootStamp()}|${mxDay}`;
  finishedGamesCache.set(cacheKey, resolvedStamp, { at: now, games });
  return games;
}

export async function loadFinishedGames(league?: string): Promise<PlatformGame[]> {
  const rawLeagueKey = league ? toProductLeagueKey(league) : undefined;
  if (league && !rawLeagueKey) return [];
  const leagueKey = rawLeagueKey ?? undefined;
  const nowMs = Date.now();
  const mxDay = mxDayId(nowMs);
  const cacheKey = leagueKey ?? "__all__";
  const snapStamp = leagueKey ? getSnapshotsRootStamp([leagueKey]) : getSnapshotsRootStamp();
  const cacheStamp = `${snapStamp}|${mxDay}`;
  const cached = finishedProjectedGamesCache.get(cacheKey, cacheStamp);
  if (cached && nowMs >= cached.at && nowMs - cached.at < DATASET_WINDOW_MS) {
    return cached.games;
  }
  const rawGames = loadFinishedPlatformGames(leagueKey);
  const projected = rawGames.map((g) =>
    projectShellGame(g, {
      keepParlayCandidates: false,
      isVisitorRedacted: true,
      nowMs,
      preserveAllFinishedPicks: true,
    }),
  );
  const resolvedStamp = `${leagueKey ? getSnapshotsRootStamp([leagueKey]) : getSnapshotsRootStamp()}|${mxDay}`;
  finishedProjectedGamesCache.set(cacheKey, resolvedStamp, { at: nowMs, games: projected });
  return projected;
}

export async function loadGameSummary(gameId: string): Promise<PlatformGame | null> {
  const hintedLeague = findLeagueForGameIdInSnapshots(gameId);
  const [bundle, hasSession] = await Promise.all([
    Promise.resolve().then(() =>
      hintedLeague ? getOrBuildSingleLeagueBundle(hintedLeague) : getDatasetMemoBundle(),
    ),
    hasAuthenticatedBetaSession(),
  ]);
  const rawGame = bundle.gamesById.get(gameId);
  if (!rawGame) return null;
  ensureGameFormsForGames(bundle, [rawGame]);
  const game = hasSession ? rawGame : getRedactedMemo(bundle).gamesById.get(gameId);
  return game
    ? {
        ...game,
        markets: [],
        headToHead: [],
        factors: [],
        parlayCandidates: undefined,
      }
    : null;
}

export function loadShellPlayerProps(options?: { fullAccess?: boolean }): PlayerPropItem[] {
  const now = Date.now();
  recordRequestActivity(now);
  if (options && options.fullAccess === false) {
    return [];
  }
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) {
    return ensureBundlePlayerProps(datasetMemo);
  }
  const cachedSelective = isPropsSelectiveMemoReusable(stamp, mxDay, now);
  if (cachedSelective) {
    return cachedSelective;
  }
  const shellIndex = readShellCalendarIndexFast();
  if (!shellIndex) {
    const bundle = getDatasetMemoBundle();
    return ensureBundlePlayerProps(bundle);
  }
  const selectedSet = new Set<ProductLeague>();
  let footballGamesCount = 0;
  let nbaGamesCount = 0;
  for (const lg of PRODUCT_LEAGUES) {
    const data = shellIndex.leagues[lg]?.data;
    if (!data || data.games.length === 0) continue;
    const upcomingCount = data.games.reduce(
      (acc, g) => (g.status !== "FT" ? acc + 1 : acc),
      0,
    );
    if (upcomingCount === 0) continue;
    if (lg === "nba" && nbaGamesCount < 24) {
      selectedSet.add(lg);
      nbaGamesCount += upcomingCount;
    } else if (data.sport === "football" && footballGamesCount < 36) {
      selectedSet.add(lg);
      footballGamesCount += upcomingCount;
    }
    if (footballGamesCount >= 36 && nbaGamesCount >= 24) break;
  }
  const selectedLeagues = PRODUCT_LEAGUES.filter((lg) => selectedSet.has(lg));
  if (selectedLeagues.length === 0) {
    const bundle = getDatasetMemoBundle();
    return ensureBundlePlayerProps(bundle);
  }
  const selectedEnvelopes = loadSelectedLeagueSnapshots(selectedLeagues);
  const partialDataset = buildPlatformDatasetFromCachedLeagues(selectedEnvelopes, selectedLeagues, now, false);
  const items = loadLeaguePlayerProps(partialDataset.games);
  const resolvedStamp = getPlatformDataFilesStamp();
  propsSelectiveMemo = {
    key: `${resolvedStamp}|${mxDay}`,
    diskStamp: diskStampWithoutSealVersions(resolvedStamp),
    selectedLeagues,
    selectedStamp: getPlatformDataFilesStamp(selectedLeagues),
    sliceKey: computePropsSliceKey(partialDataset.games),
    mxDay,
    at: now,
    items,
  };
  return items;
}



function computeCompactCatalogPromoKey(bundle: DatasetMemoBundle, game: PlatformGame): string {
  if (!bundle.openPromoGameIds.has(game.id)) return "";
  const matched = new Set<string>();
  for (const id of bundle.openPromoPickIds) {
    if (id.startsWith(`${game.id}__`) || id.startsWith(`${game.id}:`)) {
      matched.add(id);
    }
  }
  for (const pk of game.picks) {
    if (pk.isDailyOpenPromo || pk.isTipsterWeeklyOpen) {
      matched.add(pk.id);
    }
  }
  return Array.from(matched).sort().join(",");
}

function readJsonHeaderField(filePath: string, pattern: RegExp): string {
  let fd = -1;
  try {
    fd = fs.openSync(filePath, "r");
    const buf = Buffer.allocUnsafe(512);
    const bytesRead = fs.readSync(fd, buf, 0, 512, 0);
    if (bytesRead <= 0) return "";
    const match = pattern.exec(buf.toString("utf8", 0, bytesRead));
    return match?.[1] ?? "";
  } catch (err) {
    void err;
    return "";
  } finally {
    if (fd >= 0) {
      try {
        fs.closeSync(fd);
      } catch (closeErr) {
        void closeErr;
      }
    }
  }
}

function getCachedFileContentSig(
  filePath: string,
  nowMs: number,
  ttlMs: number,
  mtimeGen: number,
  headerRe?: RegExp,
): string {
  const mtimeMs = getCachedFileMtimeMsWithTtl(filePath, nowMs, ttlMs);
  if (mtimeMs <= 0) return "0";
  const cacheKey = headerRe ? `${filePath}\0h` : filePath;
  if (ttlMs > 0) {
    const cached = derivedFileSigCache.get(cacheKey);
    if (
      cached &&
      cached.mtimeMs === mtimeMs &&
      cached.mtimeGen === mtimeGen &&
      nowMs < cached.expiresAtMs
    ) {
      return cached.sig;
    }
  }
  let size = 0;
  try {
    size = fs.statSync(filePath).size;
  } catch (err) {
    void err;
    return "0";
  }
  const header = headerRe ? readJsonHeaderField(filePath, headerRe) : "";
  const sig = header ? `${size}:${header}` : String(size);
  if (ttlMs > 0) {
    if (derivedFileSigCache.size >= DERIVED_FILE_SIG_CACHE_MAX) {
      derivedFileSigCache.clear();
    }
    derivedFileSigCache.set(cacheKey, {
      mtimeMs,
      mtimeGen,
      expiresAtMs: nowMs + ttlMs,
      sig,
    });
  }
  return sig;
}

function buildCompactCatalogContentStamp(bundle: DatasetMemoBundle, game: PlatformGame): string {
  const nowMs = Date.now();
  const ttlMs = getEffectiveStampTtlMs();
  const mtimeGen = getCachedFileMtimeGeneration();
  const leagueKey = toProductLeagueKey(game.league);
  const root = resolveSnapshotsRoot();
  const dir = path.join(root, game.league);
  const shellSig = getCachedFileContentSig(
    path.join(root, "shell-index.json"),
    nowMs,
    ttlMs,
    mtimeGen,
    SHELL_BUILT_AT_HEADER_RE,
  );
  const latestSig = getCachedFileContentSig(
    path.join(dir, "latest.json"),
    nowMs,
    ttlMs,
    mtimeGen,
    SNAPSHOT_UPDATED_AT_HEADER_RE,
  );
  const injSig = getCachedFileContentSig(path.join(dir, "injuries.json"), nowMs, ttlMs, mtimeGen);
  const pulseSig = getCachedFileContentSig(
    path.join(dir, "market-pulse.json"),
    nowMs,
    ttlMs,
    mtimeGen,
  );
  const rescueSig = getCachedFileContentSig(
    path.join(dir, "causality-rescue.json"),
    nowMs,
    ttlMs,
    mtimeGen,
  );
  const sidecars = leagueKey ? getLeagueSidecarPaths(root, leagueKey) : null;
  const linesSig = getCachedFileContentSig(
    sidecars ? sidecars.lines : path.join(dir, "market-lines.json"),
    nowMs,
    ttlMs,
    mtimeGen,
  );
  const squadsSig = getCachedFileContentSig(
    sidecars ? sidecars.squads : path.join(dir, "squads.json"),
    nowMs,
    ttlMs,
    mtimeGen,
  );
  const srSig = getCachedFileContentSig(
    sidecars ? sidecars.sr : path.join(dir, "season-results.json"),
    nowMs,
    ttlMs,
    mtimeGen,
  );
  const nbaPropsSig =
    leagueKey === "nba"
      ? getCachedFileContentSig(path.join(root, "nba", "player-props.json"), nowMs, ttlMs, mtimeGen)
      : "0";
  const quotesSig = getCachedFileContentSig(
    path.resolve(root, "..", "odds_timeseries", "quotes_latest.json"),
    nowMs,
    ttlMs,
    mtimeGen,
    QUOTES_UPDATED_AT_HEADER_RE,
  );
  const outlooksSig = getCachedFileContentSig(
    resolveLiveOutlooksFilePath(),
    nowMs,
    ttlMs,
    mtimeGen,
    OUTLOOKS_UPDATED_AT_HEADER_RE,
  );
  const x12Sig = game.x12 ? `${game.x12[0]},${game.x12[1]},${game.x12[2]}` : "none";
  const promoKey = computeCompactCatalogPromoKey(bundle, game);
  return `v1|${game.league}|si:${shellSig}|lg:${latestSig}:${injSig}:${pulseSig}:${rescueSig}:${linesSig}:${squadsSig}:${srSig}|np:${nbaPropsSig}|q:${quotesSig}|o:${outlooksSig}|x:${x12Sig}|${game.status}|${promoKey}|${bundle.mxDay}`;
}

export function getCompactCatalogContentStampForTests(gameId: string): string | null {
  const bundle = getOrBuildScreenerBundle();
  const game = bundle.value.games.find((g) => g.id === gameId);
  if (game) return buildCompactCatalogContentStamp(bundle, game);
  const fastBundle = getOrBuildScreenerApiFastBundle("all");
  const fastGame = fastBundle.value.games.find((g) => g.id === gameId);
  return fastGame ? buildCompactCatalogContentStamp(fastBundle, fastGame) : null;
}

export interface DerivedCompactCatalogBuildPayload {
  readonly schemaVersion: 1;
  readonly accessMode: "member" | "visitor";
  readonly generatedAtUtc: string;
  readonly entries: Record<string, CompactCatalogDiskRecord>;
  readonly count: number;
}

export async function buildDerivedCompactCatalogPayload(
  fullAccess: boolean,
): Promise<DerivedCompactCatalogBuildPayload> {
  const mode: CompactCatalogAccessMode = fullAccess ? "m" : "v";
  const prevDisableDisk = process.env.PITCHLAB_DISABLE_DISK_CACHE;
  const prevDisableDerived = process.env.PITCHLAB_DISABLE_DERIVED_CATALOGS;
  const capture = new Map<string, CompactCatalogDiskRecord>();
  process.env.PITCHLAB_DISABLE_DISK_CACHE = "1";
  process.env.PITCHLAB_DISABLE_DERIVED_CATALOGS = "1";
  derivedCatalogCaptureMap = capture;
  derivedCatalogCaptureMode = mode;
  try {
    clearPlatformDataCachesForTests({
      preserveCompactCatalogDiskCache: true,
      preserveShellExtendDiskCache: true,
    });
    await loadServerPicksCatalogsForScreener({ fullAccess });
    loadScreenerApiPage({ fullAccess, page: 1, pageSize: 24, tab: "all" });
    loadScreenerApiPage({ fullAccess, page: 1, pageSize: 24, tab: "settled" });
    loadScreenerApiPage({ fullAccess, page: 1, pageSize: 24, tab: "upcoming" });
  } finally {
    derivedCatalogCaptureMap = null;
    derivedCatalogCaptureMode = null;
    if (prevDisableDisk === undefined) delete process.env.PITCHLAB_DISABLE_DISK_CACHE;
    else process.env.PITCHLAB_DISABLE_DISK_CACHE = prevDisableDisk;
    if (prevDisableDerived === undefined) delete process.env.PITCHLAB_DISABLE_DERIVED_CATALOGS;
    else process.env.PITCHLAB_DISABLE_DERIVED_CATALOGS = prevDisableDerived;
  }
  const entries: Record<string, CompactCatalogDiskRecord> = Object.create(null);
  const sortedIds = Array.from(capture.keys())
    .filter((id) => !FORBIDDEN_ENTRY_KEYS.has(id))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const id of sortedIds) {
    entries[id] = capture.get(id)!;
  }
  return {
    schemaVersion: 1,
    accessMode: fullAccess ? "member" : "visitor",
    generatedAtUtc: new Date().toISOString(),
    entries,
    count: sortedIds.length,
  };
}

function buildCompactCatalogStamp(bundle: DatasetMemoBundle, game: PlatformGame): string {
  const leagueKey = toProductLeagueKey(game.league);
  const root = resolveSnapshotsRoot();
  const leagueStamp = leagueKey ? getSnapshotsRootStamp([leagueKey]) : game.league;
  const dir = path.join(root, game.league);
  const linesM = getCachedFileMtimeMs(path.join(dir, "market-lines.json"));
  const squadsM = getCachedFileMtimeMs(path.join(dir, "squads.json"));
  const srM = getCachedFileMtimeMs(path.join(dir, "season-results.json"));
  const nbaPropsM = leagueKey === "nba" ? getCachedNbaPlayerPropsMtimeMs() : 0;
  const quotesM = getCachedQuotesMtimeMs();
  const outlooksM = getCachedLiveOutlooksMtimeMs();
  const promoKey = computeCompactCatalogPromoKey(bundle, game);
  return `${leagueStamp}|${linesM}|${squadsM}|${srM}|${nbaPropsM}|${quotesM}|${outlooksM}|${game.status}|${promoKey}|${bundle.mxDay}`;
}

function getOrBuildEnrichedCatalogForGame(
  bundle: DatasetMemoBundle,
  game: PlatformGame,
  fullAccess: boolean,
  compact: boolean,
  deferDiskFlush = false,
): MatchPicksCatalog {
  let sharedCompactCache: BoundedStampCache<MatchPicksCatalog> | null = null;
  let sharedCompactKey = "";
  let sharedCompactStamp = "";
  let compactMode: CompactCatalogAccessMode = fullAccess ? "m" : "v";
  let snapshotsRoot = "";
  let fullCacheMap: Map<string, MatchPicksCatalog> | null = null;

  if (compact) {
    compactMode = fullAccess ? "m" : "v";
    sharedCompactCache = fullAccess
      ? sharedMemberCompactCatalogCache
      : sharedVisitorCompactCatalogCache;
    sharedCompactKey = `${game.id}|${compactMode}`;
    sharedCompactStamp = buildCompactCatalogStamp(bundle, game);
    const existingShared = sharedCompactCache.get(sharedCompactKey, sharedCompactStamp);
    if (existingShared) return existingShared;
    snapshotsRoot = resolveSnapshotsRoot();
    const gameHasOpenPromo = bundle.openPromoGameIds.has(game.id);
    const existingDisk = readCompactCatalogFromDisk(
      snapshotsRoot,
      compactMode,
      game.id,
      game.status,
      sharedCompactStamp,
      fullAccess,
      gameHasOpenPromo,
      bundle.openPromoPickIds,
    );
    if (existingDisk) {
      sharedCompactCache.set(sharedCompactKey, sharedCompactStamp, existingDisk);
      return existingDisk;
    }
    if (process.env.PITCHLAB_DISABLE_DERIVED_CATALOGS !== "1") {
      const contentStamp = buildCompactCatalogContentStamp(bundle, game);
      const existingDerived = readDerivedCompactCatalogFromDisk(
        snapshotsRoot,
        compactMode,
        game.id,
        game.status,
        contentStamp,
        fullAccess,
        gameHasOpenPromo,
        bundle.openPromoPickIds,
      );
      if (existingDerived) {
        sharedCompactCache.set(sharedCompactKey, sharedCompactStamp, existingDerived);
        writeCompactCatalogToDisk(
          snapshotsRoot,
          compactMode,
          game.id,
          sharedCompactStamp,
          existingDerived,
          deferDiskFlush,
        );
        return existingDerived;
      }
    }
  } else {
    fullCacheMap = fullAccess
      ? bundle.memberFullCatalogByGameId
      : bundle.visitorFullCatalogByGameId;
    const existing = fullCacheMap.get(game.id);
    if (existing) return existing;
  }

  const allowFull = fullAccess || game.status === "FT";
  const hasPromo = allowFull || bundle.openPromoGameIds.has(game.id);
  const enriched = allowFull ? getOrBuildEnrichedGameMarkets(bundle, game) : null;
  const homeHistory = hasPromo
    ? loadTeamHistoryForGame(bundle, game.league, game.home.slug, 20)
    : [];
  const awayHistory = hasPromo
    ? loadTeamHistoryForGame(bundle, game.league, game.away.slug, 20)
    : [];
  const footballPlayers = allowFull ? extractFootballCandidatesForGame(game) : [];
  const nbaPlayers = allowFull ? extractNbaCandidatesForGame(game) : [];
  const gamePlayerProps =
    allowFull && game.status !== "FT" && (game.sport === "football" || game.sport === "basketball")
      ? getGamePlayerProps(bundle, game.id, game, true)
      : [];

  const catalog = buildServerMatchPicksCatalog(game, {
    fullAccess,
    markets: enriched?.markets ?? game.markets,
    v5: enriched?.v5 ?? null,
    homeHistory,
    awayHistory,
    footballPlayers,
    nbaPlayers,
    playerProps: gamePlayerProps,
    unlockedPickIds: bundle.openPromoPickIds,
    maxPicksPerFamily: compact ? 2 : 16,
    maxTotalPicks: compact ? 14 : 160,
    compact,
  });

  if (sharedCompactCache) {
    sharedCompactCache.set(sharedCompactKey, sharedCompactStamp, catalog);
    if (derivedCatalogCaptureMap && derivedCatalogCaptureMode === compactMode) {
      derivedCatalogCaptureMap.set(game.id, {
        stamp: buildCompactCatalogContentStamp(bundle, game),
        catalog,
      });
    }
    writeCompactCatalogToDisk(
      snapshotsRoot || resolveSnapshotsRoot(),
      compactMode,
      game.id,
      sharedCompactStamp,
      catalog,
      deferDiskFlush,
    );
  } else if (fullCacheMap) {
    fullCacheMap.set(game.id, catalog);
  }
  return catalog;
}

function rebuildFilteredCatalog(
  base: MatchPicksCatalog,
  picks: readonly CatalogPickItem[],
): MatchPicksCatalog {
  const familyCounts: Partial<Record<MarketFamilyId, number>> = {};
  const availableFamilies: MarketFamilyId[] = [];
  for (const item of picks) {
    const prev = familyCounts[item.family] ?? 0;
    if (prev === 0) availableFamilies.push(item.family);
    familyCounts[item.family] = prev + 1;
  }
  return {
    ...base,
    totalPicks: picks.length,
    availableFamilies,
    familyCounts,
    picks,
  };
}

const DEFAULT_SCREENER_CATALOG_MAX_GAMES = 60;
const SCREENER_INITIAL_MAX_BYTES = 180 * 1024;

function buildScreenerCatalogsRecord(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
  maxGames: number,
): Record<string, MatchPicksCatalog> {
  const horizon = upcomingPlusRecentFinished(bundle.value, 6);
  const upcomingGames = horizon.games
    .filter((g) => g.status !== "FT" && g.hasForecast !== false)
    .slice()
    .sort((a, b) => {
      const aLive = a.status === "LIVE" ? 0 : 1;
      const bLive = b.status === "LIVE" ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      return compareShellGamePriority(a, b);
    });

  const finishedGames = horizon.games
    .filter((g) => g.status === "FT" && g.hasForecast !== false)
    .slice()
    .sort((a, b) => (b.kickoffUtc || "").localeCompare(a.kickoffUtc || ""))
    .slice(0, 3);

  const capLimit = Math.max(1, maxGames);
  let targetGames: PlatformGame[];
  if (finishedGames.length > 0 && capLimit >= 4) {
    const ftQuota = Math.min(finishedGames.length, capLimit >= 8 ? 3 : 2);
    const selectedFt = finishedGames.slice(0, ftQuota);
    const headCount = Math.min(6, Math.max(1, capLimit - selectedFt.length));
    const headUpcoming = upcomingGames.slice(0, headCount);
    const tailUpcoming = upcomingGames.slice(
      headCount,
      Math.max(headCount, capLimit - selectedFt.length),
    );
    targetGames = [...headUpcoming, ...selectedFt, ...tailUpcoming].slice(0, capLimit);
  } else {
    targetGames = upcomingGames.slice(0, capLimit);
  }

  const catalogs: Record<string, MatchPicksCatalog> = {};
  let accumulatedBytes = 2;
  let includedCount = 0;

  for (const game of targetGames) {
    if (accumulatedBytes >= SCREENER_INITIAL_MAX_BYTES - 2000) {
      break;
    }
    const catalog = getOrBuildEnrichedCatalogForGame(bundle, game, fullAccess, true, true);
    const entryBytes =
      Buffer.byteLength(JSON.stringify(game.id), "utf8") +
      Buffer.byteLength(JSON.stringify(catalog), "utf8") +
      (includedCount > 0 ? 2 : 1);
    if (accumulatedBytes + entryBytes > SCREENER_INITIAL_MAX_BYTES) {
      break;
    }
    catalogs[game.id] = catalog;
    accumulatedBytes += entryBytes;
    includedCount += 1;
  }

  flushCompactCatalogDiskCache(fullAccess ? "m" : "v");
  return catalogs;
}

const MAX_SCREENER_MEMO_BUCKETS = 32;

function selectScreenerLeaguesFromShellIndex(
  shellIndex: CachedShellCalendarIndexEntry,
  nowMs: number,
  options: {
    readonly normSport: string;
    readonly includeCoreLeagues: boolean;
    readonly includeNflWhenUpcoming: boolean;
    readonly liveLimit: number;
    readonly upcomingLimit: number;
    readonly finishedLimit: number;
  },
): ProductLeague[] {
  const selectedSet = new Set<ProductLeague>();
  let promoCandidatesAdded = 0;
  const liveCandidates: Array<{ readonly league: ProductLeague; readonly kickoffUtc: string }> = [];
  const upcomingCandidates: Array<{ readonly league: ProductLeague; readonly kickoffUtc: string }> = [];
  const finishedCandidates: Array<{ readonly league: ProductLeague; readonly kickoffUtc: string }> = [];

  for (const lg of PRODUCT_LEAGUES) {
    const data = shellIndex.leagues[lg]?.data;
    if (!data || data.games.length === 0) continue;
    if (options.normSport && data.sport.toLowerCase() !== options.normSport) continue;

    let hasUpcoming = false;
    let hasLive = false;
    let hasFinished = false;
    for (const g of eligibleCalendarGames(data, nowMs)) {
      if (g.status === "FT") {
        if (g.hasForecast !== false) {
          hasFinished = true;
          finishedCandidates.push({ league: lg, kickoffUtc: g.kickoffUtc || "" });
        }
        continue;
      }
      hasUpcoming = true;
      if (g.hasForecast === false) continue;
      if (g.status === "LIVE") {
        hasLive = true;
        liveCandidates.push({ league: lg, kickoffUtc: g.kickoffUtc || "" });
      } else {
        upcomingCandidates.push({ league: lg, kickoffUtc: g.kickoffUtc || "" });
      }
    }

    if (
      options.includeCoreLeagues &&
      CORE_SHELL_LEAGUES.has(lg) &&
      (hasUpcoming || hasLive || hasFinished)
    ) {
      selectedSet.add(lg);
    }
    if (hasUpcoming && promoCandidatesAdded < 3) {
      selectedSet.add(lg);
      promoCandidatesAdded += 1;
    }
    if (options.includeNflWhenUpcoming && lg === "nfl" && hasUpcoming) {
      selectedSet.add(lg);
    }
  }

  liveCandidates.sort((a, b) =>
    compareLeagueKickoffPriority(a.league, a.kickoffUtc, b.league, b.kickoffUtc),
  );
  for (const item of liveCandidates.slice(0, options.liveLimit)) {
    selectedSet.add(item.league);
  }
  upcomingCandidates.sort((a, b) =>
    compareLeagueKickoffPriority(a.league, a.kickoffUtc, b.league, b.kickoffUtc),
  );
  for (const item of upcomingCandidates.slice(0, options.upcomingLimit)) {
    selectedSet.add(item.league);
  }
  finishedCandidates.sort((a, b) => b.kickoffUtc.localeCompare(a.kickoffUtc));
  for (const item of finishedCandidates.slice(0, options.finishedLimit)) {
    selectedSet.add(item.league);
  }

  return PRODUCT_LEAGUES.filter((lg) => selectedSet.has(lg));
}

function buildScreenerSelectiveBundle(
  selectedLeagues: readonly ProductLeague[],
  nowMs: number,
  mxDay: string,
  resolveStamp: () => string,
): DatasetMemoBundle {
  const selectedEnvelopes = loadSelectedLeagueSnapshots(selectedLeagues);
  const rawSelected = buildPlatformDatasetFromCachedLeagues(selectedEnvelopes, selectedLeagues, nowMs, true);
  const value: PlatformDataset = {
    ...rawSelected,
    serverNowUtc: new Date(nowMs).toISOString(),
    leagues: [],
    teams: [],
    playerProps: [],
  };
  return createDatasetMemoBundle({
    value,
    stamp: resolveStamp(),
    mxDay,
    isFullDataset: false,
    envelopesByLeague: selectedEnvelopes,
    at: nowMs,
  });
}

function getOrBuildScreenerBundle(): DatasetMemoBundle {
  const now = Date.now();
  const stamp = getPlatformDataFilesStamp();
  const mxDay = mxDayId(now);
  if (isDatasetMemoFresh(datasetMemo, now, stamp, mxDay)) {
    return datasetMemo;
  }
  if (isDatasetMemoFresh(screenerSelectiveBundleMemo, now, stamp, mxDay)) {
    return screenerSelectiveBundleMemo;
  }
  const shellIndex = readShellCalendarIndexFast();
  if (!shellIndex) {
    return getDatasetMemoBundle();
  }

  const selectedLeagues = selectScreenerLeaguesFromShellIndex(shellIndex, now, {
    normSport: "",
    includeCoreLeagues: false,
    includeNflWhenUpcoming: true,
    liveLimit: 10,
    upcomingLimit: 12,
    finishedLimit: 4,
  });
  if (selectedLeagues.length === 0) {
    return getDatasetMemoBundle();
  }

  screenerSelectiveBundleMemo = buildScreenerSelectiveBundle(selectedLeagues, now, mxDay, () =>
    getPlatformDataFilesStamp(),
  );
  return screenerSelectiveBundleMemo;
}

export async function loadServerPicksCatalogsForScreener(options?: {
  readonly fullAccess?: boolean;
  readonly maxGames?: number;
}): Promise<Record<string, MatchPicksCatalog>> {
  const bundle = getOrBuildScreenerBundle();
  const fullAccess = options?.fullAccess ?? (await hasAuthenticatedBetaSession());
  const rawMax = options?.maxGames;
  const effectiveMaxGames =
    typeof rawMax === "number" && Number.isFinite(rawMax)
      ? Math.max(1, Math.floor(rawMax))
      : DEFAULT_SCREENER_CATALOG_MAX_GAMES;
  const cacheMap = fullAccess
    ? bundle.screenerMemberCatalogsByMaxGames
    : bundle.screenerVisitorCatalogsByMaxGames;
  const existing = cacheMap.get(effectiveMaxGames);
  if (existing) return existing;

  const built = buildScreenerCatalogsRecord(bundle, fullAccess, effectiveMaxGames);
  if (cacheMap.size >= MAX_SCREENER_MEMO_BUCKETS) {
    const oldestKey = cacheMap.keys().next().value;
    if (oldestKey !== undefined) {
      cacheMap.delete(oldestKey);
    }
  }
  cacheMap.set(effectiveMaxGames, built);
  return built;
}

function buildScreenerEntryFromGame(
  bundle: DatasetMemoBundle,
  game: PlatformGame,
  fullAccess: boolean,
  deferDiskFlush = false,
): ScreenerCachedEntry | null {
  const catalog = getOrBuildEnrichedCatalogForGame(bundle, game, fullAccess, true, deferDiskFlush);
  if (catalog.picks.length === 0) return null;
  return {
    game,
    catalog,
    gameSearchToken: normalizeSearchToken(
      `${game.home.name} ${game.home.shortName} ${game.away.name} ${game.away.shortName} ${game.leagueLabel}`,
    ),
    unlockedPickTokens: null,
  };
}

function getUnlockedPickTokens(entry: ScreenerCachedEntry): readonly string[] {
  if (entry.unlockedPickTokens !== null) {
    return entry.unlockedPickTokens;
  }
  const tokens = entry.catalog.picks.map((pk) =>
    pk.isRedacted
      ? ""
      : normalizeSearchToken(`${pk.label} ${pk.familyLabel} ${pk.playerMeta?.playerName ?? ""}`),
  );
  entry.unlockedPickTokens = tokens;
  return tokens;
}

function getOrBuildScreenerApiFastBundle(
  sportFilter?: string,
  _tabFilter?: ScreenerTabFilter,
): DatasetMemoBundle {
  void _tabFilter;
  const now = Date.now();
  const mxDay = mxDayId(now);
  if (datasetMemo && now - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
    const fullStamp = getPlatformDataFilesStamp();
    if (datasetMemo.stamp === fullStamp) {
      return datasetMemo;
    }
  }

  const shellIndex = readShellCalendarIndexFast();
  if (!shellIndex) {
    return getDatasetMemoBundle();
  }

  const normSport =
    sportFilter && sportFilter !== "all" && sportFilter !== "todos"
      ? sportFilter.trim().toLowerCase()
      : "";
  const scopeKey = normSport || "all";
  const selectionStamp = `${shellIndex.root}|${shellIndex.mtime}|${mxDay}`;
  let selectedLeagues = screenerSelectedLeaguesCache.get(scopeKey, selectionStamp);

  if (!selectedLeagues) {
    selectedLeagues = selectScreenerLeaguesFromShellIndex(shellIndex, now, {
      normSport,
      includeCoreLeagues: true,
      includeNflWhenUpcoming: !normSport,
      liveLimit: 12,
      upcomingLimit: 18,
      finishedLimit: 16,
    });
    screenerSelectedLeaguesCache.set(scopeKey, selectionStamp, selectedLeagues);
  }

  if (selectedLeagues.length === 0) {
    return getDatasetMemoBundle();
  }

  const stamp = `${getPlatformDataFilesStamp(selectedLeagues)}|${mxDay}`;
  const cached = screenerApiFastBundleCache.get(scopeKey, stamp);
  if (cached && now - cached.at < DATASET_WINDOW_MS) {
    return cached;
  }

  const leaguesForStamp = selectedLeagues;
  const built = buildScreenerSelectiveBundle(
    leaguesForStamp,
    now,
    mxDay,
    () => `${getPlatformDataFilesStamp(leaguesForStamp)}|${mxDay}`,
  );
  screenerApiFastBundleCache.set(scopeKey, built.stamp, built);
  scheduleBackgroundFullDatasetWarmup();
  return built;
}

function getOrBuildScreenerBaseIndex(
  bundle: DatasetMemoBundle,
  fullAccess: boolean,
): ScreenerBaseIndex {
  const existing = fullAccess ? bundle.screenerBaseIndexMember : bundle.screenerBaseIndexVisitor;
  if (existing) return existing;

  const isSingleLeague = Object.keys(bundle.envelopesByLeague).length <= 1;
  const maxFinishedGames = isSingleLeague ? 24 : bundle.isFullDataset ? 18 : 12;
  const maxUpcomingGames = isSingleLeague ? 64 : bundle.isFullDataset ? 64 : 36;
  const horizonGames = upcomingPlusRecentFinished(bundle.value, maxFinishedGames)
    .games.filter((g) => g.status === "FT" || g.hasForecast !== false);

  const liveGames: PlatformGame[] = [];
  const upcomingGames: PlatformGame[] = [];
  const finishedGames: PlatformGame[] = [];
  for (const g of horizonGames) {
    if (g.status === "LIVE") liveGames.push(g);
    else if (g.status === "FT") finishedGames.push(g);
    else upcomingGames.push(g);
  }
  liveGames.sort(compareShellGamePriority);
  upcomingGames.sort(compareShellGamePriority);
  finishedGames.sort((a, b) => (b.kickoffUtc || "").localeCompare(a.kickoffUtc || ""));

  const selectedUpcoming: PlatformGame[] = [];
  const selectedIds = new Set<string>();
  const perLeagueSeen = new Map<string, number>();
  for (const g of upcomingGames) {
    if (selectedUpcoming.length >= maxUpcomingGames) break;
    const count = perLeagueSeen.get(g.league) ?? 0;
    if (count === 0) {
      selectedUpcoming.push(g);
      selectedIds.add(g.id);
      perLeagueSeen.set(g.league, 1);
    }
  }
  for (const g of upcomingGames) {
    if (selectedUpcoming.length >= maxUpcomingGames) break;
    if (selectedIds.has(g.id)) continue;
    selectedUpcoming.push(g);
    selectedIds.add(g.id);
  }
  selectedUpcoming.sort(compareShellGamePriority);

  const baseGames = [
    ...liveGames,
    ...selectedUpcoming,
    ...finishedGames.slice(0, maxFinishedGames),
  ];

  const entries: ScreenerCachedEntry[] = [];
  const potdPool: CatalogPickItem[] = [];
  for (const game of baseGames) {
    const entry = buildScreenerEntryFromGame(bundle, game, fullAccess, true);
    if (!entry) continue;
    entries.push(entry);
    if (game.status !== "FT") {
      for (const pk of entry.catalog.picks) {
        if (!pk.isRedacted && pk.recommendationTier !== "trivial_odds") {
          potdPool.push(pk);
        }
      }
    }
  }
  flushCompactCatalogDiskCache(fullAccess ? "m" : "v");

  const built: ScreenerBaseIndex = {
    entries,
    unfilteredPicksOfTheDay: selectPicksOfTheDay(potdPool, 3),
  };
  if (fullAccess) {
    bundle.screenerBaseIndexMember = built;
  } else {
    bundle.screenerBaseIndexVisitor = built;
  }
  return built;
}

function screenerPickEffectiveOdds(pk: CatalogPickItem): number {
  if (pk.pricing.marketDecimal !== null && Number.isFinite(pk.pricing.marketDecimal)) {
    return pk.pricing.marketDecimal;
  }
  return pk.pricing.fairOdds;
}

function screenerPickMatchesBand(p: number, band: ScreenerBandFilter): boolean {
  if (band === "all") return true;
  if (band === "alta") return p >= 0.7;
  if (band === "media") return p >= 0.55 && p < 0.7;
  return p < 0.55;
}

function screenerPickMatchesFamily(
  pk: CatalogPickItem,
  familyFilter: string | undefined,
): boolean {
  if (!familyFilter || familyFilter === "all") return true;
  const f = familyFilter.toLowerCase();
  if (pk.family.toLowerCase() === f) return true;
  if (catalogCategoryToLegacyFilter(pk.category, pk.sport) === f) return true;
  if (f === "ambos") return pk.category === "ambos_porteria";
  if (f === "conteos") return pk.category === "conteos_arbitro";
  if (f === "corners") return pk.family.toLowerCase().includes("corner");
  if (f === "tarjetas") {
    return pk.family.toLowerCase().includes("card") || pk.family.toLowerCase().includes("yellow");
  }
  return false;
}

function screenerEntrySortValue(
  catalog: MatchPicksCatalog,
  game: PlatformGame,
  sort: ScreenerSortFilter,
): number {
  const best = catalog.picks[0];
  if (!best) return -1;
  if (sort === "hora") {
    const ms = Date.parse(game.kickoffUtc);
    return Number.isFinite(ms) ? -ms : 0;
  }
  if (sort === "p") {
    return Math.max(...catalog.picks.map((pk) => pk.pricing.p));
  }
  if (sort === "ev") {
    return Math.max(...catalog.picks.map((pk) => pk.pricing.evPct ?? -999));
  }
  if (sort === "momio") {
    return Math.max(...catalog.picks.map((pk) => screenerPickEffectiveOdds(pk)));
  }
  if (sort === "movimiento") {
    let bestMove = -999;
    for (const pk of catalog.picks) {
      const dec = pk.pricing.marketDecimal;
      const move = pk.pricing.evPct ?? -999;
      const score = dec !== null && dec > 1 ? move + 100 : move;
      if (score > bestMove) bestMove = score;
    }
    return bestMove;
  }
  if (sort === "relevancia") {
    return Math.max(
      ...catalog.picks.map(
        (pk) =>
          pk.pricing.p * 0.55 +
          Math.min(1, Math.log(Math.max(1.01, screenerPickEffectiveOdds(pk)) + 0.5) / 2.5) * 0.25 +
          Math.max(0, (pk.pricing.edgePts ?? 0) / 100) * 0.2,
      ),
    );
  }
  return Math.max(...catalog.picks.map((pk) => pk.recommendationScore ?? 0));
}

export interface ScreenerApiQueryParams {
  readonly fullAccess: boolean;
  readonly page?: number;
  readonly pageSize?: number;
  readonly sport?: string;
  readonly league?: string;
  readonly gameId?: string;
  readonly tab?: ScreenerTabFilter;
  readonly day?: string;
  readonly minOdds?: number;
  readonly maxOdds?: number;
  readonly sort?: ScreenerSortFilter;
  readonly band?: ScreenerBandFilter;
  readonly family?: string;
  readonly pickType?: ScreenerPickTypeFilter;
  readonly onlyPositiveEdge?: boolean;
  readonly onlyRecommended?: boolean;
  readonly includeTrivial?: boolean;
  readonly q?: string;
}

function resolveScreenerActiveBundle(
  params: ScreenerApiQueryParams,
): {
  readonly bundle: DatasetMemoBundle;
  readonly gameIdFilter: string | undefined;
} {
  const gameIdFilter = params.gameId?.trim() || undefined;
  if (gameIdFilter) {
    const hintedLeague = findLeagueForGameIdInSnapshots(gameIdFilter);
    return {
      bundle: hintedLeague
        ? getOrBuildSingleLeagueBundle(hintedLeague)
        : getDatasetMemoBundle(),
      gameIdFilter,
    };
  }
  const leagueFilter = params.league?.trim().toLowerCase();
  const leagueKey =
    leagueFilter && leagueFilter !== "all" && leagueFilter !== "todas"
      ? toProductLeagueKey(leagueFilter)
      : null;
  if (leagueKey) {
    return {
      bundle: getOrBuildSingleLeagueBundle(leagueKey),
      gameIdFilter: undefined,
    };
  }
  const sportFilter = params.sport?.trim().toLowerCase();
  return {
    bundle: getOrBuildScreenerApiFastBundle(sportFilter, params.tab),
    gameIdFilter: undefined,
  };
}

function buildScreenerWireCacheKey(params: ScreenerApiQueryParams, todayStr: string): string {
  const page =
    typeof params.page === "number" && Number.isFinite(params.page) && params.page >= 1
      ? Math.floor(params.page)
      : 1;
  const pageSize =
    typeof params.pageSize === "number" &&
    Number.isFinite(params.pageSize) &&
    params.pageSize >= 1
      ? Math.min(MAX_SCREENER_PAGE_SIZE, Math.floor(params.pageSize))
      : DEFAULT_SCREENER_PAGE_SIZE;
  const qNorm = params.q ? normalizeSearchToken(params.q) : "";
  return [
    params.fullAccess ? "1" : "0",
    page,
    pageSize,
    params.sport?.trim().toLowerCase() ?? "",
    params.league?.trim().toLowerCase() ?? "",
    params.gameId?.trim() ?? "",
    params.tab ?? "all",
    params.day?.trim().toLowerCase() ?? "all",
    typeof params.minOdds === "number" && Number.isFinite(params.minOdds) ? params.minOdds : "",
    typeof params.maxOdds === "number" && Number.isFinite(params.maxOdds) ? params.maxOdds : "",
    params.sort ?? "recomendados",
    params.band ?? "all",
    params.family?.trim().toLowerCase() ?? "",
    params.pickType ?? "all",
    params.onlyPositiveEdge === true ? "1" : "0",
    params.onlyRecommended === true ? "1" : "0",
    params.includeTrivial === true ? "1" : "0",
    qNorm,
    todayStr,
  ].join("|");
}

function loadScreenerApiPageWithBundle(
  params: ScreenerApiQueryParams,
  activeBundle: DatasetMemoBundle,
  gameIdFilter: string | undefined,
  nowMs: number,
  todayStr: string,
): ScreenerExtendedApiResponse {
  const page =
    typeof params.page === "number" && Number.isFinite(params.page) && params.page >= 1
      ? Math.floor(params.page)
      : 1;
  const pageSize =
    typeof params.pageSize === "number" && Number.isFinite(params.pageSize) && params.pageSize >= 1
      ? Math.min(MAX_SCREENER_PAGE_SIZE, Math.floor(params.pageSize))
      : DEFAULT_SCREENER_PAGE_SIZE;

  const sportFilter = params.sport?.trim().toLowerCase();
  const leagueFilter = params.league?.trim().toLowerCase();
  const qNorm = params.q ? normalizeSearchToken(params.q) : "";
  const includeTrivial = params.includeTrivial === true;
  const onlyRecommended = params.onlyRecommended === true;
  const onlyPositiveEdge = params.onlyPositiveEdge === true;
  const tabFilter: ScreenerTabFilter = params.tab ?? "all";
  const dayFilter = params.day?.trim().toLowerCase() ?? "all";
  const sortFilter: ScreenerSortFilter = params.sort ?? "recomendados";
  const bandFilter: ScreenerBandFilter = params.band ?? "all";
  const familyFilter = params.family?.trim().toLowerCase();
  const pickTypeFilter: ScreenerPickTypeFilter = params.pickType ?? "all";
  const hasMinOdds = typeof params.minOdds === "number" && Number.isFinite(params.minOdds);
  const hasMaxOdds = typeof params.maxOdds === "number" && Number.isFinite(params.maxOdds);
  const minOddsVal = hasMinOdds ? params.minOdds! : 1.01;
  const maxOddsVal = hasMaxOdds ? params.maxOdds! : Number.POSITIVE_INFINITY;
  const plus2DaysStr = mxDayId(nowMs + 2 * 86_400_000);

  let entries: readonly ScreenerCachedEntry[];
  let cachedUnfilteredPotd: readonly CatalogPickItem[] | null = null;

  if (gameIdFilter) {
    const targetGame = activeBundle.gamesById.get(gameIdFilter);
    if (!targetGame) {
      entries = [];
    } else {
      const builtEntry = buildScreenerEntryFromGame(activeBundle, targetGame, params.fullAccess);
      entries = builtEntry ? [builtEntry] : [];
    }
  } else {
    const baseIndex = getOrBuildScreenerBaseIndex(activeBundle, params.fullAccess);
    entries = baseIndex.entries;
    if (
      (!sportFilter || sportFilter === "all" || sportFilter === "todos") &&
      (!leagueFilter || leagueFilter === "all" || leagueFilter === "todas") &&
      !includeTrivial &&
      !onlyRecommended &&
      !onlyPositiveEdge &&
      bandFilter === "all" &&
      (!familyFilter || familyFilter === "all") &&
      pickTypeFilter === "all" &&
      !hasMinOdds &&
      !hasMaxOdds &&
      qNorm.length === 0
    ) {
      cachedUnfilteredPotd = baseIndex.unfilteredPicksOfTheDay;
    }
  }

  const matchedEntries: Array<{ readonly game: PlatformGame; readonly catalog: MatchPicksCatalog }> = [];
  const potdPool: CatalogPickItem[] = [];
  const tabCounts = { upcoming: 0, live: 0, settled: 0 };
  const leagueFacetMap = new Map<
    string,
    { league: string; label: string; sport: PlatformSport; count: number }
  >();
  let totalMatchedPicks = 0;

  for (const entry of entries) {
    const { game, catalog: rawCatalog } = entry;
    const entryBucket: "upcoming" | "live" | "settled" =
      game.status === "FT" ? "settled" : game.status === "LIVE" ? "live" : "upcoming";

    if (entryBucket === "live") {
      tabCounts.live += rawCatalog.picks.length;
    } else if (entryBucket === "settled") {
      tabCounts.settled += rawCatalog.picks.length;
    } else {
      for (const pk of rawCatalog.picks) {
        if (!onlyRecommended || pk.isRecommendedByModel !== false) {
          tabCounts.upcoming += 1;
        }
      }
    }

    if (tabFilter !== "all" && entryBucket !== tabFilter) continue;

    if (dayFilter !== "all" && entryBucket === "upcoming") {
      if (dayFilter === "today" && game.dayId !== todayStr) continue;
      if (dayFilter === "next48h" && (game.dayId < todayStr || game.dayId > plus2DaysStr)) continue;
      if (/^\d{4}-\d{2}-\d{2}$/.test(dayFilter) && game.dayId !== dayFilter) continue;
    }

    if (sportFilter && sportFilter !== "all" && sportFilter !== "todos") {
      if (game.sport.toLowerCase() !== sportFilter) continue;
    }

    const facetPrev = leagueFacetMap.get(game.league);
    if (facetPrev) {
      facetPrev.count += rawCatalog.picks.length;
    } else {
      leagueFacetMap.set(game.league, {
        league: game.league,
        label: game.leagueLabel,
        sport: game.sport,
        count: rawCatalog.picks.length,
      });
    }

    if (leagueFilter && leagueFilter !== "all" && leagueFilter !== "todas") {
      if (game.league.toLowerCase() !== leagueFilter) continue;
    }

    const gameMatchesQ = qNorm.length === 0 || entry.gameSearchToken.includes(qNorm);

    const canFastPass =
      gameMatchesQ &&
      includeTrivial &&
      !onlyRecommended &&
      !onlyPositiveEdge &&
      bandFilter === "all" &&
      (!familyFilter || familyFilter === "all") &&
      pickTypeFilter === "all" &&
      !hasMinOdds &&
      !hasMaxOdds;

    let filteredPicks: readonly CatalogPickItem[];
    if (canFastPass) {
      filteredPicks = rawCatalog.picks;
    } else {
      const subset: CatalogPickItem[] = [];
      let pickTokens: readonly string[] | null = null;
      for (let i = 0; i < rawCatalog.picks.length; i += 1) {
        const pk = rawCatalog.picks[i]!;
        if (pk.isRedacted) {
          if (
            gameMatchesQ &&
            !hasMinOdds &&
            !hasMaxOdds &&
            !onlyPositiveEdge &&
            bandFilter === "all" &&
            pickTypeFilter === "all" &&
            (!familyFilter || familyFilter === "all")
          ) {
            subset.push(pk);
          }
          continue;
        }
        if (pk.gameStatus !== "FT") {
          if (!includeTrivial && pk.recommendationTier === "trivial_odds") {
            continue;
          }
          if (onlyRecommended && pk.isRecommendedByModel !== true) {
            continue;
          }
        }
        if (!screenerPickMatchesBand(pk.pricing.p, bandFilter)) continue;
        if (!screenerPickMatchesFamily(pk, familyFilter)) continue;
        if (pickTypeFilter === "player" && !pk.playerMeta) continue;
        if (pickTypeFilter === "team_match" && Boolean(pk.playerMeta)) continue;
        if (onlyPositiveEdge) {
          const ev = pk.pricing.evPct;
          const edge = pk.pricing.edgePts;
          if ((ev === null || ev <= 0) && (edge === null || edge <= 0)) {
            continue;
          }
        }
        if (hasMinOdds || hasMaxOdds) {
          const effectiveDec = screenerPickEffectiveOdds(pk);
          if (hasMinOdds && effectiveDec < minOddsVal - 0.001) continue;
          if (hasMaxOdds && effectiveDec > maxOddsVal + 0.001) continue;
        }
        if (!gameMatchesQ) {
          pickTokens ??= getUnlockedPickTokens(entry);
          if (!(pickTokens[i] ?? "").includes(qNorm)) {
            continue;
          }
        }
        subset.push(pk);
      }
      filteredPicks = subset;
    }

    if (filteredPicks.length === 0) continue;

    const finalCatalog =
      filteredPicks.length === rawCatalog.picks.length
        ? rawCatalog
        : rebuildFilteredCatalog(rawCatalog, filteredPicks);

    matchedEntries.push({ game, catalog: finalCatalog });
    totalMatchedPicks += finalCatalog.picks.length;

    if (!cachedUnfilteredPotd && game.status !== "FT") {
      for (const pk of finalCatalog.picks) {
        if (!pk.isRedacted) potdPool.push(pk);
      }
    }
  }

  if (tabFilter === "settled") {
    matchedEntries.sort((a, b) =>
      (b.game.kickoffUtc || "").localeCompare(a.game.kickoffUtc || ""),
    );
  } else if (sortFilter !== "recomendados" || tabFilter !== "all") {
    matchedEntries.sort((a, b) => {
      if (tabFilter === "all") {
        const aRank = a.game.status === "LIVE" ? 0 : a.game.status === "NS" ? 1 : 2;
        const bRank = b.game.status === "LIVE" ? 0 : b.game.status === "NS" ? 1 : 2;
        if (aRank !== bRank) return aRank - bRank;
        if (aRank === 2) {
          return (b.game.kickoffUtc || "").localeCompare(a.game.kickoffUtc || "");
        }
      }
      return (
        screenerEntrySortValue(b.catalog, b.game, sortFilter) -
        screenerEntrySortValue(a.catalog, a.game, sortFilter)
      );
    });
  }

  const totalMatchedGames = matchedEntries.length;
  const start = (page - 1) * pageSize;
  const slice = matchedEntries.slice(start, start + pageSize);
  const catalogs: Record<string, MatchPicksCatalog> = {};
  const games: Record<string, PlatformGame> = {};
  const redactedGamesById = params.fullAccess ? null : getRedactedMemo(activeBundle).gamesById;

  const forbiddenLogoRe = /scoutpicks|sofascore|bzzoiro|espn|poisson|dixon/i;
  const cleanLogoUrl = (url: string | undefined): string | undefined => {
    if (!url || forbiddenLogoRe.test(url)) return undefined;
    if (FORBIDDEN_PROVIDER_TOKENS.some((tok) => url.toLowerCase().includes(tok))) return undefined;
    return url;
  };

  const evidenceWindowPriority = (win: string): number => {
    if (win === "home_away" || win === "home" || win === "away") return 0;
    if (win === "l5") return 1;
    if (win === "l10") return 2;
    if (win === "h2h") return 3;
    if (win === "l20") return 4;
    return 5;
  };
  const slimCatalogPickForApi = (item: CatalogPickItem): CatalogPickItem => {
    if (item.isRedacted) {
      return {
        ...item,
        evidence: {
          windows: [],
          xgSignal: null,
          refereeSignal: null,
          bullets: [],
          avgObservedRatePct: null,
        },
        bookQuotes: undefined,
      };
    }
    const rawWindows = item.evidence.windows;
    const keptWindows =
      rawWindows.length <= 3
        ? rawWindows
        : rawWindows
            .slice()
            .sort((a, b) => evidenceWindowPriority(a.window) - evidenceWindowPriority(b.window))
            .slice(0, 3);
    let remaining = Math.max(0, 3 - keptWindows.length);
    const keptXg = remaining > 0 ? item.evidence.xgSignal : null;
    if (keptXg) remaining -= 1;
    const keptRef = remaining > 0 ? item.evidence.refereeSignal : null;
    if (keptRef) remaining -= 1;
    const keptBullets = remaining > 0 ? item.evidence.bullets.slice(0, remaining) : [];
    const nextQuotes = slimBookQuotesCap(item.bookQuotes, 2);
    return {
      ...item,
      evidence: {
        windows: keptWindows,
        xgSignal: keptXg,
        refereeSignal: keptRef,
        bullets: keptBullets,
        avgObservedRatePct: item.evidence.avgObservedRatePct,
      },
      ...(nextQuotes !== undefined ? { bookQuotes: nextQuotes } : {}),
    };
  };

  for (const entry of slice) {
    catalogs[entry.game.id] = {
      ...entry.catalog,
      picks: entry.catalog.picks.map(slimCatalogPickForApi),
    };
    const rawSafeGame = redactedGamesById
      ? (redactedGamesById.get(entry.game.id) ?? entry.game)
      : entry.game;
    const projectedGame = projectShellGame(rawSafeGame, {
      keepParlayCandidates: false,
      isVisitorRedacted: !params.fullAccess && rawSafeGame.status !== "FT",
      nowMs,
    });
    const safeHomeLogo = cleanLogoUrl(projectedGame.home.logoUrl);
    const safeAwayLogo = cleanLogoUrl(projectedGame.away.logoUrl);
    const safeLeagueLogo = cleanLogoUrl(projectedGame.leagueLogoUrl);
    games[entry.game.id] = {
      ...projectedGame,
      leagueLogoUrl: safeLeagueLogo,
      home: {
        ...projectedGame.home,
        logoUrl: safeHomeLogo,
      },
      away: {
        ...projectedGame.away,
        logoUrl: safeAwayLogo,
      },
      picks: [],
    };
  }

  const picksOfTheDay = (cachedUnfilteredPotd ?? selectPicksOfTheDay(potdPool, 3)).map(
    slimCatalogPickForApi,
  );
  const leagueFacets = Array.from(leagueFacetMap.values());

  return {
    ok: true,
    generatedAtUtc: new Date(nowMs).toISOString(),
    fullAccess: params.fullAccess,
    totalMatchedGames,
    totalMatchedPicks,
    page,
    pageSize,
    hasMore: start + slice.length < totalMatchedGames,
    picksOfTheDay,
    catalogs,
    tabCounts,
    leagueFacets,
    games,
  };
}

export function loadScreenerApiPage(params: ScreenerApiQueryParams): ScreenerExtendedApiResponse {
  const nowMs = Date.now();
  const todayStr = mxDayId(nowMs);
  const { bundle, gameIdFilter } = resolveScreenerActiveBundle(params);
  return loadScreenerApiPageWithBundle(params, bundle, gameIdFilter, nowMs, todayStr);
}

export function loadScreenerApiSerializedJson(params: ScreenerApiQueryParams): string {
  const nowMs = Date.now();
  const todayStr = mxDayId(nowMs);
  const { bundle, gameIdFilter } = resolveScreenerActiveBundle(params);
  const cacheKey = buildScreenerWireCacheKey(params, todayStr);
  const cacheStamp = `${bundle.stamp}|${bundle.isFullDataset ? "full" : "fast"}`;
  const cached = screenerApiWireCache.get(cacheKey, cacheStamp);
  if (cached) {
    return cached.json;
  }
  const payload = loadScreenerApiPageWithBundle(params, bundle, gameIdFilter, nowMs, todayStr);
  const json = JSON.stringify(payload);
  const bytes = encodeUtf8Bytes(json);
  screenerApiWireCache.set(cacheKey, cacheStamp, { json, bytes });
  return json;
}

export function loadScreenerApiSerializedBuffer(
  params: ScreenerApiQueryParams,
): Uint8Array<ArrayBuffer> {
  const nowMs = Date.now();
  recordRequestActivity(nowMs);
  const todayStr = mxDayId(nowMs);
  const { bundle, gameIdFilter } = resolveScreenerActiveBundle(params);
  const cacheKey = buildScreenerWireCacheKey(params, todayStr);
  const cacheStamp = `${bundle.stamp}|${bundle.isFullDataset ? "full" : "fast"}`;
  const cached = screenerApiWireCache.get(cacheKey, cacheStamp);
  if (cached) {
    return cached.bytes;
  }
  const payload = loadScreenerApiPageWithBundle(params, bundle, gameIdFilter, nowMs, todayStr);
  const json = JSON.stringify(payload);
  const bytes = encodeUtf8Bytes(json);
  screenerApiWireCache.set(cacheKey, cacheStamp, { json, bytes });
  return bytes;
}

function buildPlayerLabBars(
  league: string,
  leagueLabel: string,
  teamSlug: string,
  playerName: string,
  sport: PlatformGame["sport"],
  statKey: string,
): readonly PickLabMatchBar[] {
  const squads = loadCachedLeagueSquads(league);
  const teamEntry = findSquadTeamEntry(squads, teamSlug);
  if (!teamEntry) return [];
  const normPlayer = normalizeSearchToken(playerName);
  const matchedPlayer = teamEntry.players.find(
    (p) => normalizeSearchToken(p.name) === normPlayer || p.slug === normPlayer.replace(/\s+/g, "-"),
  );
  if (!matchedPlayer?.recentGames || matchedPlayer.recentGames.length === 0) return [];

  return playerRecentGamesToLabBars({ player: matchedPlayer, sport, statKey, leagueLabel });
}

function resolveBundleForGameId(gameId: string): DatasetMemoBundle {
  const now = Date.now();
  const mxDay = mxDayId(now);
  if (datasetMemo && now - datasetMemo.at < DATASET_WINDOW_MS && datasetMemo.mxDay === mxDay) {
    const fullStamp = getPlatformDataFilesStamp();
    if (datasetMemo.stamp === fullStamp && datasetMemo.gamesById.has(gameId)) {
      return datasetMemo;
    }
  }
  const hintedLeague = findLeagueForGameIdInSnapshots(gameId);
  if (hintedLeague) {
    const singleBundle = getOrBuildSingleLeagueBundle(hintedLeague);
    if (singleBundle.gamesById.has(gameId)) {
      return singleBundle;
    }
  }
  return getDatasetMemoBundle();
}

function extractGameIdPrefixFromPickId(pickId: string): string | null {
  const catIdx = pickId.indexOf("__cat__");
  if (catIdx > 0) return pickId.slice(0, catIdx);
  const sepIdx = pickId.indexOf("__");
  if (sepIdx > 0) return pickId.slice(0, sepIdx);
  return null;
}

function findGameForPickId(bundle: DatasetMemoBundle, pickId: string): PlatformGame | null {
  const prefix = extractGameIdPrefixFromPickId(pickId);
  if (prefix) {
    const direct = bundle.gamesById.get(prefix);
    if (direct) return direct;
  }
  for (const g of bundle.value.games) {
    if (g.picks.some((p) => p.id === pickId)) return g;
    if (pickId.startsWith(`${g.id}__`) || pickId.startsWith(`${g.id}:`)) return g;
  }
  return null;
}

export async function loadPickEvidenceLabData(
  pickId: string,
  fullAccess: boolean,
): Promise<PickLabResponsePayload | null> {
  const cleanId = pickId.trim();
  if (
    !cleanId ||
    cleanId.length > 220 ||
    cleanId.includes("..") ||
    cleanId.includes("__locked__") ||
    !SAFE_ENTITY_ID_RE.test(cleanId)
  ) {
    return null;
  }

  const prefixId = extractGameIdPrefixFromPickId(cleanId);
  let bundle = prefixId ? resolveBundleForGameId(prefixId) : getDatasetMemoBundle();
  let rawGame = findGameForPickId(bundle, cleanId);
  if (!rawGame && !bundle.isFullDataset) {
    bundle = getDatasetMemoBundle();
    rawGame = findGameForPickId(bundle, cleanId);
  }
  if (!rawGame) return null;

  const labCacheKey = `${cleanId}|${fullAccess ? "1" : "0"}`;
  const cachedLab = pickLabCache.get(labCacheKey, bundle.stamp);
  if (cachedLab && Date.now() - cachedLab.at < PICK_LAB_CACHE_TTL_MS) {
    return cachedLab.payload;
  }

  const catalog = getOrBuildEnrichedCatalogForGame(bundle, rawGame, fullAccess, false);
  const pick = catalog.picks.find((p) => p.id === cleanId);
  if (!pick || pick.isRedacted) return null;

  const allowFull = fullAccess || rawGame.status === "FT";
  if (!allowFull && !pick.isDailyOpenPromo && !pick.isTipsterWeeklyOpen) {
    return null;
  }

  const homeHistory = loadTeamHistoryForGame(bundle, rawGame.league, rawGame.home.slug, 20);
  const awayHistory = loadTeamHistoryForGame(bundle, rawGame.league, rawGame.away.slug, 20);
  const unit = sportScoringUnit(rawGame.sport);

  let entityKind: "player" | "team" | "match" = "match";
  let entityName = `${rawGame.home.shortName} vs ${rawGame.away.shortName}`;
  let entitySubtitle = `${rawGame.leagueLabel} · ${pick.familyLabel}`;
  let entityPhotoKey: string | null = null;
  let entityTeamSlug: string | null = rawGame.home.slug;
  let metricKey = "total_goals";
  let metricLabel = rawGame.sport === "football" || rawGame.sport === "ice-hockey"
    ? "Goles totales"
    : rawGame.sport === "baseball"
      ? "Carreras totales"
      : "Puntos totales";
  let defaultLine = pick.line ?? (rawGame.sport === "football" ? 2.5 : 1.5);
  let defaultDirection: "over" | "under" = pick.direction === "under" || pick.direction === "no" ? "under" : "over";
  let availableLines: readonly number[] = [0.5, 1.5, 2.5, 3.5, 4.5];
  let barsFor: readonly PickLabMatchBar[] = [];
  let barsAgainst: readonly PickLabMatchBar[] = [];
  let recentHistory = historyToRecentRows(homeHistory, rawGame.home.shortName);

  const sel = pick.selectionKey.toLowerCase();
  const isCountOnlyFamily =
    pick.family === "corners_total" ||
    pick.family === "corners_team" ||
    pick.family === "shots_total" ||
    pick.family === "shots_on_target" ||
    pick.family === "fouls_total" ||
    pick.family === "cards_total";

  if (pick.playerMeta) {
    const pm = pick.playerMeta;
    const isHomePlayer = pm.teamSide === "home";
    const teamSlug = pm.teamSlug ?? (isHomePlayer ? rawGame.home.slug : rawGame.away.slug);
    const teamHist = isHomePlayer ? homeHistory : awayHistory;
    const teamShort = isHomePlayer ? rawGame.home.shortName : rawGame.away.shortName;

    entityKind = "player";
    entityName = pm.playerName;
    entitySubtitle = `${pm.teamName} · ${pm.position} · ${pm.statLabel}`;
    entityPhotoKey = sanitizeServerPhotoKey(pm.photoKey);
    entityTeamSlug = teamSlug;
    metricKey = pm.statKey;
    metricLabel = pm.statLabel;
    defaultLine = pick.line ?? 0.5;
    defaultDirection = pick.direction === "under" ? "under" : "over";
    availableLines =
      pm.statKey === "PTS"
        ? buildAvailableLines(defaultLine, 2, 4.5, 45.5)
        : pm.statKey === "REB" || pm.statKey === "AST"
          ? buildAvailableLines(defaultLine, 1, 0.5, 20.5)
          : buildAvailableLines(defaultLine, 1, 0.5, 6.5);
    barsFor = buildPlayerLabBars(
      rawGame.league,
      rawGame.leagueLabel,
      teamSlug,
      pm.playerName,
      rawGame.sport,
      pm.statKey,
    );
    barsAgainst = [];
    recentHistory = historyToRecentRows(teamHist, teamShort);
  } else {
    const isMatchLevel =
      pick.family === "totals" ||
      pick.family === "btts" ||
      pick.family === "nba_totals" ||
      pick.family === "mlb_totals" ||
      pick.family === "nhl_totals" ||
      pick.family === "nfl_totals" ||
      pick.family === "corners_total" ||
      pick.family === "shots_total" ||
      pick.family === "shots_on_target" ||
      pick.family === "fouls_total" ||
      pick.family === "cards_total" ||
      sel === "draw" ||
      sel === "12";

    const isAwaySide =
      !isMatchLevel &&
      (pick.direction === "away" ||
        sel.startsWith("away") ||
        sel === "2" ||
        sel === "x2" ||
        sel.startsWith("x2_") ||
        sel === "dnb_away" ||
        sel === "ht_away" ||
        sel === "2h_away" ||
        sel === "f5_away");

    const subjectTeam = isAwaySide ? rawGame.away : rawGame.home;
    const subjectHistory = isAwaySide ? awayHistory : homeHistory;

    if (!isMatchLevel) {
      entityKind = "team";
      entityName = subjectTeam.name;
      entitySubtitle = `${rawGame.leagueLabel} · ${pick.familyLabel}`;
      entityTeamSlug = subjectTeam.slug;
      recentHistory = historyToRecentRows(subjectHistory, subjectTeam.shortName);
    }

    if (isCountOnlyFamily) {
      metricKey = pick.family;
      metricLabel = pick.familyLabel;
      defaultLine = pick.line ?? 8.5;
      defaultDirection = pick.direction === "under" ? "under" : "over";
      availableLines = buildAvailableLines(defaultLine, 1, 0.5, 40.5);
      barsFor = [];
      barsAgainst = [];
    } else if (
      pick.family === "totals" ||
      pick.family === "btts" ||
      pick.family === "nba_totals" ||
      pick.family === "mlb_totals" ||
      pick.family === "nhl_totals" ||
      pick.family === "nfl_totals" ||
      pick.family === "combo_1x2_over"
    ) {
      const step = rawGame.sport === "basketball" ? 4 : rawGame.sport === "american-football" ? 3 : 1;
      metricKey = rawGame.sport === "football" || rawGame.sport === "ice-hockey"
        ? "total_goals"
        : rawGame.sport === "baseball"
          ? "total_runs"
          : "total_points";
      metricLabel = `${unit.plural.charAt(0).toUpperCase()}${unit.plural.slice(1)} totales`;
      defaultLine = pick.line ?? (pick.family === "btts" ? 1.5 : 2.5);
      defaultDirection = pick.direction === "under" || pick.direction === "no" ? "under" : "over";
      availableLines = buildAvailableLines(defaultLine, step, 0.5, 280.5);
      barsFor = historyToLabBars(isMatchLevel ? homeHistory : subjectHistory, "total");
      barsAgainst = historyToLabBars(isMatchLevel ? awayHistory : (isAwaySide ? homeHistory : awayHistory), "total");
    } else if (pick.family === "clean_sheet") {
      metricKey = "goals_against";
      metricLabel = "Goles recibidos";
      defaultLine = 0.5;
      defaultDirection = pick.direction === "yes" ? "under" : "over";
      availableLines = [0.5, 1.5, 2.5];
      barsFor = historyToLabBars(subjectHistory, "against");
      barsAgainst = historyToLabBars(isAwaySide ? homeHistory : awayHistory, "for");
    } else {
      const avgFor =
        subjectHistory.length > 0
          ? subjectHistory.reduce((acc, r) => acc + r.goalsFor, 0) / subjectHistory.length
          : rawGame.sport === "basketball"
            ? 110.5
            : rawGame.sport === "american-football"
              ? 21.5
              : 1.5;
      const step = rawGame.sport === "basketball" ? 3 : rawGame.sport === "american-football" ? 3 : 1;
      const fallbackLine =
        rawGame.sport === "football"
          ? 0.5
          : Math.max(0.5, Math.round(avgFor - 0.5) + 0.5);
      metricKey = rawGame.sport === "football" || rawGame.sport === "ice-hockey"
        ? "goals_for"
        : rawGame.sport === "baseball"
          ? "runs_for"
          : "points_for";
      metricLabel = `${unit.plural.charAt(0).toUpperCase()}${unit.plural.slice(1)} por partido`;
      defaultLine = pick.family === "team_totals" && pick.line !== null ? pick.line : fallbackLine;
      defaultDirection = pick.direction === "under" ? "under" : "over";
      availableLines = buildAvailableLines(defaultLine, step, 0.5, 160.5);
      barsFor = historyToLabBars(subjectHistory, "for");
      barsAgainst = historyToLabBars(subjectHistory, "against");
    }
  }

  const relatedPicks = catalog.picks
    .filter((item) => {
      if (item.id === pick.id || item.isRedacted) return false;
      if (!allowFull && !item.isDailyOpenPromo && !item.isTipsterWeeklyOpen) return false;
      if (item.recommendationTier === "trivial_odds") return false;
      return true;
    })
    .slice()
    .sort((a, b) => {
      const aSamePlayer =
        pick.playerMeta && a.playerMeta?.playerName === pick.playerMeta.playerName ? 1 : 0;
      const bSamePlayer =
        pick.playerMeta && b.playerMeta?.playerName === pick.playerMeta.playerName ? 1 : 0;
      if (aSamePlayer !== bSamePlayer) return bSamePlayer - aSamePlayer;
      const aSameCat = a.category === pick.category ? 1 : 0;
      const bSameCat = b.category === pick.category ? 1 : 0;
      if (aSameCat !== bSameCat) return bSameCat - aSameCat;
      return (b.recommendationScore ?? 0) - (a.recommendationScore ?? 0);
    })
    .slice(0, 8);

  const payload: PickLabResponsePayload = {
    ok: true,
    pick,
    gameId: rawGame.id,
    matchLabel: `${rawGame.home.shortName} vs ${rawGame.away.shortName}`,
    league: rawGame.league,
    leagueLabel: rawGame.leagueLabel,
    homeTeam: {
      slug: rawGame.home.slug,
      name: rawGame.home.name,
      shortName: rawGame.home.shortName,
    },
    awayTeam: {
      slug: rawGame.away.slug,
      name: rawGame.away.name,
      shortName: rawGame.away.shortName,
    },
    entityKind,
    entityName,
    entitySubtitle,
    entityPhotoKey,
    entityTeamSlug,
    metricKey,
    metricLabel,
    defaultLine,
    defaultDirection,
    availableLines,
    barsFor,
    barsAgainst,
    recentHistory,
    relatedPicks,
  };
  pickLabCache.set(labCacheKey, bundle.stamp, { at: Date.now(), payload });
  return payload;
}

function buildTeamFormTokens(
  entries: readonly CachedTeamHistoryEntry[],
  limit = 5,
): readonly string[] {
  return entries
    .slice(0, limit)
    .reverse()
    .map((rec) => (rec.goalsFor > rec.goalsAgainst ? "W" : rec.goalsFor < rec.goalsAgainst ? "L" : "D"));
}

function loadSafeLeagueSnapshotData(league: string, bundle?: DatasetMemoBundle) {
  try {
    const leagueKey = toProductLeagueKey(league);
    if (!leagueKey) return null;
    if (bundle) {
      const fromBundle = bundle.envelopesByLeague[leagueKey];
      if (fromBundle?.data) return fromBundle.data;
    }
    const env = loadLeagueSnapshotEnvelope(leagueKey);
    return env?.data ?? null;
  } catch (err) {
    void err;
    return null;
  }
}

async function loadGameDetailInternal(
  bundle: DatasetMemoBundle,
  gameId: string,
  fullAccess: boolean,
  preResolvedFrozenPromise?: Promise<PlatformGameDetail["frozenMainPick"] | null>,
): Promise<PlatformGameDetail | null> {
  const rawGame = bundle.gamesById.get(gameId);
  if (!rawGame) return null;
  ensureGameFormsForGames(bundle, [rawGame]);
  const game = fullAccess ? rawGame : getRedactedMemo(bundle).gamesById.get(gameId);
  if (!game) return null;

  const allowFull = fullAccess || rawGame.status === "FT";
  const frozenPromise =
    allowFull && game.status !== "FT"
      ? (preResolvedFrozenPromise ?? resolveServerFrozenMainPick(game))
      : Promise.resolve(null);

  const homeHistory = loadTeamHistoryForGame(bundle, rawGame.league, rawGame.home.slug, 20);
  const awayHistory = loadTeamHistoryForGame(bundle, rawGame.league, rawGame.away.slug, 20);
  const squads = loadCachedLeagueSquads(rawGame.league);
  const homeSquad = findSquadTeamEntry(squads, rawGame.home.slug);
  const awaySquad = findSquadTeamEntry(squads, rawGame.away.slug);
  const leagueInjuries = loadCachedLeagueInjuries(rawGame.league);
  const snapshot = loadSafeLeagueSnapshotData(rawGame.league, bundle);

  const enrichedLineups = allowFull
    ? buildEnrichedMatchLineups({
        game: rawGame,
        allowFull,
        homeSquad,
        awaySquad,
        confirmedLineups: rawGame.preGame?.confirmedLineups ?? null,
        probableLineups: rawGame.preGame?.probableLineups ?? null,
        sanitizePhotoKey: sanitizeServerPhotoKey,
      })
    : null;
  const enfrentamientos = buildMatchEnfrentamientos({
    game: rawGame,
    leagueLabel: rawGame.leagueLabel,
    snapshot,
    homeHistory,
    awayHistory,
    allowFull,
    resolveCanonicalSlug: canonicalTeamSlugKey,
  });
  const injuries = buildEnrichedMatchInjuries({
    game: rawGame,
    allowFull,
    leagueInjuries,
    homeSquad,
    awaySquad,
    sanitizePhotoKey: sanitizeServerPhotoKey,
    resolveCanonicalSlug: canonicalTeamSlugKey,
  });

  const catalogLimitOptions =
    rawGame.status !== "FT"
      ? { maxPicksPerFamily: 3, maxTotalPicks: 32, compact: true }
      : { compact: true };

  if (!fullAccess && game.status !== "FT") {
    const picksCatalog = buildServerMatchPicksCatalog(rawGame, {
      fullAccess: false,
      markets: rawGame.markets,
      homeHistory,
      awayHistory,
      unlockedPickIds: bundle.openPromoPickIds,
      ...catalogLimitOptions,
    });
    const visitorDetail: PlatformGameDetail = {
      markets: [],
      headToHead: game.headToHead,
      factors: [],
      picksCatalog,
      enrichedLineups,
      enfrentamientos,
      playerPicks: [],
      injuries,
    };
    gameDetailStaticCache.set(`${gameId}:${fullAccess}`, bundle.stamp, visitorDetail);
    return visitorDetail;
  }

  const enriched = getOrBuildEnrichedGameMarkets(bundle, game);
  const gamePlayerProps = getGamePlayerProps(bundle, rawGame.id, rawGame, true);
  const footballPlayers = extractFootballCandidatesForGame(rawGame);
  const nbaPlayers = extractNbaCandidatesForGame(rawGame);

  const picksCatalog = buildServerMatchPicksCatalog(rawGame, {
    fullAccess,
    markets: enriched.markets,
    v5: enriched.v5,
    homeHistory,
    awayHistory,
    footballPlayers,
    nbaPlayers,
    playerProps: gamePlayerProps,
    unlockedPickIds: bundle.openPromoPickIds,
    ...catalogLimitOptions,
  });
  const playerPicks = buildMatchPlayerPicks({
    game: rawGame,
    allowFull,
    catalog: picksCatalog,
    homeSquad,
    awaySquad,
    sanitizePhotoKey: sanitizeServerPhotoKey,
  });
  const frozenMainPick = await frozenPromise;
  const staticFullDetail: PlatformGameDetail = {
    markets: enriched.markets,
    headToHead: game.headToHead,
    factors: game.factors,
    outlook: enriched.outlook,
    v5: enriched.v5,
    picksCatalog,
    enrichedLineups,
    enfrentamientos,
    playerPicks,
    injuries,
  };
  gameDetailStaticCache.set(`${gameId}:${fullAccess}`, bundle.stamp, staticFullDetail);
  return {
    ...staticFullDetail,
    frozenMainPick,
  };
}


export async function loadGameDetail(gameId: string): Promise<PlatformGameDetail | null> {
  recordRequestActivity();
  const cleanId = gameId.trim();
  const [bundle, access] = await Promise.all([
    Promise.resolve().then(() => resolveBundleForGameId(cleanId)),
    getViewerAccess(),
  ]);
  const rawGame = bundle.gamesById.get(cleanId);
  if (!rawGame) return null;
  const allowFull = access.fullAccess || rawGame.status === "FT";
  const cacheKey = `${cleanId}:${access.fullAccess}`;
  const cachedFull = gameDetailStaticCache.get(cacheKey, bundle.stamp);
  if (cachedFull) {
    if (!allowFull) return cachedFull;
    const frozenMainPick =
      rawGame.status !== "FT" ? await resolveServerFrozenMainPick(rawGame) : null;
    return { ...cachedFull, frozenMainPick };
  }
  const cachedPreview = previewStaticCache.get(cacheKey, bundle.stamp);
  if (cachedPreview) {
    if (!allowFull) {
      const visitorDetail: PlatformGameDetail = {
        ...cachedPreview.staticDetail,
        markets: [],
        enrichedLineups: cachedPreview.staticDetail.enrichedLineups,
        playerPicks: [],
        injuries: cachedPreview.injuries,
      };
      gameDetailStaticCache.set(cacheKey, bundle.stamp, visitorDetail);
      return visitorDetail;
    }
    const frozenPromise =
      rawGame.status !== "FT" ? resolveServerFrozenMainPick(rawGame) : Promise.resolve(null);
    const enriched = getOrBuildEnrichedGameMarkets(bundle, rawGame);
    const composedStatic: PlatformGameDetail = {
      ...cachedPreview.staticDetail,
      markets: enriched.markets,
      outlook: enriched.outlook,
      injuries: cachedPreview.injuries,
    };
    gameDetailStaticCache.set(cacheKey, bundle.stamp, composedStatic);
    const frozenMainPick = await frozenPromise;
    return { ...composedStatic, frozenMainPick };
  }
  return loadGameDetailInternal(bundle, cleanId, access.fullAccess);
}

async function loadGamePreviewPayloadWithResolved(
  bundle: DatasetMemoBundle,
  rawGame: PlatformGame,
  fullAccess: boolean,
  frozenPromise: Promise<PlatformGameDetail["frozenMainPick"] | null>,
): Promise<GamePreviewPayload | null> {
  const cleanId = rawGame.id;
  const allowFull = fullAccess || rawGame.status === "FT";
  const cacheKey = `${cleanId}:${fullAccess}`;
  const cachedStatic = previewStaticCache.get(cacheKey, bundle.stamp);
  if (cachedStatic) {
    const frozenMainPick = await frozenPromise;
    return {
      ok: true,
      gameId: cachedStatic.gameId,
      fullAccess: cachedStatic.fullAccess,
      game: cachedStatic.game,
      detail: {
        ...cachedStatic.staticDetail,
        ...(frozenMainPick !== undefined ? { frozenMainPick } : {}),
      },
      standings: cachedStatic.standings,
      injuries: cachedStatic.injuries,
    };
  }

  const detail = await loadGameDetailInternal(bundle, cleanId, fullAccess, frozenPromise);
  if (!detail) return null;

  const homeHistory = loadTeamHistoryForGame(bundle, rawGame.league, rawGame.home.slug, 5);
  const awayHistory = loadTeamHistoryForGame(bundle, rawGame.league, rawGame.away.slug, 5);

  const rawRefName = (rawGame.referee ?? rawGame.preGame?.matchContext?.referee ?? "").trim();
  const refereeName = rawRefName && isSafePublicLabel(rawRefName) ? rawRefName : null;
  let refereeSlug: string | null = null;
  if (refereeName) {
    const candidateSlug = slugifyRefereeName(refereeName);
    if (parseCanonicalPublicSlug(candidateSlug)) {
      try {
        const ranking = loadLeagueRefereeRanking(rawGame.league);
        if (ranking?.referees.some((r) => r.slug === candidateSlug)) {
          refereeSlug = candidateSlug;
        }
      } catch (err) {
        void err;
        refereeSlug = null;
      }
    }
  }

  let standings: unknown | null = null;
  try {
    standings = buildLeagueStandingsSplits(rawGame.league);
  } catch (err) {
    void err;
    standings = null;
  }

  const venueName =
    rawGame.venue && isSafePublicLabel(rawGame.venue) ? rawGame.venue.trim() : null;

  const x12: readonly [number, number, number] =
    allowFull && rawGame.x12
      ? [rawGame.x12[0], rawGame.x12[1], rawGame.x12[2]]
      : [0, 0, 0];

  const projection =
    allowFull && rawGame.projection
      ? { home: rawGame.projection.home, away: rawGame.projection.away }
      : null;

  const staticDetail: PlatformGameDetail = {
    markets: [],
    headToHead: detail.headToHead,
    factors: detail.factors,
    ...(detail.v5 !== undefined ? { v5: detail.v5 } : {}),
    ...(detail.picksCatalog !== undefined ? { picksCatalog: detail.picksCatalog } : {}),
    ...(detail.enrichedLineups !== undefined ? { enrichedLineups: detail.enrichedLineups } : {}),
    ...(detail.enfrentamientos !== undefined ? { enfrentamientos: detail.enfrentamientos } : {}),
    ...(detail.playerPicks !== undefined ? { playerPicks: detail.playerPicks } : {}),
  };

  const staticEntry = {
    gameId: rawGame.id,
    fullAccess,
    game: {
      id: rawGame.id,
      slug: canonicalGameSlug(rawGame),
      league: rawGame.league,
      leagueLabel: rawGame.leagueLabel,
      sport: rawGame.sport,
      status: rawGame.status,
      kickoffUtc: rawGame.kickoffUtc,
      kickoffLocal: rawGame.kickoffLocal,
      canonicalHref: canonicalGameHref(rawGame.league, rawGame),
      venueName,
      refereeName,
      refereeSlug,
      score: rawGame.score ? { home: rawGame.score.home, away: rawGame.score.away } : null,
      projection,
      x12,
      home: {
        slug: rawGame.home.slug,
        name: rawGame.home.name,
        shortName: rawGame.home.shortName,
        form: buildTeamFormTokens(homeHistory, 5),
      },
      away: {
        slug: rawGame.away.slug,
        name: rawGame.away.name,
        shortName: rawGame.away.shortName,
        form: buildTeamFormTokens(awayHistory, 5),
      },
    },
    staticDetail,
    standings,
    injuries: detail.injuries ?? [],
  };
  previewStaticCache.set(cacheKey, bundle.stamp, staticEntry);

  const previewDetail: PlatformGameDetail = {
    ...staticDetail,
    ...(detail.frozenMainPick !== undefined ? { frozenMainPick: detail.frozenMainPick } : {}),
  };

  return {
    ok: true,
    gameId: staticEntry.gameId,
    fullAccess: staticEntry.fullAccess,
    game: staticEntry.game,
    detail: previewDetail,
    standings: staticEntry.standings,
    injuries: staticEntry.injuries,
  };
}

export async function loadGamePreviewPayload(
  gameId: string,
  fullAccess: boolean,
): Promise<GamePreviewPayload | null> {
  const cleanId = gameId.trim();
  if (
    !cleanId ||
    cleanId.length > 160 ||
    cleanId.includes("..") ||
    !SAFE_ENTITY_ID_RE.test(cleanId)
  ) {
    return null;
  }

  const bundle = resolveBundleForGameId(cleanId);
  const rawGame = bundle.gamesById.get(cleanId);
  if (!rawGame) return null;

  const allowFull = fullAccess || rawGame.status === "FT";
  const frozenPromise =
    allowFull && rawGame.status !== "FT"
      ? resolveServerFrozenMainPick(rawGame)
      : Promise.resolve(null);

  return loadGamePreviewPayloadWithResolved(bundle, rawGame, fullAccess, frozenPromise);
}

export async function loadGamePreviewSerializedJson(
  gameId: string,
  fullAccess: boolean,
): Promise<string | null> {
  recordRequestActivity();
  const cleanId = gameId.trim();
  if (
    !cleanId ||
    cleanId.length > 160 ||
    cleanId.includes("..") ||
    !SAFE_ENTITY_ID_RE.test(cleanId)
  ) {
    return null;
  }

  const bundle = resolveBundleForGameId(cleanId);
  const rawGame = bundle.gamesById.get(cleanId);
  if (!rawGame) return null;

  const allowFull = fullAccess || rawGame.status === "FT";
  const frozen =
    allowFull && rawGame.status !== "FT"
      ? await resolveServerFrozenMainPick(rawGame)
      : null;

  const hasFrozen = frozen !== null;
  const frozenPickId = frozen?.pickId ?? "";
  const frozenAt = frozen?.freezeAtUtc ?? "";
  const wireKey = `${rawGame.id.length}:${rawGame.id}|${fullAccess ? "1" : "0"}|${hasFrozen ? "1" : "0"}|${frozenPickId.length}:${frozenPickId}|${frozenAt.length}:${frozenAt}`;
  const cached = previewWireCache.get(wireKey, bundle.stamp);
  if (cached) {
    return cached;
  }

  const payload = await loadGamePreviewPayloadWithResolved(
    bundle,
    rawGame,
    fullAccess,
    Promise.resolve(frozen),
  );
  if (!payload) return null;

  const json = JSON.stringify(payload);
  previewWireCache.set(wireKey, bundle.stamp, json);
  return json;
}

export async function hasAuthenticatedBetaSession(): Promise<boolean> {
  return (await getViewerAccess()).fullAccess;
}

async function resolvePublicWeeklyPick(
  fullDataset: PlatformDataset,
  rawSlug: string,
): Promise<{ unlockedPickId: string; gameId: string; slug: string } | null> {
  const clean = rawSlug.trim().toLowerCase();
  if (!clean || !/^[a-z0-9-]{3,64}$/.test(clean) || clean.includes("__")) {
    return null;
  }

  const url = process.env.DATABASE_URL;
  if (accountsEnabled() && url) {
    try {
      const db = serverDb(url);
      if (db) {
        const rows = await db
          .select({
            unlockedPickId: publicWeeklyPicks.unlockedPickId,
            gameId: publicWeeklyPicks.gameId,
            publishedAt: publicWeeklyPicks.publishedAt,
          })
          .from(publicWeeklyPicks)
          .where(eq(publicWeeklyPicks.publicSlug, clean));
        if (rows.length > 0) {
          const latest = rows
            .slice()
            .sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime())[0]!;
          const exists = fullDataset.games.some(
            (g) => g.id === latest.gameId && g.picks.some((p) => p.id === latest.unlockedPickId),
          );
          if (exists) {
            return { unlockedPickId: latest.unlockedPickId, gameId: latest.gameId, slug: clean };
          }
        }
      }
    } catch (err) {
      void err;
    }
  }

  const upcomingGames = fullDataset.games.filter((g) => g.status !== "FT");
  for (const g of upcomingGames) {
    const openWeekly = g.picks.find(
      (p) => Boolean(p.isTipsterWeeklyOpen) && p.tipsterSlug?.toLowerCase() === clean,
    );
    if (openWeekly) {
      return { unlockedPickId: openWeekly.id, gameId: g.id, slug: clean };
    }
  }

  if (clean === "carlos-sem" && upcomingGames[2]?.picks[0]) {
    return {
      unlockedPickId: upcomingGames[2].picks[0].id,
      gameId: upcomingGames[2].id,
      slug: clean,
    };
  }
  if (clean === "diego-sem" && upcomingGames[3]?.picks[0]) {
    return {
      unlockedPickId: upcomingGames[3].picks[0].id,
      gameId: upcomingGames[3].id,
      slug: clean,
    };
  }

  return null;
}

function stripPublicProviderLogoUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (FORBIDDEN_PROVIDER_TOKENS.some((tok) => host.includes(tok))) {
      return undefined;
    }
    return trimmed;
  } catch (err) {
    void err;
    return undefined;
  }
}

function sanitizePublicDatasetGame(g: PlatformGame): PlatformGame {
  const cleanLeagueLogo = stripPublicProviderLogoUrl(g.leagueLogoUrl);
  const cleanHomeLogo = stripPublicProviderLogoUrl(g.home.logoUrl);
  const cleanAwayLogo = stripPublicProviderLogoUrl(g.away.logoUrl);

  const home: PlatformGame["home"] = { ...g.home };
  if (cleanHomeLogo) {
    home.logoUrl = cleanHomeLogo;
  } else {
    delete home.logoUrl;
  }

  const away: PlatformGame["away"] = { ...g.away };
  if (cleanAwayLogo) {
    away.logoUrl = cleanAwayLogo;
  } else {
    delete away.logoUrl;
  }

  const next: PlatformGame = {
    ...g,
    home,
    away,
  };
  if (cleanLeagueLogo) {
    next.leagueLogoUrl = cleanLeagueLogo;
  } else {
    delete next.leagueLogoUrl;
  }
  return next;
}

function sanitizePublicDataset(dataset: PlatformDataset): PlatformDataset {
  return {
    ...dataset,
    teams: [],
    leagues: dataset.leagues.map((lg) => {
      const cleanLogo = stripPublicProviderLogoUrl(lg.logoUrl);
      const next = { ...lg };
      if (cleanLogo) {
        next.logoUrl = cleanLogo;
      } else {
        delete next.logoUrl;
      }
      return next;
    }),
    games: dataset.games.map(sanitizePublicDatasetGame),
  };
}

function toViewerIdentity(profile: ViewerAccess["profile"]): ViewerIdentity | null {
  if (!profile?.handle) return null;
  return {
    handle: profile.handle,
    displayName: profile.displayName,
    initials: profile.initials,
    avatarUrl: profile.avatarUrl,
    referralCode: profile.referralCode,
  };
}

export async function loadPublicPlatformState(
  publicTipsterSlugOrPickId?: string,
): Promise<LoadedPlatformState> {
  const [access, serverMonth1NoCardMode] = await Promise.all([
    getViewerAccess(),
    loadMonth1Flag(),
  ]);
  const fullDataset = buildServerRawPlatformDataset();
  const currentPaymentMode = paymentMode();
  const hasActiveSession = access.fullAccess;
  const resolvedWeekly = publicTipsterSlugOrPickId
    ? await resolvePublicWeeklyPick(fullDataset, publicTipsterSlugOrPickId)
    : null;
  const publicPickResolved = publicTipsterSlugOrPickId ? resolvedWeekly !== null : undefined;
  const viewerIdentity = toViewerIdentity(access.profile);

  if (hasActiveSession) {
    if (publicTipsterSlugOrPickId && !resolvedWeekly) {
      return {
        dataset: {
          ...withoutGameDetail(redactDatasetForVisitor(fullDataset)),
          leagues: [],
          games: [],
          teams: [],
        },
        initialRole: access.isAdmin ? "admin" : access.isTipster ? "tipster" : "member",
        hasActiveSession: true,
        allowRoleSimulation: previewToolsEnabled(access.isAdmin),
        accountsEnabled: accountsEnabled(),
        viewerVia: access.via,
        paymentMode: currentPaymentMode,
        serverMonth1NoCardMode,
        viewerIdentity,
        publicPickResolved: false,
      };
    }
    const baseMemberDataset = withoutGameDetail(fullDataset);
    const memberDataset = resolvedWeekly
      ? sanitizePublicDataset({
          ...baseMemberDataset,
          leagues: [],
          teams: [],
          games: baseMemberDataset.games
            .filter((g) => g.id === resolvedWeekly.gameId)
            .map((g) => ({
              ...g,
              picks: g.picks.map((p) =>
                p.id === resolvedWeekly.unlockedPickId
                  ? { ...p, isTipsterWeeklyOpen: true, tipsterSlug: resolvedWeekly.slug }
                  : p,
              ),
            })),
        })
      : sanitizePublicDataset(baseMemberDataset);
    return {
      dataset: {
        ...memberDataset,
        serverNowUtc: new Date().toISOString(),
      },
      initialRole: access.isAdmin ? "admin" : access.isTipster ? "tipster" : "member",
      hasActiveSession: true,
      allowRoleSimulation: previewToolsEnabled(access.isAdmin),
      accountsEnabled: accountsEnabled(),
      viewerVia: access.via,
      paymentMode: currentPaymentMode,
      serverMonth1NoCardMode,
      viewerIdentity,
      publicPickResolved,
    };
  }

  const extraUnlocked = new Set<string>();
  const extraSlugs = new Map<string, string>();
  if (resolvedWeekly) {
    extraUnlocked.add(resolvedWeekly.unlockedPickId);
    extraSlugs.set(resolvedWeekly.unlockedPickId, resolvedWeekly.slug);
  }

  const redacted = withoutGameDetail(redactDatasetForVisitor(fullDataset, extraUnlocked, extraSlugs));
  const scopedDataset = publicTipsterSlugOrPickId
    ? {
        ...redacted,
        leagues: [],
        teams: [],
        games: resolvedWeekly
          ? redacted.games
              .filter((g) => g.id === resolvedWeekly.gameId)
              .map((g) =>
                sanitizePublicDatasetGame(
                  g.status === "FT"
                    ? g
                    : {
                        ...g,
                        x12: [0, 0, 0] as [number, number, number],
                        projection: { home: 0, away: 0, total: 0 },
                        confidenceScore: 0,
                      },
                ),
              )
          : [],
      }
    : sanitizePublicDataset(redacted);

  return {
    dataset: {
      ...scopedDataset,
      serverNowUtc: new Date().toISOString(),
    },
    initialRole: "visitor",
    hasActiveSession: false,
    allowRoleSimulation: false,
    accountsEnabled: accountsEnabled(),
    viewerVia: access.via,
    paymentMode: currentPaymentMode,
    serverMonth1NoCardMode,
    viewerIdentity,
    publicPickResolved,
  };
}

export async function loadClubPlatformState(
  preferredRole: ViewerRole = "member",
  preloaded?: {
    readonly access?: ViewerAccess;
    readonly serverMonth1NoCardMode?: boolean | undefined;
  },
): Promise<LoadedPlatformState> {
  const [access, serverMonth1NoCardMode] =
    preloaded?.access !== undefined && preloaded !== undefined && "serverMonth1NoCardMode" in preloaded
      ? [preloaded.access, preloaded.serverMonth1NoCardMode]
      : await Promise.all([
          preloaded?.access ? Promise.resolve(preloaded.access) : getViewerAccess(),
          preloaded && "serverMonth1NoCardMode" in preloaded
            ? Promise.resolve(preloaded.serverMonth1NoCardMode)
            : loadMonth1Flag(),
        ]);

  const currentPaymentMode = paymentMode();
  const hasActiveSession = access.fullAccess;
  const viewerIdentity = toViewerIdentity(access.profile);
  const initialStage1 = loadInitialShellDatasetForAccess(hasActiveSession);

  if (!hasActiveSession) {
    return {
      dataset: {
        ...initialStage1,
        serverNowUtc: new Date().toISOString(),
      },
      initialRole: "visitor",
      hasActiveSession: false,
      allowRoleSimulation: false,
      accountsEnabled: accountsEnabled(),
      viewerVia: access.via,
      paymentMode: currentPaymentMode,
      serverMonth1NoCardMode,
      viewerIdentity,
    };
  }

  const resolvedRole: ViewerRole = accountsEnabled()
    ? access.isAdmin
      ? "admin"
      : access.isTipster
        ? "tipster"
        : "member"
    : preferredRole;

  return {
    dataset: {
      ...initialStage1,
      serverNowUtc: new Date().toISOString(),
    },
    initialRole: resolvedRole,
    hasActiveSession: true,
    allowRoleSimulation: previewToolsEnabled(access.isAdmin),
    accountsEnabled: accountsEnabled(),
    viewerVia: access.via,
    paymentMode: currentPaymentMode,
    serverMonth1NoCardMode,
    viewerIdentity,
  };
}



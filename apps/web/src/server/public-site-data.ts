import { asLeagueId, type LeagueId } from "@pitchlab/contracts";
import {
  getLeagueEmblemPath,
  getResolvedTeamEmblem,
  hasLeagueAsset,
} from "@pitchlab/sports-assets/client";
import { redactDatasetForVisitor } from "@pitchlab/ui/access-guard";
import {
  buildFeaturedCommunityPick,
  buildFinishedResultItems,
  buildHeroLeagueCards,
  buildParlayDemoData,
  type LandingFeaturedCommunityPick,
  type LandingFinishedResultItem,
  type LandingHeroLeagueCard,
  type LandingParlayDemoData,
} from "@pitchlab/ui/landing-builders";
import type { PlatformGame } from "@pitchlab/ui/types";
import {
  buildServerRawPlatformDataset,
  loadFinishedPlatformGames,
  loadSelectivePublicPreviewDataset,
  withoutGameDetail,
} from "./platform-data";
import { projectShellGame } from "./platform-shell-projection";

export type { LandingFeaturedCommunityPick };

const HERO_MAIN_LEAGUE_ORDER: readonly LeagueId[] = [
  asLeagueId("liga-mx"),
  asLeagueId("nfl"),
  asLeagueId("premier-league"),
  asLeagueId("laliga"),
];

export function selectHeroMainCards(
  allCards: readonly LandingHeroLeagueCard[],
): LandingHeroLeagueCard[] {
  const picked: LandingHeroLeagueCard[] = [];
  const seen = new Set<LeagueId>();

  for (const league of HERO_MAIN_LEAGUE_ORDER) {
    const found = allCards.find((card) => card.league === league);
    if (found) {
      picked.push(found);
      seen.add(found.league);
    }
  }

  if (picked.length < 4) {
    for (const card of allCards) {
      if (!seen.has(card.league)) {
        picked.push(card);
        seen.add(card.league);
        if (picked.length >= 4) break;
      }
    }
  }

  return picked;
}

interface PublicSiteMemo {
  readonly rawRef: ReturnType<typeof buildServerRawPlatformDataset>;
  redacted: ReturnType<typeof buildServerRawPlatformDataset> | null;
  finished: ReturnType<typeof buildServerRawPlatformDataset>["games"] | null;
  heroCards: LandingHeroLeagueCard[] | null;
  allFinishedResults: LandingFinishedResultItem[] | null;
  parlayDemo: LandingParlayDemoData | null;
  featuredPick: LandingFeaturedCommunityPick | null;
}

let publicSiteMemo: PublicSiteMemo | null = null;

function getPublicSiteMemo(): PublicSiteMemo {
  const raw = buildServerRawPlatformDataset();
  if (!publicSiteMemo || publicSiteMemo.rawRef !== raw) {
    publicSiteMemo = {
      rawRef: raw,
      redacted: null,
      finished: null,
      heroCards: null,
      allFinishedResults: null,
      parlayDemo: null,
      featuredPick: null,
    };
  }
  return publicSiteMemo;
}

function getPublicRedactedDataset(memo: PublicSiteMemo) {
  if (!memo.redacted) {
    memo.redacted = redactDatasetForVisitor(memo.rawRef);
  }
  return memo.redacted;
}

const LANDING_PREVIEW_LEAGUE_ORDER: readonly LeagueId[] = [
  asLeagueId("liga-mx"),
  asLeagueId("nfl"),
  asLeagueId("premier-league"),
  asLeagueId("laliga"),
  asLeagueId("bundesliga"),
  asLeagueId("serie-a"),
  asLeagueId("nba"),
  asLeagueId("nhl"),
  asLeagueId("champions-league"),
  asLeagueId("mlb"),
];

interface LandingViewPropsResult {
  heroCards: LandingHeroLeagueCard[];
  recentResults: LandingFinishedResultItem[];
  parlayDemo: LandingParlayDemoData;
  featuredPick: LandingFeaturedCommunityPick;
}

let landingSelectiveMemo: {
  readonly datasetRef: ReturnType<typeof buildServerRawPlatformDataset>;
  readonly value: LandingViewPropsResult;
} | null = null;

let comoFuncionaMemo: {
  readonly datasetRef: ReturnType<typeof buildServerRawPlatformDataset>;
  readonly heroCards: LandingHeroLeagueCard[];
} | null = null;

let finishedResultsFastMemo: {
  readonly gamesRef: readonly PlatformGame[];
  readonly results: LandingFinishedResultItem[];
} | null = null;

function buildEnrichedHeroCards(
  rawDataset: ReturnType<typeof buildServerRawPlatformDataset>,
): LandingHeroLeagueCard[] {
  return buildHeroLeagueCards(rawDataset.games, rawDataset.leagues).map((card) => ({
    ...card,
    leagueEmblemSrc: resolveServerEditorialLeagueEmblem(card.league),
    home: {
      ...card.home,
      emblemSrc: resolveServerEditorialTeamEmblem(card.league, card.home.slug),
    },
    away: {
      ...card.away,
      emblemSrc: resolveServerEditorialTeamEmblem(card.league, card.away.slug),
    },
  }));
}

function buildEnrichedFinishedResults(
  games: ReturnType<typeof buildServerRawPlatformDataset>["games"],
): LandingFinishedResultItem[] {
  return buildFinishedResultItems(games).map((item) => ({
    ...item,
    leagueEmblemSrc: resolveServerEditorialLeagueEmblem(item.league),
    home: {
      ...item.home,
      emblemSrc: resolveServerEditorialTeamEmblem(item.league, item.home.slug),
    },
    away: {
      ...item.away,
      emblemSrc: resolveServerEditorialTeamEmblem(item.league, item.away.slug),
    },
  }));
}

function getPublicFinishedGames(memo: PublicSiteMemo) {
  if (!memo.finished) {
    if (memo.redacted) {
      memo.finished = withoutGameDetail({
        ...memo.redacted,
        games: memo.redacted.games.filter((g) => g.status === "FT"),
      }).games;
    } else {
      const redactedFt = redactDatasetForVisitor({
        ...memo.rawRef,
        games: memo.rawRef.games.filter((g) => g.status === "FT"),
      });
      memo.finished = withoutGameDetail(redactedFt).games;
    }
  }
  return memo.finished;
}

function resolveServerEditorialLeagueEmblem(league: LeagueId): string | null {
  return hasLeagueAsset(league) ? getLeagueEmblemPath(league) : null;
}

function resolveServerEditorialTeamEmblem(league: LeagueId, slug: string): string | null {
  return getResolvedTeamEmblem(league, slug, { editorialOnly: true }).src;
}

function getPublicHeroCards(memo: PublicSiteMemo): LandingHeroLeagueCard[] {
  if (!memo.heroCards) {
    memo.heroCards = buildEnrichedHeroCards(memo.rawRef);
  }
  return memo.heroCards;
}

function getPublicAllFinishedResults(memo: PublicSiteMemo): LandingFinishedResultItem[] {
  if (!memo.allFinishedResults) {
    memo.allFinishedResults = buildEnrichedFinishedResults(getPublicFinishedGames(memo));
  }
  return memo.allFinishedResults;
}

function getPublicParlayDemo(memo: PublicSiteMemo): LandingParlayDemoData {
  if (!memo.parlayDemo) {
    memo.parlayDemo = buildParlayDemoData(getPublicRedactedDataset(memo).games);
  }
  return memo.parlayDemo;
}

function getPublicFeaturedPick(memo: PublicSiteMemo): LandingFeaturedCommunityPick {
  if (!memo.featuredPick) {
    const dataset = getPublicRedactedDataset(memo);
    memo.featuredPick = buildFeaturedCommunityPick(dataset.games, dataset.tipsterWeeklyPickId);
  }
  return memo.featuredPick;
}

function buildLandingViewPropsFromDataset(
  rawDataset: ReturnType<typeof buildServerRawPlatformDataset>,
): LandingViewPropsResult {
  const redacted = redactDatasetForVisitor(rawDataset);
  const allHeroCards = buildEnrichedHeroCards(rawDataset);
  const heroCards = selectHeroMainCards(allHeroCards);
  const finishedGames = withoutGameDetail({
    ...redacted,
    games: redacted.games.filter((g) => g.status === "FT"),
  }).games;
  const recentResults = buildEnrichedFinishedResults(finishedGames).slice(0, 4);
  const parlayDemo = buildParlayDemoData(redacted.games);
  const featuredPick = buildFeaturedCommunityPick(redacted.games, redacted.tipsterWeeklyPickId);
  return {
    heroCards,
    recentResults,
    parlayDemo,
    featuredPick,
  };
}

export async function loadLandingViewProps(): Promise<LandingViewPropsResult> {
  if (!publicSiteMemo) {
    const selective = loadSelectivePublicPreviewDataset(LANDING_PREVIEW_LEAGUE_ORDER, 8);
    if (selective) {
      if (landingSelectiveMemo && landingSelectiveMemo.datasetRef === selective) {
        return landingSelectiveMemo.value;
      }
      const built = buildLandingViewPropsFromDataset(selective);
      if (built.heroCards.length >= 4 && built.recentResults.length >= 4) {
        landingSelectiveMemo = { datasetRef: selective, value: built };
        return built;
      }
    }
  }

  const memo = getPublicSiteMemo();
  const allHeroCards = getPublicHeroCards(memo);
  const heroCards = selectHeroMainCards(allHeroCards);
  const recentResults = getPublicAllFinishedResults(memo).slice(0, 4);
  const parlayDemo = getPublicParlayDemo(memo);
  const featuredPick = getPublicFeaturedPick(memo);

  return {
    heroCards,
    recentResults,
    parlayDemo,
    featuredPick,
  };
}

export async function loadComoFuncionaViewProps(): Promise<{
  heroCards: LandingHeroLeagueCard[];
}> {
  if (!publicSiteMemo) {
    const selective = loadSelectivePublicPreviewDataset(LANDING_PREVIEW_LEAGUE_ORDER, 8);
    if (selective) {
      if (comoFuncionaMemo && comoFuncionaMemo.datasetRef === selective) {
        return { heroCards: comoFuncionaMemo.heroCards };
      }
      const heroCards = buildEnrichedHeroCards(selective);
      if (heroCards.length >= 4) {
        comoFuncionaMemo = { datasetRef: selective, heroCards };
        return { heroCards };
      }
    }
  }
  const memo = getPublicSiteMemo();
  return {
    heroCards: getPublicHeroCards(memo),
  };
}

function getAllFinishedResultsFast(): LandingFinishedResultItem[] {
  const rawFinished = loadFinishedPlatformGames();
  if (finishedResultsFastMemo && finishedResultsFastMemo.gamesRef === rawFinished) {
    return finishedResultsFastMemo.results;
  }
  const nowMs = Date.now();
  const projected = rawFinished.map((g) =>
    projectShellGame(g, { keepParlayCandidates: false, isVisitorRedacted: true, nowMs }),
  );
  const results = buildEnrichedFinishedResults(projected);
  finishedResultsFastMemo = { gamesRef: rawFinished, results };
  return results;
}

export async function loadResultadosViewProps(): Promise<{
  results: LandingFinishedResultItem[];
}> {
  return {
    results: getAllFinishedResultsFast(),
  };
}

export interface ResultadosPageData {
  readonly results: readonly LandingFinishedResultItem[];
  readonly totalCount: number;
  readonly hasMore: boolean;
}

export async function loadResultadosPageData(options?: {
  readonly limit?: number;
  readonly offset?: number;
  readonly league?: string;
}): Promise<ResultadosPageData> {
  const all = getAllFinishedResultsFast();
  const leagueFilter = options?.league?.trim().toLowerCase();
  const filtered =
    leagueFilter && leagueFilter !== "all"
      ? all.filter((item) => item.league.toLowerCase() === leagueFilter)
      : all;
  const offset =
    typeof options?.offset === "number" && Number.isFinite(options.offset) && options.offset >= 0
      ? Math.floor(options.offset)
      : 0;
  const limit =
    typeof options?.limit === "number" && Number.isFinite(options.limit) && options.limit >= 1
      ? Math.floor(options.limit)
      : 85;
  const slice = filtered.slice(offset, offset + limit);
  return {
    results: slice,
    totalCount: filtered.length,
    hasMore: offset + slice.length < filtered.length,
  };
}

export async function loadParlaysViewProps(): Promise<{
  parlayDemo: LandingParlayDemoData;
}> {
  if (!publicSiteMemo) {
    const selective = loadSelectivePublicPreviewDataset(LANDING_PREVIEW_LEAGUE_ORDER, 8);
    if (selective) {
      if (landingSelectiveMemo && landingSelectiveMemo.datasetRef === selective) {
        return { parlayDemo: landingSelectiveMemo.value.parlayDemo };
      }
      const redacted = redactDatasetForVisitor(selective);
      const parlayDemo = buildParlayDemoData(redacted.games);
      if (parlayDemo.legs.length > 0) {
        return { parlayDemo };
      }
    }
  }
  const memo = getPublicSiteMemo();
  return {
    parlayDemo: getPublicParlayDemo(memo),
  };
}
export interface LoginPreviewData {
  primaryCard: LandingHeroLeagueCard | null;
  secondaryCard: LandingHeroLeagueCard | null;
}

const LOGIN_PREVIEW_LEAGUE_ORDER: readonly LeagueId[] = [
  asLeagueId("liga-mx"),
  asLeagueId("nfl"),
  asLeagueId("premier-league"),
  asLeagueId("laliga"),
  asLeagueId("bundesliga"),
  asLeagueId("serie-a"),
  asLeagueId("nba"),
  asLeagueId("nhl"),
];

let loginPreviewMemo: {
  readonly datasetRef: ReturnType<typeof buildServerRawPlatformDataset>;
  readonly value: LoginPreviewData;
} | null = null;

function buildLoginPreviewFromDataset(
  rawDataset: ReturnType<typeof buildServerRawPlatformDataset>,
): LoginPreviewData {
  const dataset = redactDatasetForVisitor(rawDataset);
  if (dataset.games.length === 0) {
    return { primaryCard: null, secondaryCard: null };
  }

  const allHeroCards = buildHeroLeagueCards(dataset.games, dataset.leagues);
  const mainCards = selectHeroMainCards(allHeroCards);
  const primaryCard = mainCards[0] ?? null;
  const secondaryCard = primaryCard
    ? (mainCards.find((card) => card.league !== primaryCard.league) ??
      allHeroCards.find((card) => card.league !== primaryCard.league) ??
      null)
    : null;

  return {
    primaryCard,
    secondaryCard,
  };
}

export function clearPublicSiteMemoForTests(): void {
  publicSiteMemo = null;
  landingSelectiveMemo = null;
  comoFuncionaMemo = null;
  finishedResultsFastMemo = null;
  loginPreviewMemo = null;
}

export async function loadLoginPreviewData(): Promise<LoginPreviewData> {
  if (publicSiteMemo) {
    const memo = getPublicSiteMemo();
    const dataset = getPublicRedactedDataset(memo);
    if (dataset.games.length === 0) {
      return { primaryCard: null, secondaryCard: null };
    }
    if (loginPreviewMemo && loginPreviewMemo.datasetRef === memo.rawRef) {
      return loginPreviewMemo.value;
    }
    const built = buildLoginPreviewFromDataset(memo.rawRef);
    loginPreviewMemo = { datasetRef: memo.rawRef, value: built };
    return built;
  }

  const selective = loadSelectivePublicPreviewDataset(LOGIN_PREVIEW_LEAGUE_ORDER, 4);
  if (selective) {
    if (loginPreviewMemo && loginPreviewMemo.datasetRef === selective) {
      return loginPreviewMemo.value;
    }
    const built = buildLoginPreviewFromDataset(selective);
    if (built.primaryCard && built.secondaryCard) {
      loginPreviewMemo = { datasetRef: selective, value: built };
      return built;
    }
  }

  const memo = getPublicSiteMemo();
  const built = buildLoginPreviewFromDataset(memo.rawRef);
  loginPreviewMemo = { datasetRef: memo.rawRef, value: built };
  return built;
}

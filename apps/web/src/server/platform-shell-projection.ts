import {
  COMPETITION_BY_ID,
  MAX_POSITIVE_DECIMAL_ODDS,
  TIER1_LEAGUE_IDS,
  isBlockedMarketQuoteBook,
  isPermittedMarketQuoteBook,
  type PlatformSport,
} from "@pitchlab/contracts";
import { ALLOWED_BOOKMAKER_IDS } from "@pitchlab/ui/bookmakers";
import type {
  MatchPick,
  PlatformDataset,
  PlatformGame,
} from "@pitchlab/ui/types";
import { isMarketFresh } from "./spacetime";

export const CORE_SHELL_LEAGUES = new Set<string>(TIER1_LEAGUE_IDS);

export interface ExtendedShellPickWire {
  readonly id: string;
  readonly slotIndex: number;
  readonly category?: MatchPick["category"];
  readonly categoryLabel?: string;
  readonly risk?: MatchPick["risk"];
  readonly engineKey?: MatchPick["engineKey"];
  readonly engineName?: string;
  readonly marketGroup?: string;
  readonly selectionKey?: string;
  readonly market?: string;
  readonly line?: number | null;
  readonly conflictGroup?: MatchPick["conflictGroup"];
  readonly label: string;
  readonly p: number;
  readonly fairDecimal: number;
  readonly marketDecimal: number | null;
  readonly marketBookLabel?: string | null;
  readonly marketCapturedAtUtc?: string | null;
  readonly bookQuotes?: MatchPick["bookQuotes"];
  readonly edgePts: number | null;
  readonly suggestedUnits?: number;
  readonly result?: MatchPick["result"];
  readonly isDailyOpenPromo?: boolean;
  readonly isTipsterWeeklyOpen?: boolean;
  readonly tipsterSlug?: string;
  readonly isRedacted?: boolean;
}

export interface ExtendedShellGameWire {
  readonly id: string;
  readonly league: PlatformGame["league"];
  readonly leagueLabel: string;
  readonly leagueLogoUrl?: string;
  readonly sport: PlatformSport;
  readonly dayId: string;
  readonly kickoffUtc: string;
  readonly kickoffLocal: string;
  readonly status: PlatformGame["status"];
  readonly score?: PlatformGame["score"];
  readonly home: {
    readonly slug: string;
    readonly name: string;
    readonly shortName: string;
    readonly code: string;
    readonly logoUrl?: string;
    readonly form?: readonly string[];
  };
  readonly away: {
    readonly slug: string;
    readonly name: string;
    readonly shortName: string;
    readonly code: string;
    readonly logoUrl?: string;
    readonly form?: readonly string[];
  };
  readonly hasForecast?: boolean;
  readonly x12: PlatformGame["x12"];
  readonly projection?: PlatformGame["projection"];
  readonly goalLine?: PlatformGame["goalLine"];
  readonly confidenceScore: number | null;
  readonly confidenceLevel: PlatformGame["confidenceLevel"];
  readonly picks: readonly (MatchPick | ExtendedShellPickWire)[];
  readonly parlayCandidates?: MatchPick[];
  readonly preGame?: {
    readonly isRedacted?: boolean;
    readonly lineupsConfirmed60m?: boolean;
  };
}

export interface ExtendedShellPayload {
  readonly games: readonly (PlatformGame | ExtendedShellGameWire)[];
  readonly teams: NonNullable<PlatformDataset["teams"]>;
  readonly isRedactedForVisitor: boolean;
}

let cachedMxDayFormatter: Intl.DateTimeFormat | null | undefined;

function getMxDayFormatter(): Intl.DateTimeFormat | null {
  if (cachedMxDayFormatter !== undefined) return cachedMxDayFormatter;
  try {
    cachedMxDayFormatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Mexico_City",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
  } catch (err) {
    void err;
    cachedMxDayFormatter = null;
  }
  return cachedMxDayFormatter;
}

export function mxDayId(date: Date): string {
  const formatter = getMxDayFormatter();
  if (formatter) {
    try {
      return formatter.format(date);
    } catch (err) {
      void err;
    }
  }
  return date.toISOString().slice(0, 10);
}

export const INITIAL_SHELL_MAX_GAMES = 52;
export const INITIAL_SHELL_MAX_BYTES = 480 * 1024;

export function compareLeagueKickoffPriority(
  aLeague: string,
  aKickoffUtc: string,
  bLeague: string,
  bKickoffUtc: string,
): number {
  const aCore = CORE_SHELL_LEAGUES.has(aLeague) ? 0 : 1;
  const bCore = CORE_SHELL_LEAGUES.has(bLeague) ? 0 : 1;
  if (aCore !== bCore) return aCore - bCore;
  const aTier = COMPETITION_BY_ID[aLeague]?.prestigeTier ?? 4;
  const bTier = COMPETITION_BY_ID[bLeague]?.prestigeTier ?? 4;
  if (aTier !== bTier) return aTier - bTier;
  return (aKickoffUtc || "").localeCompare(bKickoffUtc || "");
}

export function compareShellGamePriority(a: PlatformGame, b: PlatformGame): number {
  return compareLeagueKickoffPriority(a.league, a.kickoffUtc, b.league, b.kickoffUtc);
}

export function filterTeamsForGames(
  teams: PlatformDataset["teams"],
  games: readonly PlatformGame[],
): NonNullable<PlatformDataset["teams"]> {
  const keys = new Set<string>();
  for (const g of games) {
    keys.add(`${g.league}:${g.home.slug}`);
    keys.add(`${g.league}:${g.away.slug}`);
  }
  return (teams ?? []).filter((t) => keys.has(`${t.league}:${t.slug}`));
}

export function collectPromoGameIds(
  games: readonly PlatformGame[],
  dailyPromoPickId: string,
  tipsterWeeklyPickId: string,
): Set<string> {
  const promoGameIds = new Set<string>();
  for (const g of games) {
    if (
      g.picks.some(
        (p) =>
          (dailyPromoPickId && p.id === dailyPromoPickId) ||
          (tipsterWeeklyPickId && p.id === tipsterWeeklyPickId),
      )
    ) {
      promoGameIds.add(g.id);
    }
  }
  return promoGameIds;
}

export function enforceStage1ByteBudget(
  initialStage1: PlatformDataset,
  allTeams: PlatformDataset["teams"],
  promoGameIds: ReadonlySet<string>,
): PlatformDataset {
  let stage1Games = initialStage1.games;
  let stage1 = initialStage1;

  if (Buffer.byteLength(JSON.stringify(stage1), "utf8") > INITIAL_SHELL_MAX_BYTES) {
    stage1Games = stage1Games.map((g) => ({
      ...g,
      picks: g.picks.map((pk, idx) =>
        idx === 0 ? pk : { ...pk, bookQuotes: undefined },
      ),
    }));
    stage1 = {
      ...stage1,
      games: stage1Games,
    };
  }

  while (
    stage1Games.length > 1 &&
    Buffer.byteLength(JSON.stringify(stage1), "utf8") > INITIAL_SHELL_MAX_BYTES
  ) {
    let dropIdx = -1;
    for (let i = stage1Games.length - 1; i >= 0; i -= 1) {
      if (!promoGameIds.has(stage1Games[i]!.id)) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    stage1Games = [...stage1Games.slice(0, dropIdx), ...stage1Games.slice(dropIdx + 1)];
    stage1 = {
      ...stage1,
      games: stage1Games,
      teams: filterTeamsForGames(allTeams, stage1Games),
    };
  }

  return stage1;
}

export function splitInitialShellDataset(
  slim: PlatformDataset,
  nowMs: number = Date.now(),
): PlatformDataset {
  const todayStr = mxDayId(new Date(nowMs));
  const tomorrowStr = mxDayId(new Date(nowMs + 86_400_000));

  const upcomingDays = Array.from(
    new Set(
      slim.games
        .filter((g) => g.status !== "FT" && g.dayId)
        .map((g) => g.dayId),
    ),
  ).sort();
  const primaryDay =
    upcomingDays.includes(todayStr)
      ? todayStr
      : (upcomingDays.find((d) => d >= todayStr) ?? upcomingDays[0] ?? todayStr);
  const secondaryDay =
    primaryDay === todayStr
      ? tomorrowStr
      : (upcomingDays.find((d) => d > primaryDay) ?? tomorrowStr);

  const isPromoGame = (g: PlatformGame): boolean =>
    g.picks.some(
      (p) =>
        (slim.dailyPromoPickId && p.id === slim.dailyPromoPickId) ||
        (slim.tipsterWeeklyPickId && p.id === slim.tipsterWeeklyPickId),
    );

  const selected: PlatformGame[] = [];
  const selectedIds = new Set<string>();
  const promoGameIds = new Set<string>();
  const addGame = (g: PlatformGame): void => {
    if (selected.length >= INITIAL_SHELL_MAX_GAMES || selectedIds.has(g.id)) return;
    selectedIds.add(g.id);
    if (isPromoGame(g)) promoGameIds.add(g.id);
    selected.push(
      projectShellGame(g, {
        keepParlayCandidates: false,
        isVisitorRedacted: slim.isServerRedactedForVisitor,
        nowMs,
      }),
    );
  };

  for (const g of slim.games) {
    if (selected.length >= INITIAL_SHELL_MAX_GAMES) break;
    if (isPromoGame(g)) {
      addGame(g);
    }
  }

  const liveGames = slim.games
    .filter((g) => g.status === "LIVE")
    .sort(compareShellGamePriority);
  for (const g of liveGames) {
    if (selected.length >= INITIAL_SHELL_MAX_GAMES) break;
    addGame(g);
  }

  const primaryGames = slim.games
    .filter((g) => g.status !== "FT" && g.dayId === primaryDay)
    .sort(compareShellGamePriority);
  for (const g of primaryGames) {
    if (selected.length >= INITIAL_SHELL_MAX_GAMES) break;
    addGame(g);
  }

  if (selected.length < INITIAL_SHELL_MAX_GAMES) {
    const secondaryGames = slim.games
      .filter((g) => {
        if (g.status === "FT" || g.dayId !== secondaryDay) return false;
        if (CORE_SHELL_LEAGUES.has(g.league)) return true;
        const tier = COMPETITION_BY_ID[g.league]?.prestigeTier ?? 4;
        return tier <= 2;
      })
      .sort(compareShellGamePriority);
    for (const g of secondaryGames) {
      if (selected.length >= INITIAL_SHELL_MAX_GAMES) break;
      addGame(g);
    }
  }

  if (selected.length === 0) {
    for (const g of slim.games.slice(0, 12)) addGame(g);
  }

  const stage1Leagues = slim.leagues.map((lg) => ({
    ...lg,
    standings: [],
  }));

  const stage1: PlatformDataset = {
    ...slim,
    serverNowUtc: new Date(nowMs).toISOString(),
    playerProps: [],
    leagues: stage1Leagues,
    games: selected,
    teams: filterTeamsForGames(slim.teams, selected),
  };

  return enforceStage1ByteBudget(stage1, slim.teams, promoGameIds);
}

export function projectBaseExtendPick(pk: MatchPick): ExtendedShellPickWire {
  return {
    id: pk.id,
    slotIndex: pk.slotIndex,
    ...(pk.market !== undefined ? { market: pk.market } : {}),
    ...(pk.line !== undefined ? { line: pk.line } : {}),
    label: pk.label,
    p: pk.p,
    fairDecimal: pk.fairDecimal,
    marketDecimal: pk.marketDecimal,
    ...(pk.marketBookLabel !== undefined ? { marketBookLabel: pk.marketBookLabel } : {}),
    edgePts: pk.edgePts,
    ...(pk.result === "hit" || pk.result === "miss" ? { result: pk.result } : {}),
    ...(pk.isDailyOpenPromo ? { isDailyOpenPromo: true } : {}),
    ...(pk.isTipsterWeeklyOpen ? { isTipsterWeeklyOpen: true } : {}),
    ...(pk.isRedacted !== undefined ? { isRedacted: pk.isRedacted } : {}),
  };
}

export function projectBaseExtendGame(
  g: PlatformGame,
  nowMs: number,
  isVisitorRedacted: boolean,
): ExtendedShellGameWire {
  const projected = projectShellGame(g, {
    keepParlayCandidates: false,
    isVisitorRedacted,
    nowMs,
  });
  const firstPick = projected.picks[0];
  return {
    id: projected.id,
    league: projected.league,
    leagueLabel: projected.leagueLabel,
    sport: projected.sport,
    dayId: projected.dayId,
    kickoffUtc: projected.kickoffUtc,
    kickoffLocal: projected.kickoffLocal,
    status: projected.status,
    ...(projected.score ? { score: projected.score } : {}),
    home: {
      slug: projected.home.slug,
      name: projected.home.name,
      shortName: projected.home.shortName,
      code: projected.home.code,
      ...(projected.home.logoUrl ? { logoUrl: projected.home.logoUrl } : {}),
      ...(projected.home.form && projected.home.form.length > 0
        ? { form: projected.home.form }
        : {}),
    },
    away: {
      slug: projected.away.slug,
      name: projected.away.name,
      shortName: projected.away.shortName,
      code: projected.away.code,
      ...(projected.away.logoUrl ? { logoUrl: projected.away.logoUrl } : {}),
      ...(projected.away.form && projected.away.form.length > 0
        ? { form: projected.away.form }
        : {}),
    },
    ...(projected.hasForecast !== undefined ? { hasForecast: projected.hasForecast } : {}),
    x12: projected.x12,
    ...(projected.projection ? { projection: projected.projection } : {}),
    ...(projected.goalLine !== undefined ? { goalLine: projected.goalLine } : {}),
    confidenceScore: projected.confidenceScore,
    confidenceLevel: projected.confidenceLevel,
    picks: firstPick ? [projectBaseExtendPick(firstPick)] : [],
    preGame: {
      ...(projected.preGame?.isRedacted ? { isRedacted: true } : {}),
      ...(projected.preGame?.lineupsConfirmed60m ? { lineupsConfirmed60m: true } : {}),
    },
  };
}

function roundFiniteDecimals(value: number, scale: number): number {
  return Math.round(value * scale) / scale;
}

function roundShellPickDecimal(pk: MatchPick): number {
  return pk.marketDecimal !== null && Number.isFinite(pk.marketDecimal) && pk.marketDecimal > 1
    ? pk.marketDecimal
    : pk.fairDecimal;
}

function clampParlayEdge(edgePts: number | null | undefined): number {
  if (typeof edgePts !== "number" || !Number.isFinite(edgePts)) return 0;
  return Math.max(-5, Math.min(20, edgePts));
}

function parlayPickSemanticKey(pk: MatchPick): string {
  return `${pk.market ?? ""}:${pk.selectionKey}:${pk.line ?? ""}`;
}

function selectTopParlayPair(
  pool: readonly MatchPick[],
  minLegDecimal: number,
  idealLegDecimal: number,
): readonly MatchPick[] {
  const eligible = pool.filter((pk) => {
    if (pk.isRedacted || pk.market === "correct_score") return false;
    if (!Number.isFinite(pk.p) || pk.p < 0.52 || pk.p >= 0.99) return false;
    const dec = roundShellPickDecimal(pk);
    return Number.isFinite(dec) && dec >= minLegDecimal;
  });
  if (eligible.length === 0) return [];
  const sortedByProb = eligible.slice().sort((a, b) => {
    if (Math.abs(b.p - a.p) > 1e-6) return b.p - a.p;
    const edgeDiff = clampParlayEdge(b.edgePts) - clampParlayEdge(a.edgePts);
    if (Math.abs(edgeDiff) > 1e-6) return edgeDiff;
    const distDiff =
      Math.abs(roundShellPickDecimal(a) - idealLegDecimal) -
      Math.abs(roundShellPickDecimal(b) - idealLegDecimal);
    if (Math.abs(distDiff) > 1e-6) return distDiff;
    return a.id.localeCompare(b.id);
  });
  const first = sortedByProb[0]!;
  if (sortedByProb.length === 1) return [first];
  const firstRef = roundShellPickDecimal(first);
  const diverseAlt = sortedByProb
    .slice(1)
    .sort((a, b) => {
      const aSpread = roundShellPickDecimal(a) >= firstRef + 0.12 ? 1 : 0;
      const bSpread = roundShellPickDecimal(b) >= firstRef + 0.12 ? 1 : 0;
      if (bSpread !== aSpread) return bSpread - aSpread;
      const distA = Math.abs(roundShellPickDecimal(a) - idealLegDecimal);
      const distB = Math.abs(roundShellPickDecimal(b) - idealLegDecimal);
      if (Math.abs(distA - distB) > 0.08) return distA - distB;
      if (Math.abs(b.p - a.p) > 1e-6) return b.p - a.p;
      return a.id.localeCompare(b.id);
    })[0];
  return diverseAlt && diverseAlt.id !== first.id ? [first, diverseAlt] : [first];
}

function selectNeededParlayCandidates(
  keptPicks: readonly MatchPick[],
  extraPool: readonly MatchPick[],
  nowMs: number,
): MatchPick[] | undefined {
  if (extraPool.length === 0) return undefined;
  const keptIds = new Set(keptPicks.map((pk) => pk.id));
  const keptSemanticKeys = new Set(keptPicks.map(parlayPickSemanticKey));
  const combined: MatchPick[] = [...keptPicks];
  const seenKeys = new Set(keptSemanticKeys);
  for (const cand of extraPool) {
    const key = parlayPickSemanticKey(cand);
    if (keptIds.has(cand.id) || seenKeys.has(key)) continue;
    seenKeys.add(key);
    combined.push(cand);
  }
  const idealLegDecimal = Math.pow(5.0, 0.25);
  const pickedStandard = selectTopParlayPair(combined, 1.35, idealLegDecimal);
  const pickedTarget = selectTopParlayPair(combined, 1.4, Math.pow(5.0, 1 / 3));
  const chosenExtras: MatchPick[] = [];
  const chosenIds = new Set<string>();
  for (const leg of [...pickedStandard, ...pickedTarget]) {
    if (keptIds.has(leg.id) || chosenIds.has(leg.id)) continue;
    const key = parlayPickSemanticKey(leg);
    if (keptSemanticKeys.has(key)) continue;
    chosenIds.add(leg.id);
    chosenExtras.push(projectShellPick(leg, { includeQuotes: false, nowMs }));
    if (chosenExtras.length >= 2) break;
  }
  return chosenExtras.length > 0 ? chosenExtras : undefined;
}

export function projectParlayExtendPick(pk: MatchPick): ExtendedShellPickWire {
  return {
    id: pk.id,
    slotIndex: pk.slotIndex,
    ...(pk.category !== "principal" ? { category: pk.category } : {}),
    ...(pk.categoryLabel && pk.categoryLabel !== "Pick principal"
      ? { categoryLabel: pk.categoryLabel }
      : {}),
    ...(pk.risk !== "medio" ? { risk: pk.risk } : {}),
    ...(pk.engineKey !== "tachyon" ? { engineKey: pk.engineKey } : {}),
    ...(pk.engineName && pk.engineName !== "Spacetime" ? { engineName: pk.engineName } : {}),
    ...(pk.marketGroup ? { marketGroup: pk.marketGroup } : {}),
    ...(pk.selectionKey ? { selectionKey: pk.selectionKey } : {}),
    ...(pk.market !== undefined ? { market: pk.market } : {}),
    ...(pk.line !== undefined && pk.line !== null ? { line: pk.line } : {}),
    ...(pk.conflictGroup !== "independent" ? { conflictGroup: pk.conflictGroup } : {}),
    label: pk.label,
    p: pk.p,
    fairDecimal: pk.fairDecimal,
    marketDecimal: pk.marketDecimal,
    ...(pk.marketBookLabel ? { marketBookLabel: pk.marketBookLabel } : {}),
    ...(pk.marketCapturedAtUtc ? { marketCapturedAtUtc: pk.marketCapturedAtUtc } : {}),
    ...(pk.bookQuotes && pk.bookQuotes.length > 0 ? { bookQuotes: pk.bookQuotes } : {}),
    edgePts: pk.edgePts,
    ...(pk.suggestedUnits !== 1 ? { suggestedUnits: pk.suggestedUnits } : {}),
    ...(pk.result === "hit" || pk.result === "miss" ? { result: pk.result } : {}),
    ...(pk.isDailyOpenPromo ? { isDailyOpenPromo: true } : {}),
    ...(pk.isTipsterWeeklyOpen ? { isTipsterWeeklyOpen: true } : {}),
    ...(pk.tipsterSlug ? { tipsterSlug: pk.tipsterSlug } : {}),
    ...(pk.isRedacted ? { isRedacted: true } : {}),
  };
}

const PARLAY_EXTEND_MAX_BYTES = 280 * 1024;
const PARLAY_EXTEND_MAX_GAMES = 180;

export function projectParlayExtendPayload(
  slim: PlatformDataset,
  nowMs: number,
): ExtendedShellPayload {
  const parlayHorizonMs = nowMs + 2 * 86_400_000;
  const extendedHorizonMs = nowMs + 7 * 86_400_000;
  const isVisitorRedacted = slim.isServerRedactedForVisitor;

  const activeGames = slim.games
    .filter((g) => g.status !== "FT")
    .sort((a, b) => {
      const aLive = a.status === "LIVE" ? 0 : 1;
      const bLive = b.status === "LIVE" ? 0 : 1;
      if (aLive !== bLive) return aLive - bLive;
      const aMs = Date.parse(a.kickoffUtc);
      const bMs = Date.parse(b.kickoffUtc);
      const aInWindow = !Number.isFinite(aMs) || aMs <= parlayHorizonMs ? 0 : 1;
      const bInWindow = !Number.isFinite(bMs) || bMs <= parlayHorizonMs ? 0 : 1;
      if (aInWindow !== bInWindow) return aInWindow - bInWindow;
      return compareShellGamePriority(a, b);
    });

  const wireGames: ExtendedShellGameWire[] = [];
  const coreTeamKeys = new Set<string>();

  for (const g of activeGames) {
    if (wireGames.length >= PARLAY_EXTEND_MAX_GAMES) break;
    const kickoffMs = Date.parse(g.kickoffUtc);
    const isCoreLeague = CORE_SHELL_LEAGUES.has(g.league);
    const withinParlayHorizon = !Number.isFinite(kickoffMs) || kickoffMs <= parlayHorizonMs;
    const withinExtendedHorizon = !Number.isFinite(kickoffMs) || kickoffMs <= extendedHorizonMs;
    if (g.status !== "LIVE" && !withinExtendedHorizon && !isCoreLeague) {
      continue;
    }

    const hasPromoOpenPick = g.picks.some(
      (p) => Boolean(p.isDailyOpenPromo) || Boolean(p.isTipsterWeeklyOpen),
    );
    const lockedVisitorGame = isVisitorRedacted && !hasPromoOpenPick;
    if (isCoreLeague) {
      coreTeamKeys.add(`${g.league}:${g.home.slug}`);
      coreTeamKeys.add(`${g.league}:${g.away.slug}`);
    }
    const pickLimit = lockedVisitorGame
      ? 1
      : withinParlayHorizon
        ? 4
        : isCoreLeague
          ? 2
          : 1;
    const keptPicks = g.picks.slice(0, pickLimit);
    const canUseParlayWindow = !lockedVisitorGame && withinParlayHorizon;
    const overflowPicks = g.picks.slice(keptPicks.length);
    const hasKeptEligibleLeg = keptPicks.some((pk) => {
      if (pk.isRedacted || pk.market === "correct_score") return false;
      const dec = roundShellPickDecimal(pk);
      return Number.isFinite(pk.p) && pk.p >= 0.52 && Number.isFinite(dec) && dec >= 1.35;
    });
    const rawCandidates = canUseParlayWindow
      ? selectNeededParlayCandidates(
          keptPicks,
          [...overflowPicks, ...(g.parlayCandidates ?? [])],
          nowMs,
        )
      : undefined;
    const parlayCandidates =
      rawCandidates && hasKeptEligibleLeg ? rawCandidates.slice(0, 1) : rawCandidates;

    const projectedPicks = keptPicks.map((pk, idx) => {
      const wire = projectParlayExtendPick(pk);
      if (!withinParlayHorizon && idx >= 1 && wire.bookQuotes) {
        return { ...wire, bookQuotes: undefined };
      }
      if (idx >= 2 && wire.bookQuotes && wire.bookQuotes.length > 2) {
        return { ...wire, bookQuotes: wire.bookQuotes.slice(0, 2) };
      }
      return wire;
    });

    wireGames.push({
      id: g.id,
      league: g.league,
      leagueLabel: g.leagueLabel,
      ...(g.leagueLogoUrl ? { leagueLogoUrl: g.leagueLogoUrl } : {}),
      sport: g.sport,
      dayId: g.dayId,
      kickoffUtc: g.kickoffUtc,
      kickoffLocal: g.kickoffLocal,
      status: g.status,
      ...(g.score ? { score: g.score } : {}),
      home: {
        slug: g.home.slug,
        name: g.home.name,
        shortName: g.home.shortName,
        code: g.home.code,
        ...(g.home.logoUrl ? { logoUrl: g.home.logoUrl } : {}),
      },
      away: {
        slug: g.away.slug,
        name: g.away.name,
        shortName: g.away.shortName,
        code: g.away.code,
        ...(g.away.logoUrl ? { logoUrl: g.away.logoUrl } : {}),
      },
      ...(g.hasForecast !== undefined ? { hasForecast: g.hasForecast } : {}),
      x12: g.x12,
      ...(g.projection ? { projection: g.projection } : {}),
      confidenceScore: g.confidenceScore,
      confidenceLevel: g.confidenceLevel,
      picks: projectedPicks,
      ...(parlayCandidates ? { parlayCandidates } : {}),
      ...(lockedVisitorGame || g.preGame?.isRedacted
        ? { preGame: { isRedacted: true } }
        : {}),
    });
  }

  const coreActiveTeams = (slim.teams ?? [])
    .filter((t) => coreTeamKeys.has(`${t.league}:${t.slug}`))
    .slice(0, 24);
  const resolvedTeams =
    coreActiveTeams.length > 0 ? coreActiveTeams : (slim.teams ?? []).slice(0, 16);

  let gamesOut = wireGames;
  let payload: ExtendedShellPayload = {
    games: gamesOut,
    teams: resolvedTeams,
    isRedactedForVisitor: isVisitorRedacted,
  };

  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > PARLAY_EXTEND_MAX_BYTES) {
    gamesOut = gamesOut.map((g) => ({
      ...g,
      picks: g.picks.map((pk, idx) =>
        idx >= 1 && pk.bookQuotes ? { ...pk, bookQuotes: undefined } : pk,
      ),
    }));
    payload = { ...payload, games: gamesOut };
  }

  if (Buffer.byteLength(JSON.stringify(payload), "utf8") > PARLAY_EXTEND_MAX_BYTES) {
    let low = 1;
    let high = gamesOut.length;
    let best = 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const candidate: ExtendedShellPayload = {
        ...payload,
        games: gamesOut.slice(0, mid),
      };
      if (Buffer.byteLength(JSON.stringify(candidate), "utf8") <= PARLAY_EXTEND_MAX_BYTES) {
        best = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    payload = { ...payload, games: gamesOut.slice(0, best) };
  }

  return payload;
}

export function projectExtendShellDataset(
  slim: PlatformDataset,
  nowMs: number,
): PlatformDataset {
  const parlayHorizonMs = nowMs + 2 * 86_400_000;
  return {
    ...slim,
    games: slim.games.map((g) => {
      const isFinished = g.status === "FT";
      const keptPicks = isFinished ? g.picks.slice(0, 2) : g.picks.slice(0, 4);
      const hasPromoOpenPick = keptPicks.some(
        (p) => Boolean(p.isDailyOpenPromo) || Boolean(p.isTipsterWeeklyOpen),
      );
      const lockedVisitorGame =
        slim.isServerRedactedForVisitor && !isFinished && !hasPromoOpenPick;
      const kickoffMs = Date.parse(g.kickoffUtc);
      const canUseParlayWindow =
        !isFinished &&
        !lockedVisitorGame &&
        (!Number.isFinite(kickoffMs) || kickoffMs <= parlayHorizonMs);
      const overflowPicks = g.picks.slice(keptPicks.length);
      const parlayCandidates = canUseParlayWindow
        ? selectNeededParlayCandidates(
            keptPicks,
            [...overflowPicks, ...(g.parlayCandidates ?? [])],
            nowMs,
          )
        : undefined;
      return {
        ...g,
        picks: keptPicks,
        ...(parlayCandidates ? { parlayCandidates } : { parlayCandidates: undefined }),
      };
    }),
  };
}

export function projectShellPick(
  pk: MatchPick,
  opts: { includeQuotes: boolean; nowMs: number },
): MatchPick {
  const roundedP = roundFiniteDecimals(pk.p, 10_000);
  let compactQuotes: MatchPick["bookQuotes"] = undefined;

  if (opts.includeQuotes && !pk.isRedacted && pk.bookQuotes && pk.bookQuotes.length > 0) {
    const filtered = pk.bookQuotes
      .filter(
        (q) =>
          Number.isFinite(q.decimal) &&
          q.decimal > 1.01 &&
          q.decimal <= MAX_POSITIVE_DECIMAL_ODDS &&
          ALLOWED_BOOKMAKER_IDS.has(q.book) &&
          isPermittedMarketQuoteBook(q.book, q.bookLabel) &&
          isMarketFresh(q.capturedAtUtc, opts.nowMs),
      )
      .slice(0, 3)
      .map((q) => ({
        book: q.book,
        bookLabel: q.bookLabel,
        decimal: q.decimal,
        capturedAtUtc: q.capturedAtUtc,
        ...(q.openingDecimal != null && Math.abs(q.openingDecimal - q.decimal) >= 0.01
          ? { openingDecimal: q.openingDecimal }
          : {}),
        ...(q.movementDirection && q.movementDirection !== "stable"
          ? { movementDirection: q.movementDirection }
          : {}),
        ...(q.isBest ? { isBest: true } : {}),
      }));
    if (filtered.length > 0) {
      compactQuotes = filtered;
    }
  }

  const topBookLabel = typeof pk.marketBookLabel === "string" ? pk.marketBookLabel.trim() : "";
  const topBookPrimary = topBookLabel.split(/[·|]/)[0]?.trim() ?? topBookLabel;
  const topMarketAllowed =
    !pk.isRedacted &&
    pk.marketDecimal !== null &&
    Number.isFinite(pk.marketDecimal) &&
    pk.marketDecimal > 1.01 &&
    pk.marketDecimal <= MAX_POSITIVE_DECIMAL_ODDS &&
    topBookLabel.length > 0 &&
    !isBlockedMarketQuoteBook(topBookPrimary, topBookLabel) &&
    isPermittedMarketQuoteBook(topBookPrimary, topBookLabel) &&
    isMarketFresh(pk.marketCapturedAtUtc, opts.nowMs);

  const roundedEdge =
    topMarketAllowed && pk.edgePts !== null && Number.isFinite(pk.edgePts)
      ? roundFiniteDecimals(pk.edgePts, 100)
      : null;

  return {
    id: pk.id,
    gameId: pk.gameId,
    league: pk.league,
    leagueLabel: pk.leagueLabel,
    matchLabel: pk.matchLabel,
    kickoffLocal: pk.kickoffLocal,
    gameStatus: pk.gameStatus,
    slotIndex: pk.slotIndex,
    category: pk.category,
    categoryLabel: pk.categoryLabel,
    risk: pk.risk,
    engineKey: pk.engineKey,
    engineName: pk.engineName,
    marketGroup: pk.marketGroup,
    selectionKey: pk.selectionKey,
    ...(pk.market !== undefined ? { market: pk.market } : {}),
    ...(pk.line !== undefined ? { line: pk.line } : {}),
    conflictGroup: pk.conflictGroup,
    label: pk.label,
    rationale: "",
    p: roundedP,
    fairDecimal: pk.fairDecimal,
    fairAmerican: pk.fairAmerican,
    marketDecimal: topMarketAllowed ? pk.marketDecimal : null,
    marketAmerican: topMarketAllowed ? pk.marketAmerican : null,
    ...(topMarketAllowed && pk.marketBookLabel !== undefined
      ? { marketBookLabel: pk.marketBookLabel }
      : {}),
    ...(topMarketAllowed && pk.marketCapturedAtUtc !== undefined
      ? { marketCapturedAtUtc: pk.marketCapturedAtUtc }
      : {}),
    ...(compactQuotes ? { bookQuotes: compactQuotes } : {}),
    edgePts: roundedEdge,
    confidenceScore: pk.confidenceScore,
    suggestedUnits: pk.suggestedUnits,
    ...(pk.result === "hit" || pk.result === "miss" ? { result: pk.result } : {}),
    ...(pk.isDailyOpenPromo ? { isDailyOpenPromo: true } : {}),
    ...(pk.isTipsterWeeklyOpen ? { isTipsterWeeklyOpen: true } : {}),
    ...(pk.tipsterSlug ? { tipsterSlug: pk.tipsterSlug } : {}),
    ...(pk.isRedacted !== undefined ? { isRedacted: pk.isRedacted } : {}),
  };
}

export function projectShellGame(
  g: PlatformGame,
  opts: { keepParlayCandidates: boolean; isVisitorRedacted: boolean; nowMs: number },
): PlatformGame {
  const isFinished = g.status === "FT";
  const hasPromoOpenPick = g.picks.some(
    (p) => Boolean(p.isDailyOpenPromo) || Boolean(p.isTipsterWeeklyOpen),
  );
  const lockedVisitorGame = opts.isVisitorRedacted && !isFinished && !hasPromoOpenPick;
  const shellPicks = isFinished ? g.picks.slice(0, 2) : g.picks;

  const projectedParlayCandidates =
    opts.keepParlayCandidates &&
    !isFinished &&
    !lockedVisitorGame &&
    g.parlayCandidates &&
    g.parlayCandidates.length > 0
      ? g.parlayCandidates
          .slice(0, 3)
          .map((pk) => projectShellPick(pk, { includeQuotes: false, nowMs: opts.nowMs }))
      : undefined;

  const canKeepMatchContext =
    !lockedVisitorGame &&
    !g.preGame?.isRedacted &&
    Boolean(
      g.preGame?.matchContext &&
        (g.preGame.matchContext.isLocalDerby ||
          g.preGame.matchContext.referee ||
          g.preGame.matchContext.refereeStats),
    );

  const roundedX12: [number, number, number] | null = g.x12
    ? [
        roundFiniteDecimals(g.x12[0], 10_000),
        roundFiniteDecimals(g.x12[1], 10_000),
        roundFiniteDecimals(g.x12[2], 10_000),
      ]
    : null;
  const roundedProjection = g.projection
    ? {
        home: roundFiniteDecimals(g.projection.home, 100),
        away: roundFiniteDecimals(g.projection.away, 100),
        total: roundFiniteDecimals(g.projection.total, 100),
      }
    : null;
  const roundedGoalLine = g.goalLine
    ? {
        line: g.goalLine.line,
        pOver: roundFiniteDecimals(g.goalLine.pOver, 10_000),
      }
    : undefined;

  return {
    id: g.id,
    league: g.league,
    leagueLabel: g.leagueLabel,
    ...(g.leagueLogoUrl ? { leagueLogoUrl: g.leagueLogoUrl } : {}),
    sport: g.sport,
    round: g.round,
    dayId: g.dayId,
    dayLabel: g.dayLabel,
    kickoffUtc: g.kickoffUtc,
    kickoffLocal: g.kickoffLocal,
    venue: g.venue,
    ...(g.referee ? { referee: g.referee } : {}),
    ...(g.neutralSite !== undefined ? { neutralSite: g.neutralSite } : {}),
    status: g.status,
    ...(g.score ? { score: g.score } : {}),
    home: g.home,
    away: g.away,
    ...(g.hasForecast !== undefined ? { hasForecast: g.hasForecast } : {}),
    x12: roundedX12,
    projection: roundedProjection,
    ...(roundedGoalLine !== undefined ? { goalLine: roundedGoalLine } : {}),
    confidenceScore: g.confidenceScore,
    confidenceLevel: g.confidenceLevel,
    picks: shellPicks.map((pk) =>
      projectShellPick(pk, {
        includeQuotes: !isFinished && !lockedVisitorGame,
        nowMs: opts.nowMs,
      }),
    ),
    ...(projectedParlayCandidates ? { parlayCandidates: projectedParlayCandidates } : {}),
    preGame: g.preGame
      ? {
          ...(g.preGame.isRedacted ? { isRedacted: true } : {}),
          cortexSynthesis: "",
          tacticalKeys: [],
          lineupStatusLabel: "",
          lineupsConfirmed60m: g.preGame.lineupsConfirmed60m,
          absences: [],
          moneyFlow: null,
          ...(canKeepMatchContext && g.preGame.matchContext
            ? {
                matchContext: {
                  ...(g.preGame.matchContext.isLocalDerby ? { isLocalDerby: true } : {}),
                  ...(g.preGame.matchContext.referee
                    ? { referee: g.preGame.matchContext.referee }
                    : {}),
                  ...(g.preGame.matchContext.refereeStats
                    ? { refereeStats: g.preGame.matchContext.refereeStats }
                    : {}),
                },
              }
            : {}),
        }
      : g.preGame,
    markets: [],
    factors: [],
    headToHead: [],
    ...(g.restDays ? { restDays: g.restDays } : {}),
    ...(g.counts && !lockedVisitorGame ? { counts: g.counts } : {}),
    updatedAtLabel: g.updatedAtLabel,
    spacetime: null,
  };
}

export function withoutGameDetail(
  dataset: PlatformDataset,
  nowMs: number = Date.now(),
): PlatformDataset {
  const parlayCandidateHorizonMs = nowMs + 2 * 86_400_000;
  const activeShellLeagues = new Set<string>([
    ...CORE_SHELL_LEAGUES,
    ...dataset.games.map((g) => g.league),
  ]);
  return {
    ...dataset,
    serverNowUtc: dataset.serverNowUtc ?? new Date(nowMs).toISOString(),
    playerProps: [],
    leagues: dataset.leagues.map((lg) => ({
      ...lg,
      standings: [],
    })),
    teams: (dataset.teams ?? []).filter((t) => {
      if (CORE_SHELL_LEAGUES.has(t.league)) return true;
      if (!activeShellLeagues.has(t.league)) return false;
      const tier = COMPETITION_BY_ID[t.league]?.prestigeTier ?? 4;
      return tier <= 2;
    }),
    games: dataset.games.map((g) => {
      const kickoffMs = Date.parse(g.kickoffUtc);
      const keepParlayCandidates =
        g.status !== "FT" &&
        (!Number.isFinite(kickoffMs) || kickoffMs <= parlayCandidateHorizonMs);
      return projectShellGame(g, {
        keepParlayCandidates,
        isVisitorRedacted: dataset.isServerRedactedForVisitor,
        nowMs,
      });
    }),
  };
}

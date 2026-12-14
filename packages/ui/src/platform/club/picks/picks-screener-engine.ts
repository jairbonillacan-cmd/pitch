import { isLivePhaseActive, type LiveScoreboardEntry } from "@pitchlab/contracts/client";
import type { SofascoreKpiItem } from "../../../components/ui/primitives";
import { isPickUnlocked } from "../../access-guard";
import { resolvePreferredBookQuote, normalizeBookKey } from "../../bookmakers";
import { computeLivePickProgress, type LivePickProgressItem } from "../../live/live-pick-progress";
import { liveMatchStore } from "../../live/live-store";
import {
  catalogCategoryToLegacyFilter,
  catalogEvidenceToWindowItems,
  catalogPickItemToMatchPick,
  scoreRecommendedCatalogPick,
  selectPicksOfTheDay,
  type CatalogPickItem,
  type MatchPicksCatalog,
} from "../../picks-catalog";
import { smoothOddsWeight, type ScreenerSportFilter } from "../../screener-views";
import type { JournalEntry, MatchPick, PlatformGame, PlatformMarketRow, ViewerRole } from "../../types";
import { matchesSportFilter } from "../home/home-model";
import { classifyOddsMovement } from "./BookmakerComparePill";
import { extractEvidenceWindows } from "./EvidenceWindowPills";
import {
  EXTENDED_SYNTH_MARKETS,
  MAX_AUDITABLE_EDGE_PTS,
  MAX_DEVIG_DIVERGENCE_PROB,
  MAX_SHARP_AUDITABLE_EV_PCT,
  MAX_SOFT_AUDITABLE_EV_PCT,
  TRIVIAL_ODDS_FLOOR,
  bandOf,
  buildCompactEvidenceBullets,
  buildFallbackCatalogPickItem,
  buildMarketLookupKey,
  defaultFamilyForSport,
  directionToFilterBucket,
  ensurePickLabelWithUnit,
  evaluateAuditableQuotePricing,
  formatProjectedScore,
  isLineSensitiveMarket,
  isSharpQuoteBook,
  marketRowToScreenerPick,
  matchesMarketFamily,
  normText,
  primaryFamilyOf,
  resolveMarketFamilyIdFromRaw,
  resolvePickPeriod,
  resolvePlayerPositionBucket,
  resolveSameBookDeVigProbForMarket,
  resolveSettlementStatus,
  resolveSideBucket,
  safeParseTimestamp,
  type Band,
  type DirectionFilter,
  type LiveTrackedPickView,
  type MarketFamilyFilter,
  type PeriodFilter,
  type PickTypeFilter,
  type ScreenerItem,
  type ScreenerSortExtended,
  type TimingMode,
} from "./picks-finder-model";

export interface BuildAllScreenerItemsParams {
  readonly screenerGames: readonly PlatformGame[];
  readonly liveBoardEntries: readonly LiveScoreboardEntry[] | undefined;
  readonly mergedCatalogs: Readonly<Record<string, MatchPicksCatalog>>;
  readonly preferredBooks: readonly string[];
  readonly viewerRole: ViewerRole;
}

export function buildAllScreenerItems(params: BuildAllScreenerItemsParams): ScreenerItem[] {
  const { screenerGames, liveBoardEntries, mergedCatalogs, preferredBooks, viewerRole } = params;
    const boardEntries = liveBoardEntries ?? [];
    const liveByGameId = new Map<string, LiveScoreboardEntry>(
      boardEntries.map((e) => [e.gameId, e]),
    );
    const out: ScreenerItem[] = [];

    for (const game of screenerGames) {
      const isSettled = game.status === "FT";
      const liveEntry = liveByGameId.get(game.id);
      const isLiveGame =
        !isSettled &&
        (game.status === "LIVE" || Boolean(liveEntry && isLivePhaseActive(liveEntry.phase)));
      const tabBucket: TimingMode = isSettled ? "settled" : isLiveGame ? "live" : "upcoming";
      const gameProjectedLabel = formatProjectedScore(game);

      const marketByKey =
        game.markets.length > 0 ? new Map<string, PlatformMarketRow>() : null;
      if (marketByKey) {
        for (const m of game.markets) {
          const normMarket = m.market.toLowerCase();
          marketByKey.set(buildMarketLookupKey(normMarket, m.selection, m.line), m);
          if (normMarket === "h2h") {
            marketByKey.set(buildMarketLookupKey("1x2", m.selection, m.line), m);
          } else if (normMarket === "1x2") {
            marketByKey.set(buildMarketLookupKey("h2h", m.selection, m.line), m);
          } else if (
            (normMarket.startsWith("totals_") || normMarket === "over_under") &&
            typeof m.line === "number" &&
            Number.isFinite(m.line)
          ) {
            const aliasKey = buildMarketLookupKey("totals", m.selection, m.line);
            if (!marketByKey.has(aliasKey)) {
              marketByKey.set(aliasKey, m);
            }
          }
        }
      }

      const liveDetail = isLiveGame ? liveMatchStore(game.id).getSnapshot().data : null;
      const serverCatalog = mergedCatalogs[game.id] ?? null;

      if (serverCatalog && serverCatalog.picks.length > 0) {
        for (let idx = 0; idx < serverCatalog.picks.length; idx += 1) {
          const rawCatItem = serverCatalog.picks[idx]!;
          const normalizedLabel = rawCatItem.isRedacted
            ? rawCatItem.label
            : ensurePickLabelWithUnit(
                rawCatItem.label,
                rawCatItem.family,
                rawCatItem.sport,
                rawCatItem.playerMeta?.statLabel ?? null,
              );
          const catItem =
            normalizedLabel === rawCatItem.label
              ? rawCatItem
              : { ...rawCatItem, label: normalizedLabel };
          const pick = catalogPickItemToMatchPick(catItem, game, idx);
          const legacyFamily = catalogCategoryToLegacyFilter(catItem.category, catItem.sport);
          const period = resolvePickPeriod(pick, catItem.family);
          const sideBucket = resolveSideBucket(pick, game, catItem.playerMeta?.teamSide ?? null);
          const playerMeta = catItem.playerMeta ?? null;
          const playerPositionBucket = resolvePlayerPositionBucket(
            playerMeta?.position ?? null,
            game.sport,
          );
          const settlement = resolveSettlementStatus(
            game,
            pick,
            catItem.family,
            catItem.settlement,
          );
          const isCatalogLocked =
            catItem.isRedacted || !isPickUnlocked(pick, game.status, viewerRole);
          const directionBucket = directionToFilterBucket(catItem.direction);

          if (isCatalogLocked) {
            let cachedLockedSearch: string | null = null;
            out.push({
              game,
              pick,
              catalogPick: catItem,
              tabBucket,
              isLiveGame,
              isSettled,
              settlement,
              liveEntry,
              liveProgress: null,
              family: legacyFamily,
              catalogFamilyId: catItem.family,
              directionBucket,
              period,
              sideBucket,
              playerPositionBucket,
              playerMeta,
              recommendationScore: catItem.recommendationScore ?? 0,
              isRecommended: catItem.isRecommendedByModel !== false,
              convergenceCount: 0,
              valueThresholdLabel: null,
              projectedScoreLabel: catItem.projectedScoreLabel ?? gameProjectedLabel,
              houseDecimal: null,
              houseLabel: null,
              openDecimal: null,
              movementDir: null,
              movement: null,
              movementScore: 0,
              capturedAtUtc: null,
              valuePct: null,
              edgePts: null,
              isPricingAnomalous: false,
              evidenceWindows: [],
              get searchHaystack(): string {
                if (cachedLockedSearch === null) {
                  cachedLockedSearch = normText(
                    `${game.home.name} ${game.home.shortName} ${game.away.name} ${game.away.shortName} ${game.leagueLabel}`,
                  );
                }
                return cachedLockedSearch;
              },
            });
            continue;
          }

          const matchedRow = marketByKey
            ? (marketByKey.get(buildMarketLookupKey(catItem.family, catItem.selectionKey, catItem.line)) ??
              (!isLineSensitiveMarket(catItem.family)
                ? marketByKey.get(buildMarketLookupKey(catItem.family, catItem.selectionKey, null))
                : undefined))
            : undefined;
          const quotes = pick.bookQuotes ?? matchedRow?.bookQuotes;
          const prefQuote = resolvePreferredBookQuote(quotes, preferredBooks);
          const houseDecimal =
            prefQuote?.decimal ?? catItem.pricing.marketDecimal ?? matchedRow?.currentDecimal ?? null;
          const houseLabel =
            prefQuote?.bookLabel ??
            catItem.pricing.marketBookLabel ??
            matchedRow?.quoteBookLabel ??
            null;
          const openDecimal = prefQuote?.openingDecimal ?? matchedRow?.openDecimal ?? null;
          const movementDir = prefQuote?.movementDirection ?? matchedRow?.movementDirection ?? null;
          const capturedAtUtc =
            prefQuote?.capturedAtUtc ??
            catItem.pricing.marketCapturedAtUtc ??
            matchedRow?.quoteCapturedAtUtc ??
            null;

          const serverSuppressedPricing =
            (catItem.pricing.marketDecimal !== null && catItem.pricing.evPct === null) ||
            (catItem.pricing.deVigMarketProb !== null &&
              Math.abs(pick.p - catItem.pricing.deVigMarketProb) > MAX_DEVIG_DIVERGENCE_PROB);

          let valuePct: number | null = null;
          let edgePts: number | null = null;
          let isPricingAnomalous = false;

          if (prefQuote != null) {
            const sameAsSuppressedServerQuote =
              serverSuppressedPricing &&
              catItem.pricing.marketDecimal !== null &&
              Math.abs(prefQuote.decimal - catItem.pricing.marketDecimal) < 0.005;
            if (sameAsSuppressedServerQuote) {
              isPricingAnomalous = true;
            } else {
              const sameBookDeVig =
                resolveSameBookDeVigProbForMarket(
                  game.markets,
                  catItem.family,
                  catItem.selectionKey,
                  catItem.line,
                  normalizeBookKey(prefQuote.book),
                ) ?? catItem.pricing.deVigMarketProb;
              const evaluated = evaluateAuditableQuotePricing({
                p: pick.p,
                houseDecimal,
                bookId: prefQuote.book,
                bookLabel: prefQuote.bookLabel,
                deVigProb: sameBookDeVig,
              });
              valuePct = evaluated.valuePct;
              edgePts = evaluated.edgePts;
              isPricingAnomalous = evaluated.isAnomalous;
            }
          } else if (serverSuppressedPricing) {
            isPricingAnomalous = true;
          } else if (catItem.pricing.evPct !== null) {
            const evCap = isSharpQuoteBook(undefined, houseLabel)
              ? MAX_SHARP_AUDITABLE_EV_PCT
              : MAX_SOFT_AUDITABLE_EV_PCT;
            if (catItem.pricing.evPct > evCap) {
              isPricingAnomalous = true;
            } else {
              valuePct = catItem.pricing.evPct;
              edgePts = catItem.pricing.edgePts;
            }
          } else if (catItem.pricing.marketDecimal === null && houseDecimal !== null) {
            const evaluated = evaluateAuditableQuotePricing({
              p: pick.p,
              houseDecimal,
              bookLabel: houseLabel,
              deVigProb: catItem.pricing.deVigMarketProb,
            });
            valuePct = evaluated.valuePct;
            edgePts = evaluated.edgePts;
            isPricingAnomalous = evaluated.isAnomalous;
          }

          const movement = classifyOddsMovement(openDecimal, houseDecimal, movementDir);
          const movementScore = !movement
            ? 0
            : movement.kind === "steam"
              ? 100 + Math.abs(movement.deltaPct ?? 8)
              : movement.kind === "shortening"
                ? 50 + Math.abs(movement.deltaPct ?? 2)
                : movement.kind === "drifting"
                  ? 10 + Math.abs(movement.deltaPct ?? 1)
                  : 0;

          let liveProgress: LivePickProgressItem | null = null;
          if (isLiveGame) {
            const synthEntry: JournalEntry = {
              id: pick.id,
              pickId: pick.id,
              gameId: game.id,
              leagueLabel: game.leagueLabel,
              matchLabel: pick.matchLabel,
              pickLabel: pick.label,
              origin: "Spacetime Suite",
              units: 1,
              userDecimal: houseDecimal ?? pick.fairDecimal,
              fairDecimal: pick.fairDecimal,
              clvPct: 0,
              status: "pending",
              sealedAt: "",
            };
            liveProgress = computeLivePickProgress({
              entry: synthEntry,
              game,
              scoreboardEntry: liveEntry,
              detail: liveDetail,
            });
          }

          const needsModelScoring =
            catItem.recommendationScore === undefined ||
            catItem.isRecommendedByModel === undefined ||
            catItem.convergenceCount === undefined;
          const scored = needsModelScoring ? scoreRecommendedCatalogPick(catItem) : null;
          const recommendationScore = catItem.recommendationScore ?? scored!.score;
          const isRecommended = catItem.isRecommendedByModel ?? scored!.isRecommended;
          const convergenceCount = catItem.convergenceCount ?? scored!.convergenceCount;
          let cachedThresholdLabel: string | null | undefined =
            catItem.pickOfTheDayReason !== undefined
              ? catItem.pickOfTheDayReason
              : scored
                ? scored.valueThresholdLabel
                : undefined;
          let cachedEvidenceWindows: ScreenerItem["evidenceWindows"] | null = null;
          let cachedSearchHaystack: string | null = null;
          const resolvedPick = quotes && !pick.bookQuotes ? { ...pick, bookQuotes: quotes } : pick;

          out.push({
            game,
            pick: resolvedPick,
            catalogPick: catItem,
            tabBucket,
            isLiveGame,
            isSettled,
            settlement,
            liveEntry,
            liveProgress,
            family: legacyFamily,
            catalogFamilyId: catItem.family,
            directionBucket,
            period,
            sideBucket,
            playerPositionBucket,
            playerMeta,
            recommendationScore,
            isRecommended,
            convergenceCount,
            get valueThresholdLabel(): string | null {
              if (cachedThresholdLabel === undefined) {
                cachedThresholdLabel = scoreRecommendedCatalogPick(catItem).valueThresholdLabel;
              }
              return cachedThresholdLabel;
            },
            projectedScoreLabel: catItem.projectedScoreLabel ?? gameProjectedLabel,
            houseDecimal,
            houseLabel,
            openDecimal,
            movementDir,
            movement,
            movementScore,
            capturedAtUtc,
            valuePct,
            edgePts,
            isPricingAnomalous,
            get evidenceWindows(): ScreenerItem["evidenceWindows"] {
              if (cachedEvidenceWindows === null) {
                const catalogWindows = catalogEvidenceToWindowItems(catItem.evidence, catItem.sport);
                const baseWindows =
                  catalogWindows.length > 0
                    ? catalogWindows
                    : extractEvidenceWindows({ game, pick: resolvedPick });
                cachedEvidenceWindows = buildCompactEvidenceBullets(
                  baseWindows,
                  catItem.evidence.bullets,
                );
              }
              return cachedEvidenceWindows;
            },
            get searchHaystack(): string {
              if (cachedSearchHaystack === null) {
                cachedSearchHaystack = normText(
                  `${game.home.name} ${game.home.shortName} ${game.away.name} ${game.away.shortName} ${game.leagueLabel} ${resolvedPick.label} ${resolvedPick.categoryLabel} ${catItem.familyLabel} ${playerMeta?.playerName ?? ""}`,
                );
              }
              return cachedSearchHaystack;
            },
          });
        }
        continue;
      }

      const seenIds = new Set<string>();
      const seenLabels = new Set<string>();
      const gamePicks: MatchPick[] = [];

      for (const pk of game.picks) {
        seenIds.add(pk.id);
        seenLabels.add(normText(pk.label));
        gamePicks.push(pk);
      }

      if (!isSettled && game.parlayCandidates) {
        for (const cand of game.parlayCandidates) {
          const lblKey = normText(cand.label);
          if (seenIds.has(cand.id) || seenLabels.has(lblKey)) continue;
          seenIds.add(cand.id);
          seenLabels.add(lblKey);
          gamePicks.push(cand);
        }
      }

      if (!isSettled) {
        game.markets.forEach((m, idx) => {
          if (!EXTENDED_SYNTH_MARKETS.has(m.market.toLowerCase())) return;
          const lblKey = normText(m.label);
          if (seenLabels.has(lblKey)) return;
          seenLabels.add(lblKey);
          gamePicks.push(marketRowToScreenerPick(game, m, idx));
        });
      }

      for (const pick of gamePicks) {
        const matchedRow =
          marketByKey && pick.market
            ? (marketByKey.get(buildMarketLookupKey(pick.market, pick.selectionKey, pick.line)) ??
              (!isLineSensitiveMarket(pick.market)
                ? marketByKey.get(buildMarketLookupKey(pick.market, pick.selectionKey, null))
                : undefined))
            : undefined;
        const quotes = pick.bookQuotes ?? matchedRow?.bookQuotes;
        const prefQuote = resolvePreferredBookQuote(quotes, preferredBooks);
        const houseDecimal =
          prefQuote?.decimal ?? pick.marketDecimal ?? matchedRow?.currentDecimal ?? null;
        const houseLabel =
          prefQuote?.bookLabel ?? pick.marketBookLabel ?? matchedRow?.quoteBookLabel ?? null;
        const openDecimal = prefQuote?.openingDecimal ?? matchedRow?.openDecimal ?? null;
        const movementDir = prefQuote?.movementDirection ?? matchedRow?.movementDirection ?? null;
        const capturedAtUtc =
          prefQuote?.capturedAtUtc ??
          pick.marketCapturedAtUtc ??
          matchedRow?.quoteCapturedAtUtc ??
          null;
        const fallbackDeVig =
          prefQuote && pick.market
            ? resolveSameBookDeVigProbForMarket(
                game.markets,
                pick.market,
                pick.selectionKey,
                pick.line,
                normalizeBookKey(prefQuote.book),
              )
            : null;
        const fallbackPricing = evaluateAuditableQuotePricing({
          p: pick.p,
          houseDecimal,
          bookId: prefQuote?.book,
          bookLabel: houseLabel,
          deVigProb: fallbackDeVig,
        });
        const valuePct = fallbackPricing.valuePct;
        const edgePts =
          houseDecimal !== null && houseDecimal > 1
            ? fallbackPricing.edgePts
            : fallbackPricing.isAnomalous
              ? null
              : pick.edgePts;

        const movement = classifyOddsMovement(openDecimal, houseDecimal, movementDir);
        const movementScore = !movement
          ? 0
          : movement.kind === "steam"
            ? 100 + Math.abs(movement.deltaPct ?? 8)
            : movement.kind === "shortening"
              ? 50 + Math.abs(movement.deltaPct ?? 2)
              : movement.kind === "drifting"
                ? 10 + Math.abs(movement.deltaPct ?? 1)
                : 0;

        let liveProgress: LivePickProgressItem | null = null;
        if (isLiveGame) {
          const synthEntry: JournalEntry = {
            id: pick.id,
            pickId: pick.id,
            gameId: game.id,
            leagueLabel: game.leagueLabel,
            matchLabel: pick.matchLabel,
            pickLabel: pick.label,
            origin: "Spacetime Suite",
            units: 1,
            userDecimal: houseDecimal ?? pick.fairDecimal,
            fairDecimal: pick.fairDecimal,
            clvPct: 0,
            status: "pending",
            sealedAt: "",
          };
          liveProgress = computeLivePickProgress({
            entry: synthEntry,
            game,
            scoreboardEntry: liveEntry,
            detail: liveDetail,
          });
        }

        const resolvedFamilyId =
          resolveMarketFamilyIdFromRaw(pick.market, game.sport) ??
          defaultFamilyForSport(game.sport);
        const normalizedFallbackLabel = ensurePickLabelWithUnit(
          pick.label,
          resolvedFamilyId,
          game.sport,
        );
        const normalizedPick: MatchPick =
          normalizedFallbackLabel === pick.label
            ? pick
            : { ...pick, label: normalizedFallbackLabel };
        const period = resolvePickPeriod(normalizedPick, resolvedFamilyId);
        const sideBucket = resolveSideBucket(normalizedPick, game, null);
        const settlement = resolveSettlementStatus(game, normalizedPick, resolvedFamilyId);
        const baseWindows = extractEvidenceWindows({ game, pick: normalizedPick });
        const evidenceWindows = buildCompactEvidenceBullets(baseWindows);
        const isFallbackLocked = !isPickUnlocked(normalizedPick, game.status, viewerRole);
        const catalogPick = buildFallbackCatalogPickItem({
          pick: normalizedPick,
          game,
          familyId: resolvedFamilyId,
          settlement,
          houseDecimal,
          houseLabel,
          capturedAtUtc,
          valuePct,
          edgePts,
          evidenceWindows,
          isLocked: isFallbackLocked,
        });
        const scored = isFallbackLocked
          ? {
              score: 0,
              tier: "playable" as const,
              isRecommended: true,
              convergenceCount: 0,
              valueThresholdLabel: null,
            }
          : scoreRecommendedCatalogPick(catalogPick);

        let cachedFallbackSearch: string | null = null;
        out.push({
          game,
          pick:
            quotes && !normalizedPick.bookQuotes
              ? { ...normalizedPick, bookQuotes: quotes }
              : normalizedPick,
          catalogPick,
          tabBucket,
          isLiveGame,
          isSettled,
          settlement,
          liveEntry,
          liveProgress: isFallbackLocked ? null : liveProgress,
          family: primaryFamilyOf(pick, game),
          catalogFamilyId: resolvedFamilyId,
          directionBucket: directionToFilterBucket(catalogPick.direction),
          period,
          sideBucket,
          playerPositionBucket: null,
          playerMeta: null,
          recommendationScore: scored.score,
          isRecommended: scored.isRecommended,
          convergenceCount: scored.convergenceCount,
          valueThresholdLabel: scored.valueThresholdLabel,
          projectedScoreLabel: gameProjectedLabel,
          houseDecimal: isFallbackLocked ? null : houseDecimal,
          houseLabel: isFallbackLocked ? null : houseLabel,
          openDecimal: isFallbackLocked ? null : openDecimal,
          movementDir: isFallbackLocked ? null : movementDir,
          movement: isFallbackLocked ? null : movement,
          movementScore: isFallbackLocked ? 0 : movementScore,
          capturedAtUtc: isFallbackLocked ? null : capturedAtUtc,
          valuePct: isFallbackLocked ? null : valuePct,
          edgePts: isFallbackLocked ? null : edgePts,
          isPricingAnomalous: isFallbackLocked ? false : fallbackPricing.isAnomalous,
          evidenceWindows: isFallbackLocked ? [] : evidenceWindows,
          get searchHaystack(): string {
            if (cachedFallbackSearch === null) {
              cachedFallbackSearch = isFallbackLocked
                ? normText(
                    `${game.home.name} ${game.home.shortName} ${game.away.name} ${game.away.shortName} ${game.leagueLabel}`,
                  )
                : normText(
                    `${game.home.name} ${game.home.shortName} ${game.away.name} ${game.away.shortName} ${game.leagueLabel} ${normalizedPick.label} ${normalizedPick.categoryLabel} ${normalizedPick.marketGroup}`,
                  );
            }
            return cachedFallbackSearch;
          },
        });
      }
    }
    return out;
}

export interface ResolvePicksOfTheDayParams {
  readonly all: readonly ScreenerItem[];
  readonly apiPicksOfTheDay: readonly CatalogPickItem[];
  readonly initialPicksOfTheDay: readonly CatalogPickItem[] | null | undefined;
  readonly itemByPickId: ReadonlyMap<string, ScreenerItem>;
  readonly gameById: ReadonlyMap<string, PlatformGame>;
  readonly league: string;
  readonly sport: ScreenerSportFilter;
}

export function resolvePicksOfTheDayItems(params: ResolvePicksOfTheDayParams): readonly ScreenerItem[] {
  const { all, apiPicksOfTheDay, initialPicksOfTheDay, itemByPickId, gameById, league, sport } = params;
    let candidateCatalogsCache: CatalogPickItem[] | null = null;
    const getCandidateCatalogs = (): CatalogPickItem[] => {
      if (candidateCatalogsCache !== null) return candidateCatalogsCache;
      const list: CatalogPickItem[] = [];
      for (const item of all) {
        if (item.tabBucket !== "upcoming") continue;
        if (sport !== "all" && !matchesSportFilter(item.game, sport)) continue;
        if (league !== "all" && item.game.league !== league) continue;
        if (item.catalogPick.isRedacted) continue;
        list.push(item.catalogPick);
      }
      candidateCatalogsCache = list;
      return list;
    };

    const useServerSeed =
      sport === "all" &&
      league === "all" &&
      ((initialPicksOfTheDay && initialPicksOfTheDay.length > 0 && initialPicksOfTheDay) ||
        (apiPicksOfTheDay.length > 0 && apiPicksOfTheDay));

    const selectedRaw = useServerSeed
      ? useServerSeed
      : selectPicksOfTheDay(getCandidateCatalogs(), 3);

    const resolved: ScreenerItem[] = [];
    for (const catPick of selectedRaw) {
      const existing = itemByPickId.get(catPick.id);
      if (existing) {
        resolved.push(existing);
        continue;
      }
      const game = gameById.get(catPick.gameId);
      if (!game) continue;
      const normalizedPotdLabel = catPick.isRedacted
        ? catPick.label
        : ensurePickLabelWithUnit(
            catPick.label,
            catPick.family,
            catPick.sport,
            catPick.playerMeta?.statLabel ?? null,
          );
      const safeCatPick =
        normalizedPotdLabel === catPick.label
          ? catPick
          : { ...catPick, label: normalizedPotdLabel };
      const matchPick = catalogPickItemToMatchPick(safeCatPick, game, 0);
      const scored = scoreRecommendedCatalogPick(safeCatPick);
      const baseWindows = catalogEvidenceToWindowItems(safeCatPick.evidence, safeCatPick.sport);
      const potdEvCap = isSharpQuoteBook(undefined, catPick.pricing.marketBookLabel)
        ? MAX_SHARP_AUDITABLE_EV_PCT
        : MAX_SOFT_AUDITABLE_EV_PCT;
      const potdAnomalous =
        (catPick.pricing.marketDecimal !== null && catPick.pricing.evPct === null) ||
        (catPick.pricing.evPct !== null && catPick.pricing.evPct > potdEvCap) ||
        (catPick.pricing.deVigMarketProb !== null &&
          Math.abs(catPick.pricing.p - catPick.pricing.deVigMarketProb) > MAX_DEVIG_DIVERGENCE_PROB);
      resolved.push({
        game,
        pick: matchPick,
        catalogPick: safeCatPick,
        tabBucket: "upcoming",
        isLiveGame: false,
        isSettled: false,
        settlement: catPick.settlement,
        liveProgress: null,
        family: catalogCategoryToLegacyFilter(catPick.category, catPick.sport),
        catalogFamilyId: catPick.family,
        directionBucket: directionToFilterBucket(catPick.direction),
        period: resolvePickPeriod(matchPick, catPick.family),
        sideBucket: resolveSideBucket(matchPick, game, catPick.playerMeta?.teamSide ?? null),
        playerPositionBucket: resolvePlayerPositionBucket(
          catPick.playerMeta?.position ?? null,
          game.sport,
        ),
        playerMeta: catPick.playerMeta ?? null,
        recommendationScore: catPick.recommendationScore ?? scored.score,
        isRecommended: catPick.isRecommendedByModel ?? scored.isRecommended,
        convergenceCount: catPick.convergenceCount ?? scored.convergenceCount,
        valueThresholdLabel: catPick.pickOfTheDayReason ?? scored.valueThresholdLabel,
        projectedScoreLabel: catPick.projectedScoreLabel ?? formatProjectedScore(game),
        houseDecimal: catPick.pricing.marketDecimal,
        houseLabel: catPick.pricing.marketBookLabel,
        openDecimal: null,
        movementDir: null,
        movement: null,
        movementScore: 0,
        capturedAtUtc: catPick.pricing.marketCapturedAtUtc,
        valuePct: potdAnomalous ? null : catPick.pricing.evPct,
        edgePts: potdAnomalous ? null : catPick.pricing.edgePts,
        isPricingAnomalous: potdAnomalous,
        evidenceWindows: buildCompactEvidenceBullets(baseWindows, catPick.evidence.bullets),
        searchHaystack: normText(`${game.home.name} ${game.away.name} ${matchPick.label}`),
      });
    }

    if (resolved.length > 0) return resolved.slice(0, 3);
    const derivedFallback = selectPicksOfTheDay(getCandidateCatalogs(), 3);
    return derivedFallback
      .map((c) => itemByPickId.get(c.id))
      .filter((x): x is ScreenerItem => Boolean(x))
      .slice(0, 3);
}

export interface EvaluateScreenerSinglePassParams {
  readonly all: readonly ScreenerItem[];
  readonly band: Band;
  readonly directionFilter: DirectionFilter;
  readonly effectiveIncludeTrivial: boolean;
  readonly family: MarketFamilyFilter;
  readonly league: string;
  readonly liveTrackedItems: readonly LiveTrackedPickView[];
  readonly matchesOddsRange: (dec: number) => boolean;
  readonly matchesPosition: (item: ScreenerItem) => boolean;
  readonly matchesWindow: (game: PlatformGame) => boolean;
  readonly normalizedSearch: string;
  readonly onlyPositiveEdge: boolean;
  readonly onlyRecommended: boolean;
  readonly periodFilter: PeriodFilter;
  readonly pickTypeFilter: PickTypeFilter;
  readonly sort: ScreenerSortExtended;
  readonly sport: ScreenerSportFilter;
  readonly teamFilter: string;
  readonly timing: TimingMode;
}

export interface ScreenerSinglePassResult {
  readonly rows: ScreenerItem[];
  readonly counts: Record<Band, number>;
  readonly localTimingCounts: {
    readonly live: number;
    readonly upcoming: number;
    readonly settled: number;
  };
  readonly localLeagues: [string, string][];
  readonly teams: [string, string][];
}

export function evaluateScreenerSinglePass(
  params: EvaluateScreenerSinglePassParams,
): ScreenerSinglePassResult {
  const {
    all,
    band,
    directionFilter,
    effectiveIncludeTrivial,
    family,
    league,
    liveTrackedItems,
    matchesOddsRange,
    matchesPosition,
    matchesWindow,
    normalizedSearch,
    onlyPositiveEdge,
    onlyRecommended,
    periodFilter,
    pickTypeFilter,
    sort,
    sport,
    teamFilter,
    timing,
  } = params;
    const liveIds = new Set<string>();
    let upcomingCount = 0;
    let settledCount = 0;
    const localLeagueSeen = new Map<string, string>();
    const localTeamSeen = new Map<string, string>();
    const counts: Record<Band, number> = { all: 0, alta: 0, media: 0, baja: 0 };
    const matchedRows: ScreenerItem[] = [];

    for (const item of all) {
      if (item.tabBucket === "live") {
        liveIds.add(item.pick.id);
      } else if (item.tabBucket === "settled") {
        settledCount += 1;
      } else if (!onlyRecommended || item.isRecommended) {
        upcomingCount += 1;
      }

      if (item.tabBucket !== timing) continue;

      const sportMatched = sport === "all" || matchesSportFilter(item.game, sport);
      if (sportMatched) {
        if (!localLeagueSeen.has(item.game.league)) {
          localLeagueSeen.set(item.game.league, item.game.leagueLabel);
        }
        if (league === "all" || item.game.league === league) {
          if (!localTeamSeen.has(item.game.home.slug)) {
            localTeamSeen.set(item.game.home.slug, item.game.home.name);
          }
          if (!localTeamSeen.has(item.game.away.slug)) {
            localTeamSeen.set(item.game.away.slug, item.game.away.name);
          }
        }
      }

      if (!sportMatched) continue;
      if (league !== "all" && item.game.league !== league) continue;
      if (normalizedSearch && !item.searchHaystack.includes(normalizedSearch)) continue;
      if (
        teamFilter !== "all" &&
        item.game.home.slug !== teamFilter &&
        item.game.away.slug !== teamFilter
      ) {
        continue;
      }
      if (!matchesWindow(item.game)) continue;
      if (
        family !== "all" &&
        !matchesMarketFamily(item.pick, item.game, family, item.family, item.catalogFamilyId)
      ) {
        continue;
      }
      if (pickTypeFilter === "player" && !item.playerMeta) continue;
      if (pickTypeFilter === "team_match" && Boolean(item.playerMeta)) continue;
      if (directionFilter !== "all" && item.directionBucket !== directionFilter) continue;
      if (periodFilter !== "all" && item.period !== periodFilter) continue;
      if (!matchesPosition(item)) continue;
      if (onlyPositiveEdge) {
        if (item.isPricingAnomalous) continue;
        const itemEvCap = isSharpQuoteBook(undefined, item.houseLabel)
          ? MAX_SHARP_AUDITABLE_EV_PCT
          : MAX_SOFT_AUDITABLE_EV_PCT;
        const hasAuditableEv =
          item.valuePct !== null && item.valuePct > 0 && item.valuePct <= itemEvCap;
        const hasAuditableEdge =
          item.valuePct === null &&
          item.edgePts !== null &&
          item.edgePts > 0 &&
          item.edgePts <= MAX_AUDITABLE_EDGE_PTS;
        if (!hasAuditableEv && !hasAuditableEdge) continue;
      }

      const effectiveDec = item.houseDecimal ?? item.pick.fairDecimal;
      if (timing === "upcoming") {
        if (!effectiveIncludeTrivial && effectiveDec > 0 && effectiveDec < TRIVIAL_ODDS_FLOOR) {
          continue;
        }
        if (onlyRecommended && !item.isRecommended) {
          continue;
        }
      }
      if (effectiveDec > 0 && !matchesOddsRange(effectiveDec)) continue;

      const itemBand = bandOf(item.pick.p);
      counts.all += 1;
      counts[itemBand] += 1;
      if (band === "all" || itemBand === band) {
        matchedRows.push(item);
      }
    }

    for (const tracked of liveTrackedItems) {
      liveIds.add(tracked.pickId);
    }

    matchedRows.sort((a, b) => {
      if (timing === "settled") {
        return (
          safeParseTimestamp(b.game.kickoffUtc) - safeParseTimestamp(a.game.kickoffUtc) ||
          b.recommendationScore - a.recommendationScore ||
          b.pick.p - a.pick.p
        );
      }
      if (sort === "recomendados") {
        const aCap = isSharpQuoteBook(undefined, a.houseLabel)
          ? MAX_SHARP_AUDITABLE_EV_PCT
          : MAX_SOFT_AUDITABLE_EV_PCT;
        const bCap = isSharpQuoteBook(undefined, b.houseLabel)
          ? MAX_SHARP_AUDITABLE_EV_PCT
          : MAX_SOFT_AUDITABLE_EV_PCT;
        const aEv =
          !a.isPricingAnomalous && a.valuePct !== null && a.valuePct <= aCap ? a.valuePct : -999;
        const bEv =
          !b.isPricingAnomalous && b.valuePct !== null && b.valuePct <= bCap ? b.valuePct : -999;
        return (
          b.recommendationScore - a.recommendationScore ||
          b.convergenceCount - a.convergenceCount ||
          bEv - aEv ||
          b.pick.p - a.pick.p
        );
      }
      if (sort === "ev") {
        const aCap = isSharpQuoteBook(undefined, a.houseLabel)
          ? MAX_SHARP_AUDITABLE_EV_PCT
          : MAX_SOFT_AUDITABLE_EV_PCT;
        const bCap = isSharpQuoteBook(undefined, b.houseLabel)
          ? MAX_SHARP_AUDITABLE_EV_PCT
          : MAX_SOFT_AUDITABLE_EV_PCT;
        const aEv =
          !a.isPricingAnomalous && a.valuePct !== null && a.valuePct <= aCap ? a.valuePct : -999;
        const bEv =
          !b.isPricingAnomalous && b.valuePct !== null && b.valuePct <= bCap ? b.valuePct : -999;
        return (
          bEv - aEv ||
          (b.edgePts ?? -999) - (a.edgePts ?? -999) ||
          b.pick.p - a.pick.p
        );
      }
      if (sort === "movimiento") {
        return (
          b.movementScore - a.movementScore ||
          (b.valuePct ?? -999) - (a.valuePct ?? -999) ||
          b.pick.p - a.pick.p
        );
      }
      if (sort === "hora") {
        return safeParseTimestamp(a.game.kickoffUtc) - safeParseTimestamp(b.game.kickoffUtc);
      }
      if (sort === "relevancia") {
        const aScore =
          a.pick.p * 0.55 +
          smoothOddsWeight(a.houseDecimal ?? a.pick.fairDecimal) * 0.25 +
          Math.max(0, (a.edgePts ?? 0) / 100) * 0.2;
        const bScore =
          b.pick.p * 0.55 +
          smoothOddsWeight(b.houseDecimal ?? b.pick.fairDecimal) * 0.25 +
          Math.max(0, (b.edgePts ?? 0) / 100) * 0.2;
        return bScore - aScore;
      }
      if (sort === "momio") {
        return (b.houseDecimal ?? b.pick.fairDecimal) - (a.houseDecimal ?? a.pick.fairDecimal);
      }
      return b.pick.p - a.pick.p;
    });

    return {
      rows: matchedRows,
      counts,
      localTimingCounts: {
        live: liveIds.size,
        upcoming: upcomingCount,
        settled: settledCount,
      },
      localLeagues: Array.from(localLeagueSeen.entries()),
      teams: Array.from(localTeamSeen.entries()).sort((a, b) => a[1].localeCompare(b[1], "es")),
    };
}

export function computeSettledScreenerKpis(
  rows: readonly ScreenerItem[],
  timing: TimingMode,
): readonly SofascoreKpiItem[] {
    if (timing !== "settled") return [];
    let hits = 0;
    let misses = 0;
    let pushes = 0;
    for (const item of rows) {
      if (item.settlement === "hit") hits += 1;
      else if (item.settlement === "miss") misses += 1;
      else if (item.settlement === "push") pushes += 1;
    }
    const decided = hits + misses;
    const hitRateLabel = decided > 0 ? `${((hits / decided) * 100).toFixed(1)} %` : "—";
    return [
      {
        id: "settled-total",
        label: "Picks terminados",
        value: String(rows.length),
        delta: pushes > 0 ? `${pushes} push` : null,
      },
      {
        id: "settled-hits",
        label: "Ganados",
        value: String(hits),
        tone: "positive",
      },
      {
        id: "settled-misses",
        label: "Perdidos",
        value: String(misses),
        tone: misses > 0 ? "negative" : "default",
      },
      {
        id: "settled-rate",
        label: "Tasa real",
        value: hitRateLabel,
        tone: decided > 0 && hits / decided >= 0.55 ? "positive" : "brand",
      },
    ];
}

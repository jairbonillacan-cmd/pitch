"use client";

import React, { useState } from "react";
import { formatOddsValue } from "../../access-guard";
import { normalizeBookKey } from "../../bookmakers";
import { MARKET_FAMILY_IDS } from "../../picks-catalog/catalog-types";
import { MARKET_FAMILIES } from "../../picks-catalog/market-family-meta";
import type { SavedScreenerView, ScreenerSportFilter, ScreenerWindowFilter } from "../../screener-views";
import type { OddsFormat } from "../../types";
import { SavedViewsBar } from "./SavedViewsBar";
import {
  BANDS,
  DIRECTION_OPTIONS,
  GROUP_MODES,
  INITIAL_GAMES_SHOWN,
  MARKET_FAMILY_GROUPS,
  PERIOD_OPTIONS,
  PICK_TYPE_OPTIONS,
  POSITION_OPTIONS,
  QUICK_BOOKS,
  SORT_OPTIONS,
  SPORT_OPTIONS,
  WINDOW_OPTIONS,
  countAdvancedLayerFilters,
  isCatalogFamilyId,
  parseDirectionFilter,
  parseFamilyFilter,
  parsePeriodFilter,
  parsePickTypeFilter,
  parsePositionFilter,
  parseSortExtended,
  parseSportFilter,
  parseWindowFilter,
  type Band,
  type DirectionFilter,
  type FilterAccordionId,
  type GroupMode,
  type MarketFamilyFilter,
  type PeriodFilter,
  type PickTypeFilter,
  type PositionFilter,
  type ScreenerItem,
  type ScreenerSortExtended,
  type TimingMode,
} from "./picks-finder-model";

export interface PicksFilterRailProps {
  readonly inSheet: boolean;
  readonly timing: TimingMode;
  readonly onlyRecommended: boolean;
  readonly onlyPositiveEdge: boolean;
  readonly includeTrivialOdds: boolean;
  readonly openAccordions: ReadonlySet<FilterAccordionId>;
  readonly groupMode: GroupMode;
  readonly sort: ScreenerSortExtended;
  readonly pickTypeFilter: PickTypeFilter;
  readonly directionFilter: DirectionFilter;
  readonly periodFilter: PeriodFilter;
  readonly family: MarketFamilyFilter;
  readonly positionFilter: PositionFilter;
  readonly sport: ScreenerSportFilter;
  readonly league: string;
  readonly leagues: readonly [string, string][];
  readonly teamFilter: string;
  readonly teams: readonly [string, string][];
  readonly band: Band;
  readonly counts: Readonly<Record<Band, number>>;
  readonly windowFilter: ScreenerWindowFilter;
  readonly minOddsStep: number;
  readonly maxOddsStep: number;
  readonly minOddsVal: number;
  readonly maxOddsVal: number | null;
  readonly oddsFormat: OddsFormat;
  readonly all: readonly ScreenerItem[];
  readonly preferredBooks: readonly string[];
  readonly preferredBookSet: ReadonlySet<string>;
  readonly activeAdvancedCount: number;
  readonly advancedLayerCount?: number;
  readonly advancedFiltersOpen?: boolean;
  readonly onAdvancedFiltersToggle?: (isOpen: boolean) => void;
  readonly savedScreenerViews: readonly SavedScreenerView[];
  readonly activeViewId: string | null;
  readonly oddsSliderSlot: React.ReactNode;
  readonly setActiveViewId: (id: string | null) => void;
  readonly setOnlyRecommended: (v: boolean) => void;
  readonly setOnlyPositiveEdge: (v: boolean) => void;
  readonly setIncludeTrivialOdds: (v: boolean) => void;
  readonly setVisibleGamesCount: (n: number) => void;
  readonly handleAccordionToggle: (id: FilterAccordionId, isOpen: boolean) => void;
  readonly setGroupMode: (v: GroupMode) => void;
  readonly setSort: (v: ScreenerSortExtended) => void;
  readonly setPickTypeFilter: (v: PickTypeFilter) => void;
  readonly setDirectionFilter: (v: DirectionFilter) => void;
  readonly setPeriodFilter: (v: PeriodFilter) => void;
  readonly setFamily: (v: MarketFamilyFilter) => void;
  readonly setPositionFilter: (v: PositionFilter) => void;
  readonly setSport: (v: ScreenerSportFilter) => void;
  readonly setLeague: (v: string) => void;
  readonly setTeamFilter: (v: string) => void;
  readonly setBand: (v: Band) => void;
  readonly setWindowFilter: (v: ScreenerWindowFilter) => void;
  readonly togglePreferredBook: (key: string) => void;
  readonly navigateTo: (href: string) => void;
  readonly resetAllFilters: () => void;
  readonly applySavedView: (view: SavedScreenerView) => void;
  readonly handleSaveView: (name: string) => boolean;
  readonly handleDeleteSavedView: (id: string) => void;
}

export const PicksFilterRail = React.memo(function PicksFilterRail(
  props: PicksFilterRailProps,
): React.JSX.Element {
  const {
    inSheet,
    timing,
    onlyRecommended,
    onlyPositiveEdge,
    includeTrivialOdds,
    openAccordions,
    groupMode,
    sort,
    pickTypeFilter,
    directionFilter,
    periodFilter,
    family,
    positionFilter,
    sport,
    league,
    leagues,
    teamFilter,
    teams,
    band,
    counts,
    windowFilter,
    minOddsStep,
    maxOddsStep,
    minOddsVal,
    maxOddsVal,
    oddsFormat,
    preferredBooks,
    preferredBookSet,
    activeAdvancedCount,
    advancedLayerCount,
    advancedFiltersOpen,
    onAdvancedFiltersToggle,
    savedScreenerViews,
    activeViewId,
    oddsSliderSlot,
    setActiveViewId,
    setOnlyRecommended,
    setOnlyPositiveEdge,
    setIncludeTrivialOdds,
    setVisibleGamesCount,
    handleAccordionToggle,
    setGroupMode,
    setSort,
    setPickTypeFilter,
    setDirectionFilter,
    setPeriodFilter,
    setFamily,
    setPositionFilter,
    setSport,
    setLeague,
    setTeamFilter,
    setBand,
    setWindowFilter,
    togglePreferredBook,
    navigateTo,
    resetAllFilters,
    applySavedView,
    handleSaveView,
    handleDeleteSavedView,
  } = props;

  const [localAdvancedOpen, setLocalAdvancedOpen] = useState<boolean>(false);
  const isAdvancedOpen = advancedFiltersOpen ?? localAdvancedOpen;
  const resolvedAdvancedLayerCount =
    advancedLayerCount ??
    countAdvancedLayerFilters({
      timing,
      includeTrivialOdds,
      groupMode,
      sort,
      directionFilter,
      periodFilter,
      positionFilter,
      teamFilter,
      minOddsStep,
      maxOddsStep,
      band,
    });

  const handleAdvancedGroupToggle = (nextOpen: boolean) => {
    if (onAdvancedFiltersToggle) {
      onAdvancedFiltersToggle(nextOpen);
    } else {
      setLocalAdvancedOpen(nextOpen);
    }
  };

  const currentGroupLabel =
    GROUP_MODES.find((m) => m.id === groupMode)?.shortLabel ?? "Partidos";
  const currentSortLabel =
    SORT_OPTIONS.find((s) => s.id === sort)?.label ?? "Recomendados";
  const currentTypeLabel =
    PICK_TYPE_OPTIONS.find((t) => t.id === pickTypeFilter)?.label ?? "Todos";
  const currentDirectionLabel =
    DIRECTION_OPTIONS.find((d) => d.id === directionFilter)?.label ?? "Todas";
  const currentPeriodLabel =
    PERIOD_OPTIONS.find((p) => p.id === periodFilter)?.label ?? "Todos";
  const currentMarketLabel = isCatalogFamilyId(family)
    ? MARKET_FAMILIES[family].shortLabel
    : (MARKET_FAMILY_GROUPS.find((g) => g.id === family)?.label ?? "Todos");
  const currentPosLabel =
    POSITION_OPTIONS.find((p) => p.id === positionFilter)?.label ?? "Todas";
  const currentCompLabel =
    league !== "all"
      ? (leagues.find(([id]) => id === league)?.[1] ?? league)
      : sport !== "all"
        ? (SPORT_OPTIONS.find((s) => s.id === sport)?.label ?? sport)
        : "Todas";
  const currentTeamLabel =
    teamFilter === "all"
      ? "Todos"
      : (teams.find(([slug]) => slug === teamFilter)?.[1] ?? teamFilter);
  const currentBandLabel = BANDS.find((b) => b.id === band)?.label ?? "Todas";
  const currentWindowLabel =
    WINDOW_OPTIONS.find((w) => w.id === windowFilter)?.label ?? "Toda la agenda";
  const currentOddsSummary =
    minOddsStep === 0 && maxOddsStep === 100
      ? "Sin límite"
      : `${formatOddsValue(minOddsVal, oddsFormat)} – ${maxOddsVal !== null ? formatOddsValue(maxOddsVal, oddsFormat) : "10.0+"}`;

  return (
    <div className={`pl-scr-rail-content ${inSheet ? "is-sheet" : ""}`.trim()}>
      <div className="pl-scr-basic-layer" data-picks-filters-basic="">
        <div className="pl-scr-rail-toggles">
          {timing === "upcoming" ? (
            <label className="pl-scr-toggle-row">
              <span className="pl-scr-toggle-copy">
                <strong>Solo recomendados</strong>
                <span>Oculta los picks sin ventaja clara</span>
              </span>
              <input
                type="checkbox"
                checked={onlyRecommended}
                onChange={(e) => {
                  setActiveViewId(null);
                  setOnlyRecommended(e.target.checked);
                  setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                }}
                data-picks-only-recommended=""
              />
            </label>
          ) : null}

          <label className="pl-scr-toggle-row">
            <span className="pl-scr-toggle-copy">
              <strong>Solo con valor</strong>
              <span>Casa paga arriba del momio justo</span>
            </span>
            <input
              type="checkbox"
              checked={onlyPositiveEdge}
              onChange={(e) => {
                setActiveViewId(null);
                setOnlyPositiveEdge(e.target.checked);
                setVisibleGamesCount(INITIAL_GAMES_SHOWN);
              }}
              data-picks-only-ev=""
            />
          </label>
        </div>

        <div className="pl-scr-acc-list">
          <details
            className="pl-scr-acc"
            open={openAccordions.has("competitions")}
            onToggle={(e) => handleAccordionToggle("competitions", e.currentTarget.open)}
          >
            <summary className="pl-scr-acc-summary">
              <span className="pl-scr-acc-key">Deporte y liga</span>
              <span className="pl-scr-acc-val truncate">{currentCompLabel}</span>
            </summary>
            {openAccordions.has("competitions") ? (
              <div className="pl-scr-acc-body space-y-2">
                <label className="pl-scr-field">
                  <span>Deporte</span>
                  <select
                    value={sport}
                    onChange={(e) => {
                      setActiveViewId(null);
                      setSport(parseSportFilter(e.target.value));
                      setLeague("all");
                      setTeamFilter("all");
                      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                    }}
                    className="pl-scr-select"
                  >
                    {SPORT_OPTIONS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="pl-scr-field">
                  <span>Liga</span>
                  <select
                    value={league}
                    onChange={(e) => {
                      setActiveViewId(null);
                      setLeague(e.target.value);
                      setTeamFilter("all");
                      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                    }}
                    className="pl-scr-select"
                  >
                    <option value="all">Todas ({leagues.length})</option>
                    {leagues.map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </details>

          {timing === "upcoming" ? (
            <details
              className="pl-scr-acc"
              open={openAccordions.has("dates")}
              onToggle={(e) => handleAccordionToggle("dates", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Fechas</span>
                <span className="pl-scr-acc-val">{currentWindowLabel}</span>
              </summary>
              {openAccordions.has("dates") ? (
                <div className="pl-scr-acc-body">
                  <label className="pl-scr-field">
                    <span className="sr-only">Fechas de los partidos</span>
                    <select
                      value={windowFilter}
                      onChange={(e) => {
                        setActiveViewId(null);
                        setWindowFilter(parseWindowFilter(e.target.value));
                        setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                      }}
                      className="pl-scr-select"
                    >
                      {WINDOW_OPTIONS.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </details>
          ) : null}

          <details
            className="pl-scr-acc"
            open={openAccordions.has("markets")}
            onToggle={(e) => handleAccordionToggle("markets", e.currentTarget.open)}
          >
            <summary className="pl-scr-acc-summary">
              <span className="pl-scr-acc-key">Mercados</span>
              <span className="pl-scr-acc-val truncate">{currentMarketLabel}</span>
            </summary>
            {openAccordions.has("markets") ? (
              <div className="pl-scr-acc-body">
                <label className="pl-scr-field">
                  <span className="sr-only">Familia de mercado</span>
                  <select
                    value={family}
                    aria-label="Familia de mercado"
                    onChange={(e) => {
                      setActiveViewId(null);
                      setFamily(parseFamilyFilter(e.target.value));
                      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                    }}
                    className="pl-scr-select"
                  >
                    <optgroup label="Agrupaciones">
                      {MARKET_FAMILY_GROUPS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="34 familias del catálogo">
                      {MARKET_FAMILY_IDS.map((famId) => (
                        <option key={famId} value={famId}>
                          {MARKET_FAMILIES[famId].label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              </div>
            ) : null}
          </details>

          <details
            className="pl-scr-acc"
            open={openAccordions.has("pickType")}
            onToggle={(e) => handleAccordionToggle("pickType", e.currentTarget.open)}
          >
            <summary className="pl-scr-acc-summary">
              <span className="pl-scr-acc-key">Tipo de pick</span>
              <span className="pl-scr-acc-val">{currentTypeLabel}</span>
            </summary>
            {openAccordions.has("pickType") ? (
              <div className="pl-scr-acc-body">
                <label className="pl-scr-field">
                  <span className="sr-only">Tipo de pick</span>
                  <select
                    value={pickTypeFilter}
                    onChange={(e) => {
                      setActiveViewId(null);
                      setPickTypeFilter(parsePickTypeFilter(e.target.value));
                      setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                    }}
                    className="pl-scr-select"
                  >
                    {PICK_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            ) : null}
          </details>
        </div>
      </div>

      <details
        className={`pl-scr-adv-group ${resolvedAdvancedLayerCount > 0 ? "has-active" : ""}`.trim()}
        open={isAdvancedOpen}
        onToggle={(e) => handleAdvancedGroupToggle(e.currentTarget.open)}
        data-picks-advanced-filters=""
        data-active-advanced-count={resolvedAdvancedLayerCount}
      >
        <summary className="pl-scr-adv-summary" data-picks-advanced-toggle="">
          <span className="pl-scr-adv-title">Filtros avanzados</span>
          {resolvedAdvancedLayerCount > 0 ? (
            <span
              className="pl-scr-adv-badge num"
              data-picks-advanced-count={resolvedAdvancedLayerCount}
            >
              {resolvedAdvancedLayerCount}
              <span className="sr-only"> activos</span>
            </span>
          ) : null}
        </summary>

        <div className="pl-scr-adv-body">
          {timing === "upcoming" ? (
            <label className="pl-scr-toggle-row">
              <span className="pl-scr-toggle-copy">
                <strong>Incluir cuotas &lt; 1.25</strong>
                <span>Muestra líneas muy bajas</span>
              </span>
              <input
                type="checkbox"
                checked={includeTrivialOdds}
                onChange={(e) => {
                  setActiveViewId(null);
                  setIncludeTrivialOdds(e.target.checked);
                  setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                }}
                data-picks-include-trivial=""
              />
            </label>
          ) : null}

          <div className="pl-scr-acc-list">
            <details
              className="pl-scr-acc"
              open={openAccordions.has("group")}
              onToggle={(e) => handleAccordionToggle("group", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Agrupar por</span>
                <span className="pl-scr-acc-val">{currentGroupLabel}</span>
              </summary>
              {openAccordions.has("group") ? (
                <div className="pl-scr-acc-body">
                  <div
                    className="pl-scr-group-seg is-rail"
                    role="group"
                    aria-label="Modo de agrupación"
                    data-screener-group-mode=""
                  >
                    {GROUP_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        className={`pl-scr-seg-btn ${groupMode === m.id ? "is-on" : ""}`.trim()}
                        aria-pressed={groupMode === m.id}
                        onClick={() => setGroupMode(m.id)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("sort")}
              onToggle={(e) => handleAccordionToggle("sort", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Ordenar por</span>
                <span className="pl-scr-acc-val">{currentSortLabel}</span>
              </summary>
              {openAccordions.has("sort") ? (
                <div className="pl-scr-acc-body">
                  <label className="pl-scr-field">
                    <span className="sr-only">Ordenar por</span>
                    <select
                      value={sort}
                      onChange={(e) => {
                        setActiveViewId(null);
                        setSort(parseSortExtended(e.target.value));
                      }}
                      className="pl-scr-select"
                    >
                      {SORT_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("direction")}
              onToggle={(e) => handleAccordionToggle("direction", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Dirección</span>
                <span className="pl-scr-acc-val">{currentDirectionLabel}</span>
              </summary>
              {openAccordions.has("direction") ? (
                <div className="pl-scr-acc-body">
                  <label className="pl-scr-field">
                    <span className="sr-only">Dirección</span>
                    <select
                      value={directionFilter}
                      onChange={(e) => {
                        setActiveViewId(null);
                        setDirectionFilter(parseDirectionFilter(e.target.value));
                        setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                      }}
                      className="pl-scr-select"
                    >
                      {DIRECTION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("period")}
              onToggle={(e) => handleAccordionToggle("period", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Periodo</span>
                <span className="pl-scr-acc-val">{currentPeriodLabel}</span>
              </summary>
              {openAccordions.has("period") ? (
                <div className="pl-scr-acc-body">
                  <label className="pl-scr-field">
                    <span className="sr-only">Periodo</span>
                    <select
                      value={periodFilter}
                      onChange={(e) => {
                        setActiveViewId(null);
                        setPeriodFilter(parsePeriodFilter(e.target.value));
                        setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                      }}
                      className="pl-scr-select"
                      data-screener-period-filter=""
                    >
                      {PERIOD_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("position")}
              onToggle={(e) => handleAccordionToggle("position", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Posición</span>
                <span className="pl-scr-acc-val">{currentPosLabel}</span>
              </summary>
              {openAccordions.has("position") ? (
                <div className="pl-scr-acc-body">
                  <label className="pl-scr-field">
                    <span className="sr-only">Posición</span>
                    <select
                      value={positionFilter}
                      onChange={(e) => {
                        setActiveViewId(null);
                        setPositionFilter(parsePositionFilter(e.target.value));
                        setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                      }}
                      className="pl-scr-select"
                      data-screener-position-filter=""
                    >
                      {POSITION_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("teams")}
              onToggle={(e) => handleAccordionToggle("teams", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Equipos</span>
                <span className="pl-scr-acc-val truncate">{currentTeamLabel}</span>
              </summary>
              {openAccordions.has("teams") ? (
                <div className="pl-scr-acc-body">
                  <label className="pl-scr-field">
                    <span className="sr-only">Equipo</span>
                    <select
                      value={teamFilter}
                      onChange={(e) => {
                        setActiveViewId(null);
                        setTeamFilter(e.target.value);
                        setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                      }}
                      className="pl-scr-select"
                    >
                      <option value="all">Todos ({teams.length})</option>
                      {teams.map(([slug, name]) => (
                        <option key={slug} value={slug}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("odds")}
              onToggle={(e) => handleAccordionToggle("odds", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Rango de momio</span>
                <span className="pl-scr-acc-val num">{currentOddsSummary}</span>
              </summary>
              {openAccordions.has("odds") ? (
                <div className="pl-scr-acc-body">
                  {oddsSliderSlot}
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("band")}
              onToggle={(e) => handleAccordionToggle("band", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Banda de probabilidad</span>
                <span className="pl-scr-acc-val">{currentBandLabel}</span>
              </summary>
              {openAccordions.has("band") ? (
                <div className="pl-scr-acc-body">
                  <div
                    className="pl-scr-band-group is-rail"
                    role="group"
                    aria-label="Probabilidad del modelo"
                  >
                    {BANDS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`pl-scr-band-btn ${band === b.id ? "is-on" : ""}`.trim()}
                        aria-pressed={band === b.id}
                        title={b.hint || undefined}
                        onClick={() => {
                          setActiveViewId(null);
                          setBand(b.id);
                          setVisibleGamesCount(INITIAL_GAMES_SHOWN);
                        }}
                      >
                        <span>{b.label}</span>
                        <span className="num pl-scr-band-count">{counts[b.id]}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </details>

            <details
              className="pl-scr-acc"
              open={openAccordions.has("casas")}
              onToggle={(e) => handleAccordionToggle("casas", e.currentTarget.open)}
            >
              <summary className="pl-scr-acc-summary">
                <span className="pl-scr-acc-key">Casas</span>
                <span className="pl-scr-acc-val num">{preferredBooks.length} activas</span>
              </summary>
              {openAccordions.has("casas") ? (
                <div className="pl-scr-acc-body space-y-2">
                  <div className="pl-scr-books-pills" role="group" aria-label="Casas preferidas">
                    {QUICK_BOOKS.map((book) => {
                      const active = preferredBookSet.has(normalizeBookKey(book.id));
                      return (
                        <button
                          key={book.id}
                          type="button"
                          className={`pl-scr-book-chip ${active ? "is-on" : ""}`.trim()}
                          aria-pressed={active}
                          data-quick-book={book.id}
                          onClick={() => togglePreferredBook(book.id)}
                        >
                          {book.label}
                        </button>
                      );
                    })}
                  </div>
                  <a
                    href="/app/account?tab=prefs#pl-prefs-picks"
                    className="pl-scr-rail-prefs-link"
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo("/app/account?tab=prefs#pl-prefs-picks");
                    }}
                  >
                    Configurar todas mis casas →
                  </a>
                </div>
              ) : null}
            </details>
          </div>

          <div className="pl-scr-rail-saved">
            <SavedViewsBar
              views={savedScreenerViews}
              activeViewId={activeViewId}
              compact
              onApply={applySavedView}
              onSave={handleSaveView}
              onDelete={handleDeleteSavedView}
            />
          </div>
        </div>
      </details>

      <button
        type="button"
        className="pl-scr-reset-btn"
        onClick={resetAllFilters}
        data-picks-reset-filters=""
      >
        Restablecer criterios{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ""}
      </button>
    </div>
  );
});

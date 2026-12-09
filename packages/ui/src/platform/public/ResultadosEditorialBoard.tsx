"use client";

import React, { Suspense, lazy, useMemo, useState } from "react";
import {
  Button,
  EditorialCard,
  EditorialEmptyState,
  EditorialFilterBar,
  EditorialTable,
  EditorialTabs,
  EditorialValueCell,
  type EditorialTabItem,
  type EditorialTableColumn,
} from "../../components/ui/primitives";
import { PublicLeagueBadge, PublicTeamBadge } from "../../public-badges";
import { MaestroIcon } from "../components/MaestroIcon";
import type { LandingFinishedResultItem } from "./landing-builders";

const LazyPublicResultsCalendar = lazy(() =>
  import("./PublicResultsCalendar").then((m) => ({
    default: m.PublicResultsCalendar,
  })),
);

const RESULTS_PAGE_SIZE = 20;

const OUTCOME_FILTER_TABS: readonly EditorialTabItem[] = [
  { id: "all", label: "Todos" },
  { id: "hit", label: "Cumplidos" },
  { id: "miss", label: "No cumplidos" },
];

const VIEW_MODE_TABS: readonly EditorialTabItem[] = [
  { id: "list", label: "Lista" },
  { id: "calendar", label: "Calendario" },
];

function formatScoreShort(item: LandingFinishedResultItem): string {
  if (item.score) {
    return `${item.score.home}\u2013${item.score.away}`;
  }
  return item.scoreLabel;
}

const RESULTS_TABLE_COLUMNS: readonly EditorialTableColumn<LandingFinishedResultItem>[] = [
  {
    key: "match",
    header: "Partido",
    sticky: true,
    render: (item) => (
      <div className="pl-ed-match-cell">
        <span className="pl-ed-match-meta num">
          <PublicLeagueBadge
            league={item.league}
            label={item.leagueLabel}
            emblemSrc={item.leagueEmblemSrc}
            size={15}
          />
          <span>{item.metaLabel}</span>
        </span>
        <span className="pl-ed-match-teams">
          <PublicTeamBadge
            league={item.league}
            slug={item.home.slug}
            name={item.home.name}
            emblemSrc={item.home.emblemSrc}
            size={18}
            decorative
          />
          <span>
            {item.home.name} vs {item.away.name}
          </span>
          <PublicTeamBadge
            league={item.league}
            slug={item.away.slug}
            name={item.away.name}
            emblemSrc={item.away.emblemSrc}
            size={18}
            decorative
          />
        </span>
      </div>
    ),
  },
  {
    key: "pick",
    header: "Pick publicado",
    render: (item) => (
      <div className="pl-ed-pick-cell">
        <span className="pl-ed-pick-label">{item.pickLabel}</span>
        <span className="pl-ed-pick-meta">Publicado antes del partido</span>
      </div>
    ),
  },
  {
    key: "prob",
    header: "Prob. · Justo",
    numeric: true,
    align: "end",
    render: (item) => (
      <EditorialValueCell probPct={item.p * 100} fairLabel={item.fairAmerican} />
    ),
  },
  {
    key: "score",
    header: "Marcador",
    numeric: true,
    align: "end",
    render: (item) => <span className="pl-ed-score-val num">{formatScoreShort(item)}</span>,
  },
  {
    key: "status",
    header: "Estado",
    align: "end",
    render: (item) => (
      <span className={`pl-ed-badge ${item.hit ? "pl-ed-badge--ok" : "pl-ed-badge--miss"}`}>
        <MaestroIcon name={item.hit ? "check" : "x"} size={12} />
        <span>{item.hit ? "Se cumplió" : "No se cumplió"}</span>
      </span>
    ),
  },
];

export function ResultadosEditorialBoard({
  results,
}: {
  readonly results: readonly LandingFinishedResultItem[];
}): React.JSX.Element {
  const [selectedLeague, setSelectedLeague] = useState<string>("all");
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | "hit" | "miss">("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState<number>(RESULTS_PAGE_SIZE);
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");

  const leagues = useMemo(() => {
    const map = new Map<
      string,
      {
        league: LandingFinishedResultItem["league"];
        label: string;
        emblemSrc?: string | null;
        count: number;
      }
    >();
    for (const item of results) {
      const existing = map.get(item.league);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(item.league, {
          league: item.league,
          label: item.leagueLabel,
          emblemSrc: item.leagueEmblemSrc,
          count: 1,
        });
      }
    }
    return Array.from(map.values());
  }, [results]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return results.filter((item) => {
      if (selectedLeague !== "all" && item.league !== selectedLeague) return false;
      if (outcomeFilter === "hit" && !item.hit) return false;
      if (outcomeFilter === "miss" && item.hit) return false;
      if (q.length > 0) {
        const hay =
          `${item.leagueLabel} ${item.home.name} ${item.away.name} ${item.pickLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [outcomeFilter, results, searchQuery, selectedLeague]);

  const hitsCount = useMemo(() => filtered.filter((item) => item.hit).length, [filtered]);
  const missesCount = filtered.length - hitsCount;
  const visibleItems = filtered.slice(0, visibleCount);
  const remainingCount = Math.max(0, filtered.length - visibleItems.length);
  const hasCalendarDates = filtered.some((item) => Boolean(item.kickoffUtc));

  const selectLeague = (league: string): void => {
    setSelectedLeague(league);
    setVisibleCount(RESULTS_PAGE_SIZE);
  };

  const resetFilters = (): void => {
    setSelectedLeague("all");
    setOutcomeFilter("all");
    setSearchQuery("");
    setVisibleCount(RESULTS_PAGE_SIZE);
  };

  return (
    <div className="pl-ed-results-board" data-public-results-board="">
      {leagues.length > 0 ? (
        <div
          role="group"
          aria-label="Filtrar resultados por liga"
          className="pl-ed-league-strip"
        >
          <button
            type="button"
            className="pl-ed-league-btn num"
            aria-pressed={selectedLeague === "all"}
            onClick={() => selectLeague("all")}
          >
            Todas ({results.length})
          </button>
          {leagues.map((lg) => (
            <button
              key={lg.league}
              type="button"
              className="pl-ed-league-btn num"
              aria-pressed={selectedLeague === lg.league}
              onClick={() => selectLeague(lg.league)}
            >
              <PublicLeagueBadge
                league={lg.league}
                label={lg.label}
                emblemSrc={lg.emblemSrc}
                size={16}
              />
              <span>
                {lg.label} ({lg.count})
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <EditorialFilterBar
        searchValue={searchQuery}
        onSearchChange={(next) => {
          setSearchQuery(next);
          setVisibleCount(RESULTS_PAGE_SIZE);
        }}
        searchPlaceholder="Buscar equipo, liga o pick…"
        resultCount={filtered.length}
        trailing={
          hasCalendarDates ? (
            <div data-public-results-view-toggle="">
              <EditorialTabs
                items={VIEW_MODE_TABS}
                value={viewMode}
                onChange={(next) => setViewMode(next === "calendar" ? "calendar" : "list")}
                variant="segmented"
                ariaLabel="Modo de vista de resultados"
              />
            </div>
          ) : undefined
        }
      >
        <EditorialTabs
          items={OUTCOME_FILTER_TABS}
          value={outcomeFilter}
          onChange={(next) => {
            setOutcomeFilter(next === "hit" ? "hit" : next === "miss" ? "miss" : "all");
            setVisibleCount(RESULTS_PAGE_SIZE);
          }}
          variant="segmented"
          ariaLabel="Filtrar por calificación final"
        />
      </EditorialFilterBar>

      {viewMode === "calendar" && hasCalendarDates ? (
        <EditorialCard
          title="Calendario diario de partidos FT"
          meta={`${hitsCount} cumplidos · ${missesCount} no cumplidos`}
        >
          <Suspense
            fallback={
              <div
                className="pl-skel-card rounded-xl p-4 space-y-2.5"
                style={{ minHeight: 280 }}
                role="status"
                aria-busy="true"
                aria-label="Cargando calendario de resultados"
              >
                <div className="pl-skel-bar h-5 w-44 rounded" />
                <div className="pl-skel-bar h-52 w-full rounded-xl" />
              </div>
            }
          >
            <LazyPublicResultsCalendar filtered={filtered} />
          </Suspense>
        </EditorialCard>
      ) : (
        <div className="pl-ed-table-stack">
          <EditorialCard
            title="Registro público de partidos finalizados (FT)"
            meta={`${hitsCount} cumplidos · ${missesCount} no cumplidos`}
          >
            {filtered.length === 0 ? (
              <EditorialEmptyState
                title="Sin resultados para este filtro"
                description="Ajusta la liga, el texto de búsqueda o vuelve a mostrar todos los resultados publicados."
                actionLabel={
                  selectedLeague !== "all" || outcomeFilter !== "all" || searchQuery.length > 0
                    ? "Limpiar filtros"
                    : undefined
                }
                onAction={
                  selectedLeague !== "all" || outcomeFilter !== "all" || searchQuery.length > 0
                    ? resetFilters
                    : undefined
                }
              />
            ) : (
              <>
                <EditorialTable
                  caption="Partidos finalizados calificados públicamente sin omitir fallos"
                  columns={RESULTS_TABLE_COLUMNS}
                  rows={visibleItems}
                  rowKey={(item) => item.id}
                />
                <div className="pl-ed-table-foot">
                  <p className="pl-ed-muted num">
                    Mostrando {visibleItems.length} de {filtered.length} · Publicado antes del
                    partido · {hitsCount} cumplidos · {missesCount} no cumplidos
                  </p>
                  {remainingCount > 0 ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setVisibleCount((prev) => prev + RESULTS_PAGE_SIZE)}
                    >
                      Mostrar más partidos ({remainingCount} restantes)
                    </Button>
                  ) : null}
                </div>
              </>
            )}
          </EditorialCard>
        </div>
      )}
    </div>
  );
}

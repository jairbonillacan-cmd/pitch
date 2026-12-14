"use client";

import React, { Suspense, useMemo, useState } from "react";
import { canonicalTeamHref, type LeagueId } from "@pitchlab/contracts/client";
import { SofascoreEmptyState, SofascoreTabs } from "../../../components/ui/primitives";
import { LeagueBadge, TeamBadge } from "../../../sports-badges";
import { MaestroIcon } from "../../components/MaestroPrimitives";
import { MatchList } from "../../components/MatchList";
import type { RefereeRigorBadge } from "../../components/RefereeRigorBadge";
import type { TopLayerModalDialog } from "../../components/TopLayerModalDialog";
import { buildLeagueRefereeDirectory, type RefereeRigorTier } from "../../referee-stats";
import type {
  LeagueNewsArticleSummary,
  LeagueNewsCategory,
  LeagueNewsItem,
  PlatformGame,
} from "../../types";
import { groupMatchesByDayAndLeague } from "../home/home-model";
import type { RefereeProfileTier } from "../RefereesClubView";
import {
  INITIAL_DIRECTORY_TEAMS,
  INITIAL_REFEREE_ROWS,
  NEWS_CATEGORY_FILTERS,
  safePublicText,
  type LeagueHubEnrichmentData,
  type LeagueStatLeadersData,
} from "./league-hub-model";

export interface LeagueSummaryCompact {
  readonly league: LeagueId;
  readonly label: string;
  readonly logoUrl?: string | null;
}

export interface LeagueDirectoryTeamEntry {
  readonly slug: string;
  readonly name: string;
  readonly shortName: string;
  readonly href: string;
}

export function LeagueStatsTabPanel({
  leagueSummary,
  statLeaders,
  standingsLogoBySlug,
  navigateTo,
}: {
  readonly leagueSummary: LeagueSummaryCompact;
  readonly statLeaders: LeagueStatLeadersData;
  readonly standingsLogoBySlug: ReadonlyMap<string, string>;
  readonly navigateTo: (href: string) => void;
}): React.JSX.Element {
  const [statCategoryKey, setStatCategoryKey] = useState<string>("auto");
  const activeStatCategory = useMemo(() => {
    if (statLeaders.playerCategories.length === 0) return null;
    if (statCategoryKey !== "auto") {
      const matched = statLeaders.playerCategories.find((c) => c.key === statCategoryKey);
      if (matched) return matched;
    }
    return statLeaders.playerCategories[0] ?? null;
  }, [statLeaders, statCategoryKey]);

  return (
    <div className="pl-lh-tabpanel-body pl-lh-stats-stack" data-league-stats="">
      {statLeaders.playerCategories.length > 0 && activeStatCategory ? (
        <section className="pl-lh-stats-block" aria-labelledby="league-player-leaders-heading">
          <div className="pl-lh-stats-head">
            <h2 id="league-player-leaders-heading" className="pl-lh-section-title">
              Líderes individuales · {leagueSummary.label}
            </h2>
            <span className="pl-lh-meta-chip num">
              Top {activeStatCategory.entries.length}
            </span>
          </div>

          <SofascoreTabs
            items={statLeaders.playerCategories.map((c) => ({
              id: c.key,
              label: c.label,
            }))}
            value={activeStatCategory.key}
            onChange={(next) => setStatCategoryKey(next)}
            variant="segmented"
            ariaLabel="Categoría de líderes estadísticos"
          />

          <ol className="pl-lh-leaders-list">
            {activeStatCategory.entries.map((entry) => (
              <li key={`${activeStatCategory.key}:${entry.playerSlug}:${entry.teamSlug}`}>
                <a
                  href={entry.playerHref}
                  onClick={(e) => {
                    e.preventDefault();
                    navigateTo(entry.playerHref);
                  }}
                  className="pl-lh-leader-row"
                >
                  <span className="pl-lh-leader-rank num">{entry.rank}</span>
                  <TeamBadge
                    league={leagueSummary.league}
                    slug={entry.teamSlug}
                    name={entry.teamName}
                    logoUrl={standingsLogoBySlug.get(entry.teamSlug)}
                    size={24}
                  />
                  <span className="pl-lh-leader-info">
                    <strong className="truncate">{entry.name}</strong>
                    <small className="truncate">
                      {entry.teamName}
                      {entry.secondaryLabel ? ` · ${entry.secondaryLabel}` : ""}
                    </small>
                  </span>
                  <span className="pl-lh-leader-stat num">
                    <strong>{entry.primaryFormatted}</strong>
                    <small>{activeStatCategory.unitLabel}</small>
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {statLeaders.teamAttack.length > 0 || statLeaders.teamDefense.length > 0 ? (
        <section className="pl-lh-team-leaders-grid" aria-label="Líderes de ataque y defensa por equipo">
          {statLeaders.teamAttack.length > 0 ? (
            <div className="pl-lh-team-rank-card">
              <h3 className="pl-lh-section-title">Mejor ataque</h3>
              <p className="pl-lh-muted-note">
                Promedio de {statLeaders.scoringUnitPlural} anotados por partido
              </p>
              <ol className="pl-lh-team-rank-list">
                {statLeaders.teamAttack.map((team) => {
                  const maxVal = statLeaders.teamAttack[0]?.primaryValue ?? 1;
                  const widthPct = Math.max(
                    14,
                    Math.min(100, Math.round((team.primaryValue / Math.max(0.01, maxVal)) * 100)),
                  );
                  return (
                    <li key={`att:${team.teamSlug}`}>
                      <a
                        href={team.teamHref}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(team.teamHref);
                        }}
                        className="pl-lh-team-rank-link"
                      >
                        <div className="pl-lh-proj-head">
                          <span className="pl-lh-proj-team">
                            <span className="pl-lh-proj-rank num">{team.rank}</span>
                            <TeamBadge
                              league={leagueSummary.league}
                              slug={team.teamSlug}
                              name={team.name}
                              logoUrl={standingsLogoBySlug.get(team.teamSlug)}
                              size={20}
                            />
                            <span className="truncate">{team.shortName || team.name}</span>
                          </span>
                          <span className="pl-lh-proj-vals num">
                            <strong>{team.primaryFormatted}</strong>
                            {team.secondaryLabel ? <small>{team.secondaryLabel}</small> : null}
                          </span>
                        </div>
                        <div className="pl-lh-flat-bar" aria-hidden="true">
                          <span style={{ width: `${widthPct}%` }} />
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}

          {statLeaders.teamDefense.length > 0 ? (
            <div className="pl-lh-team-rank-card">
              <h3 className="pl-lh-section-title">Mejor defensa</h3>
              <p className="pl-lh-muted-note">
                Menor promedio de {statLeaders.scoringUnitPlural} recibidos por partido
              </p>
              <ol className="pl-lh-team-rank-list">
                {statLeaders.teamDefense.map((team) => {
                  const worstTop =
                    statLeaders.teamDefense[statLeaders.teamDefense.length - 1]?.primaryValue ?? 1;
                  const bestTop = statLeaders.teamDefense[0]?.primaryValue ?? 0.5;
                  const span = Math.max(0.2, worstTop - bestTop + 0.35);
                  const widthPct = Math.max(
                    28,
                    Math.min(100, Math.round((1 - (team.primaryValue - bestTop) / span) * 100)),
                  );
                  return (
                    <li key={`def:${team.teamSlug}`}>
                      <a
                        href={team.teamHref}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(team.teamHref);
                        }}
                        className="pl-lh-team-rank-link"
                      >
                        <div className="pl-lh-proj-head">
                          <span className="pl-lh-proj-team">
                            <span className="pl-lh-proj-rank num">{team.rank}</span>
                            <TeamBadge
                              league={leagueSummary.league}
                              slug={team.teamSlug}
                              name={team.name}
                              logoUrl={standingsLogoBySlug.get(team.teamSlug)}
                              size={20}
                            />
                            <span className="truncate">{team.shortName || team.name}</span>
                          </span>
                          <span className="pl-lh-proj-vals num">
                            <strong>{team.primaryFormatted}</strong>
                            {team.secondaryLabel ? <small>{team.secondaryLabel}</small> : null}
                          </span>
                        </div>
                        <div className="pl-lh-flat-bar is-defense" aria-hidden="true">
                          <span style={{ width: `${widthPct}%` }} />
                        </div>
                      </a>
                    </li>
                  );
                })}
              </ol>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

export function LeaguePartidosMatchesSection({
  leagueLabel,
  isNational,
  upcoming,
  finished,
}: {
  readonly leagueLabel: string;
  readonly isNational: boolean;
  readonly upcoming: readonly PlatformGame[];
  readonly finished: readonly PlatformGame[];
}): React.JSX.Element {
  const upcomingGroups = useMemo(() => groupMatchesByDayAndLeague(upcoming), [upcoming]);
  const finishedGroups = useMemo(() => groupMatchesByDayAndLeague(finished), [finished]);

  return (
    <>
      {upcoming.length > 0 ? (
        <section className="space-y-3 min-w-0">
          <h2 className="pl-lh-section-title">
            Próximos encuentros ({upcoming.length})
          </h2>
          <MatchList groups={upcomingGroups} hideLeagueHeader />
        </section>
      ) : finished.length > 0 && isNational ? (
        <p className="pl-lh-muted-note">
          Sin partidos próximos en el calendario actual de {leagueLabel}. Mostrando
          resultados oficiales recientes del torneo.
        </p>
      ) : null}

      {finished.length > 0 ? (
        <section className="space-y-3 min-w-0">
          <h2 className="pl-lh-section-title">
            Resultados cerrados FT ({finished.length})
          </h2>
          <MatchList groups={finishedGroups} hideLeagueHeader />
        </section>
      ) : (
        <SofascoreEmptyState
          title="Sin marcadores cerrados aún"
          description="Todavía no hay partidos terminados en esta jornada."
        />
      )}
    </>
  );
}

export function LeagueNoticiasTabPanel({
  leagueSummary,
  newsItems,
  navigateTo,
  onOpenNewsSummary,
}: {
  readonly leagueSummary: LeagueSummaryCompact;
  readonly newsItems: readonly LeagueNewsItem[];
  readonly navigateTo: (href: string) => void;
  readonly onOpenNewsSummary: (item: LeagueNewsItem) => void;
}): React.JSX.Element {
  const [newsCategory, setNewsCategory] = useState<LeagueNewsCategory | "all">("all");
  const filteredNews = useMemo(
    () =>
      newsCategory === "all"
        ? newsItems
        : newsItems.filter((item) => item.category === newsCategory),
    [newsItems, newsCategory],
  );
  const availableNewsCategories = useMemo(() => {
    const present = new Set(newsItems.map((n) => n.category));
    return NEWS_CATEGORY_FILTERS.filter((f) => f.key === "all" || present.has(f.key));
  }, [newsItems]);

  return (
    <div className="pl-lh-tabpanel-body">
      <section
        className="pl-lh-section-stack"
        aria-labelledby="league-news-heading"
      >
        <div className="pl-lh-stats-head">
          <div>
            <h2 id="league-news-heading" className="pl-lh-section-title">
              Noticias y novedades · {leagueSummary.label}
            </h2>
            <p className="pl-lh-muted-note">
              Noticias, bajas, mercado y claves del modelo.
            </p>
          </div>
          <span className="pl-lh-meta-chip num">
            {filteredNews.length} notas
          </span>
        </div>

        {availableNewsCategories.length > 2 ? (
          <div
            className="pl-league-news-cats"
            role="group"
            aria-label="Filtrar noticias por categoría"
          >
            {availableNewsCategories.map((cat) => (
              <button
                key={cat.key}
                type="button"
                className="pl-lh-filter-chip"
                aria-pressed={newsCategory === cat.key}
                onClick={() => setNewsCategory(cat.key)}
              >
                {cat.label}
              </button>
            ))}
          </div>
        ) : null}

        {filteredNews.length === 0 ? (
          <SofascoreEmptyState
            title="Sin novedades en esta categoría"
            description={`Aún no hay novedades publicadas en este corte de ${leagueSummary.label}.`}
          />
        ) : (
          <div className="pl-league-news-grid">
            {filteredNews.map((item) => (
              <article key={item.id} className="pl-league-news-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="pl-pill pl-pill--info text-[11px]">
                    {item.categoryLabel}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {item.badge ? (
                      <span className="pl-pill text-[11px] num">{item.badge}</span>
                    ) : null}
                    <span className="text-[11px] num" style={{ color: "var(--pl-text-muted)" }}>
                      {item.publishedAtLabel}
                    </span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 min-w-0">
                  {item.team ? (
                    <TeamBadge
                      league={leagueSummary.league}
                      slug={item.team.slug}
                      name={item.team.name}
                      logoUrl={item.team.logoUrl || undefined}
                      size={24}
                    />
                  ) : (
                    <LeagueBadge
                      league={leagueSummary.league}
                      label={leagueSummary.label}
                      logoUrl={leagueSummary.logoUrl || undefined}
                      size={22}
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <h3 className="m-0 text-sm font-extrabold leading-snug">
                      {item.title}
                    </h3>
                    <p
                      className="m-0 text-xs leading-relaxed"
                      style={{ color: "var(--pl-text-secondary)" }}
                    >
                      {item.summary}
                    </p>
                  </div>
                </div>

                {item.href || item.summaryHref || item.preloadedSummary ? (
                  <div className="flex flex-wrap justify-end gap-2 pt-1 mt-auto">
                    {item.href ? (
                      <a
                        href={item.href}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(item.href!);
                        }}
                        className="pl-lh-inline-action"
                      >
                        <span>{item.ctaLabel ?? "Ver detalle"}</span>
                        <MaestroIcon name="arrowRight" size={12} />
                      </a>
                    ) : null}
                    {item.summaryHref || item.preloadedSummary ? (
                      <button
                        type="button"
                        data-news-read-btn={item.id}
                        onClick={() => onOpenNewsSummary(item)}
                        className="pl-lh-inline-action"
                      >
                        <MaestroIcon name="eye" size={12} />
                        <span>{item.readMoreLabel ?? "Leer nota"}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function LeagueEquiposTabPanel({
  leagueSummary,
  isNational,
  directoryTeams,
  standingsLogoBySlug,
  navigateTo,
}: {
  readonly leagueSummary: LeagueSummaryCompact;
  readonly isNational: boolean;
  readonly directoryTeams: readonly LeagueDirectoryTeamEntry[];
  readonly standingsLogoBySlug: ReadonlyMap<string, string>;
  readonly navigateTo: (href: string) => void;
}): React.JSX.Element {
  const [teamQuery, setTeamQuery] = useState<string>("");
  const [showAllTeams, setShowAllTeams] = useState<boolean>(false);

  const normalizedQuery = teamQuery
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  const matchedTeams = useMemo(() => {
    if (!normalizedQuery) return directoryTeams;
    const norm = (s: string) =>
      s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return directoryTeams.filter(
      (teamItem) =>
        norm(teamItem.name).includes(normalizedQuery) ||
        norm(teamItem.shortName).includes(normalizedQuery),
    );
  }, [directoryTeams, normalizedQuery]);
  const visibleTeams =
    showAllTeams || normalizedQuery.length > 0
      ? matchedTeams
      : matchedTeams.slice(0, INITIAL_DIRECTORY_TEAMS);

  return (
    <div className="pl-lh-tabpanel-body">
      {directoryTeams.length > 0 ? (
        <section
          className="pl-lh-section-stack"
          aria-labelledby="league-clubs-directory-heading"
          data-league-teams-directory=""
        >
          <div className="pl-lh-stats-head">
            <h2 id="league-clubs-directory-heading" className="pl-lh-section-title">
              {isNational
                ? `Perfiles de selecciones · ${leagueSummary.label}`
                : `Perfiles de equipos · ${leagueSummary.label}`}
            </h2>
            <div className="pl-lh-dir-controls">
              {directoryTeams.length > 16 ? (
                <input
                  type="search"
                  value={teamQuery}
                  onChange={(e) => setTeamQuery(e.target.value)}
                  placeholder={isNational ? "Filtrar selección..." : "Filtrar club..."}
                  aria-label={`Filtrar ${isNational ? "selecciones" : "equipos"} en ${leagueSummary.label}`}
                  className="pl-sf-search-input pl-lh-dir-search"
                />
              ) : null}
              <span className="pl-lh-meta-chip num">
                {directoryTeams.length} {isNational ? "selecciones" : "equipos"}
              </span>
            </div>
          </div>

          <div className="pl-league-directory-grid">
            {visibleTeams.map((teamItem) => (
              <a
                key={teamItem.slug}
                href={canonicalTeamHref(leagueSummary.league, teamItem.slug)}
                onClick={(e) => {
                  e.preventDefault();
                  navigateTo(canonicalTeamHref(leagueSummary.league, teamItem.slug));
                }}
                className="pl-team-dir-card no-underline"
              >
                <span className="pl-team-dir-main">
                  <TeamBadge
                    league={leagueSummary.league}
                    slug={teamItem.slug}
                    name={teamItem.name}
                    logoUrl={standingsLogoBySlug.get(teamItem.slug)}
                    size={28}
                  />
                  <span className="pl-team-dir-copy">
                    <strong className="truncate">{teamItem.name}</strong>
                    <small>{leagueSummary.label}</small>
                  </span>
                </span>
                <MaestroIcon name="chevronRight" size={14} className="pl-team-dir-chev" />
              </a>
            ))}
          </div>

          {!normalizedQuery && matchedTeams.length > INITIAL_DIRECTORY_TEAMS ? (
            <div className="pl-lh-expand-row">
              <button
                type="button"
                className="pl-lh-action-btn"
                onClick={() => setShowAllTeams((prev) => !prev)}
              >
                <span>
                  {showAllTeams
                    ? `Mostrar primeros ${INITIAL_DIRECTORY_TEAMS}`
                    : `Ver todos (${matchedTeams.length})`}
                </span>
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <SofascoreEmptyState
          title="Sin equipos registrados"
          description={`Aún no hay clubes cargados en el corte vigente de ${leagueSummary.label}.`}
        />
      )}
    </div>
  );
}

export function LeagueArbitrosTabPanel({
  leagueSummary,
  datasetGames,
  refereeRanking,
  hasServerReferees,
  navigateTo,
  RefereeRigorBadgeComponent,
  fallback,
}: {
  readonly leagueSummary: LeagueSummaryCompact;
  readonly datasetGames: readonly PlatformGame[];
  readonly refereeRanking: LeagueHubEnrichmentData["refereeRanking"];
  readonly hasServerReferees: boolean;
  readonly navigateTo: (href: string) => void;
  readonly RefereeRigorBadgeComponent: React.ComponentType<
    React.ComponentProps<typeof RefereeRigorBadge>
  >;
  readonly fallback: React.ReactNode;
}): React.JSX.Element {
  const [refereeTier, setRefereeTier] = useState<RefereeRigorTier | RefereeProfileTier | "all">("all");
  const [showAllReferees, setShowAllReferees] = useState<boolean>(false);

  const serverReferees = useMemo(
    () => refereeRanking?.referees ?? [],
    [refereeRanking],
  );
  const leagueReferees = useMemo(
    () =>
      hasServerReferees
        ? []
        : buildLeagueRefereeDirectory(datasetGames, leagueSummary.league),
    [datasetGames, hasServerReferees, leagueSummary.league],
  );
  const filteredServerReferees = useMemo(
    () =>
      refereeTier === "all"
        ? serverReferees
        : serverReferees.filter((r) => r.tier === refereeTier),
    [serverReferees, refereeTier],
  );
  const filteredFallbackReferees = useMemo(
    () =>
      refereeTier === "all"
        ? leagueReferees
        : leagueReferees.filter((r) => r.rigorTier === refereeTier),
    [leagueReferees, refereeTier],
  );

  return (
    <div className="pl-lh-tabpanel-body">
      <section
        className="pl-lh-section-stack"
        aria-labelledby="league-referees-heading"
        data-league-referees-directory=""
      >
        <div className="pl-lh-stats-head">
          <div>
            <h2 id="league-referees-heading" className="pl-lh-section-title">
              Árbitros y rigurosidad · {leagueSummary.label}
            </h2>
            <p className="pl-lh-muted-note">
              {refereeRanking
                ? `Amarillas por partido, ajustadas por número de partidos, contra la media de la liga (${refereeRanking.leagueMeanYellow.toFixed(2)} por partido).`
                : leagueReferees[0]
                  ? `Amarillas por partido contra la media de la liga (${leagueReferees[0].leagueMeanYellow.toFixed(2)} por partido).`
                  : "Tarjetas por partido de cada árbitro de la liga."}
            </p>
          </div>
          <a
            href={`/app/${leagueSummary.league}/arbitros`}
            onClick={(e) => {
              e.preventDefault();
              navigateTo(`/app/${leagueSummary.league}/arbitros`);
            }}
            className="pl-lh-inline-action"
          >
            <span>Directorio completo</span>
            <MaestroIcon name="arrowRight" size={13} />
          </a>
        </div>

        <div
          className="pl-league-news-cats"
          role="group"
          aria-label="Filtrar árbitros por perfil de rigurosidad"
        >
          {(
            [
              { id: "all", label: "Todos" },
              { id: "estricto", label: "Estrictos" },
              { id: "promedio", label: "Promedio" },
              { id: "permisivo", label: "Permisivos" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              className="pl-lh-filter-chip"
              aria-pressed={refereeTier === opt.id}
              onClick={() => setRefereeTier(opt.id)}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {hasServerReferees ? (
          filteredServerReferees.length === 0 ? (
            <SofascoreEmptyState
              title="Sin árbitros con ese perfil"
              description="Prueba con otro filtro de rigurosidad arbitral."
            />
          ) : (
            <>
              <div
                className="pl-sf-table-wrap is-compact"
                tabIndex={0}
                role="region"
                aria-label={`Ranking arbitral de ${leagueSummary.label}`}
              >
                <table className="pl-sf-table">
                  <caption className="sr-only">
                    Ranking de árbitros de {leagueSummary.label}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col" className="pl-sf-th is-end num">#</th>
                      <th scope="col" className="pl-sf-th is-sticky-col">Árbitro</th>
                      <th scope="col" className="pl-sf-th is-end num">PJ</th>
                      <th scope="col" className="pl-sf-th is-end num">Amar./p</th>
                      <th scope="col" className="pl-sf-th is-end num hidden sm:table-cell">Rojas/p</th>
                      <th scope="col" className="pl-sf-th is-end num hidden md:table-cell">Pen./p</th>
                      <th scope="col" className="pl-sf-th">Perfil</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(showAllReferees
                      ? filteredServerReferees
                      : filteredServerReferees.slice(0, INITIAL_REFEREE_ROWS)
                    ).map((refItem) => (
                      <tr key={refItem.slug} className="pl-sf-tr">
                        <td className="pl-sf-td is-end num">{refItem.rank}</td>
                        <th scope="row" className="pl-sf-td is-sticky-col">
                          <a
                            href={refItem.href}
                            onClick={(e) => {
                              e.preventDefault();
                              navigateTo(refItem.href);
                            }}
                            className="pl-lh-ref-link"
                          >
                            <span>{safePublicText(refItem.name, refItem.slug)}</span>
                            {refItem.nextAssignment ? (
                              <small>
                                Próx: {refItem.nextAssignment.homeTeam} vs {refItem.nextAssignment.awayTeam}
                              </small>
                            ) : null}
                          </a>
                        </th>
                        <td className="pl-sf-td is-end num">{refItem.matches}</td>
                        <td className="pl-sf-td is-end num">
                          <strong>
                            {refItem.ebYellow !== null ? refItem.ebYellow.toFixed(2) : "—"}
                          </strong>
                        </td>
                        <td className="pl-sf-td is-end num hidden sm:table-cell">
                          {refItem.ebRed !== null ? refItem.ebRed.toFixed(2) : "—"}
                        </td>
                        <td className="pl-sf-td is-end num hidden md:table-cell">
                          {refItem.ebPenalties !== null ? refItem.ebPenalties.toFixed(2) : "—"}
                        </td>
                        <td className="pl-sf-td">
                          <span
                            className={`pl-sf-signal-pill is-compact ${
                              refItem.tier === "estricto"
                                ? "is-negative"
                                : refItem.tier === "permisivo"
                                  ? "is-positive"
                                  : "is-neutral"
                            }`}
                          >
                            {safePublicText(refItem.tierLabel, refItem.tier)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {filteredServerReferees.length > INITIAL_REFEREE_ROWS ? (
                <div className="pl-lh-expand-row">
                  <button
                    type="button"
                    className="pl-lh-action-btn"
                    onClick={() => setShowAllReferees((prev) => !prev)}
                  >
                    <span>
                      {showAllReferees
                        ? `Mostrar primeros ${INITIAL_REFEREE_ROWS}`
                        : `Mostrar todos los árbitros (${filteredServerReferees.length})`}
                    </span>
                  </button>
                </div>
              ) : null}
            </>
          )
        ) : filteredFallbackReferees.length === 0 ? (
          <p className="pl-lh-muted-note">
            Ningún árbitro coincide con ese filtro en esta jornada.
          </p>
        ) : (
          <>
            <Suspense fallback={fallback}>
              <div className="pl-ref-dir-grid">
                {(showAllReferees
                  ? filteredFallbackReferees
                  : filteredFallbackReferees.slice(0, INITIAL_REFEREE_ROWS)
                ).map((refItem) => (
                  <RefereeRigorBadgeComponent
                    key={refItem.name}
                    referee={refItem}
                    variant="card"
                    onNavigate={navigateTo}
                  />
                ))}
              </div>
            </Suspense>

            {filteredFallbackReferees.length > INITIAL_REFEREE_ROWS ? (
              <div className="pl-lh-expand-row">
                <button
                  type="button"
                  className="pl-lh-action-btn"
                  onClick={() => setShowAllReferees((prev) => !prev)}
                >
                  <span>
                    {showAllReferees
                      ? `Mostrar primeros ${INITIAL_REFEREE_ROWS}`
                      : `Mostrar todos los árbitros (${filteredFallbackReferees.length})`}
                  </span>
                </button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

export function LeagueNewsReaderModal({
  leagueSummary,
  selectedNewsItem,
  loadedNewsSummary,
  summaryLoading,
  newsDialogTitleId,
  onClose,
  navigateTo,
  ModalDialogComponent,
}: {
  readonly leagueSummary: LeagueSummaryCompact;
  readonly selectedNewsItem: LeagueNewsItem;
  readonly loadedNewsSummary: LeagueNewsArticleSummary | null;
  readonly summaryLoading: boolean;
  readonly newsDialogTitleId: string;
  readonly onClose: () => void;
  readonly navigateTo: (href: string) => void;
  readonly ModalDialogComponent: React.ComponentType<
    React.ComponentProps<typeof TopLayerModalDialog>
  >;
}): React.JSX.Element {
  return (
    <ModalDialogComponent
      open
      onClose={onClose}
      ariaLabelledBy={newsDialogTitleId}
      maxWidth="38rem"
    >
      <div className="pl-news-reader w-full p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="pl-pill pl-pill--info text-[11px]">
              {loadedNewsSummary?.categoryLabel ?? selectedNewsItem.categoryLabel}
            </span>
            {loadedNewsSummary?.byline || selectedNewsItem.badge ? (
              <span className="pl-pill text-[11px] num">
                {loadedNewsSummary?.byline ?? selectedNewsItem.badge}
              </span>
            ) : null}
            <span className="text-[11px] num" style={{ color: "var(--pl-text-muted)" }}>
              {loadedNewsSummary?.publishedAtLabel ?? selectedNewsItem.publishedAtLabel}
            </span>
          </div>
          <button
            type="button"
            autoFocus
            className="pl-btn-glass px-2.5 min-h-11 min-w-11 [@media(min-width:768px)_and_(pointer:fine)]:min-h-9 [@media(min-width:768px)_and_(pointer:fine)]:min-w-9 shrink-0 inline-flex items-center justify-center"
            aria-label="Cerrar resumen de la nota"
            onClick={onClose}
          >
            <MaestroIcon name="x" size={14} />
          </button>
        </div>

        <div className="flex items-start gap-3 min-w-0">
          {selectedNewsItem.team ? (
            <TeamBadge
              league={leagueSummary.league}
              slug={selectedNewsItem.team.slug}
              name={selectedNewsItem.team.name}
              logoUrl={selectedNewsItem.team.logoUrl || undefined}
              size={32}
            />
          ) : (
            <LeagueBadge
              league={leagueSummary.league}
              label={leagueSummary.label}
              logoUrl={leagueSummary.logoUrl || undefined}
              size={28}
            />
          )}
          <div className="min-w-0 flex-1 space-y-1">
            <span
              className="text-[11px] font-bold uppercase tracking-wider block"
              style={{ color: "var(--pl-brand)" }}
            >
              Resumen de la nota · {leagueSummary.label}
            </span>
            <h2 id={newsDialogTitleId} className="m-0 text-lg sm:text-xl font-extrabold leading-snug">
              {loadedNewsSummary?.title ?? selectedNewsItem.title}
            </h2>
          </div>
        </div>

        <div className="pl-news-reader-body space-y-3">
          <p className="m-0 text-sm font-semibold leading-relaxed" style={{ color: "var(--pl-text)" }}>
            {loadedNewsSummary?.lead || selectedNewsItem.summary}
          </p>

          {summaryLoading ? (
            <div className="space-y-2 pt-1" role="status" aria-busy="true" aria-live="polite">
              <span className="sr-only">Cargando resumen ampliado de la nota</span>
              <div className="pl-news-skel" aria-hidden="true">
                <span />
                <span />
                <span />
              </div>
            </div>
          ) : loadedNewsSummary && loadedNewsSummary.paragraphs.length > 0 ? (
            <div className="space-y-2.5 pl-soft-reveal">
              {loadedNewsSummary.paragraphs.map((paragraph, idx) => (
                <p
                  key={idx}
                  className="m-0 text-sm leading-relaxed"
                  style={{ color: "var(--pl-text-secondary)" }}
                >
                  {paragraph}
                </p>
              ))}
            </div>
          ) : null}

          {((loadedNewsSummary?.keyPoints ?? selectedNewsItem.summaryHighlights)?.length ?? 0) > 0 ? (
            <div className="pt-2 hairline-t space-y-1.5">
              <span className="text-[11px] font-bold block" style={{ color: "var(--pl-text-muted)" }}>
                Protagonistas y claves
              </span>
              <div className="flex flex-wrap gap-1.5">
                {(loadedNewsSummary?.keyPoints ?? selectedNewsItem.summaryHighlights ?? []).map((kp) => (
                  <span key={kp} className="pl-pill text-[11px]">
                    {kp}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 hairline-t">
          {selectedNewsItem.href ? (
            <a
              href={selectedNewsItem.href}
              onClick={(e) => {
                e.preventDefault();
                const targetHref = selectedNewsItem.href!;
                onClose();
                navigateTo(targetHref);
              }}
              className="pl-btn-primary text-xs min-h-11 [@media(min-width:768px)_and_(pointer:fine)]:min-h-10 px-4 inline-flex items-center gap-1.5 no-underline"
            >
              <span>{selectedNewsItem.ctaLabel ?? "Ver detalle en PitchLab"}</span>
              <MaestroIcon name="arrowRight" size={12} />
            </a>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="pl-btn-glass text-xs min-h-11 [@media(min-width:768px)_and_(pointer:fine)]:min-h-10 px-4"
          >
            Cerrar
          </button>
        </div>
      </div>
    </ModalDialogComponent>
  );
}

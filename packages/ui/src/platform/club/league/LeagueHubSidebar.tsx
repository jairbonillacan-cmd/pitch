"use client";

import React from "react";
import {
  canonicalGameHref,
  canonicalTeamHref,
  type LiveScoreboardEntry,
  type PlatformSport,
} from "@pitchlab/contracts";
import {
  SofascoreCard,
  SofascoreTabs,
  type SofascoreTabItem,
} from "../../../components/ui/primitives";
import { TeamBadge } from "../../../sports";
import { formatOddsValue, isPickUnlocked, isPreGameIntelUnlocked } from "../../access-guard";
import { MaestroIcon } from "../../components/MaestroPrimitives";
import type { OddsFormat, PlatformGame, PlatformLeagueSummary, ViewerRole } from "../../types";
import { shortDateLabel } from "../home/home-model";
import {
  INITIAL_LEFT_MATCHES,
  formatSlashDateFull,
  resolveFeaturedOutcomeBookQuote,
  safePublicText,
  type CompactMatchGroup,
  type LeagueSeasonProgressData,
  type LeagueTitleProjectionData,
  type NormalizedStandingRow,
} from "./league-hub-model";

export interface LeagueHubFeaturedMatch {
  readonly game: PlatformGame;
  readonly liveEntry: LiveScoreboardEntry | null;
  readonly isLive: boolean;
}

export interface LeagueHubSidebarProps {
  readonly leagueSummary: PlatformLeagueSummary;
  readonly leagueSport: PlatformSport;
  readonly leagueGames: readonly PlatformGame[];
  readonly featuredMatch: LeagueHubFeaturedMatch | null;
  readonly hasDraw: boolean;
  readonly hasAnyStandings: boolean;
  readonly leaderRow: NormalizedStandingRow | null;
  readonly titleProjection: LeagueTitleProjectionData | null;
  readonly seasonProgress: LeagueSeasonProgressData;
  readonly standingsLogoBySlug: ReadonlyMap<string, string>;
  readonly leftMatchGroups: readonly CompactMatchGroup[];
  readonly matchGroupMode: "date" | "round";
  readonly matchModeTabItems: readonly SofascoreTabItem[];
  readonly showAllLeftMatches: boolean;
  readonly preferredBooks: readonly string[];
  readonly oddsFormat: OddsFormat;
  readonly viewerRole: ViewerRole;
  readonly navigateTo: (href: string) => void;
  readonly jumpToFullStandings: () => void;
  readonly setMatchGroupMode: (mode: "date" | "round") => void;
  readonly setShowAllLeftMatches: React.Dispatch<React.SetStateAction<boolean>>;
}

export const LeagueHubSidebar = React.memo(function LeagueHubSidebar(
  props: LeagueHubSidebarProps,
): React.JSX.Element {
  const {
    leagueSummary,
    leagueSport,
    leagueGames,
    featuredMatch,
    hasDraw,
    hasAnyStandings,
    leaderRow,
    titleProjection,
    seasonProgress,
    standingsLogoBySlug,
    leftMatchGroups,
    matchGroupMode,
    matchModeTabItems,
    showAllLeftMatches,
    preferredBooks,
    oddsFormat,
    viewerRole,
    navigateTo,
    jumpToFullStandings,
    setMatchGroupMode,
    setShowAllLeftMatches,
  } = props;

  return (
            <aside
              className="pl-lh-left-col"
              aria-label={`Destacado, proyección y partidos de ${leagueSummary.label}`}
            >
              {featuredMatch ? (
                <SofascoreCard
                  title={featuredMatch.isLive ? "En Vivo · Partido destacado" : "Partido destacado"}
                  meta={
                    featuredMatch.isLive ? (
                      <span className="pl-lh-live-pill">
                        <i aria-hidden="true" />
                        <span>
                          {featuredMatch.liveEntry?.phase === "halftime"
                            ? "Descanso"
                            : featuredMatch.liveEntry?.clock || "En juego"}
                        </span>
                      </span>
                    ) : featuredMatch.game.round ? (
                      <span>{safePublicText(featuredMatch.game.round, "")}</span>
                    ) : null
                  }
                  density="compact"
                  className="pl-lh-featured-card"
                >
                  <div className="pl-lh-featured-body" data-league-featured="">
                    <div className="pl-lh-featured-duel">
                      <a
                        href={canonicalTeamHref(leagueSummary.league, featuredMatch.game.home.slug)}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(canonicalTeamHref(leagueSummary.league, featuredMatch.game.home.slug));
                        }}
                        className="pl-lh-featured-team pl-team-link"
                      >
                        <TeamBadge
                          league={leagueSummary.league}
                          slug={featuredMatch.game.home.slug}
                          name={featuredMatch.game.home.name}
                          logoUrl={featuredMatch.game.home.logoUrl || undefined}
                          size={42}
                        />
                        <span className="truncate">
                          {featuredMatch.game.home.shortName || featuredMatch.game.home.name}
                        </span>
                      </a>

                      <div className="pl-lh-featured-center num">
                        {featuredMatch.isLive ? (
                          <>
                            <strong className="is-live">
                              {featuredMatch.liveEntry?.score?.home ?? featuredMatch.game.score?.home ?? 0} -{" "}
                              {featuredMatch.liveEntry?.score?.away ?? featuredMatch.game.score?.away ?? 0}
                            </strong>
                            <span className="is-live">En curso</span>
                          </>
                        ) : featuredMatch.game.status === "FT" && featuredMatch.game.score ? (
                          <>
                            <strong>
                              {featuredMatch.game.score.home} - {featuredMatch.game.score.away}
                            </strong>
                            <span>{formatSlashDateFull(featuredMatch.game.dayId)} · FT</span>
                          </>
                        ) : (
                          <>
                            <strong>{formatSlashDateFull(featuredMatch.game.dayId)}</strong>
                            <span>
                              {shortDateLabel(featuredMatch.game.dayId).split(" ")[0]},{" "}
                              {featuredMatch.game.kickoffLocal}
                            </span>
                          </>
                        )}
                      </div>

                      <a
                        href={canonicalTeamHref(leagueSummary.league, featuredMatch.game.away.slug)}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(canonicalTeamHref(leagueSummary.league, featuredMatch.game.away.slug));
                        }}
                        className="pl-lh-featured-team pl-team-link"
                      >
                        <TeamBadge
                          league={leagueSummary.league}
                          slug={featuredMatch.game.away.slug}
                          name={featuredMatch.game.away.name}
                          logoUrl={featuredMatch.game.away.logoUrl || undefined}
                          size={42}
                        />
                        <span className="truncate">
                          {featuredMatch.game.away.shortName || featuredMatch.game.away.name}
                        </span>
                      </a>
                    </div>

                    {featuredMatch.game.x12 &&
                    (featuredMatch.game.status === "FT" ||
                      isPreGameIntelUnlocked(featuredMatch.game, viewerRole)) ? (
                      <div className="pl-lh-featured-odds">
                        <span className="pl-lh-sublabel">
                          {hasDraw
                            ? "1X2 · Probabilidad Spacetime y momio justo"
                            : "Ganador · Probabilidad Spacetime y momio justo"}
                        </span>
                        <div
                          className={`pl-lh-outcomes ${hasDraw ? "is-three" : "is-two"} num`}
                        >
                          {(() => {
                            const [ph, pd, pa] = featuredMatch.game.x12!;
                            const items: ReadonlyArray<{
                              readonly code: string;
                              readonly side: "home" | "draw" | "away";
                              readonly p: number;
                            }> = hasDraw
                              ? [
                                  { code: "1", side: "home", p: ph },
                                  { code: "X", side: "draw", p: pd },
                                  { code: "2", side: "away", p: pa },
                                ]
                              : [
                                  { code: "1", side: "home", p: ph },
                                  { code: "2", side: "away", p: pa },
                                ];
                            const maxP = Math.max(...items.map((i) => i.p));
                            return items.map((it) => {
                              const fairDec = it.p > 0.01 ? 1 / it.p : 99;
                              const bookQuote = resolveFeaturedOutcomeBookQuote(
                                featuredMatch.game,
                                it.side,
                                preferredBooks,
                              );
                              return (
                                <div
                                  key={it.code}
                                  className={`pl-lh-outcome-box ${it.p === maxP ? "is-best" : ""}`.trim()}
                                >
                                  <div className="pl-lh-outcome-top">
                                    <span className="pl-lh-outcome-key">{it.code}</span>
                                    <strong>{Math.round(it.p * 100)}%</strong>
                                  </div>
                                  <span className="pl-lh-outcome-fair">
                                    Justo {formatOddsValue(fairDec, oddsFormat)}
                                  </span>
                                  {bookQuote ? (
                                    <span className="pl-lh-outcome-book">
                                      {bookQuote.bookLabel} {formatOddsValue(bookQuote.decimal, oddsFormat)}
                                    </span>
                                  ) : null}
                                </div>
                              );
                            });
                          })()}
                        </div>
                      </div>
                    ) : null}

                    {featuredMatch.game.picks[0] &&
                    isPickUnlocked(featuredMatch.game.picks[0], featuredMatch.game.status, viewerRole) ? (
                      <div className="pl-lh-featured-pick">
                        <span className="pl-lh-sublabel">Selección principal</span>
                        <div className="pl-lh-featured-pick-row">
                          <strong className="truncate">{featuredMatch.game.picks[0].label}</strong>
                          <span className="pl-sf-signal-pill is-positive num">
                            {Math.round(featuredMatch.game.picks[0].p * 100)}%
                          </span>
                        </div>
                      </div>
                    ) : null}

                    <a
                      href={canonicalGameHref(leagueSummary.league, featuredMatch.game)}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(canonicalGameHref(leagueSummary.league, featuredMatch.game));
                      }}
                      className="pl-lh-action-link"
                    >
                      <span>Abrir estudio del partido</span>
                      <MaestroIcon name="arrowRight" size={14} />
                    </a>
                  </div>
                </SofascoreCard>
              ) : null}

              {titleProjection && titleProjection.candidates.length > 0 ? (
                <SofascoreCard
                  title={titleProjection.titleLabel}
                  meta="Spacetime"
                  density="compact"
                  className="pl-lh-title-card"
                >
                  <div className="pl-lh-title-proj" data-league-title-projection="">
                    <p className="pl-lh-muted-note">{titleProjection.subtitle}</p>
                    <ol className="pl-lh-proj-list">
                      {titleProjection.candidates.map((cand) => {
                        const maxProb = titleProjection.candidates[0]?.titleProbPct ?? 100;
                        const barWidth = Math.max(
                          8,
                          Math.min(100, Math.round((cand.titleProbPct / Math.max(1, maxProb)) * 100)),
                        );
                        return (
                          <li key={cand.teamSlug} className="pl-lh-proj-row">
                            <a
                              href={cand.teamHref}
                              onClick={(e) => {
                                e.preventDefault();
                                navigateTo(cand.teamHref);
                              }}
                              className="pl-lh-proj-link"
                            >
                              <div className="pl-lh-proj-head">
                                <span className="pl-lh-proj-team">
                                  <span className="pl-lh-proj-rank num">{cand.rank}</span>
                                  <TeamBadge
                                    league={leagueSummary.league}
                                    slug={cand.teamSlug}
                                    name={cand.name}
                                    logoUrl={standingsLogoBySlug.get(cand.teamSlug)}
                                    size={20}
                                  />
                                  <span className="truncate">{cand.shortName || cand.name}</span>
                                </span>
                                <span className="pl-lh-proj-vals num">
                                  <strong>{cand.titleProbPct.toFixed(1)}%</strong>
                                  <small>{formatOddsValue(cand.fairDecimal, oddsFormat)}</small>
                                </span>
                              </div>
                              <div className="pl-lh-flat-bar" aria-hidden="true">
                                <span style={{ width: `${barWidth}%` }} />
                              </div>
                            </a>
                          </li>
                        );
                      })}
                    </ol>
                    {hasAnyStandings ? (
                      <button
                        type="button"
                        className="pl-lh-action-btn"
                        onClick={jumpToFullStandings}
                      >
                        <span>Ver tabla completa</span>
                        <MaestroIcon name="arrowRight" size={14} />
                      </button>
                    ) : null}
                  </div>
                </SofascoreCard>
              ) : leaderRow ? (
                <SofascoreCard
                  title="Líder actual"
                  meta={seasonProgress.periodLabel || seasonProgress.seasonLabel}
                  density="compact"
                  className="pl-lh-title-card"
                >
                  <div className="pl-lh-title-proj">
                    <a
                      href={canonicalTeamHref(leagueSummary.league, leaderRow.slug)}
                      onClick={(e) => {
                        e.preventDefault();
                        navigateTo(canonicalTeamHref(leagueSummary.league, leaderRow.slug));
                      }}
                      className="pl-lh-leader-pill"
                    >
                      <TeamBadge
                        league={leagueSummary.league}
                        slug={leaderRow.slug}
                        name={leaderRow.name}
                        logoUrl={leaderRow.logoUrl || undefined}
                        size={26}
                      />
                      <span className="pl-lh-leader-copy">
                        <strong className="truncate">{leaderRow.name}</strong>
                        <small className="num">
                          {leagueSport === "football" || leagueSport === "ice-hockey"
                            ? `${leaderRow.points} pts · ${leaderRow.played} PJ`
                            : `${leaderRow.won}G-${leaderRow.lost}P · ${leaderRow.played} JJ`}
                        </small>
                      </span>
                    </a>
                    {viewerRole === "visitor" ? (
                      <p className="pl-lh-muted-note">
                        La proyección de campeón Spacetime se desbloquea con Pase Ultra.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      className="pl-lh-action-btn"
                      onClick={jumpToFullStandings}
                    >
                      <span>Ver tabla completa</span>
                      <MaestroIcon name="arrowRight" size={14} />
                    </button>
                  </div>
                </SofascoreCard>
              ) : null}

              {leagueGames.length > 0 ? (
                <SofascoreCard
                  title="Partidos"
                  meta={`${leagueGames.length} en corte`}
                  density="compact"
                  className="pl-lh-matches-card"
                >
                  <div className="pl-lh-compact-matches" data-league-compact-matches="">
                    <SofascoreTabs
                      items={matchModeTabItems}
                      value={matchGroupMode}
                      onChange={(next) => {
                        if (next === "date" || next === "round") {
                          setMatchGroupMode(next);
                        }
                      }}
                      variant="segmented"
                      ariaLabel="Agrupar partidos por fecha o por ronda"
                    />

                    <div className="pl-lh-match-groups">
                      {leftMatchGroups.map((group) => (
                        <div key={group.id} className="pl-lh-match-group">
                          <h3 className="pl-lh-match-group-title">{group.label}</h3>
                          <ul className="pl-lh-match-list">
                            {group.games.map((game) => {
                              const href = canonicalGameHref(leagueSummary.league, game);
                              const isLive = String(game.status) === "LIVE";
                              const isFt = game.status === "FT" && game.score !== undefined;
                              return (
                                <li key={game.id}>
                                  <a
                                    href={href}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      navigateTo(href);
                                    }}
                                    className="pl-lh-match-row"
                                  >
                                    <span
                                      className={`pl-lh-match-time num ${isLive ? "is-live" : ""}`.trim()}
                                    >
                                      {isLive ? "VIVO" : isFt ? "FT" : game.kickoffLocal}
                                    </span>
                                    <span className="pl-lh-match-teams">
                                      <span className="pl-lh-match-side">
                                        <TeamBadge
                                          league={leagueSummary.league}
                                          slug={game.home.slug}
                                          name={game.home.name}
                                          logoUrl={game.home.logoUrl || undefined}
                                          size={18}
                                        />
                                        <span className="truncate">
                                          {game.home.shortName || game.home.name}
                                        </span>
                                        {isFt || isLive ? (
                                          <strong className="pl-lh-match-score num">
                                            {game.score?.home ?? 0}
                                          </strong>
                                        ) : null}
                                      </span>
                                      <span className="pl-lh-match-side">
                                        <TeamBadge
                                          league={leagueSummary.league}
                                          slug={game.away.slug}
                                          name={game.away.name}
                                          logoUrl={game.away.logoUrl || undefined}
                                          size={18}
                                        />
                                        <span className="truncate">
                                          {game.away.shortName || game.away.name}
                                        </span>
                                        {isFt || isLive ? (
                                          <strong className="pl-lh-match-score num">
                                            {game.score?.away ?? 0}
                                          </strong>
                                        ) : null}
                                      </span>
                                    </span>
                                  </a>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>

                    {leagueGames.length > INITIAL_LEFT_MATCHES ? (
                      <div className="pl-lh-compact-actions">
                        <button
                          type="button"
                          className="pl-lh-action-btn"
                          onClick={() => setShowAllLeftMatches((prev) => !prev)}
                        >
                          <span>
                            {showAllLeftMatches
                              ? `Mostrar primeros ${INITIAL_LEFT_MATCHES}`
                              : `Ver todos los partidos (${leagueGames.length})`}
                          </span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </SofascoreCard>
              ) : null}
            </aside>
  );
});

"use client";

import React, { memo, useId, useMemo, useRef, useState } from "react";
import { Button } from "../../../components/ui/primitives";
import { LeagueBadge, TeamBadge } from "../../../sports-badges";
import { formatOddsValue } from "../../access-guard";
import { MaestroIcon } from "../../components/MaestroPrimitives";
import { TopLayerModalDialog } from "../../components/TopLayerModalDialog";
import { usePlatformCore } from "../../platform-provider";
import type { JournalEntry, MatchPick, OddsFormat, PlatformGame } from "../../types";
import { teamTopicKey, type FollowedTopics } from "../community-ui";

export interface AttachedPick {
  matchPick: MatchPick;
  units: number;
  userDecimal: number;
  sealedEntryId?: string;
}

function entryToMatchPick(entry: JournalEntry, games: readonly PlatformGame[]): MatchPick {
  const game = games.find((g) => g.id === entry.gameId);
  const exact = game?.picks.find((p) => p.id === entry.pickId);
  if (exact) return exact;
  return {
    id: entry.pickId,
    gameId: entry.gameId,
    league: game?.league ?? ("liga-mx" as MatchPick["league"]),
    leagueLabel: entry.leagueLabel,
    matchLabel: entry.matchLabel,
    kickoffLocal: game?.kickoffLocal ?? "",
    gameStatus: entry.status === "pending" ? "NS" : "FT",
    slotIndex: 99,
    category: "valor",
    categoryLabel: entry.origin,
    risk: "medio",
    engineKey: game?.picks[0]?.engineKey ?? "tachyon",
    engineName: entry.origin,
    marketGroup: "journal",
    selectionKey: entry.pickId,
    conflictGroup: "independent",
    label: entry.pickLabel,
    rationale: "",
    p: Math.min(0.95, Math.max(0.05, 1 / Math.max(1.04, entry.fairDecimal))),
    fairDecimal: entry.fairDecimal,
    fairAmerican: 0,
    marketDecimal: entry.userDecimal,
    marketAmerican: 0,
    edgePts: 0,
    confidenceScore: null,
    suggestedUnits: entry.units,
    result: entry.status === "won" ? "hit" : entry.status === "lost" ? "miss" : null,
  };
}

export interface PickPickerProps {
  games: readonly PlatformGame[];
  journal: readonly JournalEntry[];
  origin: "Spacetime Suite" | "Bitácora Propia";
  onOriginChange: (origin: "Spacetime Suite" | "Bitácora Propia") => void;
  oddsFormat: OddsFormat;
  kickoffLabel: (iso?: string, timeZone?: string) => string;
  onClose: () => void;
  onPick: (picked: AttachedPick) => void;
}

export function PickPicker({
  games,
  journal,
  origin,
  onOriginChange,
  oddsFormat,
  kickoffLabel,
  onClose,
  onPick,
}: PickPickerProps): React.JSX.Element {
  const uid = useId();
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const { userTimezone } = usePlatformCore();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const journalMatches = useMemo(() => {
    const sorted = [...journal].sort((a, b) => {
      if (a.status === "pending" && b.status !== "pending") return -1;
      if (b.status === "pending" && a.status !== "pending") return 1;
      return (b.sealedAtIso ?? "").localeCompare(a.sealedAtIso ?? "");
    });
    return sorted
      .filter(
        (e) =>
          !q ||
          `${e.pickLabel} ${e.matchLabel} ${e.leagueLabel}`.toLowerCase().includes(q),
      )
      .slice(0, 12);
  }, [journal, q]);

  const upcoming = useMemo(() => {
    return games
      .filter((g) => g.status === "NS" && g.picks.length > 0)
      .filter(
        (g) =>
          !q ||
          `${g.home.name} ${g.away.name} ${g.home.shortName} ${g.away.shortName} ${g.leagueLabel}`
            .toLowerCase()
            .includes(q),
      )
      .sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc))
      .slice(0, 12);
  }, [games, q]);

  return (
    <TopLayerModalDialog
      open
      onClose={onClose}
      ariaLabelledBy={`${uid}-title`}
      maxWidth="34rem"
      scrollContainerRef={listScrollRef}
    >
      <div className="pl-com-picker">
        <div className="pl-com-sheet-head pl-sheet-drag-zone">
          <div className="min-w-0">
            <span className="pl-bottom-sheet-handle sm:hidden mb-2" aria-hidden="true" />
            <h2 id={`${uid}-title`} className="pl-com-sheet-title">
              Adjuntar pick
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <MaestroIcon name="x" size={16} />
          </Button>
        </div>
        <div className="pl-com-seg pl-com-picker-mode max-w-full" role="group" aria-label="Fuente del pick">
          <button
            type="button"
            aria-pressed={origin === "Spacetime Suite"}
            onClick={() => onOriginChange("Spacetime Suite")}
          >
            Del modelo
          </button>
          <button
            type="button"
            aria-pressed={origin === "Bitácora Propia"}
            onClick={() => onOriginChange("Bitácora Propia")}
          >
            Mi bitácora / Propio
          </button>
        </div>
        <label className="sr-only" htmlFor={`${uid}-q`}>
          Buscar partido
        </label>
        <input
          id={`${uid}-q`}
          className="pl-com-search"
          type="search"
          placeholder={
            origin === "Bitácora Propia"
              ? "Buscar en tu bitácora o partido"
              : "Buscar equipo o liga"
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div ref={listScrollRef} className="pl-com-picker-list">
          {origin === "Bitácora Propia" ? (
            <>
              <div className="pl-com-picker-section">
                <p className="pl-com-picker-heading">Ya sellados en tu bitácora</p>
                {journalMatches.length === 0 ? (
                  <p className="pl-prof-empty-line">
                    No tienes picks sellados con esa búsqueda. Puedes elegir uno de la cartelera
                    abajo y fijar tus unidades y momio.
                  </p>
                ) : (
                  <ul className="pl-com-picker-journal">
                    {journalMatches.map((entry) => {
                      const mp = entryToMatchPick(entry, games);
                      const isUuid = /^[0-9a-f-]{36}$/i.test(entry.id);
                      return (
                        <li key={entry.id}>
                          <button
                            type="button"
                            className="pl-com-picker-pick"
                            onClick={() =>
                              onPick({
                                matchPick: mp,
                                units: entry.units,
                                userDecimal: entry.userDecimal,
                                ...(isUuid ? { sealedEntryId: entry.id } : {}),
                              })
                            }
                          >
                            <span className="min-w-0 truncate">
                              {entry.pickLabel} ·{" "}
                              <small className="pl-prof-muted">{entry.matchLabel}</small>
                            </span>
                            <span className="num pl-prof-muted shrink-0">
                              {entry.units.toFixed(1)}u @{" "}
                              {formatOddsValue(entry.userDecimal, oddsFormat)}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              {upcoming.length > 0 ? (
                <p className="pl-com-picker-heading">
                  Cartelera próxima (ajusta unidades y momio al adjuntar)
                </p>
              ) : null}
            </>
          ) : null}
          {upcoming.length === 0 ? (
            origin === "Spacetime Suite" ? (
              <p className="pl-prof-empty-line">No hay partidos próximos con ese nombre.</p>
            ) : null
          ) : (
            upcoming.map((game) => (
              <section
                key={game.id}
                className="pl-com-picker-game"
                aria-label={`${game.home.name} vs ${game.away.name}`}
              >
                <p className="pl-com-picker-match">
                  <LeagueBadge league={game.league} size={16} />
                  <span>
                    {game.home.shortName || game.home.name} vs{" "}
                    {game.away.shortName || game.away.name}
                  </span>
                  <span className="pl-prof-muted num">
                    · {kickoffLabel(game.kickoffUtc, userTimezone)}
                  </span>
                </p>
                <ul>
                  {[...game.picks]
                    .sort((a, b) => b.p - a.p)
                    .slice(0, 4)
                    .map((pick) => (
                      <li key={pick.id}>
                        <button
                          type="button"
                          className="pl-com-picker-pick"
                          onClick={() =>
                            onPick({
                              matchPick: pick,
                              units: Math.max(
                                0.5,
                                Math.min(5, Math.round((pick.suggestedUnits || 1) * 2) / 2),
                              ),
                              userDecimal: pick.marketDecimal ?? pick.fairDecimal,
                            })
                          }
                        >
                          <span className="min-w-0 truncate">{pick.label}</span>
                          <span className="num pl-prof-muted shrink-0">
                            {formatOddsValue(pick.marketDecimal ?? pick.fairDecimal, oddsFormat)} ·
                            justo {formatOddsValue(pick.fairDecimal, oddsFormat)} ·{" "}
                            {(pick.p * 100).toFixed(1)} %
                          </span>
                        </button>
                      </li>
                    ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </TopLayerModalDialog>
  );
}

export interface TopicsPickerProps {
  games: readonly PlatformGame[];
  topics: FollowedTopics;
  onToggleLeague: (league: string) => void;
  onToggleTeam: (key: string) => void;
  defaultOpen: boolean;
}

export const TopicsPicker = memo(function TopicsPicker({
  games,
  topics,
  onToggleLeague,
  onToggleTeam,
  defaultOpen,
}: TopicsPickerProps): React.JSX.Element | null {
  const uid = useId();
  const [query, setQuery] = useState("");
  const leagues = useMemo(() => {
    const map = new Map<
      string,
      {
        league: PlatformGame["league"];
        label: string;
        teams: Map<string, { slug: string; name: string }>;
      }
    >();
    for (const g of games) {
      const entry = map.get(g.league) ?? {
        league: g.league,
        label: g.leagueLabel,
        teams: new Map(),
      };
      entry.teams.set(g.home.slug, { slug: g.home.slug, name: g.home.shortName || g.home.name });
      entry.teams.set(g.away.slug, { slug: g.away.slug, name: g.away.shortName || g.away.name });
      map.set(g.league, entry);
    }
    return [...map.values()].map((l) => ({
      ...l,
      teams: [...l.teams.values()].sort((a, b) => a.name.localeCompare(b.name, "es")),
    }));
  }, [games]);

  const [selectedLeagueKey, setSelectedLeagueKey] = useState<string>("");
  const activeLeagueKey =
    selectedLeagueKey && leagues.some((l) => l.league === selectedLeagueKey)
      ? selectedLeagueKey
      : (leagues[0]?.league ?? "");
  const activeLeague = leagues.find((l) => l.league === activeLeagueKey) ?? leagues[0];

  const normalizedQuery = query
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

  const matchingTeams = useMemo(() => {
    if (!normalizedQuery) {
      return activeLeague
        ? activeLeague.teams.map((t) => ({
            ...t,
            league: activeLeague.league,
            leagueLabel: activeLeague.label,
          }))
        : [];
    }
    const hits: Array<{
      slug: string;
      name: string;
      league: PlatformGame["league"];
      leagueLabel: string;
    }> = [];
    for (const l of leagues) {
      for (const t of l.teams) {
        const hay = `${t.name} ${l.label}`
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();
        if (hay.includes(normalizedQuery)) {
          hits.push({ ...t, league: l.league, leagueLabel: l.label });
        }
      }
    }
    return hits.slice(0, 24);
  }, [activeLeague, leagues, normalizedQuery]);

  const count = topics.leagues.length + topics.teams.length;
  if (leagues.length === 0) return null;

  const isFollowingActiveLeague = activeLeague
    ? topics.leagues.includes(activeLeague.league)
    : false;

  return (
    <details className="pl-com-topics" open={defaultOpen}>
      <summary className="pl-com-topics-summary">
        <span>Ligas y equipos que sigues</span>
        <span className="pl-prof-muted num">{count === 0 ? "Elegir" : `${count} activos`}</span>
      </summary>
      <div className="pl-com-topics-body">
        <p className="pl-com-card-note">
          Sigue una liga o tus equipos favoritos para ver sus publicaciones en «Siguiendo».
        </p>

        {count > 0 ? (
          <div className="pl-com-filters !mx-0 !px-0" role="group" aria-label="Temas seguidos actualmente">
            {topics.leagues.map((lgId) => {
              const lgObj = leagues.find((item) => item.league === lgId);
              return (
                <button
                  key={`followed-lg-${lgId}`}
                  type="button"
                  className="pl-prof-chip"
                  aria-pressed={true}
                  onClick={() => onToggleLeague(lgId)}
                >
                  <LeagueBadge league={lgId} size={15} />
                  <span>{lgObj?.label ?? lgId}</span>
                  <MaestroIcon name="x" size={12} />
                </button>
              );
            })}
            {topics.teams.map((key) => {
              const [lgId, slug] = key.split(":");
              const lgObj = leagues.find((item) => item.league === lgId);
              const teamObj = lgObj?.teams.find((t) => t.slug === slug);
              if (!lgId || !slug) return null;
              return (
                <button
                  key={`followed-tm-${key}`}
                  type="button"
                  className="pl-prof-chip"
                  aria-pressed={true}
                  onClick={() => onToggleTeam(key)}
                >
                  <TeamBadge
                    league={lgId}
                    slug={slug}
                    name={teamObj?.name ?? slug}
                    size={15}
                    decorative
                  />
                  <span>{teamObj?.name ?? slug}</span>
                  <MaestroIcon name="x" size={12} />
                </button>
              );
            })}
          </div>
        ) : null}

        <div className="pl-com-topics-toolbar">
          <div className="pl-com-select-wrap">
            <label htmlFor={`${uid}-topic-league`} className="sr-only">
              Elegir liga para explorar equipos
            </label>
            <select
              id={`${uid}-topic-league`}
              className="pl-com-select"
              value={activeLeagueKey}
              onChange={(e) => {
                setSelectedLeagueKey(e.target.value);
                setQuery("");
              }}
            >
              {leagues.map((l) => (
                <option key={l.league} value={l.league}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          {activeLeague && !normalizedQuery ? (
            <button
              type="button"
              className="pl-prof-chip"
              aria-pressed={isFollowingActiveLeague}
              onClick={() => onToggleLeague(activeLeague.league)}
            >
              <LeagueBadge league={activeLeague.league} size={15} />
              <span>
                {isFollowingActiveLeague
                  ? `Siguiendo ${activeLeague.label}`
                  : `Seguir toda ${activeLeague.label}`}
              </span>
            </button>
          ) : null}

          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar equipo…"
            aria-label="Buscar equipo para seguir"
            className="pl-com-search pl-com-topics-search"
          />
        </div>

        <div className="pl-com-topics-league">
          <p className="pl-com-topics-label" id={`${uid}-teams`}>
            {normalizedQuery
              ? `Resultados para «${query.trim()}»`
              : activeLeague
                ? `Equipos de ${activeLeague.label}`
                : "Equipos"}
          </p>
          {matchingTeams.length === 0 ? (
            <p className="pl-com-card-note">Sin equipos que coincidan con esa búsqueda.</p>
          ) : (
            <div className="pl-com-filters !mx-0 !px-0" role="group" aria-labelledby={`${uid}-teams`}>
              {matchingTeams.map((t) => {
                const key = teamTopicKey(t.league, t.slug);
                return (
                  <button
                    key={key}
                    type="button"
                    className="pl-prof-chip"
                    aria-pressed={topics.teams.includes(key)}
                    onClick={() => onToggleTeam(key)}
                  >
                    <TeamBadge
                      league={t.league}
                      slug={t.slug}
                      name={t.name}
                      size={16}
                      decorative
                    />
                    <span>{t.name}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </details>
  );
});

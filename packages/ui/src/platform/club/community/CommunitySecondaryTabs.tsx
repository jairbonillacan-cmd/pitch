"use client";

import React, { Suspense, memo, useCallback, useId, useMemo, useState } from "react";
import {
  Button,
  SofascoreCard,
  SofascoreEmptyState,
  SofascoreTable,
  type SofascoreTableColumn,
} from "../../../components/ui/primitives";
import { LeagueBadge, TeamBadge } from "../../../sports-badges";
import { getExampleAnalystSpec } from "../../community-examples";
import {
  CONSENSUS_AGREE_PTS,
  CONSENSUS_MIN_PICKS,
  CONSENSUS_MIN_VOTES,
  CONSENSUS_STRONG_PTS,
  consensusReading,
  formatDiffPts,
  type ConsensusGame,
} from "../../community-stats";
import { VerifiedSeal } from "../../components/BadgePrimitives";
import { ExampleBadge } from "../../components/MaestroPrimitives";
import { PanelErrorBoundary } from "../../components/PanelErrorBoundary";
import { useSafeEffect } from "../../hooks";
import { usePlatformActions, usePlatformCore } from "../../platform-provider";
import {
  entriesInWindow,
  formatSignedPct,
  formatUnits,
  leaderboardMinSettled,
  profileRecord,
  rankAnalysts,
  type LeaderboardSort,
  type LeaderboardWindow,
  type RankedAnalyst,
} from "../../profile-stats";
import type { SocialPost } from "../../types";
import type { BarsPairProps, FeedProps, FeedSharedProps } from "../CommunityClubView";
import {
  Avatar,
  postMatchesTopics,
  resolveEntryGame,
  useFollowedTopics,
  type FollowedTopics,
  type OwnIdentity,
  type useFollowing,
  type useLeaderboardRows,
} from "../community-ui";

const TOP_N = 10;

const LazyTopicsPicker = React.lazy(() =>
  import("./CommunityPickers").then((m) => ({ default: m.TopicsPicker })),
);

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

type FollowFilter = "all" | "tipsters" | "socios" | "open";

const FOLLOWING_FEED_SCOPE = { following: true } as const;

export interface FollowingTabProps extends FeedSharedProps {
  posts: readonly SocialPost[];
  seasonRanked: readonly RankedAnalyst[];
  Feed: React.ComponentType<FeedProps>;
  kickoffLabel: (iso?: string, timeZone?: string) => string;
}

export const FollowingTab = memo(function FollowingTab({
  posts,
  seasonRanked,
  Feed,
  kickoffLabel,
  ...shared
}: FollowingTabProps): React.JSX.Element {
  const { loadFollowingSocialPosts } = usePlatformActions();
  const { userTimezone } = usePlatformCore();
  const [filter, setFilter] = useState<FollowFilter>("all");
  const { follows, dataset, onToggleFollow, goProfile } = shared;
  const followed = follows.following;
  const { topics, toggleLeague, toggleTeam } = useFollowedTopics();
  const topicCount = topics.leagues.length + topics.teams.length;
  const isFollowedPost = useCallback(
    (p: SocialPost) => followed.includes(p.authorHandle) || postMatchesTopics(p, topics, dataset),
    [dataset, followed, topics],
  );

  useSafeEffect(() => {
    if (followed.length > 0 || topicCount > 0) {
      loadFollowingSocialPosts();
    }
  }, [followed.length, topicCount, loadFollowingSocialPosts]);

  const followedInfo = useMemo(
    () =>
      followed.map((handle) => {
        const spec = getExampleAnalystSpec(handle);
        const matchingPost = posts.find((p) => p.authorHandle === handle);
        const postTipster = posts.some(
          (p) =>
            p.authorHandle === handle &&
            (p.authorIsTipster || p.roleBadge === "Tipster Oficial"),
        );
        return {
          handle,
          initials: spec?.avatarInitials ?? handle.slice(0, 2).toUpperCase(),
          gradVar: spec?.avatarGradVar ?? "var(--avatar-grad-4)",
          avatarUrl: spec ? null : (matchingPost?.authorAvatarUrl ?? null),
          isTipster: spec?.isTipster ?? postTipster,
          name: spec?.name ?? matchingPost?.authorName ?? `@${handle}`,
        };
      }),
    [followed, posts],
  );
  const tipsters = useMemo(
    () => followedInfo.filter((f) => f.isTipster).length,
    [followedInfo],
  );

  const followedPosts = useMemo(() => {
    const base = posts.filter(isFollowedPost);
    return base.filter((p) => {
      const tip =
        (getExampleAnalystSpec(p.authorHandle)?.isTipster ?? false) ||
        Boolean(p.authorIsTipster || p.roleBadge === "Tipster Oficial");
      if (filter === "tipsters") return tip;
      if (filter === "socios") return !tip;
      if (filter === "open") return p.pick?.status === "open";
      return true;
    });
  }, [filter, isFollowedPost, posts]);

  const openPicks = useMemo(() => {
    const groups = new Map<
      string,
      { label: string; gameId: string; names: string[]; kickoff?: string; league?: string }
    >();
    for (const p of posts) {
      if (!isFollowedPost(p) || p.pick?.status !== "open") continue;
      const meta = resolveEntryGame(p.pick.gameId, dataset);
      const g = groups.get(p.pick.pickId) ?? {
        label: p.pick.label,
        gameId: p.pick.gameId,
        names: [],
        kickoff: meta?.kickoffIso,
        league: meta?.leagueLabel ?? p.leagueLabel,
      };
      g.names.push(p.authorName.split(" ")[0] ?? p.authorName);
      groups.set(p.pick.pickId, g);
    }
    return [...groups.values()]
      .sort((a, b) => (a.kickoff ?? "").localeCompare(b.kickoff ?? ""))
      .slice(0, 5);
  }, [dataset, isFollowedPost, posts]);

  const suggestions = useMemo(
    () =>
      seasonRanked
        .filter((r) => !followed.includes(r.handle) && r.handle !== shared.own?.handle)
        .slice(0, 3),
    [followed, seasonRanked, shared.own?.handle],
  );

  const suggestionList = (
    <ul className="pl-com-suggest">
      {suggestions.map((r) => (
        <li key={r.handle}>
          <Avatar
            initials={r.avatarInitials}
            avatarUrl={r.avatarUrl}
            gradVar={r.avatarGradVar}
            size={36}
            loading="lazy"
          />
          <span className="pl-com-suggest-who">
            <a href={`/app/u/${r.handle}`} onClick={goProfile(r.handle)}>
              {r.name}
            </a>
            {r.isTipster ? <VerifiedSeal size={14} /> : null}
            <span className="pl-prof-muted num">
              {formatUnits(r.record.netUnits)} · {r.record.settled} picks
            </span>
          </span>
          <Button
            type="button"
            variant="primary"
            size="sm"
            className="shrink-0"
            aria-pressed={false}
            aria-label={`Seguir a ${r.name}`}
            onClick={() => onToggleFollow(r.handle)}
          >
            Seguir
          </Button>
        </li>
      ))}
    </ul>
  );

  const topicsDefaultOpen = followed.length === 0 && topicCount === 0;
  const topicsPicker =
    dataset.games.length > 0 ? (
      <PanelErrorBoundary variant="inline" title="No pudimos cargar las ligas y equipos">
        <Suspense
          fallback={
            <div
              className="pl-skel-card rounded-2xl p-4"
              style={{ minBlockSize: topicsDefaultOpen ? "240px" : "52px" }}
              role="status"
              aria-busy="true"
              aria-label="Cargando ligas y equipos"
            >
              <span className="sr-only">Cargando ligas y equipos</span>
              <span className="pl-skel-bar h-4 w-48 rounded" />
            </div>
          }
        >
          <LazyTopicsPicker
            games={dataset.games}
            topics={topics}
            onToggleLeague={toggleLeague}
            onToggleTeam={toggleTeam}
            defaultOpen={topicsDefaultOpen}
          />
        </Suspense>
      </PanelErrorBoundary>
    ) : null;

  if (followed.length === 0 && topicCount === 0) {
    return (
      <div className="pl-com-main">
        <SofascoreCard title="Aún no sigues a nadie">
          <div className="pl-com-card-stack">
            <p className="pl-com-card-note">
              Sigue a socios o elige ligas y equipos: sus publicaciones aparecen aquí.
            </p>
            {suggestionList}
          </div>
        </SofascoreCard>
        {topicsPicker}
      </div>
    );
  }

  return (
    <div className="pl-com-cols">
      <div className="pl-com-main">
        <section className="pl-com-strip" aria-label="A quién sigues">
          <span className="pl-com-stack" aria-hidden="true">
            {followedInfo.slice(0, 5).map((f) => (
              <Avatar
                key={f.handle}
                initials={f.initials}
                avatarUrl={f.avatarUrl}
                gradVar={f.gradVar}
                size={32}
                loading="lazy"
              />
            ))}
          </span>
          <p className="pl-com-strip-copy num">
            {followSummary(followed.length, tipsters, topics)}
          </p>
        </section>

        {topicsPicker}

        <div className="pl-com-filters" role="group" aria-label="Filtrar">
          {(
            [
              ["all", "Todos"],
              ["tipsters", "Tipsters"],
              ["socios", "Socios"],
              ["open", "Con pick abierto"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className="pl-prof-chip"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {openPicks.length > 0 ? (
          <ol className="pl-com-open-strip" aria-label="Picks abiertos de quienes sigues">
            {openPicks.map((p) => (
              <li key={`${p.gameId}-${p.label}`} className="pl-com-open-strip-item">
                <p className="pl-prof-row-sub num">
                  {capitalize(kickoffLabel(p.kickoff, userTimezone))} · {p.league}
                </p>
                <p className="pl-prof-row-title">{p.label}</p>
                <p className="pl-prof-row-sub">{p.names.join(", ")}</p>
              </li>
            ))}
          </ol>
        ) : null}

        <Feed
          key={`following:${filter}`}
          posts={followedPosts}
          scope={FOLLOWING_FEED_SCOPE}
          emptyText="Nada de quienes sigues ni de tus ligas y equipos con este filtro."
          {...shared}
        />
      </div>
      <aside className="pl-com-aside" aria-label="De quienes sigues">
        <SofascoreCard id="pl-com-open" title="Picks abiertos · próximos" density="compact">
          {openPicks.length === 0 ? (
            <p className="pl-com-card-note">Sin picks abiertos de quienes sigues.</p>
          ) : (
            <ol className="pl-com-open-list">
              {openPicks.map((p) => (
                <li key={`${p.gameId}-${p.label}`}>
                  <p className="pl-prof-row-sub num">
                    {capitalize(kickoffLabel(p.kickoff, userTimezone))} · {p.league}
                  </p>
                  <p className="pl-com-open-label">{p.label}</p>
                  <p className="pl-prof-row-sub">{p.names.join(", ")}</p>
                </li>
              ))}
            </ol>
          )}
        </SofascoreCard>
        {suggestions.length > 0 ? (
          <SofascoreCard id="pl-com-suggest" title="Para seguir" density="compact">
            {suggestionList}
          </SofascoreCard>
        ) : null}
      </aside>
    </div>
  );
});

const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

function followSummary(people: number, tipsters: number, topics: FollowedTopics): string {
  const parts: string[] = [];
  if (people > 0) {
    const kinds = [
      tipsters > 0 ? plural(tipsters, "tipster", "tipsters") : "",
      people - tipsters > 0 ? plural(people - tipsters, "socio", "socios") : "",
    ].filter(Boolean);
    parts.push(`Sigues a ${people} (${kinds.join(", ")})`);
  }
  const topicParts = [
    topics.leagues.length > 0 ? plural(topics.leagues.length, "liga", "ligas") : "",
    topics.teams.length > 0 ? plural(topics.teams.length, "equipo", "equipos") : "",
  ].filter(Boolean);
  if (topicParts.length > 0) {
    parts.push(`${people > 0 ? "" : "Sigues "}${topicParts.join(" y ")}`);
  }
  return parts.join(" · ");
}

type ConsensusSort = "diff" | "picks" | "soon";

function diffClass(diff: number): string {
  const abs = Math.abs(diff);
  if (abs >= CONSENSUS_STRONG_PTS) return "pl-com-diff pl-com-diff--strong";
  if (abs < CONSENSUS_AGREE_PTS) return "pl-com-diff pl-com-diff--quiet";
  return "pl-com-diff";
}

function sampleLabel(item: ConsensusGame): string {
  const parts: string[] = [];
  if (item.totalPicks > 0) {
    parts.push(`${item.totalPicks} ${item.totalPicks === 1 ? "pick" : "picks"}`);
  }
  if (item.votes) {
    parts.push(`${item.votes.total} ${item.votes.total === 1 ? "voto" : "votos"}`);
  }
  return parts.join(" · ");
}

const sampleSize = (item: ConsensusGame): number => item.totalPicks + (item.votes?.total ?? 0);

export interface ConsensusTabProps {
  items: readonly ConsensusGame[];
  BarsPair: React.ComponentType<BarsPairProps>;
  kickoffLabel: (iso?: string, timeZone?: string) => string;
}

export const ConsensusTab = memo(function ConsensusTab({
  items,
  BarsPair,
  kickoffLabel,
}: ConsensusTabProps): React.JSX.Element {
  const { userTimezone } = usePlatformCore();
  const sortId = useId();
  const [league, setLeague] = useState("all");
  const [sort, setSort] = useState<ConsensusSort>("diff");
  const leagues = useMemo(() => [...new Set(items.map((i) => i.game.leagueLabel))], [items]);
  const list = useMemo(() => {
    const filtered =
      league === "all" ? [...items] : items.filter((i) => i.game.leagueLabel === league);
    if (sort === "picks") filtered.sort((a, b) => sampleSize(b) - sampleSize(a));
    if (sort === "soon") {
      filtered.sort((a, b) => a.game.kickoffUtc.localeCompare(b.game.kickoffUtc));
    }
    return filtered;
  }, [items, league, sort]);

  const consensusColumns = useMemo<readonly SofascoreTableColumn<ConsensusGame>[]>(
    () => [
      {
        key: "match",
        header: "Partido",
        sticky: true,
        render: (i) => (
          <div className="pl-com-crow-match">
            <LeagueBadge league={i.game.league} size={18} />
            <div>
              <p className="pl-prof-row-title">
                {i.game.home.shortName || i.game.home.name} vs{" "}
                {i.game.away.shortName || i.game.away.name}
              </p>
              <p className="pl-prof-row-sub">{kickoffLabel(i.game.kickoffUtc, userTimezone)}</p>
            </div>
          </div>
        ),
      },
      {
        key: "top",
        header: "Más elegido",
        render: (i) => <span>{i.top.label}</span>,
      },
      {
        key: "fans",
        header: "Socios",
        numeric: true,
        render: (i) => <strong className="num">{i.top.fansPct} %</strong>,
      },
      {
        key: "model",
        header: "Modelo",
        numeric: true,
        render: (i) => <span className="pl-prof-muted num">{i.top.modelPct} %</span>,
      },
      {
        key: "diff",
        header: "Diferencia",
        align: "end",
        render: (i) => (
          <span className={`${diffClass(i.top.diffPts)} num`}>{formatDiffPts(i.top.diffPts)}</span>
        ),
      },
      {
        key: "sample",
        header: "Muestra",
        align: "end",
        render: (i) => <span className="pl-prof-muted num">{sampleLabel(i)}</span>,
      },
    ],
    [kickoffLabel, userTimezone],
  );

  if (items.length === 0) {
    return (
      <div className="pl-com-consensus">
        <SofascoreEmptyState
          title="Todavía no hay partidos con suficientes picks o votos de socios"
          description="Publica tu pick con «Adjuntar pick» o vota «¿Quién gana?» en la ficha del partido: los dos cuentan."
        />
        <ConsensusNote />
      </div>
    );
  }

  const [featured, ...rest] = list;
  return (
    <div className="pl-com-consensus">
      <div className="pl-com-toolbar">
        <div className="pl-com-filters" role="group" aria-label="Liga">
          <button
            type="button"
            className="pl-prof-chip"
            aria-pressed={league === "all"}
            onClick={() => setLeague("all")}
          >
            Todas
          </button>
          {leagues.map((l) => (
            <button
              key={l}
              type="button"
              className="pl-prof-chip"
              aria-pressed={league === l}
              onClick={() => setLeague(l)}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="pl-com-sort">
          <label htmlFor={sortId}>Ordenar</label>
          <select
            id={sortId}
            className="pl-com-select"
            value={sort}
            onChange={(e) => {
              const v = e.target.value;
              if (v === "diff" || v === "picks" || v === "soon") setSort(v);
            }}
          >
            <option value="diff">Mayor diferencia</option>
            <option value="picks">Más picks</option>
            <option value="soon">Próximos</option>
          </select>
        </div>
      </div>

      {featured ? (
        <SofascoreCard
          as="article"
          title={sort === "diff" ? "Mayor diferencia hoy" : "Destacado"}
          meta={sampleLabel(featured)}
          className="pl-com-featured-card"
        >
          <h2 id="pl-com-featured-title" className="pl-com-featured-title">
            <TeamBadge
              league={featured.game.league}
              slug={featured.game.home.slug}
              name={featured.game.home.name}
              size={24}
              decorative
            />
            {featured.game.home.shortName || featured.game.home.name} vs{" "}
            {featured.game.away.shortName || featured.game.away.name}
            <TeamBadge
              league={featured.game.league}
              slug={featured.game.away.slug}
              name={featured.game.away.name}
              size={24}
              decorative
            />
          </h2>
          <p className="pl-com-card-note num">
            {featured.game.leagueLabel} · {kickoffLabel(featured.game.kickoffUtc, userTimezone)} ·{" "}
            {sampleLabel(featured)}
          </p>
          {featured.outcomes.length > 0 ? (
            <>
              <h3 className="pl-com-consensus-sub">Picks publicados</h3>
              <div className="pl-com-outcomes">
                {featured.outcomes.slice(0, 3).map((o) => (
                  <div key={o.pickId} className="pl-com-outcome">
                    <div className="pl-com-outcome-head">
                      <p>{o.label}</p>
                      <span className={`${diffClass(o.diffPts)} num`}>
                        {formatDiffPts(o.diffPts)}
                      </span>
                    </div>
                    <BarsPair label={o.label} fans={o.fansPct} model={o.modelPct} />
                  </div>
                ))}
              </div>
            </>
          ) : null}
          {featured.votes ? (
            <>
              <h3 className="pl-com-consensus-sub num">
                ¿Quién gana? · {featured.votes.total} votos
              </h3>
              <div className="pl-com-outcomes">
                {featured.votes.outcomes.map((o) => (
                  <div key={o.pickId} className="pl-com-outcome">
                    <div className="pl-com-outcome-head">
                      <p>{o.label}</p>
                      <span className={`${diffClass(o.diffPts)} num`}>
                        {formatDiffPts(o.diffPts)}
                      </span>
                    </div>
                    <BarsPair label={o.label} fans={o.fansPct} model={o.modelPct} />
                  </div>
                ))}
              </div>
            </>
          ) : null}
          <p className="pl-com-reading">{consensusReading(featured.top)}</p>
        </SofascoreCard>
      ) : null}

      {rest.length > 0 ? (
        <SofascoreTable
          caption="Consenso de socios frente al modelo"
          columns={consensusColumns}
          rows={rest}
          rowKey={(i) => i.game.id}
          density="compact"
        />
      ) : null}
      <ConsensusNote />
    </div>
  );
});

const ConsensusNote = memo(function ConsensusNote(): React.JSX.Element {
  return (
    <p className="pl-com-footnote">
      Socios: % de picks publicados por resultado, o % de votos de «¿Quién gana?». Modelo:
      probabilidad del partido. Entran partidos con {CONSENSUS_MIN_PICKS} picks o{" "}
      {CONSENSUS_MIN_VOTES} votos.
    </p>
  );
});

export interface RankingTabProps {
  rows: ReturnType<typeof useLeaderboardRows>["rows"];
  own: OwnIdentity | null;
  ownJournal: ReturnType<typeof useLeaderboardRows>["ownJournal"];
  source: ReturnType<typeof useLeaderboardRows>["source"];
  today: Date;
  follows: ReturnType<typeof useFollowing>;
  onToggleFollow: (handle: string) => void;
  goProfile: (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void;
  onPrivacy: () => void;
}

export const RankingTab = memo(function RankingTab({
  rows,
  own,
  ownJournal,
  source,
  today,
  follows,
  onToggleFollow,
  goProfile,
  onPrivacy,
}: RankingTabProps): React.JSX.Element {
  const { hasAccountSessionAuth } = usePlatformCore();
  const [windowKey, setWindowKey] = useState<LeaderboardWindow>("30d");
  const [sort, setSort] = useState<LeaderboardSort>("units");
  const minSettled = leaderboardMinSettled(windowKey);
  const ranked = useMemo(
    () => rankAnalysts(rows, { window: windowKey, sort, today }),
    [rows, windowKey, sort, today],
  );
  const top = useMemo(() => ranked.slice(0, TOP_N), [ranked]);
  const podium = useMemo(() => top.slice(0, 3), [top]);
  const tableRows = useMemo(() => top.slice(3), [top]);
  const me = useMemo(
    () => (own ? (ranked.find((r) => r.handle === own.handle) ?? null) : null),
    [own, ranked],
  );
  const meInTop = me !== null && me.rank <= TOP_N;
  const ownSettled = useMemo(
    () => (own ? profileRecord(entriesInWindow(ownJournal, windowKey, today)).settled : 0),
    [own, ownJournal, today, windowKey],
  );
  const tenth = top[TOP_N - 1];
  const windowLabel = windowKey === "7d" ? "últimos 7 días" : "últimos 30 días";
  const sortLabel =
    sort === "units" ? "saldo" : sort === "clv" ? "ventaja contra el cierre" : "cumplidos";

  const hit = (r: RankedAnalyst): string => `${Math.round(r.record.hitRatePct ?? 0)} %`;
  const clv = (r: RankedAnalyst): string =>
    r.record.avgClvPct === null ? "—" : formatSignedPct(r.record.avgClvPct);
  const sub = (r: RankedAnalyst): string => `${r.roleLabel} · ${r.specialty}`;

  const meNote = me
    ? me.rank > TOP_N && tenth
      ? `Te faltan ${Math.max(0.1, tenth.record.netUnits - me.record.netUnits).toFixed(1)}u para el top 10`
      : "Estás en el top 10"
    : hasAccountSessionAuth && ownSettled >= minSettled
      ? "Activa «Aparecer en el ranking» en Privacidad para entrar"
      : `Registra ${Math.max(0, minSettled - ownSettled)} picks más para entrar`;

  const nameOf = (r: RankedAnalyst): React.ReactNode => (
    <>
      <a href={`/app/u/${r.handle}`} onClick={goProfile(r.handle)}>
        {r.name}
      </a>
      {r.isExample ? <ExampleBadge className="pl-com-example" /> : null}
    </>
  );

  return (
    <div className="pl-com-ranking">
      <div className="pl-com-toolbar">
        <div className="pl-com-seg max-w-full" role="group" aria-label="Periodo">
          <button
            type="button"
            aria-pressed={windowKey === "7d"}
            onClick={() => setWindowKey("7d")}
          >
            Semana
          </button>
          <button
            type="button"
            aria-pressed={windowKey === "30d"}
            onClick={() => setWindowKey("30d")}
          >
            Mes
          </button>
        </div>
        <div className="pl-com-seg max-w-full overflow-x-auto" role="group" aria-label="Ordenar por">
          <button type="button" aria-pressed={sort === "units"} onClick={() => setSort("units")}>
            Saldo
          </button>
          <button type="button" aria-pressed={sort === "clv"} onClick={() => setSort("clv")}>
            Contra el cierre
          </button>
          <button type="button" aria-pressed={sort === "hits"} onClick={() => setSort("hits")}>
            Cumplidos
          </button>
        </div>
      </div>

      {source === "examples" ? (
        <p className="pl-com-card-note">
          <ExampleBadge className="pl-com-example" />{" "}
          {hasAccountSessionAuth
            ? "Todavía ningún socio cumple la muestra mínima, así que ves perfiles de ejemplo."
            : "Con el acceso de la beta ves perfiles de ejemplo y tu propio récord."}
        </p>
      ) : null}

      {ranked.length === 0 ? (
        <SofascoreEmptyState
          title={`Aún nadie llega a ${minSettled} picks cerrados en este periodo`}
        />
      ) : (
        <>
          <ol className="pl-com-podium" aria-label="Primeros tres lugares">
            {podium.map((r) => {
              const following = follows.isFollowing(r.handle);
              const isMe = own?.handle === r.handle;
              return (
                <li
                  key={r.handle}
                  className={`pl-com-podium-card${r.rank === 1 ? " is-first" : ""}`}
                  data-rank={r.rank}
                >
                  <span className="pl-com-podium-rank num">#{r.rank}</span>
                  <Avatar
                    initials={r.avatarInitials}
                    avatarUrl={r.avatarUrl}
                    gradVar={r.avatarGradVar}
                    size={r.rank === 1 ? 60 : 52}
                    className="pl-com-podium-avatar"
                  />
                  <p className="pl-com-podium-name flex-wrap">
                    {nameOf(r)}
                    {r.isTipster ? <VerifiedSeal size={16} /> : null}
                  </p>
                  <p className="pl-com-podium-sub">{sub(r)}</p>
                  <p
                    className={`pl-com-podium-units num ${r.record.netUnits >= 0 ? "pl-prof-pos" : "pl-prof-neg"}`}
                  >
                    {formatUnits(r.record.netUnits)}
                  </p>
                  <div className="pl-com-podium-stats num">
                    <span>
                      <strong>{hit(r)}</strong>cumplidos
                    </span>
                    <span>
                      <strong>{clv(r)}</strong>vs cierre
                    </span>
                    <span>
                      <strong>{r.record.settled}</strong>picks
                    </span>
                  </div>
                  {!isMe ? (
                    <Button
                      type="button"
                      variant={following ? "secondary" : "primary"}
                      size="sm"
                      className="pl-com-podium-follow"
                      aria-pressed={following}
                      aria-label={`${following ? "Siguiendo" : "Seguir"} a ${r.name}`}
                      onClick={() => onToggleFollow(r.handle)}
                    >
                      {following ? "Siguiendo" : "Seguir"}
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ol>

          <div
            className="pl-com-table-wrap pl-sf-table-wrap"
            tabIndex={0}
            role="region"
            aria-labelledby="pl-com-ranking-caption"
          >
            <table className="pl-com-table pl-com-ranking-table pl-sf-table num">
              <caption id="pl-com-ranking-caption" className="sr-only">
                Ranking de Comunidad, {windowLabel}, ordenado por {sortLabel}, del 4.º lugar en
                adelante
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="pl-sf-th">
                    #
                  </th>
                  <th scope="col" className="pl-sf-th is-sticky-col">
                    Analista
                  </th>
                  <th scope="col" className="pl-sf-th is-end">
                    Saldo
                  </th>
                  <th scope="col" className="pl-sf-th is-end">
                    Cumplidos
                  </th>
                  <th scope="col" className="pl-sf-th is-end">
                    Contra el cierre
                  </th>
                  <th scope="col" className="pl-sf-th is-end">
                    Picks
                  </th>
                </tr>
              </thead>
              <tbody>
                {tableRows.map((r) => (
                  <tr
                    key={r.handle}
                    className={own?.handle === r.handle ? "pl-sf-tr is-me" : "pl-sf-tr"}
                  >
                    <td className="pl-sf-td pl-prof-muted">{r.rank}</td>
                    <th scope="row" className="pl-sf-td is-sticky-col">
                      <span className="pl-com-table-who">
                        <Avatar
                          initials={r.avatarInitials}
                          avatarUrl={r.avatarUrl}
                          gradVar={r.avatarGradVar}
                          size={30}
                          loading="lazy"
                        />
                        <span>
                          <span className="pl-com-table-name">
                            {nameOf(r)}
                            {r.isTipster ? <VerifiedSeal size={14} /> : null}
                          </span>
                          <span className="pl-com-table-sub">{sub(r)}</span>
                        </span>
                      </span>
                    </th>
                    <td
                      className={`pl-sf-td is-end ${r.record.netUnits >= 0 ? "pl-prof-pos pl-com-strong" : "pl-prof-neg pl-com-strong"}`}
                    >
                      {formatUnits(r.record.netUnits)}
                    </td>
                    <td className="pl-sf-td is-end">{hit(r)}</td>
                    <td className="pl-sf-td is-end">{clv(r)}</td>
                    <td className="pl-sf-td is-end pl-prof-muted">{r.record.settled}</td>
                  </tr>
                ))}
                {own && !meInTop ? (
                  <tr className="pl-sf-tr is-me">
                    <td className="pl-sf-td pl-com-strong">{me ? me.rank : "—"}</td>
                    <th scope="row" className="pl-sf-td is-sticky-col">
                      <span className="pl-com-table-who">
                        <Avatar
                          initials={own.avatarInitials}
                          avatarUrl={own.avatarUrl}
                          gradVar={own.avatarGradVar}
                          size={30}
                          loading="lazy"
                        />
                        <span>
                          <span className="pl-com-table-name">Tú</span>
                          <span className="pl-com-table-sub">{meNote}</span>
                        </span>
                      </span>
                    </th>
                    <td className="pl-sf-td is-end pl-com-strong">
                      {me ? formatUnits(me.record.netUnits) : "—"}
                    </td>
                    <td className="pl-sf-td is-end">{me ? hit(me) : "—"}</td>
                    <td className="pl-sf-td is-end">{me ? clv(me) : "—"}</td>
                    <td className="pl-sf-td is-end pl-prof-muted">
                      {me ? me.record.settled : ownSettled}
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <ol className="pl-com-mlist" aria-label="Del 4.º lugar en adelante">
            {tableRows.map((r) => (
              <li key={r.handle}>
                <span className="pl-com-top-rank num">{r.rank}</span>
                <Avatar
                  initials={r.avatarInitials}
                  avatarUrl={r.avatarUrl}
                  gradVar={r.avatarGradVar}
                  size={36}
                  loading="lazy"
                />
                <span className="pl-com-mlist-who">
                  <span>{nameOf(r)}</span>
                  <span className="pl-prof-muted num">
                    {hit(r)} cumplidos · {r.record.settled} picks
                  </span>
                </span>
                <span
                  className={`num pl-com-strong ${r.record.netUnits >= 0 ? "pl-prof-pos" : "pl-prof-neg"}`}
                >
                  {formatUnits(r.record.netUnits)}
                </span>
              </li>
            ))}
          </ol>
          {own && !meInTop ? (
            <div className="pl-com-mme num">
              <span className="pl-com-top-rank">{me ? me.rank : "—"}</span>
              <Avatar
                initials={own.avatarInitials}
                avatarUrl={own.avatarUrl}
                gradVar={own.avatarGradVar}
                size={36}
                loading="lazy"
              />
              <span className="pl-com-mlist-who">
                <strong>Tú</strong>
                <span className="pl-prof-muted">{meNote}</span>
              </span>
              <span className="pl-com-strong">{me ? formatUnits(me.record.netUnits) : "—"}</span>
            </div>
          ) : null}
        </>
      )}
      <p className="pl-com-footnote">
        Mínimo {minSettled} picks cerrados. Solo aparecen socios que lo eligieron en{" "}
        <button type="button" className="pl-com-text-btn" onClick={onPrivacy}>
          Privacidad
        </button>
        .
      </p>
    </div>
  );
});

"use client";

import React, { Suspense, memo, useCallback, useId, useMemo, useState } from "react";
import { parseStrictFiniteNumber } from "@pitchlab/contracts/client";
import { Button, SofascoreCard, SofascoreEmptyState } from "../../components/ui/primitives";
import { LeagueBadge, TeamBadge } from "../../sports-badges";
import { formatOddsValue } from "../access-guard";
import { computeConsensus, type ConsensusGame, type WinnerVoteTally } from "../community-stats";
import { MaestroIcon } from "../components/MaestroPrimitives";
import { PanelErrorBoundary } from "../components/PanelErrorBoundary";
import { TopLayerModalDialog } from "../components/TopLayerModalDialog";
import { AtmosphereStage, ClubWorkspaceShell } from "../components/ShellChrome";
import { useAbortableJson, useSafeEffect } from "../hooks";
import {
  socialScopeKey,
  type SocialFeedScope,
  usePlatformActions,
  usePlatformCore,
  useSocialState,
} from "../platform-provider";
import {
  LEADERBOARD_MIN_SETTLED,
  formatUnits,
  monthLongLabel,
  rankAnalysts,
  type RankedAnalyst,
} from "../profile-stats";
import type {
  JournalEntry,
  OddsFormat,
  PlatformDataset,
  PlatformGame,
  SocialPost,
} from "../types";
import {
  SOCIAL_POST_MAX_CHARS,
  SocialPostCard,
  copyPostPickToJournal,
  copyPostPickToParlay,
  isPlainClick,
  resolvePostAuthor,
  shareSocialPost,
  type SocialPostAuthor,
} from "./SocialPostCard";
import {
  Avatar,
  ChevronRightIcon,
  GiftIcon,
  SocialReportDialog,
  TabPanel,
  UnderlineTabs,
  useFollowing,
  useLeaderboardRows,
  useUrlTab,
  type OwnIdentity,
  type SocialReportTarget,
  type TabDef,
} from "./community-ui";
import { useBlockAuthorFlow } from "./BlockUserDialog";
import type { AttachedPick, TopicsPickerProps } from "./community/CommunityPickers";

type CommunityTab = "para-ti" | "siguiendo" | "consenso" | "ranking";

const TABS: readonly TabDef<CommunityTab>[] = [
  { key: "para-ti", label: "Para ti" },
  { key: "siguiendo", label: "Siguiendo" },
  { key: "consenso", label: "Consenso" },
  { key: "ranking", label: "Ranking" },
];
const TAB_KEYS = TABS.map((t) => t.key);
const FEED_PAGE = 8;
const TOP_N = 10;

const DEFAULT_COMMUNITY_TIMEZONE = "America/Mexico_City";
const MAX_COMMUNITY_FMT_CACHE = 32;
const COMMUNITY_KICKOFF_FMT_CACHE = new Map<string, Intl.DateTimeFormat>();

function getCommunityKickoffFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = COMMUNITY_KICKOFF_FMT_CACHE.get(timeZone);
  if (cached) return cached;
  const fmt = new Intl.DateTimeFormat("es-MX", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  });
  if (COMMUNITY_KICKOFF_FMT_CACHE.size >= MAX_COMMUNITY_FMT_CACHE) {
    const oldest = COMMUNITY_KICKOFF_FMT_CACHE.keys().next().value;
    if (oldest !== undefined) COMMUNITY_KICKOFF_FMT_CACHE.delete(oldest);
  }
  COMMUNITY_KICKOFF_FMT_CACHE.set(timeZone, fmt);
  return fmt;
}

export function kickoffLabel(iso?: string, timeZone?: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = timeZone || DEFAULT_COMMUNITY_TIMEZONE;
  try {
    return getCommunityKickoffFormatter(tz).format(d).replace(".", "").replace(",", "");
  } catch (err) {
    void err;
    return getCommunityKickoffFormatter(DEFAULT_COMMUNITY_TIMEZONE)
      .format(d)
      .replace(".", "")
      .replace(",", "");
  }
}

const loadCommunitySecondaryTabs = () => import("./community/CommunitySecondaryTabs");
const loadCommunityPickers = () => import("./community/CommunityPickers");

const LazyFollowingTab = React.lazy(() =>
  loadCommunitySecondaryTabs().then((m) => ({ default: m.FollowingTab })),
);
const LazyConsensusTab = React.lazy(() =>
  loadCommunitySecondaryTabs().then((m) => ({ default: m.ConsensusTab })),
);
const LazyRankingTab = React.lazy(() =>
  loadCommunitySecondaryTabs().then((m) => ({ default: m.RankingTab })),
);
const LazyPickPicker = React.lazy(() =>
  loadCommunityPickers().then((m) => ({ default: m.PickPicker })),
);
const LazyTopicsPicker = React.lazy(() =>
  loadCommunityPickers().then((m) => ({ default: m.TopicsPicker })),
);

const prefetchSecondaryTabs = (): void => {
  void loadCommunitySecondaryTabs().catch(() => undefined);
};

const prefetchPickers = (): void => {
  void loadCommunityPickers().catch(() => undefined);
};

function handleCommunityTabPrefetch(event: React.SyntheticEvent<HTMLDivElement>): void {
  const target = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
  if (!target) return;
  if (target.id === "pl-com-tab-siguiendo") {
    prefetchSecondaryTabs();
    prefetchPickers();
  } else if (target.id === "pl-com-tab-consenso" || target.id === "pl-com-tab-ranking") {
    prefetchSecondaryTabs();
  }
}

function CommunityTabFallback({
  label,
  minHeight,
}: {
  label: string;
  minHeight: string;
}): React.JSX.Element {
  return (
    <div
      className="pl-skel-card rounded-2xl p-4 space-y-3"
      style={{ minBlockSize: minHeight }}
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <span className="sr-only">{label}</span>
      <span className="pl-skel-bar h-4 w-44 rounded" />
      <span className="pl-skel-bar h-24 w-full rounded-xl" />
    </div>
  );
}

export function SocialVipClubView(): React.JSX.Element {
  const { viewerRole, hasAccountSession, upgradeHref } = usePlatformCore();
  const { navigateTo } = usePlatformActions();

  if (viewerRole === "visitor") {
    return (
      <AtmosphereStage>
        <ClubWorkspaceShell activePath="/app/social">
          <div className="pl-com">
            <header className="pl-com-header">
              <h1 className="pl-com-title">Comunidad</h1>
            </header>
            <SofascoreCard as="section" className="pl-com-gate-card">
              <div className="pl-com-gate">
                <p className="pl-com-gate-title">
                  {hasAccountSession
                    ? "Activa tu Pase PitchLab Ultra para participar en la comunidad."
                    : "La comunidad es para socios."}
                </p>
                <Button
                  variant="primary"
                  size="default"
                  render={
                    <a
                      href={upgradeHref}
                      onClick={(e) => {
                        if (!isPlainClick(e)) return;
                        e.preventDefault();
                        navigateTo(upgradeHref);
                      }}
                    />
                  }
                >
                  {hasAccountSession ? "Activar Pase Ultra" : "Probar 7 días gratis"}
                </Button>
              </div>
            </SofascoreCard>
          </div>
        </ClubWorkspaceShell>
      </AtmosphereStage>
    );
  }

  return (
    <AtmosphereStage>
      <ClubWorkspaceShell activePath="/app/social">
        <CommunityContent />
      </ClubWorkspaceShell>
    </AtmosphereStage>
  );
}

function CommunityContent(): React.JSX.Element {
  const uid = useId();
  const { dataset, oddsFormat, hasAccountSessionAuth } = usePlatformCore();
  const {
    publishSocialPost,
    addSocialComment,
    deleteSocialComment,
    toggleSocialCommentHelpful,
    loadAllPostComments,
    recordSocialPostCopy,
    toggleSocialLike,
    deleteSocialPost,
    refreshSocialFeed,
    ensureSocialPostLoaded,
    sealPickToJournal,
    addPickToParlay,
    pushToast,
    navigateTo,
  } = usePlatformActions();
  const { socialPosts } = useSocialState();
  const [tab, setTab] = useUrlTab<CommunityTab>(TAB_KEYS, "para-ti");
  const consensusQuery = useAbortableJson<{ tallies?: WinnerVoteTally[] }>(
    "/api/social/consensus",
    { enabled: hasAccountSessionAuth },
  );
  const voteTallies = useMemo(
    () => (Array.isArray(consensusQuery.data?.tallies) ? consensusQuery.data.tallies : []),
    [consensusQuery.data],
  );
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);
  const [reportTarget, setReportTarget] = useState<SocialReportTarget | null>(null);

  useSafeEffect(() => {
    refreshSocialFeed();
  }, [refreshSocialFeed]);

  useSafeEffect(() => {
    if (typeof window === "undefined") return;
    const syncPostParam = () => {
      try {
        const postId = new URLSearchParams(window.location.search).get("post")?.trim() || null;
        setHighlightedPostId(postId);
        if (postId) {
          setTab("para-ti");
          ensureSocialPostLoaded(postId);
        }
      } catch (err) {
        void err;
      }
    };
    syncPostParam();
    window.addEventListener("popstate", syncPostParam);
    return () => window.removeEventListener("popstate", syncPostParam);
  }, [ensureSocialPostLoaded, setTab]);

  const { rows, own, today, source, ownJournal } = useLeaderboardRows();
  const follows = useFollowing();
  const monthName = monthLongLabel(today.getMonth());

  const seasonRanked = useMemo(
    () => rankAnalysts(rows, { window: "season", sort: "units", today, minSettled: 0 }),
    [rows, today],
  );
  const monthRanked = useMemo(
    () => rankAnalysts(rows, { window: "30d", sort: "units", today }),
    [rows, today],
  );
  const consensus = useMemo(
    () => computeConsensus(socialPosts, dataset.games, { voteTallies }),
    [dataset.games, socialPosts, voteTallies],
  );

  const authorOf = useMemo(
    () =>
      (post: SocialPost): SocialPostAuthor =>
        resolvePostAuthor(post, own, seasonRanked),
    [own, seasonRanked],
  );

  const goProfile = useCallback(
    (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => {
      if (!isPlainClick(e)) return;
      e.preventDefault();
      navigateTo(`/app/u/${handle}`);
    },
    [navigateTo],
  );

  const toggleFollow = follows.toggle;

  const onToggleFollow = useCallback(
    (handle: string): void => {
      const now = toggleFollow(handle);
      pushToast(
        now ? `Ahora sigues a @${handle}.` : `Dejaste de seguir a @${handle}.`,
        "default",
      );
    },
    [pushToast, toggleFollow],
  );

  const onCopy = useCallback(
    (post: SocialPost): void =>
      copyPostPickToJournal(post, {
        dataset,
        sealPickToJournal,
        recordSocialPostCopy,
        pushToast,
      }),
    [dataset, pushToast, recordSocialPostCopy, sealPickToJournal],
  );

  const onCopyToParlay = useCallback(
    (post: SocialPost): void =>
      copyPostPickToParlay(post, {
        dataset,
        addPickToParlay,
        pushToast,
      }),
    [addPickToParlay, dataset, pushToast],
  );

  const onShare = useCallback(
    (post: SocialPost): void => shareSocialPost(post, pushToast),
    [pushToast],
  );

  const handleOpenRanking = useCallback(() => setTab("ranking"), [setTab]);
  const handleOpenConsensus = useCallback(() => setTab("consenso"), [setTab]);
  const handleOpenPrivacy = useCallback(() => navigateTo("/app/lab?tab=privacidad"), [navigateTo]);
  const handleCloseReport = useCallback(() => setReportTarget(null), []);

  const [forYouLeague, setForYouLeague] = useState<string>("all");
  const [forYouOpenOnly, setForYouOpenOnly] = useState(false);
  const [forYouSort, setForYouSort] = useState<"recent" | "most_commented">("recent");

  const forYouScope = useMemo<SocialFeedScope | undefined>(() => {
    if (forYouLeague === "all" && !forYouOpenOnly && forYouSort === "recent") return undefined;
    return {
      ...(forYouLeague !== "all" ? { leagueLabel: forYouLeague } : {}),
      ...(forYouOpenOnly ? { openPickOnly: true } : {}),
      ...(forYouSort === "most_commented" ? { sort: "most_commented" as const } : {}),
    };
  }, [forYouLeague, forYouOpenOnly, forYouSort]);

  useSafeEffect(() => {
    if (!forYouScope) return;
    refreshSocialFeed(forYouScope);
  }, [forYouScope, refreshSocialFeed]);

  const postCountByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of socialPosts) {
      if (p.leagueLabel && p.leagueLabel !== "Comunidad") {
        counts.set(p.leagueLabel, (counts.get(p.leagueLabel) ?? 0) + 1);
      }
    }
    return counts;
  }, [socialPosts]);

  const openPostsCount = useMemo(
    () => socialPosts.filter((p) => p.pick?.status === "open").length,
    [socialPosts],
  );

  const orderedLeagues = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ label: string; count: number }> = [];
    const sortedDataset = [...dataset.leagues].sort((a, b) => {
      const ca = postCountByLeague.get(a.label) ?? 0;
      const cb = postCountByLeague.get(b.label) ?? 0;
      return cb - ca;
    });
    for (const lg of sortedDataset) {
      if (seen.has(lg.label)) continue;
      seen.add(lg.label);
      list.push({ label: lg.label, count: postCountByLeague.get(lg.label) ?? 0 });
    }
    for (const [label, count] of postCountByLeague.entries()) {
      if (!seen.has(label)) {
        seen.add(label);
        list.push({ label, count });
      }
    }
    return list;
  }, [dataset.leagues, postCountByLeague]);

  const activeLeagueChips = useMemo(
    () => orderedLeagues.filter((item) => item.count > 0).slice(0, 5),
    [orderedLeagues],
  );

  const filteredForYouPosts = useMemo(() => {
    const filtered = socialPosts.filter((p) => {
      if (forYouLeague !== "all" && p.leagueLabel !== forYouLeague) return false;
      if (forYouOpenOnly && p.pick?.status !== "open") return false;
      return true;
    });
    if (forYouSort !== "most_commented") return filtered;
    return [...filtered].sort((a, b) => {
      const ca = Math.max(a.commentsCount ?? 0, a.comments.length);
      const cb = Math.max(b.commentsCount ?? 0, b.comments.length);
      if (cb !== ca) return cb - ca;
      return (b.createdAtIso ?? "").localeCompare(a.createdAtIso ?? "");
    });
  }, [forYouLeague, forYouOpenOnly, forYouSort, socialPosts]);

  const blockFlow = useBlockAuthorFlow(Boolean(own));
  const feedProps = useMemo<FeedSharedProps>(
    () => ({
      authorOf,
      own,
      dataset,
      journal: ownJournal,
      oddsFormat,
      follows,
      onToggleFollow,
      onCopy,
      onCopyToParlay,
      onShare,
      toggleSocialLike,
      addSocialComment,
      deleteSocialComment,
      toggleSocialCommentHelpful,
      loadAllPostComments,
      onDelete: deleteSocialPost,
      onOpenReport: setReportTarget,
      onBlockAuthor: blockFlow.requestBlock,
      navigateTo,
      goProfile,
      highlightedPostId,
    }),
    [
      addSocialComment,
      authorOf,
      blockFlow.requestBlock,
      dataset,
      deleteSocialComment,
      deleteSocialPost,
      follows,
      goProfile,
      highlightedPostId,
      loadAllPostComments,
      navigateTo,
      oddsFormat,
      onCopy,
      onCopyToParlay,
      onShare,
      onToggleFollow,
      own,
      ownJournal,
      toggleSocialCommentHelpful,
      toggleSocialLike,
    ],
  );

  return (
    <div className="pl-com">
      <header className="pl-com-header">
        <h1 className="pl-com-title">Comunidad</h1>
        <p className="pl-com-subtitle">
          Picks de socios registrados antes del partido y qué opina la mayoría contra el modelo.
        </p>
      </header>
      <div
        className="contents"
        onPointerOver={handleCommunityTabPrefetch}
        onFocusCapture={handleCommunityTabPrefetch}
      >
        <UnderlineTabs
          tabs={TABS}
          active={tab}
          onChange={setTab}
          label="Vistas de Comunidad"
          idPrefix="pl-com"
          className="pl-com-tabs"
        />
      </div>
      <TabPanel key={tab} tabKey={tab} idPrefix="pl-com" className="pl-com-panel pl-soft-reveal">
        {tab === "para-ti" ? (
          <div className="pl-com-cols">
            <div className="pl-com-main">
              <Composer
                own={own}
                games={dataset.games}
                journal={ownJournal}
                oddsFormat={oddsFormat}
                publish={publishSocialPost}
              />
              <MobileTop ranked={monthRanked} monthName={monthName} goProfile={goProfile} />
              <div className="pl-com-filter-panel" role="region" aria-label="Filtros de Para ti">
                <div className="pl-com-filter-bar">
                  <div className="pl-com-filter-controls">
                    <div
                      className="pl-com-seg pl-com-seg--compact max-w-full overflow-x-auto"
                      role="group"
                      aria-label="Tipo de publicaciones"
                    >
                      <button
                        type="button"
                        aria-pressed={!forYouOpenOnly}
                        onClick={() => setForYouOpenOnly(false)}
                      >
                        Todo
                      </button>
                      <button
                        type="button"
                        aria-pressed={forYouOpenOnly}
                        onClick={() => setForYouOpenOnly(true)}
                      >
                        <span>Con pick abierto</span>
                        {openPostsCount > 0 ? (
                          <span className="pl-com-inline-count num">{openPostsCount}</span>
                        ) : null}
                      </button>
                    </div>

                    <div className="pl-com-select-wrap">
                      <label htmlFor={`${uid}-league-filter`} className="sr-only">
                        Filtrar publicaciones por liga
                      </label>
                      <select
                        id={`${uid}-league-filter`}
                        className="pl-com-select"
                        value={forYouLeague}
                        onChange={(e) => setForYouLeague(e.target.value)}
                      >
                        <option value="all">Todas las ligas</option>
                        {orderedLeagues.map((lg) => (
                          <option key={lg.label} value={lg.label}>
                            {lg.count > 0 ? `${lg.label} (${lg.count})` : lg.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    {forYouLeague !== "all" || forYouOpenOnly ? (
                      <button
                        type="button"
                        className="pl-com-reset-btn"
                        onClick={() => {
                          setForYouLeague("all");
                          setForYouOpenOnly(false);
                        }}
                      >
                        Limpiar
                      </button>
                    ) : null}
                  </div>

                  <div className="pl-com-filter-end">
                    <span className="pl-com-result-count num" role="status" aria-live="polite">
                      {filteredForYouPosts.length}{" "}
                      {filteredForYouPosts.length === 1 ? "publicación" : "publicaciones"}
                    </span>
                    <div
                      className="pl-com-seg pl-com-seg--compact max-w-full overflow-x-auto"
                      role="group"
                      aria-label="Ordenar publicaciones"
                    >
                      <button
                        type="button"
                        aria-pressed={forYouSort === "recent"}
                        onClick={() => setForYouSort("recent")}
                      >
                        Recientes
                      </button>
                      <button
                        type="button"
                        aria-pressed={forYouSort === "most_commented"}
                        onClick={() => setForYouSort("most_commented")}
                      >
                        Más comentados
                      </button>
                    </div>
                  </div>
                </div>

                {activeLeagueChips.length > 0 ? (
                  <div
                    className="pl-com-league-chips"
                    role="group"
                    aria-label="Acceso rápido por liga"
                  >
                    <button
                      type="button"
                      className="pl-prof-chip"
                      aria-pressed={forYouLeague === "all"}
                      onClick={() => setForYouLeague("all")}
                    >
                      Todas
                    </button>
                    {activeLeagueChips.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className="pl-prof-chip num"
                        aria-pressed={forYouLeague === item.label}
                        onClick={() =>
                          setForYouLeague((cur) => (cur === item.label ? "all" : item.label))
                        }
                      >
                        <span>{item.label}</span>
                        <span className="pl-com-inline-count">{item.count}</span>
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>

              <Feed
                key={`${forYouLeague}:${forYouOpenOnly ? "open" : "all"}:${forYouSort}`}
                posts={filteredForYouPosts}
                scope={forYouScope}
                emptyText={
                  forYouLeague !== "all" || forYouOpenOnly
                    ? "No hay publicaciones con esos filtros."
                    : "Todavía no hay publicaciones."
                }
                {...feedProps}
              />
            </div>
            <aside className="pl-com-aside" aria-label="Resumen de Comunidad">
              <YourMonthCard
                own={own}
                ranked={monthRanked}
                monthName={monthName}
                goProfile={goProfile}
              />
              <TopCard
                ranked={monthRanked}
                monthName={monthName}
                onRanking={handleOpenRanking}
                goProfile={goProfile}
              />
              {consensus[0] ? (
                <HotCard item={consensus[0]} onConsensus={handleOpenConsensus} />
              ) : null}
              <a
                href="/app/account?tab=referrals"
                className="pl-com-invite"
                onClick={(e) => {
                  if (!isPlainClick(e)) return;
                  e.preventDefault();
                  navigateTo("/app/account?tab=referrals");
                }}
              >
                <span className="pl-com-invite-icon" aria-hidden="true">
                  <GiftIcon size={18} />
                </span>
                <span className="pl-com-invite-copy">
                  <strong>Invita a un amigo</strong>
                  <span>7 días para él, +7 días para ti</span>
                </span>
                <ChevronRightIcon size={16} />
              </a>
            </aside>
          </div>
        ) : null}

        {tab === "siguiendo" ? (
          <PanelErrorBoundary title="No pudimos cargar Siguiendo" resetKeys={[tab]}>
            <Suspense fallback={<CommunityTabFallback label="Cargando Siguiendo" minHeight="420px" />}>
              <LazyFollowingTab
                posts={socialPosts}
                seasonRanked={seasonRanked}
                Feed={Feed}
                kickoffLabel={kickoffLabel}
                {...feedProps}
              />
            </Suspense>
          </PanelErrorBoundary>
        ) : null}

        {tab === "consenso" ? (
          <PanelErrorBoundary title="No pudimos cargar Consenso" resetKeys={[tab]}>
            <Suspense fallback={<CommunityTabFallback label="Cargando Consenso" minHeight="420px" />}>
              <LazyConsensusTab items={consensus} BarsPair={BarsPair} kickoffLabel={kickoffLabel} />
            </Suspense>
          </PanelErrorBoundary>
        ) : null}

        {tab === "ranking" ? (
          <PanelErrorBoundary title="No pudimos cargar Ranking" resetKeys={[tab]}>
            <Suspense fallback={<CommunityTabFallback label="Cargando Ranking" minHeight="520px" />}>
              <LazyRankingTab
                rows={rows}
                own={own}
                ownJournal={ownJournal}
                source={source}
                today={today}
                follows={follows}
                onToggleFollow={onToggleFollow}
                goProfile={goProfile}
                onPrivacy={handleOpenPrivacy}
              />
            </Suspense>
          </PanelErrorBoundary>
        ) : null}
      </TabPanel>
      <SocialReportDialog target={reportTarget} onClose={handleCloseReport} />
      {blockFlow.dialog}
    </div>
  );
}

const STAKE_OPTIONS = [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];

type PublishSocialFn = ReturnType<typeof usePlatformActions>["publishSocialPost"];

function Composer({
  own,
  games,
  journal,
  oddsFormat,
  publish,
}: {
  own: OwnIdentity | null;
  games: readonly PlatformGame[];
  journal: readonly JournalEntry[];
  oddsFormat: OddsFormat;
  publish: PublishSocialFn;
}): React.JSX.Element {
  const uid = useId();
  const [body, setBody] = useState("");
  const [attached, setAttached] = useState<AttachedPick | null>(null);
  const [origin, setOrigin] = useState<"Spacetime Suite" | "Bitácora Propia">("Spacetime Suite");
  const [error, setError] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [oddsDraft, setOddsDraft] = useState("");

  const submit = (e: React.FormEvent<HTMLFormElement>): void => {
    e.preventDefault();
    setError("");
    if (!body.trim()) {
      setError("Escribe tu publicación.");
      return;
    }
    const res = publish({
      leagueLabel: attached?.matchPick.leagueLabel ?? "Comunidad",
      gameId: attached?.matchPick.gameId,
      matchLabel: attached?.matchPick.matchLabel ?? "",
      pickBadge: attached ? `${attached.matchPick.label} · ${attached.units.toFixed(1)}u` : "",
      originType: origin,
      body,
      pick: attached ?? undefined,
    });
    if (!res.ok) {
      setError(res.error ?? "No pudimos publicar.");
      return;
    }
    setBody("");
    setAttached(null);
    setOddsDraft("");
    setSheetOpen(false);
  };

  const meta = attached ? resolveGameMeta(attached.matchPick.gameId, games) : null;
  const nearLimit = body.length >= Math.round(SOCIAL_POST_MAX_CHARS * 0.7);

  const form = (inSheet: boolean): React.JSX.Element => (
    <form
      className={`pl-com-composer${inSheet ? " is-in-sheet" : ""}`}
      aria-label="Publicar"
      onSubmit={submit}
      noValidate
    >
      <div className="pl-com-composer-top">
        {own ? (
          <Avatar
            initials={own.avatarInitials}
            avatarUrl={own.avatarUrl}
            gradVar={own.avatarGradVar}
            size={40}
          />
        ) : null}
        <div className="pl-com-composer-field">
          <label htmlFor={`${uid}-${inSheet ? "s" : "d"}-body`} className="sr-only">
            Escribe tu publicación
          </label>
          <textarea
            id={`${uid}-${inSheet ? "s" : "d"}-body`}
            rows={2}
            maxLength={SOCIAL_POST_MAX_CHARS}
            placeholder="¿Qué pick tienes y por qué?"
            value={body}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${uid}-err` : undefined}
            onChange={(e) => {
              setBody(e.target.value);
              if (error) setError("");
            }}
          />
          {attached ? (
            <div className="pl-com-attached">
              {meta ? <LeagueBadge league={meta.league} size={18} /> : null}
              <div className="pl-com-attached-main">
                <span className="pl-com-attached-copy">
                  <strong>{attached.matchPick.label}</strong>{" "}
                  <span>
                    · {attached.matchPick.matchLabel} ·{" "}
                    <span className="num">{attached.units.toFixed(1)}u</span> ·{" "}
                    <span className="num">
                      {formatOddsValue(attached.userDecimal, oddsFormat)}
                    </span>{" "}
                    ·{" "}
                    <span className="pl-com-fair-inline num">
                      Justo {formatOddsValue(attached.matchPick.fairDecimal, oddsFormat)}
                    </span>
                  </span>
                </span>
                {attached.sealedEntryId ? (
                  <span className="pl-com-attached-sealed">Sellado en tu bitácora</span>
                ) : (
                  <div className="pl-com-attached-controls">
                    <label className="pl-com-attached-field">
                      <span>Unidades</span>
                      <select
                        aria-label="Unidades del pick"
                        className="pl-com-attached-input num"
                        value={String(attached.units)}
                        onChange={(e) => {
                          const val = parseStrictFiniteNumber(e.target.value);
                          if (val !== null) {
                            setAttached((prev) => (prev ? { ...prev, units: val } : null));
                          }
                        }}
                      >
                        {STAKE_OPTIONS.map((u) => (
                          <option key={u} value={String(u)}>
                            {u.toFixed(1)}u
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="pl-com-attached-field">
                      <span>Momio</span>
                      <input
                        type="number"
                        step="0.01"
                        min="1.05"
                        max="100"
                        inputMode="decimal"
                        aria-label="Momio decimal del pick"
                        className="pl-com-attached-input num"
                        value={oddsDraft}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setOddsDraft(raw);
                          const parsed = parseStrictFiniteNumber(raw);
                          if (parsed !== null && parsed >= 1.05 && parsed <= 100) {
                            setAttached((prev) => (prev ? { ...prev, userDecimal: parsed } : null));
                          }
                        }}
                      />
                    </label>
                  </div>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Quitar pick adjunto"
                onClick={() => {
                  setAttached(null);
                  setOddsDraft("");
                }}
              >
                <MaestroIcon name="x" size={14} />
              </Button>
            </div>
          ) : null}
        </div>
      </div>
      <div id={`${uid}-err`} className="pl-com-error-slot" aria-live="polite">
        {error && inSheet === sheetOpen ? (
          <p className="pl-com-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="pl-com-composer-bar">
        <div className="pl-com-composer-tools">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onPointerEnter={prefetchPickers}
            onFocus={prefetchPickers}
            onClick={() => setPickerOpen(true)}
          >
            <MaestroIcon name="plus" size={14} />
            <span>{attached ? "Cambiar pick" : "Adjuntar pick"}</span>
          </Button>
          {attached ? (
            <div className="pl-com-seg max-w-full" role="group" aria-label="Origen del pick">
              <button
                type="button"
                aria-pressed={origin === "Spacetime Suite"}
                onClick={() => setOrigin("Spacetime Suite")}
              >
                Del modelo
              </button>
              <button
                type="button"
                aria-pressed={origin === "Bitácora Propia"}
                onClick={() => setOrigin("Bitácora Propia")}
              >
                Propio
              </button>
            </div>
          ) : null}
        </div>
        <div className="pl-com-composer-submit">
          {nearLimit ? (
            <span className="pl-com-char-count num">
              {body.length}/{SOCIAL_POST_MAX_CHARS}
            </span>
          ) : null}
          <Button type="submit" variant="primary" size="sm">
            Publicar
          </Button>
        </div>
      </div>
    </form>
  );

  return (
    <>
      <div className="pl-com-composer-desktop">{form(false)}</div>
      <button type="button" className="pl-com-composer-row" onClick={() => setSheetOpen(true)}>
        {own ? (
          <Avatar
            initials={own.avatarInitials}
            avatarUrl={own.avatarUrl}
            gradVar={own.avatarGradVar}
            size={36}
          />
        ) : null}
        <span className="pl-com-composer-row-text">Comparte un pick…</span>
        <span className="pl-com-composer-row-cta" aria-hidden="true">
          Publicar
        </span>
      </button>
      {sheetOpen ? (
        <TopLayerModalDialog
          open={sheetOpen}
          onClose={() => setSheetOpen(false)}
          ariaLabel="Publicar"
          variant="drawer"
        >
          <div className="pl-com-sheet">
            <div className="pl-com-sheet-head">
              <p className="pl-com-sheet-title">Publicar</p>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Cerrar"
                onClick={() => setSheetOpen(false)}
              >
                <MaestroIcon name="x" size={16} />
              </Button>
            </div>
            {form(true)}
          </div>
        </TopLayerModalDialog>
      ) : null}
      {pickerOpen ? (
        <PanelErrorBoundary
          variant="drawer"
          title="No pudimos abrir el selector de picks"
          resetKeys={[pickerOpen]}
          onClose={() => setPickerOpen(false)}
        >
          <Suspense
            fallback={<span className="sr-only" role="status">Cargando selector de picks</span>}
          >
            <LazyPickPicker
              games={games}
              journal={journal}
              origin={origin}
              onOriginChange={setOrigin}
              oddsFormat={oddsFormat}
              kickoffLabel={kickoffLabel}
              onClose={() => setPickerOpen(false)}
              onPick={(picked) => {
                setAttached(picked);
                setOddsDraft(picked.userDecimal.toFixed(2));
                setPickerOpen(false);
              }}
            />
          </Suspense>
        </PanelErrorBoundary>
      ) : null}
    </>
  );
}

function resolveGameMeta(gameId: string, games: readonly PlatformGame[]) {
  const game = games.find((g) => g.id === gameId);
  return game ? { league: game.league } : null;
}

export interface FeedSharedProps {
  authorOf: (post: SocialPost) => SocialPostAuthor;
  own: OwnIdentity | null;
  dataset: PlatformDataset;
  journal: readonly JournalEntry[];
  oddsFormat: OddsFormat;
  follows: ReturnType<typeof useFollowing>;
  onToggleFollow: (handle: string) => void;
  onCopy: (post: SocialPost) => void;
  onCopyToParlay: (post: SocialPost) => void;
  onShare: (post: SocialPost) => void;
  toggleSocialLike: (postId: string) => void;
  addSocialComment: ReturnType<typeof usePlatformActions>["addSocialComment"];
  deleteSocialComment: ReturnType<typeof usePlatformActions>["deleteSocialComment"];
  toggleSocialCommentHelpful: ReturnType<typeof usePlatformActions>["toggleSocialCommentHelpful"];
  loadAllPostComments: ReturnType<typeof usePlatformActions>["loadAllPostComments"];
  onDelete: (postId: string) => void;
  onOpenReport: (target: SocialReportTarget) => void;
  onBlockAuthor?: ((handle: string) => void) | undefined;
  navigateTo: (href: string) => void;
  goProfile: (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void;
  highlightedPostId?: string | null;
}

export type FeedProps = FeedSharedProps & {
  posts: readonly SocialPost[];
  scope?: SocialFeedScope;
  emptyText?: string;
};

const MemoSocialPostItem = memo(SocialPostCard);

const Feed = memo(function Feed({
  posts,
  scope,
  emptyText = "Todavía no hay publicaciones.",
  ...shared
}: FeedProps): React.JSX.Element {
  const { loadOlderSocialPosts } = usePlatformActions();
  const { socialFeedPages } = useSocialState();
  const [limit, setLimit] = useState(FEED_PAGE);
  const pageState = socialFeedPages[socialScopeKey(scope)];
  const hasMoreServer = Boolean(pageState?.hasMore);
  const loadingOlder = Boolean(pageState?.loading);

  const realPosts = useMemo(() => posts.filter((p) => !p.isExample), [posts]);
  const examplePosts = useMemo(() => posts.filter((p) => p.isExample), [posts]);
  const displayPool = useMemo(
    () => (hasMoreServer ? realPosts : [...realPosts, ...examplePosts]),
    [hasMoreServer, realPosts, examplePosts],
  );

  const targetIdx = shared.highlightedPostId
    ? displayPool.findIndex((p) => p.id === shared.highlightedPostId)
    : -1;
  const effectiveLimit = targetIdx >= limit ? targetIdx + FEED_PAGE : limit;

  const resolvedVisiblePosts = useMemo(
    () =>
      displayPool.slice(0, effectiveLimit).map((post) => ({
        post,
        author: shared.authorOf(post),
        following: shared.follows.isFollowing(post.authorHandle),
      })),
    [displayPool, effectiveLimit, shared.authorOf, shared.follows],
  );

  const onShowMore = useCallback((): void => {
    if (loadingOlder) return;
    const nextLimit = effectiveLimit + FEED_PAGE;
    setLimit(nextLimit);
    if (hasMoreServer && nextLimit >= realPosts.length) {
      void loadOlderSocialPosts(scope);
    }
  }, [effectiveLimit, hasMoreServer, loadOlderSocialPosts, loadingOlder, realPosts.length, scope]);

  if (displayPool.length === 0 && !hasMoreServer && !loadingOlder) {
    return <SofascoreEmptyState title={emptyText} />;
  }

  const canShowMore = displayPool.length > effectiveLimit || hasMoreServer || loadingOlder;

  return (
    <div className="pl-com-feed">
      {resolvedVisiblePosts.map(({ post, author, following }) => (
        <MemoSocialPostItem
          key={post.id}
          post={post}
          author={author}
          own={shared.own}
          dataset={shared.dataset}
          journal={shared.journal}
          oddsFormat={shared.oddsFormat}
          following={following}
          onToggleFollow={shared.onToggleFollow}
          onCopy={shared.onCopy}
          onCopyToParlay={shared.onCopyToParlay}
          onShare={shared.onShare}
          toggleSocialLike={shared.toggleSocialLike}
          addSocialComment={shared.addSocialComment}
          onDeleteComment={shared.deleteSocialComment}
          onToggleCommentHelpful={shared.toggleSocialCommentHelpful}
          onLoadAllComments={shared.loadAllPostComments}
          onDeletePost={shared.onDelete}
          onOpenReport={shared.onOpenReport}
          onBlockAuthor={shared.onBlockAuthor}
          onNavigate={shared.navigateTo}
          goProfile={shared.goProfile}
          highlighted={shared.highlightedPostId === post.id}
        />
      ))}
      {canShowMore ? (
        <div className="pl-prof-more">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={loadingOlder}
            onClick={onShowMore}
          >
            {loadingOlder ? "Cargando…" : "Ver más"}
          </Button>
        </div>
      ) : null}
    </div>
  );
});

const YourMonthCard = memo(function YourMonthCard({
  own,
  ranked,
  monthName,
  goProfile,
}: {
  own: OwnIdentity | null;
  ranked: readonly RankedAnalyst[];
  monthName: string;
  goProfile: (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void;
}): React.JSX.Element | null {
  if (!own) return null;
  const me = ranked.find((r) => r.handle === own.handle);
  const tenth = ranked[TOP_N - 1];
  return (
    <SofascoreCard id="pl-com-mine" title={`Tu ${monthName}`} density="compact">
      <div className="pl-com-card-stack">
        {me ? (
          <>
            <div className="pl-com-mine num">
              <p className="pl-com-mine-rank">#{me.rank}</p>
              <p>
                <strong className={me.record.netUnits >= 0 ? "pl-prof-pos" : "pl-prof-neg"}>
                  {formatUnits(me.record.netUnits)}
                </strong>{" "}
                · {me.record.settled} picks
              </p>
            </div>
            {me.rank > TOP_N && tenth ? (
              <p className="pl-com-card-note num">
                Te faltan {Math.max(0.1, tenth.record.netUnits - me.record.netUnits).toFixed(1)}u
                para el top 10.
              </p>
            ) : null}
          </>
        ) : (
          <p className="pl-com-card-note">
            Registra {LEADERBOARD_MIN_SETTLED} picks para entrar al ranking.
          </p>
        )}
        <a
          href={`/app/u/${own.handle}`}
          className="pl-prof-link pl-com-inline-link"
          onClick={goProfile(own.handle)}
        >
          Ver mi perfil
        </a>
      </div>
    </SofascoreCard>
  );
});

const TopCard = memo(function TopCard({
  ranked,
  monthName,
  onRanking,
  goProfile,
}: {
  ranked: readonly RankedAnalyst[];
  monthName: string;
  onRanking: () => void;
  goProfile: (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void;
}): React.JSX.Element {
  return (
    <SofascoreCard
      id="pl-com-top"
      title={`Top de ${monthName}`}
      density="compact"
      meta={
        <button
          type="button"
          className="pl-com-text-btn"
          onPointerEnter={prefetchSecondaryTabs}
          onFocus={prefetchSecondaryTabs}
          onClick={onRanking}
        >
          Ver ranking
        </button>
      }
    >
      {ranked.length === 0 ? (
        <p className="pl-com-card-note">
          Aún nadie llega a {LEADERBOARD_MIN_SETTLED} picks este mes.
        </p>
      ) : (
        <ol className="pl-com-top">
          {ranked.slice(0, 5).map((r) => (
            <li key={r.handle}>
              <span className="pl-com-top-rank num">{r.rank}</span>
              <Avatar
                initials={r.avatarInitials}
                avatarUrl={r.avatarUrl}
                gradVar={r.avatarGradVar}
                size={28}
                loading="lazy"
              />
              <a
                href={`/app/u/${r.handle}`}
                onClick={goProfile(r.handle)}
                className="pl-com-top-name"
              >
                {r.name}
              </a>
              <span className={`num ${r.record.netUnits >= 0 ? "pl-prof-pos" : "pl-prof-neg"}`}>
                {formatUnits(r.record.netUnits)}
              </span>
            </li>
          ))}
        </ol>
      )}
    </SofascoreCard>
  );
});

const HotCard = memo(function HotCard({
  item,
  onConsensus,
}: {
  item: ConsensusGame;
  onConsensus: () => void;
}): React.JSX.Element {
  const g = item.game;
  return (
    <SofascoreCard
      id="pl-com-hot"
      title="Más comentado hoy"
      density="compact"
      meta={
        <button
          type="button"
          className="pl-com-text-btn"
          onPointerEnter={prefetchSecondaryTabs}
          onFocus={prefetchSecondaryTabs}
          onClick={onConsensus}
        >
          Ver consenso
        </button>
      }
    >
      <div className="pl-com-card-stack">
        <p className="pl-com-hot-match flex-wrap min-w-0">
          <TeamBadge league={g.league} slug={g.home.slug} name={g.home.name} size={22} decorative />
          {g.home.shortName || g.home.name} vs {g.away.shortName || g.away.name}
          <TeamBadge league={g.league} slug={g.away.slug} name={g.away.name} size={22} decorative />
        </p>
        <BarsPair label={item.top.label} fans={item.top.fansPct} model={item.top.modelPct} />
      </div>
    </SofascoreCard>
  );
});

export interface BarsPairProps {
  label: string;
  fans: number;
  model: number;
}

const BarsPair = memo(function BarsPair({
  label,
  fans,
  model,
}: BarsPairProps): React.JSX.Element {
  const fansWidth = Math.max(0, Math.min(100, fans));
  const modelWidth = Math.max(0, Math.min(100, model));
  return (
    <div
      className="pl-com-bars num"
      role="img"
      aria-label={`${label}: socios ${fans} %, modelo ${model} %`}
    >
      <span className="pl-com-bars-name">Socios</span>
      <span className="pl-com-bar" aria-hidden="true">
        <span className="pl-com-bar-fill pl-com-bar-fill--fans" style={{ width: `${fansWidth}%` }} />
      </span>
      <strong>{fans} %</strong>
      <span className="pl-com-bars-name">Modelo</span>
      <span className="pl-com-bar" aria-hidden="true">
        <span
          className="pl-com-bar-fill pl-com-bar-fill--model"
          style={{ width: `${modelWidth}%` }}
        />
      </span>
      <strong>{model} %</strong>
    </div>
  );
});

const MobileTop = memo(function MobileTop({
  ranked,
  monthName,
  goProfile,
}: {
  ranked: readonly RankedAnalyst[];
  monthName: string;
  goProfile: (handle: string) => (e: React.MouseEvent<HTMLAnchorElement>) => void;
}): React.JSX.Element | null {
  if (ranked.length === 0) return null;
  return (
    <section className="pl-com-mtop" aria-labelledby="pl-com-mtop-title">
      <h2 id="pl-com-mtop-title" className="pl-prof-eyebrow">
        Top de {monthName}
      </h2>
      <ol className="pl-com-mtop-list">
        {ranked.slice(0, 10).map((r) => (
          <li key={r.handle}>
            <a
              href={`/app/u/${r.handle}`}
              onClick={goProfile(r.handle)}
              className="pl-com-mtop-card"
            >
              <span className="pl-com-mtop-rank num">#{r.rank}</span>
              <Avatar
                initials={r.avatarInitials}
                avatarUrl={r.avatarUrl}
                gradVar={r.avatarGradVar}
                size={40}
              />
              <span className="pl-com-mtop-name">{r.name.split(" ")[0]}</span>
              <span className={`num ${r.record.netUnits >= 0 ? "pl-prof-pos" : "pl-prof-neg"}`}>
                {formatUnits(r.record.netUnits)}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </section>
  );
});

export function CommunityConsensusTab(props: {
  items: readonly ConsensusGame[];
}): React.JSX.Element {
  return (
    <PanelErrorBoundary title="No pudimos cargar Consenso">
      <Suspense fallback={<CommunityTabFallback label="Cargando Consenso" minHeight="420px" />}>
        <LazyConsensusTab {...props} BarsPair={BarsPair} kickoffLabel={kickoffLabel} />
      </Suspense>
    </PanelErrorBoundary>
  );
}

export function CommunityTopicsPicker(props: TopicsPickerProps): React.JSX.Element {
  return (
    <PanelErrorBoundary variant="inline" title="No pudimos cargar las ligas y equipos">
      <Suspense
        fallback={
          <CommunityTabFallback
            label="Cargando ligas y equipos"
            minHeight={props.defaultOpen ? "240px" : "52px"}
          />
        }
      >
        <LazyTopicsPicker {...props} />
      </Suspense>
    </PanelErrorBoundary>
  );
}

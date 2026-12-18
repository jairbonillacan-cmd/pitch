"use client";

import React, {
  Suspense,
  lazy,
  startTransition,
  useCallback,
  useDeferredValue,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  canonicalGameHref,
  canonicalTeamHref,
  isNationalCompetition,
  isSafePublicLabel,
  pluralEs,
} from "@pitchlab/contracts/client";
import { LeagueBadge, TeamBadge } from "../../sports-badges";
import { SofascoreTabs, type SofascoreTabItem } from "../../components/ui/primitives";
import {
  useModalOverlayState,
  usePlatformAccountMeta,
  usePlatformActions,
  usePlatformDataset,
} from "../platform-provider";
import { shortDateLabel } from "../club/home/home-model";
import { TIPSTER_CREATORS } from "../tipster-creators";
import {
  useClientJsonSwr,
  useDebouncedValue,
  useSafeEffect,
} from "../hooks";
import { sanitizeInternalHref } from "../navigation-helpers";
import { MaestroIcon, type MaestroIconName } from "./MaestroIcon";
import { ExampleBadge } from "./MaestroPrimitives";
import { TopLayerModalDialog } from "./TopLayerModalDialog";
import { ensureLazyCss } from "../lazy-css-registry";

ensureLazyCss("cmd-palette");

const LazyPersonAvatar = lazy(() =>
  import("../club/team/PersonAvatar").then((m) => ({ default: m.PersonAvatar })),
);

type CommandScope = "all" | "teams" | "players" | "referees" | "games" | "leagues";

const COMMAND_SCOPES: readonly SofascoreTabItem[] = [
  { id: "all", label: "Todo" },
  { id: "teams", label: "Equipos" },
  { id: "players", label: "Jugadores" },
  { id: "referees", label: "Árbitros" },
  { id: "games", label: "Partidos" },
  { id: "leagues", label: "Ligas" },
];

function isCommandScope(value: string): value is CommandScope {
  return (
    value === "all" ||
    value === "teams" ||
    value === "players" ||
    value === "referees" ||
    value === "games" ||
    value === "leagues"
  );
}

const CLUB_COMMAND_VIEWS: ReadonlyArray<{
  readonly label: string;
  readonly subtitle: string;
  readonly href: string;
  readonly icon: MaestroIconName;
}> = [
  {
    label: "Jornada y partidos de hoy",
    subtitle: "Cartelera en vivo de las competiciones activas",
    href: "/app",
    icon: "calendar",
  },
  {
    label: "Mercados y picks",
    subtitle: "Filtros por deporte, cuota, probabilidad y valor esperado",
    href: "/app/picks",
    icon: "target-picks",
  },
  {
    label: "Jugadores",
    subtitle: "Tendencias, rachas y proyecciones individuales por jugador",
    href: "/app/props",
    icon: "player-props",
  },
  {
    label: "Momios",
    subtitle: "Comparativa de probabilidad estimada contra momio justo",
    href: "/app/momios",
    icon: "activity",
  },
  {
    label: "Resultados del modelo",
    subtitle: "Marcadores cerrados y registro público verificado sin ediciones",
    href: "/app/historial",
    icon: "verified-seal",
  },
  {
    label: "Parlays",
    subtitle: "Combinadas de 2 a 6 selecciones sin selecciones opuestas",
    href: "/app/parlays",
    icon: "layers",
  },
  {
    label: "Comparar cara a cara",
    subtitle: "Equipos frente a frente y jugadores lado a lado",
    href: "/app/comparar",
    icon: "compare-h2h",
  },
  {
    label: "Comunidad",
    subtitle: "Boletos compartidos, conversación y tablero de socios",
    href: "/app/social",
    icon: "users",
  },
  {
    label: "Mi récord",
    subtitle: "Unidades, estadísticas, historial personal y partidos seguidos",
    href: "/app/lab",
    icon: "ticket",
  },
  {
    label: "Notificaciones",
    subtitle: "Avisos de partidos seguidos, comunidad y resolución de picks",
    href: "/app/notifications",
    icon: "bell",
  },
  {
    label: "Alertas de mercado",
    subtitle: "Avisos de apertura, movimientos de línea y momios con valor",
    href: "/app/alertas",
    icon: "alert-market",
  },
  {
    label: "Árbitros · Liga MX",
    subtitle: "Ranking arbitral, tarjetas ajustadas y rigor por liga",
    href: "/app/liga-mx/arbitros",
    icon: "whistle",
  },
  {
    label: "Tecnología y precisión",
    subtitle: "Cómo estimamos probabilidades y calibramos el momio justo",
    href: "/app/tech",
    icon: "cpu",
  },
  {
    label: "Cuenta y referidos (+7 días)",
    subtitle: "Invitar amigos, plan Ultra, unidad base y preferencias",
    href: "/app/account",
    icon: "gift",
  },
  {
    label: "Portal tipster",
    subtitle: "Publicación semanal y seguimiento de comisiones",
    href: "/app/tipster",
    icon: "crown",
  },
  {
    label: "Consola",
    subtitle: "Operación, códigos de acceso y seguridad",
    href: "/app/admin",
    icon: "bolt",
  },
];

interface CommandPlayerHit {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly shortName: string;
  readonly jersey: string | null;
  readonly positionLabel: string;
  readonly teamSlug: string;
  readonly teamName: string;
  readonly league: string;
  readonly leagueLabel: string;
  readonly photoKey: string | null;
  readonly fallbackPhotoKey: string | null;
  readonly href: string;
}

interface CommandRefereeHit {
  readonly slug: string;
  readonly name: string;
  readonly country: string | null;
  readonly league: string;
  readonly leagueLabel: string;
  readonly matches: number;
  readonly ebYellow: number | null;
  readonly tier: "estricto" | "promedio" | "permisivo";
  readonly tierLabel: string;
  readonly href: string;
  readonly hasNextAssignment: boolean;
}

interface CommandTeamHit {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly league: string;
  readonly leagueLabel: string;
  readonly href: string;
}

interface CommandTeamRow extends CommandTeamHit {
  readonly rank: number | null;
}

interface TeamsSearchResponse {
  readonly items?: readonly CommandTeamHit[];
}

interface PlayersSearchResponse {
  readonly items?: readonly CommandPlayerHit[];
}

interface RefereesSearchResponse {
  readonly items?: readonly CommandRefereeHit[];
}

export interface CommandPaletteModalProps {
  readonly initialQuery?: string;
  readonly deferSecondaryOnMount?: boolean;
}

function normSearch(raw: string): string {
  return raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

const INDEXED_QUICK_ROUTES = CLUB_COMMAND_VIEWS.map((item) => ({
  item,
  search: `${normSearch(item.label)} ${normSearch(item.subtitle)}`,
}));

const INDEXED_TIPSTER_CREATORS = TIPSTER_CREATORS.map((item) => ({
  item,
  search: `${normSearch(item.handle)} ${normSearch(item.name)} ${normSearch(item.specialty)} ${normSearch(item.promoCode)}`,
}));

function firstMatches<T>(index: readonly { item: T; search: string }[], query: string, limit: number): T[] {
  const matches: T[] = [];
  for (const entry of index) {
    if (query && !entry.search.includes(query)) continue;
    matches.push(entry.item);
    if (matches.length >= limit) break;
  }
  return matches;
}

function safeHits<T extends CommandPlayerHit | CommandRefereeHit | CommandTeamHit>(items?: readonly T[]): T[] {
  if (!Array.isArray(items)) return [];
  const hits: T[] = [];
  for (const item of items) {
    const href = sanitizeInternalHref(item.href);
    if (href && isSafePublicLabel(item.name)) hits.push({ ...item, href });
  }
  return hits;
}

function refereeTierTone(tier: CommandRefereeHit["tier"]): string {
  if (tier === "estricto") return "pl-pill--danger";
  if (tier === "permisivo") return "pl-pill--success";
  return "pl-pill--neutral";
}

export function CommandPaletteModal({
  initialQuery = "",
  deferSecondaryOnMount = false,
}: CommandPaletteModalProps = {}): React.JSX.Element | null {
  const { setCmdkOpen } = usePlatformActions();
  const { cmdkOpen } = useModalOverlayState();
  const [rendered, setRendered] = useState<boolean>(cmdkOpen);
  const handleClose = useCallback(() => setCmdkOpen(false), [setCmdkOpen]);

  useSafeEffect(() => {
    if (cmdkOpen) {
      setRendered(true);
      return undefined;
    }
    if (!rendered || typeof window === "undefined") return undefined;
    const timer = window.setTimeout(() => setRendered(false), 15_000);
    return () => window.clearTimeout(timer);
  }, [cmdkOpen, rendered]);

  if (!rendered && !cmdkOpen) return null;

  return (
    <TopLayerModalDialog
      open={cmdkOpen}
      onClose={handleClose}
      ariaLabel="Buscar en PitchLab"
      maxWidth="40rem"
      dialogClassName="pl-cmd-dialog"
      keepMounted
    >
      {rendered || cmdkOpen ? (
        <CommandPaletteModalBody
          open={cmdkOpen}
          initialQuery={initialQuery}
          deferSecondaryOnMount={deferSecondaryOnMount}
          onClose={handleClose}
        />
      ) : null}
    </TopLayerModalDialog>
  );
}

function CommandPaletteModalBody({
  open,
  initialQuery,
  deferSecondaryOnMount,
  onClose,
}: {
  readonly open: boolean;
  readonly initialQuery: string;
  readonly deferSecondaryOnMount: boolean;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { dataset, rawDataset } = usePlatformDataset();
  const { viewerRole, viewerIdentity, allowRoleSimulation } = usePlatformAccountMeta();
  const { navigateTo, prefetchRoute, requestFullShell } = usePlatformActions();
  const [prevOpen, setPrevOpen] = useState<boolean>(open);
  const [query, setQuery] = useState<string>(initialQuery);
  const [activeScope, setActiveScope] = useState<CommandScope>("all");
  const [activeHref, setActiveHref] = useState<string | null>(null);
  const [showSecondary, setShowSecondary] = useState<boolean>(
    () => !deferSecondaryOnMount || initialQuery.length > 0,
  );
  if (open && !prevOpen) {
    setPrevOpen(true);
    if (query !== initialQuery) setQuery(initialQuery);
    if (activeScope !== "all") setActiveScope("all");
    if (activeHref !== null) setActiveHref(null);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }
  const prevInitialQueryRef = useRef<string>(initialQuery);
  const deferredQuery = useDeferredValue(query);
  const deferredScope = useDeferredValue(activeScope);
  const cmdUid = useId().replace(/:/g, "");
  const listboxId = `${cmdUid}-listbox`;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);

  useSafeEffect(() => {
    if (prevInitialQueryRef.current !== initialQuery) {
      prevInitialQueryRef.current = initialQuery;
      setQuery(initialQuery);
      setActiveScope("all");
      setActiveHref(null);
    }
    if (!open || typeof window === "undefined") return undefined;
    let cancelled = false;
    let frame2: number | null = null;
    const frame1 = window.requestAnimationFrame(() => {
      if (cancelled) return;
      if (resultsRef.current && resultsRef.current.scrollTop !== 0) {
        resultsRef.current.scrollTop = 0;
      }
      if (inputRef.current && document.activeElement !== inputRef.current) {
        inputRef.current.focus();
      }
      frame2 = window.requestAnimationFrame(() => {
        if (cancelled) return;
        startTransition(() => {
          setShowSecondary((prev) => (prev ? prev : true));
        });
      });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame1);
      if (frame2 !== null) {
        window.cancelAnimationFrame(frame2);
      }
    };
  }, [initialQuery, open]);

  const q = query.trim().toLowerCase();
  const deferredQ = deferredQuery.trim().toLowerCase();
  const deferredNq = useMemo(() => (deferredQ ? normSearch(deferredQ) : ""), [deferredQ]);

  useSafeEffect(() => {
    if (q.length > 0) {
      requestFullShell();
    }
  }, [q.length, requestFullShell]);

  const searchTerm = useMemo(() => q.length >= 2 ? new URLSearchParams({ q, limit: "6" }).toString() : "", [q]);
  const playersUrl = searchTerm && (activeScope === "all" || activeScope === "players")
    ? "/api/search/players?" + searchTerm
    : null;
  const teamsUrl = searchTerm && (activeScope === "all" || activeScope === "teams")
    ? "/api/search/teams?" + searchTerm
    : null;
  const refereesUrl = searchTerm && (activeScope === "all" || activeScope === "referees")
    ? "/api/search/referees?" + searchTerm
    : activeScope === "referees" && !q ? "/api/search/referees?league=liga-mx&limit=6" : null;

  const viewerScope = `${viewerRole}:${viewerIdentity?.handle ?? "anon"}:${rawDataset.isServerRedactedForVisitor ? "1" : "0"}`;
  const policy = useMemo(
    () => ({ viewerScope, debounceMs: 150, staleTimeMs: 25_000, ttlMs: 25_000 }),
    [viewerScope],
  );
  const playersRemote = useClientJsonSwr<PlayersSearchResponse>(playersUrl, policy);
  const refereesRemote = useClientJsonSwr<RefereesSearchResponse>(refereesUrl, policy);
  const teamsRemote = useClientJsonSwr<TeamsSearchResponse>(teamsUrl, policy);

  const needsTeamIndex = deferredScope === "teams" || Boolean(deferredNq);
  const needsSearchIndex = Boolean(deferredNq);

  const indexedTeams = useMemo(() => {
    if (!needsTeamIndex) return [];
    const seen = new Map<
      string,
      {
        id: string;
        league: (typeof dataset.leagues)[number]["league"];
        leagueLabel: string;
        slug: string;
        name: string;
        shortName: string;
        code: string;
        rank: number | null;
        href: string;
      }
    >();
    const leagueLabelMap = new Map(dataset.leagues.map((l) => [l.league, l.label]));
    for (const t of dataset.teams ?? []) {
      seen.set(`${t.league}:${t.slug}`, t);
    }
    for (const lg of dataset.leagues) {
      lg.standings.forEach((row, idx) => {
        const slug = row.teamId.includes(".") ? row.teamId.split(".")[1]! : row.teamId;
        const key = `${lg.league}:${slug}`;
        if (!seen.has(key)) {
          seen.set(key, {
            id: row.teamId,
            league: lg.league,
            leagueLabel: lg.label,
            slug,
            name: row.name,
            shortName: row.shortName,
            code: row.code,
            rank: idx + 1,
            href: canonicalTeamHref(lg.league, slug),
          });
        }
      });
    }
    for (const g of dataset.games) {
      for (const side of [g.home, g.away]) {
        const key = `${g.league}:${side.slug}`;
        if (!seen.has(key)) {
          seen.set(key, {
            id: key,
            league: g.league,
            leagueLabel: leagueLabelMap.get(g.league) ?? g.leagueLabel,
            slug: side.slug,
            name: side.name,
            shortName: side.shortName,
            code: side.code,
            rank: null,
            href: canonicalTeamHref(g.league, side.slug),
          });
        }
      }
    }

    const upcomingKeys = new Set<string>();
    for (const g of dataset.games) {
      if (g.status !== "FT") {
        upcomingKeys.add(`${g.league}:${g.home.slug}`);
        upcomingKeys.add(`${g.league}:${g.away.slug}`);
      }
    }
    type TeamRow = typeof seen extends Map<string, infer V> ? V : never;
    const deduped = new Map<string, { item: TeamRow; search: string }>();
    for (const item of seen.values()) {
      const dedupeKey = isNationalCompetition(item.league)
        ? `national:${item.slug}`
        : `club:${item.league}:${item.slug}`;
      const entry = {
        item,
        search: `${normSearch(item.name)} ${normSearch(item.shortName)} ${normSearch(item.code)} ${normSearch(item.leagueLabel)}`,
      };
      const current = deduped.get(dedupeKey);
      if (!current) {
        deduped.set(dedupeKey, entry);
        continue;
      }
      const nextUpcoming = upcomingKeys.has(`${item.league}:${item.slug}`);
      const curUpcoming = upcomingKeys.has(`${current.item.league}:${current.item.slug}`);
      if (nextUpcoming && !curUpcoming) {
        deduped.set(dedupeKey, entry);
      }
    }
    return [...deduped.values()];
  }, [needsTeamIndex, dataset.teams, dataset.leagues, dataset.games]);

  const indexedGames = useMemo(
    () =>
      needsSearchIndex
        ? dataset.games.map((g) => ({
            item: g,
            search: `${normSearch(g.home.name)} ${normSearch(g.away.name)} ${normSearch(g.home.shortName)} ${normSearch(g.away.shortName)} ${normSearch(g.leagueLabel)} ${normSearch(g.league)}`,
          }))
        : [],
    [needsSearchIndex, dataset.games],
  );

  const indexedLeagues = useMemo(
    () =>
      needsSearchIndex
        ? dataset.leagues.map((lg) => ({
            item: lg,
            search: `${normSearch(lg.label)} ${normSearch(lg.league)} ${normSearch(lg.roundLabel)}`,
          }))
        : [],
    [needsSearchIndex, dataset.leagues],
  );

  const canSeeAdmin = viewerRole === "admin" || allowRoleSimulation;
  const canSeeTipster = viewerRole === "tipster" || viewerRole === "admin" || allowRoleSimulation;
  const includeSecondary = showSecondary || Boolean(deferredNq) || deferredScope !== "all";
  const { matchingTeams, matchingGames, matchingLeagues, matchingTipsters, quickRoutes } = useMemo(() => {
    const all = deferredScope === "all";
    const rawGames = all || deferredScope === "games"
      ? deferredNq
        ? firstMatches(indexedGames, deferredNq, 6)
        : dataset.games.slice(0, 6)
      : [];
    const rawLeagues = all || deferredScope === "leagues"
      ? deferredNq
        ? firstMatches(indexedLeagues, deferredNq, indexedLeagues.length)
        : all
          ? dataset.leagues.slice(0, 6)
          : [...dataset.leagues]
      : [];
    return {
      matchingTeams: deferredScope === "teams" || (all && deferredNq) ? firstMatches(indexedTeams, deferredNq, 8) : [],
      matchingGames: rawGames.map((game) => ({ game, href: canonicalGameHref(game.league, game) })),
      matchingLeagues: rawLeagues,
      matchingTipsters: all && includeSecondary
        ? deferredNq
          ? firstMatches(INDEXED_TIPSTER_CREATORS, deferredNq, INDEXED_TIPSTER_CREATORS.length)
          : [...TIPSTER_CREATORS]
        : [],
      quickRoutes: all && includeSecondary
        ? INDEXED_QUICK_ROUTES.filter(({ item, search }) =>
            (item.href !== "/app/admin" || canSeeAdmin) &&
            (item.href !== "/app/tipster" || canSeeTipster) &&
            (!deferredNq || search.includes(deferredNq)),
          ).map(({ item }) => item)
        : [],
    };
  }, [deferredScope, deferredNq, includeSecondary, canSeeAdmin, canSeeTipster, indexedTeams, indexedGames, indexedLeagues, dataset.games, dataset.leagues]);

  const displayTeams = useMemo(() => {
    const rows: CommandTeamRow[] = matchingTeams.map((t) => ({
      id: t.id,
      slug: t.slug,
      name: t.name,
      league: t.league,
      leagueLabel: t.leagueLabel,
      href: t.href,
      rank: t.rank,
    }));
    if (!deferredNq) return rows;
    const seen = new Set(rows.map((r) => r.href));
    for (const hit of safeHits(teamsRemote.data?.items)) {
      if (rows.length >= 8) break;
      if (seen.has(hit.href)) continue;
      seen.add(hit.href);
      rows.push({ ...hit, rank: null });
    }
    return rows;
  }, [matchingTeams, teamsRemote.data, deferredNq]);
  const matchingPlayers = useMemo(() => safeHits(playersRemote.data?.items), [playersRemote.data]);
  const matchingReferees = useMemo(() => safeHits(refereesRemote.data?.items), [refereesRemote.data]);
  const orderedTargets = useMemo(() => [
    ...displayTeams.map((t) => t.href),
    ...matchingPlayers.map((p) => p.href),
    ...matchingReferees.map((r) => r.href),
    ...matchingGames.map((g) => g.href),
    ...matchingLeagues.map((lg) => "/app/" + lg.league),
    ...matchingTipsters.map((c) => "/app/u/" + c.handle),
    ...quickRoutes.map((r) => r.href),
  ], [displayTeams, matchingPlayers, matchingReferees, matchingGames, matchingLeagues, matchingTipsters, quickRoutes]);

  const isRemoteLoading = playersRemote.loading || refereesRemote.loading || teamsRemote.loading;
  const failedGroup = playersRemote.error && refereesRemote.error ? "jugadores y árbitros"
    : playersRemote.error ? "jugadores" : refereesRemote.error ? "árbitros" : null;
  const hasResults = orderedTargets.length > 0;
  const clampedActive = !hasResults ? -1 : activeHref ? Math.max(0, orderedTargets.indexOf(activeHref)) : 0;
  const countLabel = orderedTargets.length === 1 ? "1 resultado" : orderedTargets.length + " resultados";
  const errorLabel = failedGroup ? "No se pudo buscar en " + failedGroup + "." : "";
  const needsMoreText = (activeScope === "players" || activeScope === "referees") && q.length < 2;
  const announcement = useDebouncedValue(
    isRemoteLoading ? "" : errorLabel || (q && !needsMoreText ? countLabel + " para " + query : ""),
    200,
  );

  const teamsOffset = 0;
  const playersOffset = teamsOffset + displayTeams.length;
  const refereesOffset = playersOffset + matchingPlayers.length;
  const gamesOffset = refereesOffset + matchingReferees.length;
  const leaguesOffset = gamesOffset + matchingGames.length;
  const tipstersOffset = leaguesOffset + matchingLeagues.length;
  const routesOffset = tipstersOffset + matchingTipsters.length;

  const resetSelection = () => {
    setActiveHref(null);
    if (resultsRef.current && resultsRef.current.scrollTop !== 0) {
      resultsRef.current.scrollTop = 0;
    }
  };
  const retry = (
    <button
      className="min-h-11 shrink-0 cursor-pointer appearance-none rounded-lg border-0 bg-transparent px-3 text-xs font-semibold text-[var(--pl-text)] underline underline-offset-4 hover:bg-[var(--pl-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--pl-brand)]"
      type="button"
      onClick={() => {
        inputRef.current?.focus();
        if (playersRemote.error) playersRemote.reload();
        if (refereesRemote.error) refereesRemote.reload();
        if (teamsRemote.error) teamsRemote.reload();
      }}
    >
      Reintentar
    </button>
  );

  const selectHref = (href: string) => {
    const safeHref = sanitizeInternalHref(href);
    if (!safeHref) return;
    onClose();
    navigateTo(safeHref);
  };

  const handleOptionClick = (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const href = event.currentTarget.getAttribute("href");
    if (href) selectHref(href);
  };

  const prepareOption = (event: React.PointerEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const href = sanitizeInternalHref(event.currentTarget.getAttribute("href"));
    if (href) prefetchRoute(href);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== inputRef.current || event.nativeEvent.isComposing || event.keyCode === 229 || !hasResults) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      const next = (clampedActive + 1) % orderedTargets.length;
      setActiveHref(orderedTargets[next] ?? null);
      resultsRef.current
        ?.querySelector<HTMLElement>(`[data-cmd-idx="${next}"]`)
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      const next = (clampedActive - 1 + orderedTargets.length) % orderedTargets.length;
      setActiveHref(orderedTargets[next] ?? null);
      resultsRef.current
        ?.querySelector<HTMLElement>(`[data-cmd-idx="${next}"]`)
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && clampedActive >= 0) {
      const target = orderedTargets[clampedActive];
      if (target) {
        event.preventDefault();
        selectHref(target);
      }
    }
  };

  return (
      <div className="pl-cmd-shell" onKeyDown={handleKeyDown}>
        <div className="pl-cmd-head">
          <div className="pl-cmd-searchbox">
            <MaestroIcon name="search" size={16} className="pl-cmd-search-icon shrink-0" />
            <input
              ref={inputRef}
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={hasResults}
              aria-controls={hasResults ? listboxId : undefined}
              aria-activedescendant={
                hasResults && clampedActive >= 0 ? `${cmdUid}-opt-${clampedActive}` : undefined
              }
              aria-label="Buscar en PitchLab"
              maxLength={80}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                resetSelection();
              }}
              placeholder="Buscar en PitchLab"
              className="pl-cmd-input"
            />
            {query.length > 0 ? (
              <button
                type="button"
                className="pl-cmd-clear !min-w-11 !min-h-11 !bg-transparent"
                aria-label="Limpiar búsqueda"
                onClick={() => {
                  setQuery("");
                  resetSelection();
                  inputRef.current?.focus();
                }}
              >
                <MaestroIcon name="x" size={13} />
              </button>
            ) : null}
          </div>
          <button
            type="button"
            className="pl-cmd-close max-sm:!px-2"
            onClick={onClose}
          >
            <span className="sm:hidden">Cerrar</span>
            <span className="hidden sm:inline">Esc</span>
            <span className="sr-only"><span className="hidden sm:inline"> Cerrar</span> buscador</span>
          </button>
        </div>

        <div
          className="px-3.5 py-2 border-b overflow-x-auto"
          style={{ borderColor: "var(--pl-border)" }}
          data-cmd-scope-bar=""
        >
          <SofascoreTabs
            items={COMMAND_SCOPES}
            className="w-full max-sm:!grid max-sm:grid-cols-3 [&>.pl-sf-tab]:!min-h-11 [&>.pl-sf-tab]:!flex-1 max-sm:[&>.pl-sf-tab]:!px-1"
            value={activeScope}
            onChange={(next) => {
              if (isCommandScope(next)) {
                startTransition(() => {
                  setActiveScope(next);
                  resetSelection();
                });
              }
            }}
            variant="segmented"
            ariaLabel="Filtrar categoría de búsqueda"
          />
        </div>

        <p className="sr-only" role="status" aria-atomic="true">{announcement}</p>
        {failedGroup && hasResults ? (
          <div className="flex items-center justify-between gap-2 border-b border-[var(--pl-border)] px-3.5 text-xs">
            <span>{errorLabel}</span>
            {retry}
          </div>
        ) : null}

        <div
          ref={resultsRef}
          id={hasResults ? listboxId : undefined}
          role={hasResults ? "listbox" : undefined}
          aria-label={hasResults ? "Resultados de búsqueda" : undefined}
          aria-busy={isRemoteLoading}
          className="pl-cmd-results"
        >
          {!hasResults ? (
            <div className="pl-cmd-empty flex min-h-36 flex-col items-center justify-center text-sm [overflow-wrap:anywhere]">
              {isRemoteLoading ? (
                <span className="font-semibold">Buscando…</span>
              ) : failedGroup ? (
                <>
                  <span className="font-semibold">{errorLabel}</span>
                  {retry}
                </>
              ) : needsMoreText ? (
                <>
                  <p className="m-0 text-sm font-semibold" style={{ color: "var(--pl-text)" }}>
                    Escribe al menos 2 caracteres.
                  </p>
                  <p className="m-0 mt-1 text-xs" style={{ color: "var(--pl-text-muted)" }}>
                    Busca por nombre o apellido.
                  </p>
                </>
              ) : (
                <>
                  <p className="m-0 text-sm font-semibold" style={{ color: "var(--pl-text)" }}>
                    {q.length > 0
                      ? `Sin coincidencias para «${query}»`
                      : "Sin resultados disponibles en esta categoría"}
                  </p>
                  <p className="m-0 mt-1 text-xs" style={{ color: "var(--pl-text-muted)" }}>
                    Prueba con otro nombre o cambia de categoría.
                  </p>
                </>
              )}
            </div>
          ) : null}

          {displayTeams.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Equipos y selecciones">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Equipos y selecciones</span>
                <span className="pl-cmd-group-count num">{displayTeams.length}</span>
              </div>
              <div className="pl-cmd-list" role="none">
                {displayTeams.map((teamItem, i) => {
                  const idx = teamsOffset + i;
                  const active = idx === clampedActive;
                  return (
                    <a
                      key={teamItem.id}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={teamItem.href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={active ? "pl-cmd-row is-active" : "pl-cmd-row"}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <TeamBadge
                          league={teamItem.league}
                          slug={teamItem.slug}
                          name={teamItem.name}
                          size={22}
                        />
                        <span className="truncate font-semibold">{teamItem.name}</span>
                      </span>
                      <span className="pl-cmd-row-meta num">
                        <span>
                          {teamItem.leagueLabel}
                          {teamItem.rank !== null ? ` · #${teamItem.rank}` : ""}
                        </span>
                        <MaestroIcon name="chevronRight" size={13} className="pl-cmd-row-arrow" />
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {matchingPlayers.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Jugadores" data-cmd-players-group="">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Jugadores</span>
                <span className="pl-cmd-group-count num">{matchingPlayers.length}</span>
              </div>
              <div className="pl-cmd-list" role="none">
                {matchingPlayers.map((playerItem, i) => {
                  const idx = playersOffset + i;
                  const active = idx === clampedActive;
                  return (
                    <a
                      key={playerItem.id}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={playerItem.href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={active ? "pl-cmd-row is-active" : "pl-cmd-row"}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Suspense
                          fallback={
                            <span
                              className="inline-block size-[26px] shrink-0 rounded-full"
                              aria-hidden="true"
                            />
                          }
                        >
                          <LazyPersonAvatar
                            photoKey={playerItem.photoKey}
                            fallbackPhotoKey={playerItem.fallbackPhotoKey}
                            role="player"
                            size={26}
                          />
                        </Suspense>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{playerItem.name}</span>
                          <span
                            className="block truncate text-[11px]"
                            style={{ color: "var(--pl-text-muted)" }}
                          >
                            {[playerItem.teamName, playerItem.leagueLabel].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </span>
                      <span className="pl-cmd-row-meta num">
                        <span className="pl-pill text-[10px] px-1.5 py-0">
                          {playerItem.positionLabel}
                          {playerItem.jersey ? ` #${playerItem.jersey}` : ""}
                        </span>
                        <MaestroIcon name="chevronRight" size={13} className="pl-cmd-row-arrow" />
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {matchingReferees.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Árbitros" data-cmd-referees-group="">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Árbitros</span>
                <span className="pl-cmd-group-count num">{matchingReferees.length}</span>
              </div>
              <div className="pl-cmd-list" role="none">
                {matchingReferees.map((refItem, i) => {
                  const idx = refereesOffset + i;
                  const active = idx === clampedActive;
                  return (
                    <a
                      key={`${refItem.league}:${refItem.slug}`}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={refItem.href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={active ? "pl-cmd-row is-active" : "pl-cmd-row"}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="pl-cmd-icon-well" aria-hidden="true">
                          <MaestroIcon
                            name="whistle"
                            size={14}
                            style={{ color: "var(--pl-brand)" }}
                          />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{refItem.name}</span>
                          <span
                            className="block truncate text-[11px] num"
                            style={{ color: "var(--pl-text-muted)" }}
                          >
                            {[
                              refItem.leagueLabel,
                              refItem.country,
                              pluralEs(refItem.matches, "partido", "partidos"),
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </span>
                      <span className="pl-cmd-row-meta num">
                        <span
                          className={`pl-pill text-[10px] px-1.5 py-0 ${refereeTierTone(refItem.tier)}`}
                        >
                          {refItem.tierLabel}
                          {refItem.ebYellow !== null
                            ? ` · ${refItem.ebYellow.toFixed(2)} amar.`
                            : ""}
                        </span>
                        <MaestroIcon name="chevronRight" size={13} className="pl-cmd-row-arrow" />
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {matchingGames.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Partidos">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Partidos</span>
                <span className="pl-cmd-group-count num">{matchingGames.length}</span>
              </div>
              <div className="pl-cmd-list" role="none">
                {matchingGames.map(({ game: g, href }, i) => {
                  const idx = gamesOffset + i;
                  const active = idx === clampedActive;
                  return (
                    <a
                      key={g.id}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={active ? "pl-cmd-row is-active" : "pl-cmd-row"}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1 shrink-0">
                          <TeamBadge
                            league={g.league}
                            slug={g.home.slug}
                            name={g.home.name}
                            logoUrl={g.home.logoUrl}
                            size={18}
                          />
                          <TeamBadge
                            league={g.league}
                            slug={g.away.slug}
                            name={g.away.name}
                            logoUrl={g.away.logoUrl}
                            size={18}
                          />
                        </span>
                        <span className="truncate font-semibold">
                          {g.home.shortName} vs {g.away.shortName}
                        </span>
                      </span>
                      <span className="pl-cmd-row-meta num">
                        <span className="inline-flex items-center gap-1.5">
                          <LeagueBadge
                            league={g.league}
                            label={g.leagueLabel}
                            logoUrl={g.leagueLogoUrl}
                            size={14}
                          />
                          <span>
                            {g.leagueLabel} · {shortDateLabel(g.dayId)} ·{" "}
                            {g.status === "FT" ? "Final" : g.kickoffLocal}
                          </span>
                        </span>
                        <MaestroIcon name="chevronRight" size={13} className="pl-cmd-row-arrow" />
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {matchingLeagues.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Ligas oficiales">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Ligas oficiales</span>
                <span className="pl-cmd-group-count num">{matchingLeagues.length}</span>
              </div>
              <div className="pl-cmd-league-grid" role="none">
                {matchingLeagues.map((lg, i) => {
                  const idx = leaguesOffset + i;
                  const active = idx === clampedActive;
                  const href = `/app/${lg.league}`;
                  return (
                    <a
                      key={lg.league}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={
                        active ? "pl-cmd-league-tile is-active" : "pl-cmd-league-tile"
                      }
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <LeagueBadge
                          league={lg.league}
                          label={lg.label}
                          logoUrl={lg.logoUrl}
                          size={18}
                        />
                        <span className="truncate font-semibold">{lg.label}</span>
                      </span>
                      <span
                        className="text-[11px] font-medium num shrink-0"
                        style={{ color: "var(--pl-text-muted)" }}
                      >
                        {lg.totalGames} {lg.totalGames === 1 ? "juego" : "juegos"}
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {matchingTipsters.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Tipsters verificados">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Tipsters verificados</span>
                <span className="pl-cmd-group-count num">{matchingTipsters.length}</span>
              </div>
              <div className="pl-cmd-list" role="none">
                {matchingTipsters.map((creator, i) => {
                  const idx = tipstersOffset + i;
                  const active = idx === clampedActive;
                  const href = `/app/u/${creator.handle}`;
                  return (
                    <a
                      key={creator.handle}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={active ? "pl-cmd-row is-active" : "pl-cmd-row"}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="avatar-ring inline-flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-extrabold shrink-0"
                          style={{
                            background: creator.avatarGradVar,
                            color: "var(--pl-on-solid)",
                          }}
                        >
                          {creator.avatarInitials}
                        </span>
                        <span className="min-w-0 truncate">
                          <strong className="font-semibold">{creator.name}</strong>{" "}
                          {creator.isExample ? <ExampleBadge /> : null}{" "}
                          <span
                            className="text-xs"
                            style={{ color: "var(--pl-text-muted)" }}
                          >
                            {[creator.handle ? `@${creator.handle}` : "", creator.specialty]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </span>
                      <span className="pl-pill pl-pill--success num shrink-0">
                        {creator.verifiedUnits} · Ventaja {creator.clvAvg}
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}

          {quickRoutes.length > 0 ? (
            <section className="pl-cmd-group" role="group" aria-label="Explorar PitchLab">
              <div className="pl-cmd-group-head" role="none" aria-hidden="true">
                <span>Explorar PitchLab</span>
                <span className="pl-cmd-group-count num">{quickRoutes.length}</span>
              </div>
              <div className="pl-cmd-list" role="none">
                {quickRoutes.map((item, i) => {
                  const idx = routesOffset + i;
                  const active = idx === clampedActive;
                  return (
                    <a
                      key={item.href}
                      id={`${cmdUid}-opt-${idx}`}
                      role="option"
                      aria-selected={active}
                      href={item.href}
                      data-cmd-idx={idx}
                      data-active={active ? "true" : undefined}
                      onMouseEnter={() => {
                        if (!active) setActiveHref(orderedTargets[idx] ?? null);
                      }}
                      onPointerDown={prepareOption}
                      onClick={handleOptionClick}
                      className={active ? "pl-cmd-row is-active" : "pl-cmd-row"}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <span className="pl-cmd-icon-well" aria-hidden="true">
                          <MaestroIcon
                            name={item.icon}
                            size={14}
                            style={{ color: "var(--pl-brand)" }}
                          />
                        </span>
                        <span className="min-w-0">
                          <span className="block font-semibold truncate">
                            {item.label}
                          </span>
                          <span
                            className="block text-xs truncate"
                            style={{ color: "var(--pl-text-muted)" }}
                          >
                            {item.subtitle}
                          </span>
                        </span>
                      </span>
                      <span className="pl-cmd-row-go">
                        <span>Ir</span>
                        <MaestroIcon name="chevronRight" size={13} className="pl-cmd-row-arrow" />
                      </span>
                    </a>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        {hasResults ? <div className="pl-cmd-foot">
          <div
            className="hidden sm:flex items-center gap-3 text-[11px]"
            style={{ color: "var(--pl-text-muted)" }}
          >
            <span className="inline-flex items-center gap-1.5">
              <kbd className="pl-header-kbd">↑</kbd>
              <kbd className="pl-header-kbd">↓</kbd>
              <span>Navegar</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <kbd className="pl-header-kbd">↵</kbd>
              <span>Abrir</span>
            </span>
          </div>
          <span
            className="text-[11px] font-medium num"
            style={{ color: "var(--pl-text-muted)" }}
          >
            {isRemoteLoading ? "Buscando…" : !q && activeScope === "all" ? "Sugerencias" : countLabel}
          </span>
        </div> : null}
      </div>
  );
}

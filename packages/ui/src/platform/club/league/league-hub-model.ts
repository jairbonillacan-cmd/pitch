import {
  COMPETITION_BY_ID,
  canonicalGameHref,
  canonicalTeamHref,
  isBlockedMarketQuoteBook,
  isPermittedMarketQuoteBook,
  isSafePublicLabel,
  parseStrictFiniteNumber,
  sportForLeague,
  type LeagueId,
  type PlatformSport,
  type StandingRow,
} from "@pitchlab/contracts";
import { isPreGameIntelUnlocked } from "../../access-guard";
import { normalizeBookKey, resolvePreferredBookQuote } from "../../bookmakers";
import type {
  LeagueNewsArticleSummary,
  LeagueNewsCategory,
  LeagueNewsItem,
  PlatformGame,
  PlatformLeagueSummary,
  ViewerRole,
} from "../../types";
import { shortDateLabel } from "../home/home-model";
import type { LeagueRefereeRankingData } from "../RefereesClubView";
import type {
  LeagueAttackDefenseTeamData,
  LeagueKnockoutBracketData,
  LeagueStandingsSplitsData,
  StandingsSplitKey,
} from "../StandingsBracketsSection";

export type LeagueHubSectionKey =
  | "tabla"
  | "eliminatorias"
  | "estadisticas"
  | "partidos"
  | "equipos"
  | "arbitros"
  | "noticias";

export interface LeagueSeasonProgressData {
  readonly seasonLabel: string;
  readonly periodLabel: string;
  readonly startDateIso: string | null;
  readonly endDateIso: string | null;
  readonly startLabel: string;
  readonly endLabel: string;
  readonly playedRounds: number;
  readonly totalRounds: number;
  readonly pct: number;
  readonly progressSummary: string;
}

export interface LeagueStatLeaderEntryData {
  readonly rank: number;
  readonly playerSlug: string;
  readonly name: string;
  readonly shortName: string;
  readonly teamSlug: string;
  readonly teamName: string;
  readonly teamHref: string;
  readonly playerHref: string;
  readonly positionLabel: string;
  readonly appearances: number;
  readonly primaryValue: number;
  readonly primaryFormatted: string;
  readonly secondaryLabel: string | null;
}

export interface LeagueStatLeaderCategoryData {
  readonly key: string;
  readonly label: string;
  readonly unitLabel: string;
  readonly entries: readonly LeagueStatLeaderEntryData[];
}

export interface LeagueTeamStatLeaderEntryData {
  readonly rank: number;
  readonly teamSlug: string;
  readonly name: string;
  readonly shortName: string;
  readonly teamHref: string;
  readonly played: number;
  readonly primaryValue: number;
  readonly primaryFormatted: string;
  readonly secondaryLabel: string | null;
}

export interface LeagueStatLeadersData {
  readonly playerCategories: readonly LeagueStatLeaderCategoryData[];
  readonly teamAttack: readonly LeagueTeamStatLeaderEntryData[];
  readonly teamDefense: readonly LeagueTeamStatLeaderEntryData[];
  readonly scoringUnitPlural: string;
}

export interface LeagueTitleCandidateData {
  readonly rank: number;
  readonly teamSlug: string;
  readonly name: string;
  readonly shortName: string;
  readonly code: string;
  readonly teamHref: string;
  readonly currentRank: number;
  readonly played: number;
  readonly points: number;
  readonly winPct: number | null;
  readonly titleProbPct: number;
  readonly fairDecimal: number;
  readonly netRatingLabel: string;
}

export interface LeagueTitleProjectionData {
  readonly titleLabel: string;
  readonly subtitle: string;
  readonly candidates: readonly LeagueTitleCandidateData[];
}

export interface LeagueHubCapabilitiesData {
  readonly sport: PlatformSport;
  readonly tier: "tier1_core" | "tier1_major_cup" | "tier2_expansion";
  readonly hasStandingsTable: boolean;
  readonly hasKnockoutBracket: boolean;
  readonly hasRelegationZones: boolean;
  readonly hasReferees: boolean;
  readonly hasPlayerProps: boolean;
}

export interface LeagueAttackDefenseTableData {
  readonly league: string;
  readonly leagueLabel: string;
  readonly sport: PlatformSport;
  readonly season: string;
  readonly updatedAt: string;
  readonly leagueSize: number;
  readonly teams: readonly LeagueAttackDefenseTeamData[];
}

export interface LeagueHubEnrichmentData {
  readonly league: string;
  readonly leagueLabel: string;
  readonly capabilities: LeagueHubCapabilitiesData;
  readonly seasonProgress: LeagueSeasonProgressData;
  readonly standingsSplits: LeagueStandingsSplitsData | null;
  readonly bracket: LeagueKnockoutBracketData | null;
  readonly attackDefense: LeagueAttackDefenseTableData | null;
  readonly statLeaders: LeagueStatLeadersData;
  readonly titleProjection: LeagueTitleProjectionData | null;
  readonly refereeRanking: LeagueRefereeRankingData | null;
}

export const LEAGUE_SECTIONS: ReadonlyArray<{ key: LeagueHubSectionKey; label: string }> = [
  { key: "tabla", label: "Clasificaciones" },
  { key: "eliminatorias", label: "Eliminatorias" },
  { key: "estadisticas", label: "Estadísticas" },
  { key: "partidos", label: "Partidos" },
  { key: "equipos", label: "Equipos" },
  { key: "arbitros", label: "Árbitros" },
  { key: "noticias", label: "Noticias" },
];

export const INITIAL_STANDINGS_ROWS = 20;
export const INITIAL_LEFT_MATCHES = 6;
export const INITIAL_DIRECTORY_TEAMS = 24;
export const INITIAL_REFEREE_ROWS = 15;

export const LEAGUE_COUNTRY_META: Readonly<Record<string, { country: string; slug: string | null }>> = {
  ...Object.fromEntries(
    Object.values(COMPETITION_BY_ID).map((c) => [
      c.id,
      { country: c.country, slug: c.countrySlug },
    ]),
  ),
  "la-liga": { country: "España", slug: "espana" },
  ncaaf: { country: "Estados Unidos", slug: "estados-unidos" },
};

export const LEAGUE_SPORT_CRUMB: Readonly<Record<string, string>> = {
  football: "Fútbol",
  "american-football": "Fútbol americano",
  basketball: "Basquetbol",
  "ice-hockey": "Hockey",
  baseball: "Béisbol",
};

export function formatSlashDateFull(isoDay: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDay);
  if (!m) return isoDay;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function safePublicText(raw: string | null | undefined, fallback: string): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed || !isSafePublicLabel(trimmed)) return fallback;
  return trimmed;
}

type NearestScrollIntoViewOptions = ScrollIntoViewOptions & {
  readonly container?: "all" | "nearest";
};

export function scrollLeagueTabIntoView(element: HTMLButtonElement | null): void {
  if (!element || typeof element.scrollIntoView !== "function") return;
  const opts: NearestScrollIntoViewOptions = {
    block: "nearest",
    inline: "nearest",
    container: "nearest",
  };
  try {
    element.scrollIntoView(opts);
  } catch (err) {
    void err;
    element.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
}

export function extractRoundOrder(label: string): number {
  const match = /(\d{1,3})/.exec(label);
  if (!match) return 999;
  const parsed = parseStrictFiniteNumber(match[1]);
  return parsed ?? 999;
}

export interface CompactMatchGroup {
  readonly id: string;
  readonly label: string;
  readonly games: readonly PlatformGame[];
}

export interface NormalizedStandingRow {
  readonly teamId: string;
  readonly slug: string;
  readonly name: string;
  readonly shortName: string;
  readonly logoUrl?: string;
  readonly conference?: string | null;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly otLosses?: number;
  readonly goalsFor: number;
  readonly goalsAgainst: number;
  readonly points: number;
  readonly winPct?: number | null;
  readonly gamesBehind?: string | null;
  readonly form: readonly string[];
  readonly expectedFor: number | null;
}

export function groupLeagueCompactMatches(
  games: readonly PlatformGame[],
  mode: "date" | "round",
): CompactMatchGroup[] {
  if (games.length === 0) return [];
  const buckets = new Map<string, { label: string; sortKey: string; order: number; games: PlatformGame[] }>();

  for (const g of games) {
    if (mode === "round") {
      const roundLabel = safePublicText(g.round, shortDateLabel(g.dayId));
      const key = roundLabel.toLowerCase();
      const existing = buckets.get(key);
      if (!existing) {
        buckets.set(key, {
          label: roundLabel,
          sortKey: g.dayId,
          order: extractRoundOrder(roundLabel),
          games: [g],
        });
      } else {
        existing.games.push(g);
        if (g.dayId < existing.sortKey) existing.sortKey = g.dayId;
      }
    } else {
      const key = g.dayId;
      const existing = buckets.get(key);
      const hasOpen = g.status !== "FT";
      if (!existing) {
        buckets.set(key, {
          label: hasOpen ? shortDateLabel(g.dayId) : `${shortDateLabel(g.dayId)} · FT`,
          sortKey: g.dayId,
          order: 0,
          games: [g],
        });
      } else {
        existing.games.push(g);
        if (hasOpen && existing.label.endsWith("· FT")) {
          existing.label = shortDateLabel(g.dayId);
        }
      }
    }
  }

  return Array.from(buckets.entries())
    .sort(([, a], [, b]) => {
      if (mode === "round" && a.order !== b.order) return a.order - b.order;
      return a.sortKey.localeCompare(b.sortKey);
    })
    .map(([id, info]) => ({
      id,
      label: info.label,
      games: info.games.slice().sort((x, y) => x.kickoffUtc.localeCompare(y.kickoffUtc)),
    }));
}

export function resolveFeaturedOutcomeBookQuote(
  game: PlatformGame,
  side: "home" | "draw" | "away",
  preferredBooks: readonly string[],
): { readonly bookLabel: string; readonly decimal: number } | null {
  const matchKeys =
    side === "home"
      ? ["home", "1", "local", "h"]
      : side === "draw"
        ? ["draw", "x", "empate", "d"]
        : ["away", "2", "visita", "visitante", "a"];

  for (const pk of game.picks) {
    const sel = pk.selectionKey.trim().toLowerCase();
    const grp = pk.marketGroup.trim().toLowerCase();
    const isMoneylineOr1x2 =
      grp.includes("1x2") ||
      grp.includes("ganador") ||
      grp.includes("moneyline") ||
      grp.includes("resultado");
    if (!isMoneylineOr1x2) continue;
    if (!matchKeys.some((k) => sel === k || sel.endsWith(`_${k}`) || sel.endsWith(`:${k}`))) {
      continue;
    }
    const quote = resolvePreferredBookQuote(pk.bookQuotes, preferredBooks);
    if (quote) {
      return { bookLabel: quote.bookLabel, decimal: quote.decimal };
    }
  }

  const mkt = game.spacetime?.market;
  if (mkt) {
    const bookKey = normalizeBookKey(mkt.bookLabel);
    if (
      !isBlockedMarketQuoteBook(bookKey, mkt.bookLabel) &&
      isPermittedMarketQuoteBook(bookKey, mkt.bookLabel)
    ) {
      const dec =
        side === "home"
          ? mkt.odds.home
          : side === "draw"
            ? mkt.odds.draw
            : mkt.odds.away;
      if (typeof dec === "number" && Number.isFinite(dec) && dec > 1.01) {
        return { bookLabel: mkt.bookLabel, decimal: dec };
      }
    }
  }

  return null;
}

export const NEWS_CATEGORY_FILTERS: ReadonlyArray<{
  key: LeagueNewsCategory | "all";
  label: string;
}> = [
  { key: "all", label: "Todas" },
  { key: "jornada", label: "Actualidad y tabla" },
  { key: "lesiones", label: "Parte médico" },
  { key: "analisis", label: "Claves y análisis" },
  { key: "mercado", label: "Mercado" },
  { key: "resultados", label: "Resultados" },
];

export function normalizeLeagueSection(raw: string | null | undefined): LeagueHubSectionKey {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "tabla" || v === "posiciones" || v === "clasificacion" || v === "clasificaciones" || v === "standings") {
    return "tabla";
  }
  if (v === "eliminatorias" || v === "llaves" || v === "playoffs" || v === "bracket" || v === "liguilla") {
    return "eliminatorias";
  }
  if (v === "estadisticas" || v === "stats" || v === "lideres") {
    return "estadisticas";
  }
  if (v === "noticias" || v === "news") return "noticias";
  if (v === "equipos" || v === "selecciones" || v === "teams") return "equipos";
  if (v === "arbitros" || v === "referees") return "arbitros";
  return "partidos";
}

export function buildFallbackLeagueNews(
  leagueSummary: PlatformLeagueSummary,
  leagueGames: readonly PlatformGame[],
  viewerRole: ViewerRole,
): LeagueNewsItem[] {
  const items: LeagueNewsItem[] = [];
  const league = leagueSummary.league;

  if (leagueSummary.standings.length >= 2) {
    const leader = leagueSummary.standings[0]!;
    const second = leagueSummary.standings[1]!;
    const gap = leader.points - second.points;
    const leaderSlug = leader.teamId.includes(".")
      ? leader.teamId.split(".").slice(1).join(".")
      : leader.teamId;
    items.push({
      id: `${league}-fb-leader`,
      category: "jornada",
      categoryLabel: "Tabla y liderato",
      title: `${leader.name} lidera ${leagueSummary.label} con ${leader.points} puntos`,
      summary:
        gap > 0
          ? `Suma ${leader.won}G-${leader.drawn}E-${leader.lost}P en ${leader.played} partidos, con +${gap} pts sobre ${second.name}.`
          : `Comparte la cima en puntos (${leader.points}) junto a ${second.name} en ${leader.played} partidos.`,
      publishedAtLabel: "Jornada vigente",
      badge: `1.º · ${leader.points} pts`,
      team: {
        slug: leaderSlug,
        name: leader.name,
        logoUrl: leader.logoUrl,
      },
      href: canonicalTeamHref(league, leaderSlug),
      ctaLabel: `Ver perfil de ${leader.shortName || leader.name}`,
    });
  }

  for (const g of leagueGames) {
    if (items.length >= 8) break;
    const intelUnlocked = g.status === "FT" || isPreGameIntelUnlocked(g, viewerRole);
    if (intelUnlocked && g.preGame.absences.length > 0 && g.status !== "FT") {
      const sample = g.preGame.absences
        .slice(0, 2)
        .map((a) => `${a.player} (${a.status}${a.impactNote ? ` · ${a.impactNote}` : ""})`)
        .join("; ");
      items.push({
        id: `${league}-fb-abs-${g.id}`,
        category: "lesiones",
        categoryLabel: "Parte médico",
        title: `Disponibilidad rumbo a ${g.home.shortName} vs ${g.away.shortName}`,
        summary: sample,
        publishedAtLabel: `${shortDateLabel(g.dayId)} · ${g.kickoffLocal}`,
        badge: `${g.preGame.absences.length} reportes`,
        team: {
          slug: g.home.slug,
          name: g.home.name,
          logoUrl: g.home.logoUrl,
        },
        href: canonicalGameHref(league, g),
        ctaLabel: "Ver partido",
      });
    } else if (intelUnlocked && g.status !== "FT" && g.preGame.cortexSynthesis) {
      items.push({
        id: `${league}-fb-ana-${g.id}`,
        category: "analisis",
        categoryLabel: "Claves del modelo",
        title: `${g.home.name} vs ${g.away.name} (${shortDateLabel(g.dayId)} · ${g.kickoffLocal})`,
        summary: g.preGame.cortexSynthesis,
        publishedAtLabel: `${shortDateLabel(g.dayId)} · ${g.kickoffLocal}`,
        badge: g.round,
        team: {
          slug: g.home.slug,
          name: g.home.name,
          logoUrl: g.home.logoUrl,
        },
        href: canonicalGameHref(league, g),
        ctaLabel: "Ver análisis y picks",
      });
    } else if (g.status === "FT" && g.score) {
      items.push({
        id: `${league}-fb-ft-${g.id}`,
        category: "resultados",
        categoryLabel: "Resultado verificado FT",
        title: `${g.home.shortName} ${g.score.home} – ${g.score.away} ${g.away.shortName}`,
        summary: `Marcador oficial cerrado en ${g.venue || leagueSummary.label}.`,
        publishedAtLabel: `${shortDateLabel(g.dayId)} · ${g.kickoffLocal}`,
        badge: "Final FT",
        team: {
          slug: g.score.away > g.score.home ? g.away.slug : g.home.slug,
          name: g.score.away > g.score.home ? g.away.name : g.home.name,
          logoUrl: g.score.away > g.score.home ? g.away.logoUrl : g.home.logoUrl,
        },
        href: canonicalGameHref(league, g),
        ctaLabel: "Ver resultado",
      });
    }
  }

  return items;
}

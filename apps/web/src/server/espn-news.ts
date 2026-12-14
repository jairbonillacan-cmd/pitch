import { createHmac } from "node:crypto";
import {
  assertOpaqueResourceId,
  canonicalGameHref,
  canonicalTeamHref,
  parseOpaqueResourceId,
  type LeagueSnapshot,
  type OpaqueResourceId,
} from "@pitchlab/contracts";
import {
  getBzzoiroTeamEmblemUrl,
  getOfficialEspnTeamLogoUrl,
} from "@pitchlab/sports-assets";
import type {
  LeagueNewsArticleSummary,
  LeagueNewsCategory,
  LeagueNewsItem,
} from "@pitchlab/ui/types";
import { logSecurityEvent } from "./safe-logger";
import type { ProductLeague } from "./snapshots";

const ESPN_NEWS_SLUGS: Readonly<
  Partial<Record<ProductLeague, { sportPath: string; slug: string }>>
> = {
  "liga-mx": { sportPath: "soccer", slug: "mex.1" },
  "premier-league": { sportPath: "soccer", slug: "eng.1" },
  laliga: { sportPath: "soccer", slug: "esp.1" },
  bundesliga: { sportPath: "soccer", slug: "ger.1" },
  "serie-a": { sportPath: "soccer", slug: "ita.1" },
  "ligue-1": { sportPath: "soccer", slug: "fra.1" },
  nfl: { sportPath: "football", slug: "nfl" },
  nba: { sportPath: "basketball", slug: "nba" },
  nhl: { sportPath: "hockey", slug: "nhl" },
  mlb: { sportPath: "baseball", slug: "mlb" },
  mls: { sportPath: "soccer", slug: "usa.1" },
  "concacaf-champions": { sportPath: "soccer", slug: "concacaf.champions" },
  "leagues-cup": { sportPath: "soccer", slug: "concacaf.leagues.cup" },
  "champions-league": { sportPath: "soccer", slug: "uefa.champions" },
  "europa-league": { sportPath: "soccer", slug: "uefa.europa" },
  "conference-league": { sportPath: "soccer", slug: "uefa.europa.conf" },
  "uefa-super-cup": { sportPath: "soccer", slug: "uefa.super_cup" },
  libertadores: { sportPath: "soccer", slug: "conmebol.libertadores" },
  sudamericana: { sportPath: "soccer", slug: "conmebol.sudamericana" },
  "caf-champions": { sportPath: "soccer", slug: "caf.champions" },
  "liga-argentina": { sportPath: "soccer", slug: "arg.1" },
  brasileirao: { sportPath: "soccer", slug: "bra.1" },
  "brasileirao-b": { sportPath: "soccer", slug: "bra.2" },
  "copa-do-brasil": { sportPath: "soccer", slug: "bra.copa_do_brazil" },
  "primera-a-colombia": { sportPath: "soccer", slug: "col.1" },
  "copa-colombia": { sportPath: "soccer", slug: "col.copa" },
  "primera-chile": { sportPath: "soccer", slug: "chi.1" },
  "ligapro-ecuador": { sportPath: "soccer", slug: "ecu.1" },
  "liga-1-peru": { sportPath: "soccer", slug: "per.1" },
  championship: { sportPath: "soccer", slug: "eng.2" },
  "fa-cup": { sportPath: "soccer", slug: "eng.fa" },
  "carabao-cup": { sportPath: "soccer", slug: "eng.league_cup" },
  "segunda-espana": { sportPath: "soccer", slug: "esp.2" },
  "copa-del-rey": { sportPath: "soccer", slug: "esp.copa_del_rey" },
  "liga-f": { sportPath: "soccer", slug: "esp.w.1" },
  "bundesliga-2": { sportPath: "soccer", slug: "ger.2" },
  "dfb-pokal": { sportPath: "soccer", slug: "ger.dfb_pokal" },
  "serie-b": { sportPath: "soccer", slug: "ita.2" },
  "coppa-italia": { sportPath: "soccer", slug: "ita.coppa_italia" },
  "ligue-2": { sportPath: "soccer", slug: "fra.2" },
  "coupe-de-france": { sportPath: "soccer", slug: "fra.coupe_de_france" },
  eredivisie: { sportPath: "soccer", slug: "ned.1" },
  "liga-portugal": { sportPath: "soccer", slug: "por.1" },
  "pro-league-belgica": { sportPath: "soccer", slug: "bel.1" },
  "super-lig": { sportPath: "soccer", slug: "tur.1" },
  "saudi-pro-league": { sportPath: "soccer", slug: "ksa.1" },
  "j1-league": { sportPath: "soccer", slug: "jpn.1" },
  "concacaf-nations": { sportPath: "soccer", slug: "concacaf.nations.league" },
  "uefa-nations": { sportPath: "soccer", slug: "uefa.nations" },
  amistosos: { sportPath: "soccer", slug: "fifa.friendly" },
  "copa-del-mundo": { sportPath: "soccer", slug: "fifa.world" },
  eliminatorias: { sportPath: "soccer", slug: "fifa.world" },
  "copa-america": { sportPath: "soccer", slug: "conmebol.america" },
  eurocopa: { sportPath: "soccer", slug: "uefa.euro" },
  "copa-oro": { sportPath: "soccer", slug: "concacaf.gold" },
  "copa-africana": { sportPath: "soccer", slug: "caf.nations" },
  "copa-asiatica": { sportPath: "soccer", slug: "afc.asian.cup" },
};

const NEWS_CACHE_TTL_MS = 10 * 60 * 1000;
const NEWS_STALE_TTL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4_000;
export const LEAGUE_NEWS_SSR_MAX_WAIT_MS = 160;
const OPAQUE_NEWS_ID_RE = /^n_[A-Za-z0-9_-]{16}$/;

function newsOpaqueSecret(): string {
  const explicit = process.env.NEWS_OPAQUE_SECRET?.trim();
  if (explicit) return explicit;
  const authSecret = process.env.BETTER_AUTH_SECRET?.trim();
  if (authSecret) return authSecret;
  return "pl-news";
}

export function opaqueNewsId(league: ProductLeague, rawId: string): OpaqueResourceId {
  const secret = newsOpaqueSecret();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const input = attempt === 0 ? `${league}:${rawId}` : `${league}:${rawId}:${attempt}`;
    const digest = createHmac("sha256", secret)
      .update(input)
      .digest()
      .subarray(0, 12)
      .toString("base64url");
    const candidate = `n_${digest}`;
    const parsed = parseOpaqueResourceId(candidate);
    if (parsed && OPAQUE_NEWS_ID_RE.test(parsed)) {
      return parsed;
    }
  }
  return assertOpaqueResourceId(`n_${"0".repeat(16)}`, "newsOpaqueId");
}

export function parseOpaqueNewsId(raw: unknown): OpaqueResourceId | null {
  const parsed = parseOpaqueResourceId(raw);
  if (!parsed || !OPAQUE_NEWS_ID_RE.test(parsed)) {
    return null;
  }
  return parsed;
}

export interface ParsedEspnArticle {
  id: string;
  type: string;
  headline: string;
  description: string;
  imageCaption?: string;
  publishedIso: string | undefined;
  byline: string | undefined;
  webUrl: string | undefined;
  teamTags: string[];
  athleteTags: string[];
  topicTags: string[];
  leagueTags: string[];
}

interface LeagueCacheEntry {
  fetchedAtMs: number;
  articles: ParsedEspnArticle[];
  articlesByOpaqueId: Map<OpaqueResourceId, ParsedEspnArticle>;
  urlsByOpaqueId: Map<OpaqueResourceId, string>;
}

interface OpaqueIndexEntry {
  league: ProductLeague;
  rawId: string;
  fetchedAtMs: number;
}

interface SummaryCacheEntry {
  fetchedAtMs: number;
  summary: LeagueNewsArticleSummary;
}

interface NewsCacheStore {
  entries: Map<ProductLeague, LeagueCacheEntry>;
  retryAt: Map<ProductLeague, number>;
  inflight: Map<ProductLeague, Promise<LeagueCacheEntry | null>>;
  summaries: Map<string, SummaryCacheEntry>;
  opaqueIndex: Map<OpaqueResourceId, OpaqueIndexEntry>;
}

declare global {
  var __pitchlabEspnNewsCache_v4: NewsCacheStore | undefined;
}

function getCacheStore(): NewsCacheStore {
  if (!globalThis.__pitchlabEspnNewsCache_v4) {
    globalThis.__pitchlabEspnNewsCache_v4 = {
      entries: new Map(),
      retryAt: new Map(),
      inflight: new Map(),
      summaries: new Map(),
      opaqueIndex: new Map(),
    };
  }
  return globalThis.__pitchlabEspnNewsCache_v4;
}

export function lookupLeagueForOpaqueNewsId(
  opaqueId: OpaqueResourceId,
  nowMs: number = Date.now(),
): ProductLeague | null {
  const store = getCacheStore();
  const hit = store.opaqueIndex.get(opaqueId);
  if (!hit) return null;
  if (nowMs - hit.fetchedAtMs >= NEWS_CACHE_TTL_MS) {
    store.opaqueIndex.delete(opaqueId);
    return null;
  }
  return hit.league;
}

const FORBIDDEN_COPY_RE =
  /\b(dixon-coles|poisson|lightgbm|platt|pitágoras|log5|nflverse|openfootball|api-football|api-sports|bzzoiro|sofascore|sportmonks|espncdn|flagcdn|polymarket|kalshi|understat|espn)\b/i;

function cleanText(text: string): string {
  return text.replace(/^VIDEO:\s*/i, "").replace(/\s{2,}/g, " ").trim();
}

function sanitizeHeadline(text: string): string {
  return cleanText(text.replace(new RegExp(FORBIDDEN_COPY_RE.source, "gi"), ""))
    .replace(/\s+([,.:;])/g, "$1");
}

function sanitizeDescription(text: string): string {
  return cleanText(text)
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !FORBIDDEN_COPY_RE.test(sentence))
    .join(" ")
    .trim();
}

export function isValidEspnArticleUrl(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === "https:" &&
      /^(?:[a-z0-9-]+\.)*espn\.com(?:\.[a-z]{2})?$/i.test(parsed.hostname)
    );
  } catch (err) {
    void err;
    return false;
  }
}

interface RawCategory {
  type?: unknown;
  description?: unknown;
  slug?: unknown;
}

const asString = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim().length > 0 ? value : undefined;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseEspnArticlesPayload(payload: unknown): ParsedEspnArticle[] {
  if (!isRecord(payload) || !Array.isArray(payload.articles)) return [];

  const parsed: ParsedEspnArticle[] = [];
  for (const raw of payload.articles as unknown[]) {
    if (!isRecord(raw)) continue;
    const idRaw = raw.id;
    const id =
      typeof idRaw === "number" && Number.isInteger(idRaw) && idRaw > 0
        ? String(idRaw)
        : typeof idRaw === "string" && /^\d{1,20}$/.test(idRaw)
          ? idRaw
          : null;
    const headline = asString(raw.headline);
    if (!id || !headline || headline.length < 4) continue;

    const cats: RawCategory[] = Array.isArray(raw.categories)
      ? (raw.categories as unknown[]).filter(isRecord)
      : [];
    const teamTags: string[] = [];
    const athleteTags: string[] = [];
    const topicTags: string[] = [];
    const leagueTags: string[] = [];
    for (const c of cats) {
      const description = asString(c.description);
      const slug = asString(c.slug);
      if (c.type === "team" && description) teamTags.push(description);
      else if (c.type === "athlete" && description) athleteTags.push(description);
      else if (c.type === "topic" && (description || slug)) {
        topicTags.push((description ?? slug ?? "").toLowerCase());
      } else if (c.type === "league" && description) leagueTags.push(description);
    }

    const images = Array.isArray(raw.images)
      ? (raw.images as unknown[]).filter(isRecord)
      : [];
    const rawCaption = asString(images[0]?.caption);
    const cleanedCaption = rawCaption
      ? sanitizeDescription(rawCaption.replace(/<[^>]+>/g, " "))
      : "";

    const links = isRecord(raw.links) ? raw.links : undefined;
    const web = links && isRecord(links.web) ? links.web : undefined;
    const webHref = asString(web?.href);

    parsed.push({
      id,
      type: asString(raw.type) ?? "dStory",
      headline: sanitizeHeadline(headline),
      description: sanitizeDescription(asString(raw.description) ?? ""),
      ...(cleanedCaption ? { imageCaption: cleanedCaption } : {}),
      publishedIso: asString(raw.published),
      byline: asString(raw.byline) ? sanitizeHeadline(asString(raw.byline)!) : undefined,
      webUrl: isValidEspnArticleUrl(webHref) ? webHref : undefined,
      teamTags,
      athleteTags,
      topicTags,
      leagueTags,
    });
  }
  return parsed;
}

export type NewsFetcher = (url: string) => Promise<unknown>;

const defaultFetcher: NewsFetcher = async (url) => {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    cache: "no-store",
    redirect: "error",
  });
  if (!res.ok) {
    throw new Error(`News feed HTTP ${res.status}`);
  }
  return res.json();
};

function pruneExpiredOpaqueIndex(store: NewsCacheStore, nowMs: number): void {
  for (const [key, entry] of store.opaqueIndex) {
    if (nowMs - entry.fetchedAtMs >= NEWS_CACHE_TTL_MS) {
      store.opaqueIndex.delete(key);
    }
  }
}

async function loadOrRefreshFeed(
  league: ProductLeague,
  fetcher: NewsFetcher = defaultFetcher,
  nowMs: number = Date.now(),
): Promise<LeagueCacheEntry | null> {
  if (fetcher === defaultFetcher && process.env.PITCHLAB_OFFLINE === "1") {
    return null;
  }

  const store = getCacheStore();
  const cached = store.entries.get(league);
  if (cached && nowMs - cached.fetchedAtMs < NEWS_CACHE_TTL_MS) {
    return cached;
  }

  if ((store.retryAt.get(league) ?? 0) > nowMs) return null;
  const pending = store.inflight.get(league);
  if (pending) return pending;

  const target = ESPN_NEWS_SLUGS[league];
  if (!target) return null;
  const url = `https://site.api.espn.com/apis/site/v2/sports/${target.sportPath}/${target.slug}/news?lang=es&region=mx&limit=18`;

  const promise = (async (): Promise<LeagueCacheEntry | null> => {
    try {
      const payload = await fetcher(url);
      const articles = parseEspnArticlesPayload(payload);
      const fetchedAtMs = nowMs;
      const articlesByOpaqueId = new Map<OpaqueResourceId, ParsedEspnArticle>();
      const urlsByOpaqueId = new Map<OpaqueResourceId, string>();
      pruneExpiredOpaqueIndex(store, fetchedAtMs);
      for (const art of articles) {
        const opaqueId = opaqueNewsId(league, art.id);
        articlesByOpaqueId.set(opaqueId, art);
        if (art.webUrl) urlsByOpaqueId.set(opaqueId, art.webUrl);
        store.opaqueIndex.set(opaqueId, { league, rawId: art.id, fetchedAtMs });
      }
      const next: LeagueCacheEntry = {
        fetchedAtMs,
        articles,
        articlesByOpaqueId,
        urlsByOpaqueId,
      };
      store.retryAt.delete(league);
      store.entries.set(league, next);
      return next;
    } catch (err) {
      const denied = err instanceof Error && /\b(401|403|429)\b/.test(err.message);
      const timeout = err instanceof Error && err.name === "TimeoutError";
      store.retryAt.set(league, nowMs + (denied ? 60_000 : 15_000));
      if (!cached || nowMs - cached.fetchedAtMs >= NEWS_STALE_TTL_MS) {
        store.entries.delete(league);
      }
      logSecurityEvent("warn", "news_feed_fetch_failed", {
        league, reason: denied ? "denied" : timeout ? "timeout" : "unavailable",
        ageMs: cached ? nowMs - cached.fetchedAtMs : null,
      });
      return null;
    } finally {
      store.inflight.delete(league);
    }
  })();

  store.inflight.set(league, promise);
  return promise;
}

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function classifyEspnArticle(article: ParsedEspnArticle): {
  category: LeagueNewsCategory;
  categoryLabel: string;
} {
  const text = `${article.headline} ${article.description}`;
  if (
    /\b(lesi[oó]n|baja|fractura|duda|fuera|conmoci[oó]n|operaci[oó]n|cirug[ií]a|tobillo|rodilla|desgarro|m[eé]dic|part[ea] m[eé]dico|temen)\b/i.test(
      text,
    )
  ) {
    return { category: "lesiones", categoryLabel: "Parte médico" };
  }
  if (
    /\b(fichaje|fichajes|refuerzo|traspaso|contrato|oferta|vacante|mira|busca a|descarta salir|dt\b|t[eé]cnico|firm[oó])\b/i.test(
      text,
    )
  ) {
    return { category: "mercado", categoryLabel: "Mercado y fichajes" };
  }
  if (
    /\b(victoria|triunfo|derrota|aplasta|gan[oó]|ganan|empat[oó]|empad?taron|racha|paliza|festej|gole[aó]|remont|rompe su racha)\b/i.test(
      text,
    ) ||
    /Recap/i.test(article.type)
  ) {
    return { category: "resultados", categoryLabel: "Crónica y resultados" };
  }
  if (
    /\b(crisis|panorama|liguilla|claves|r[eé]cord|hitos|explicada|retos|semifinales)\b/i.test(
      text,
    )
  ) {
    return { category: "analisis", categoryLabel: "Panorama y claves" };
  }
  return { category: "jornada", categoryLabel: "Actualidad" };
}

interface SnapshotTeamCandidate {
  slug: string;
  name: string;
  shortName: string;
  aliases: string[];
  aliasPatterns: readonly RegExp[];
  gameId?: string;
}

const snapshotTeamCandidatesCache = new WeakMap<
  LeagueSnapshot,
  readonly SnapshotTeamCandidate[]
>();

function getSnapshotTeamCandidates(snapshot: LeagueSnapshot): readonly SnapshotTeamCandidate[] {
  const cached = snapshotTeamCandidatesCache.get(snapshot);
  if (cached) return cached;

  const bySlug = new Map<string, SnapshotTeamCandidate>();
  const slugOf = (id: string) => (id.includes(".") ? id.split(".").slice(1).join(".") : id);

  const registerTeam = (id: string, name: string, shortName: string | undefined, gameId?: string) => {
    const slug = slugOf(id);
    const existing = bySlug.get(slug);
    if (!existing) {
      const normFull = normalize(name);
      const normShort = normalize(shortName || name);
      const normSlug = normalize(slug.replace(/-/g, " "));
      const aliases = [...new Set([normFull, normShort, normSlug].filter((a) => a.length >= 4))];
      const aliasPatterns = aliases
        .filter((alias) => alias.length >= 5)
        .map((alias) => new RegExp(`\\b${alias}\\b`));
      bySlug.set(slug, {
        slug,
        name,
        shortName: shortName || name,
        aliases,
        aliasPatterns,
        gameId,
      });
    } else if (!existing.gameId && gameId) {
      existing.gameId = gameId;
    }
  };

  for (const g of snapshot.games) {
    const preferredGame = g.status !== "final" ? g.id : undefined;
    registerTeam(g.home.id, g.home.name, g.home.shortName, preferredGame ?? g.id);
    registerTeam(g.away.id, g.away.name, g.away.shortName, preferredGame ?? g.id);
  }
  for (const row of snapshot.standings ?? []) {
    registerTeam(row.teamId, row.name, row.shortName);
  }

  const list = Array.from(bySlug.values());
  snapshotTeamCandidatesCache.set(snapshot, list);
  return list;
}

function matchTeamInSnapshot(
  league: ProductLeague,
  article: ParsedEspnArticle,
  snapshot: LeagueSnapshot | null,
): {
  slug: string;
  name: string;
  logoUrl?: string;
  gameId?: string;
} | null {
  if (!snapshot) return null;

  const candidates = getSnapshotTeamCandidates(snapshot);
  const tagsNorm = article.teamTags.map(normalize);
  const textNorm = normalize(article.headline);

  for (const cand of candidates) {
    for (const tag of tagsNorm) {
      if (
        cand.aliases.some(
          (alias) => tag === alias || tag.includes(alias) || alias.includes(tag),
        )
      ) {
        return {
          slug: cand.slug,
          name: cand.name,
          logoUrl:
            getBzzoiroTeamEmblemUrl(league, cand.slug) ??
            getOfficialEspnTeamLogoUrl(league, cand.slug) ??
            undefined,
          gameId: cand.gameId,
        };
      }
    }
  }

  for (const cand of candidates) {
    if (cand.aliasPatterns.some((pattern) => pattern.test(textNorm))) {
      return {
        slug: cand.slug,
        name: cand.name,
        logoUrl:
          getBzzoiroTeamEmblemUrl(league, cand.slug) ??
          getOfficialEspnTeamLogoUrl(league, cand.slug) ??
          undefined,
        gameId: cand.gameId,
      };
    }
  }

  return null;
}

function isEvergreenOrNoise(league: ProductLeague, article: ParsedEspnArticle): boolean {
  if (/retro|sb xxiii|touchdown de jerry rice/i.test(article.headline)) return true;
  if (
    league === "liga-mx" &&
    (/liga femenil/i.test(article.headline) ||
      article.leagueTags.some((l) => /femenil/i.test(l)) ||
      article.topicTags.includes("espnw"))
  ) {
    return true;
  }
  return false;
}

const DATE_SHORT_MX = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  weekday: "short",
  day: "numeric",
  month: "short",
});

const TIME_SHORT_MX = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function formatNewsDateEs(iso: string | undefined): string {
  if (!iso) return "Reciente";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "Reciente";
  return `${DATE_SHORT_MX.format(ms)} · ${TIME_SHORT_MX.format(ms)}`;
}

export function buildNewsItemsFromEspn(
  league: ProductLeague,
  articles: readonly ParsedEspnArticle[],
  snapshot: LeagueSnapshot | null,
): LeagueNewsItem[] {
  const sorted = [...articles].sort((a, b) => {
    const storyRank = (x: ParsedEspnArticle) => (x.type === "Media" ? 1 : 0);
    if (storyRank(a) !== storyRank(b)) return storyRank(a) - storyRank(b);
    return (Date.parse(b.publishedIso ?? "") || 0) - (Date.parse(a.publishedIso ?? "") || 0);
  });

  const nonNoise = sorted.filter((a) => !isEvergreenOrNoise(league, a));
  const pool = nonNoise.length >= 4 ? nonNoise : sorted;

  const seenHeadlines = new Set<string>();
  const gamesById = snapshot ? new Map(snapshot.games.map((g) => [String(g.id), g])) : null;
  const out: LeagueNewsItem[] = [];

  for (const art of pool) {
    const key = normalize(art.headline).slice(0, 56);
    if (!key || seenHeadlines.has(key)) continue;
    seenHeadlines.add(key);

    const opaqueId = opaqueNewsId(league, art.id);
    const { category, categoryLabel } = classifyEspnArticle(art);
    const matchedTeam = matchTeamInSnapshot(league, art, snapshot);

    const matchedGame =
      matchedTeam?.gameId && gamesById
        ? gamesById.get(matchedTeam.gameId)
        : undefined;
    const href = matchedGame
      ? canonicalGameHref(league, {
          id: matchedGame.id,
          home: {
            slug: matchedGame.home.id,
            name: matchedGame.home.name,
            shortName: matchedGame.home.shortName,
          },
          away: {
            slug: matchedGame.away.id,
            name: matchedGame.away.name,
            shortName: matchedGame.away.shortName,
          },
        })
      : matchedTeam?.slug
        ? canonicalTeamHref(league, matchedTeam.slug)
        : undefined;
    const ctaLabel = matchedTeam?.gameId
      ? "Ver partido y picks"
      : matchedTeam?.slug
        ? `Ver ${matchedTeam.name}`
        : undefined;

    const summaryHighlights = [...new Set([...art.teamTags, ...art.athleteTags])]
      .map(sanitizeHeadline)
      .filter((tag) => tag.length > 0 && !FORBIDDEN_COPY_RE.test(tag))
      .slice(0, 4);

    out.push({
      id: opaqueId,
      category,
      categoryLabel,
      title: art.headline,
      summary:
        art.description ||
        art.imageCaption ||
        "Nota actualizada de la jornada y contexto de los equipos.",
      publishedAtLabel: formatNewsDateEs(art.publishedIso),
      badge: art.byline ? art.byline.slice(0, 26) : "Última hora",
      team: matchedTeam
        ? {
            slug: matchedTeam.slug,
            name: matchedTeam.name,
            logoUrl: matchedTeam.logoUrl,
          }
        : undefined,
      href,
      ctaLabel,
      summaryHref: `/api/news/article?league=${encodeURIComponent(league)}&id=${encodeURIComponent(opaqueId)}`,
      readMoreLabel: "Leer nota",
      ...(summaryHighlights.length > 0 ? { summaryHighlights } : {}),
    });

    if (out.length >= 10) break;
  }

  return out;
}

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  quot: "\"",
  apos: "'",
  lt: "<",
  gt: ">",
  aacute: "á",
  eacute: "é",
  iacute: "í",
  oacute: "ó",
  uacute: "ú",
  ntilde: "ñ",
  uuml: "ü",
  Aacute: "Á",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Uacute: "Ú",
  Ntilde: "Ñ",
  Uuml: "Ü",
  ldquo: "«",
  rdquo: "»",
  lsquo: "'",
  rsquo: "'",
  ndash: "–",
  mdash: "—",
  iexcl: "¡",
  iquest: "¿",
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => NAMED_ENTITIES[name] ?? full);
}

const BOILERPLATE_PARA_RE =
  /^(?:informaci[oó]n de .+ fue utilizada|con informaci[oó]n de |lee tambi[eé]n\b|ver m[aá]s\b|nota relacionada\b|suscr[ií]bete\b|descarga la app\b)/i;

export function extractSummaryParagraphsFromStoryHtml(
  storyHtml: string,
  existingLead?: string,
): string[] {
  if (!storyHtml || typeof storyHtml !== "string") return [];
  const plain = decodeHtmlEntities(
    storyHtml
      .replace(/<(script|style|blockquote|figure|figcaption|aside)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<(?:inline|photo|video|related)\d*[^>]*\/?>/gi, " ")
      .replace(/<\/?(?:a|b|strong|i|em|span|u|small|sup|sub)\b[^>]*>/gi, "")
      .replace(/<\/?(?:p|h[1-6]|li|div|section|br)\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  );

  const leadNorm = existingLead ? normalize(existingLead) : "";
  const paragraphs: string[] = [];
  let totalChars = 0;

  for (const rawLine of plain.split(/\n+/)) {
    const clean = sanitizeDescription(
      rawLine
        .replace(/\s+/g, " ")
        .replace(/\s+([,.;:!?])/g, "$1")
        .trim(),
    );
    if (!clean || clean.length < 24 || BOILERPLATE_PARA_RE.test(clean)) continue;

    const lineNorm = normalize(clean);
    if (leadNorm && lineNorm === leadNorm) continue;

    if (paragraphs.length > 0 && totalChars + clean.length > 1100) break;
    paragraphs.push(clean);
    totalChars += clean.length;
    if (paragraphs.length >= 4) break;
  }

  return paragraphs;
}

export async function fetchEspnLeagueNews(
  league: ProductLeague,
  snapshot: LeagueSnapshot | null,
  fetcher?: NewsFetcher,
  options?: {
    readonly maxWaitMs?: number;
    readonly nowMs?: number;
  },
): Promise<LeagueNewsItem[]> {
  const nowMs = options?.nowMs ?? Date.now();
  const maxWaitMs = options?.maxWaitMs;
  const hasWaitBudget =
    typeof maxWaitMs === "number" && Number.isFinite(maxWaitMs) && maxWaitMs >= 0;

  if (hasWaitBudget) {
    if (!fetcher && process.env.PITCHLAB_OFFLINE === "1") {
      return [];
    }
    const store = getCacheStore();
    const cached = store.entries.get(league);
    if (cached) {
      const ageMs = nowMs - cached.fetchedAtMs;
      if (ageMs < NEWS_CACHE_TTL_MS) {
        return cached.articles.length > 0
          ? buildNewsItemsFromEspn(league, cached.articles, snapshot)
          : [];
      }
      if (ageMs < NEWS_STALE_TTL_MS) {
        void loadOrRefreshFeed(league, fetcher ?? defaultFetcher, nowMs).catch(() => null);
        return cached.articles.length > 0
          ? buildNewsItemsFromEspn(league, cached.articles, snapshot)
          : [];
      }
    }
    if ((store.retryAt.get(league) ?? 0) > nowMs) {
      return [];
    }
    const refreshPromise = loadOrRefreshFeed(league, fetcher ?? defaultFetcher, nowMs);
    void refreshPromise.catch(() => null);
    if (maxWaitMs === 0) {
      return [];
    }
    let timeoutHandle: ReturnType<typeof setTimeout> | null = null;
    const entry = await Promise.race<LeagueCacheEntry | null>([
      refreshPromise,
      new Promise<null>((resolve) => {
        timeoutHandle = setTimeout(() => resolve(null), maxWaitMs);
        if (
          typeof timeoutHandle === "object" &&
          timeoutHandle !== null &&
          "unref" in timeoutHandle &&
          typeof timeoutHandle.unref === "function"
        ) {
          timeoutHandle.unref();
        }
      }),
    ]);
    if (timeoutHandle !== null) {
      clearTimeout(timeoutHandle);
    }
    if (!entry || entry.articles.length === 0) return [];
    return buildNewsItemsFromEspn(league, entry.articles, snapshot);
  }

  const entry = await loadOrRefreshFeed(league, fetcher, nowMs);
  if (!entry || entry.articles.length === 0) return [];
  return buildNewsItemsFromEspn(league, entry.articles, snapshot);
}

export async function resolveVerifiedNewsArticleSummary(
  league: ProductLeague,
  articleId: string,
  options?: {
    feedFetcher?: NewsFetcher;
    storyFetcher?: NewsFetcher;
    nowMs?: number;
  },
): Promise<LeagueNewsArticleSummary | null> {
  const opaqueId = parseOpaqueNewsId(articleId);
  if (!opaqueId) return null;

  const nowMs = options?.nowMs ?? Date.now();
  const store = getCacheStore();
  const cacheKey = `${league}:${opaqueId}`;
  const cachedSummary = store.summaries.get(cacheKey);
  if (cachedSummary && nowMs - cachedSummary.fetchedAtMs < NEWS_CACHE_TTL_MS) {
    return cachedSummary.summary;
  }

  let entry: LeagueCacheEntry | null | undefined = store.entries.get(league);
  if (!entry || nowMs - entry.fetchedAtMs >= NEWS_CACHE_TTL_MS || !entry.articlesByOpaqueId.has(opaqueId)) {
    entry = await loadOrRefreshFeed(league, options?.feedFetcher, nowMs);
  }
  const baseArticle = entry?.articlesByOpaqueId.get(opaqueId);
  if (!baseArticle) return null;

  const storyUrl = `https://now.core.api.espn.com/v1/sports/news/${encodeURIComponent(baseArticle.id)}?lang=es&region=mx`;
  let storyHtml = "";
  let storyDescription = baseArticle.description;
  let storyHeadline = baseArticle.headline;
  let storyCaption = baseArticle.imageCaption ?? "";
  let storyByline = baseArticle.byline;
  const tagPool = [...baseArticle.teamTags, ...baseArticle.athleteTags];

  try {
    const fetcher = options?.storyFetcher ?? defaultFetcher;
    const rawPayload = await fetcher(storyUrl);
    if (isRecord(rawPayload)) {
      const container = Array.isArray(rawPayload.headlines)
        ? (rawPayload.headlines[0] as unknown)
        : Array.isArray(rawPayload.articles)
          ? (rawPayload.articles[0] as unknown)
          : rawPayload;
      if (isRecord(container)) {
        const hl = asString(container.headline);
        if (hl) storyHeadline = sanitizeHeadline(hl);
        const desc = asString(container.description);
        if (desc) storyDescription = sanitizeDescription(desc);
        const by = asString(container.byline);
        if (by) {
          const cleanBy = sanitizeHeadline(by);
          if (cleanBy) storyByline = cleanBy;
        }
        const storyStr = asString(container.story);
        if (storyStr) storyHtml = storyStr;
        if (Array.isArray(container.images) && isRecord(container.images[0])) {
          const cap = asString(container.images[0].caption);
          if (cap) {
            storyCaption = sanitizeDescription(cap.replace(/<[^>]+>/g, " "));
          }
        }
        if (Array.isArray(container.categories)) {
          for (const c of container.categories) {
            if (
              isRecord(c) &&
              (c.type === "team" || c.type === "athlete") &&
              typeof c.description === "string" &&
              c.description.trim()
            ) {
              tagPool.push(c.description.trim());
            }
          }
        }
      }
    }
  } catch (err) {
    logSecurityEvent("warn", "news_summary_enrich_failed", { league, opaqueId, error: err });
  }

  const lead =
    storyDescription ||
    storyCaption ||
    "Resumen de la jornada y contexto de los protagonistas.";
  const paragraphs = extractSummaryParagraphsFromStoryHtml(storyHtml, lead);
  if (paragraphs.length === 0 && storyCaption && normalize(storyCaption) !== normalize(lead)) {
    paragraphs.push(storyCaption);
  }

  const { categoryLabel } = classifyEspnArticle(baseArticle);
  const keyPoints = [...new Set(tagPool)]
    .map(sanitizeHeadline)
    .filter((tag) => tag.length > 0 && !FORBIDDEN_COPY_RE.test(tag))
    .slice(0, 5);

  const summary: LeagueNewsArticleSummary = {
    id: opaqueId,
    title: storyHeadline,
    lead,
    paragraphs,
    keyPoints,
    publishedAtLabel: formatNewsDateEs(baseArticle.publishedIso),
    ...(storyByline ? { byline: storyByline } : {}),
    categoryLabel,
  };

  store.summaries.set(cacheKey, { fetchedAtMs: nowMs, summary });
  return summary;
}
export function clearEspnNewsCacheForTest(): void {
  const store = getCacheStore();
  store.entries.clear();
  store.retryAt.clear();
  store.inflight.clear();
  store.summaries.clear();
  store.opaqueIndex.clear();
}

export interface UrlTeamLike {
  readonly slug?: string;
  readonly shortName?: string;
  readonly name: string;
}

export interface UrlGameLike {
  readonly id: string;
  readonly league?: string;
  readonly home: UrlTeamLike;
  readonly away: UrlTeamLike;
}

const SLUG_NOISE = new Set([
  "fc",
  "cf",
  "sc",
  "ac",
  "as",
  "cd",
  "ca",
  "ud",
  "sd",
  "rcd",
  "rc",
  "sv",
  "vfl",
  "vfb",
  "tsg",
  "club",
  "deportivo",
  "atletico",
  "real",
]);

export function opaqueShortCode(rawId: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < rawId.length; i += 1) {
    const ch = rawId.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((i + 1) * 31);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  const mixed = ((BigInt(h1) << 16n) ^ BigInt(h2)) & 0x7fffffffn;
  const base36 = (mixed % 2176782336n).toString(36).padStart(6, "0");
  return base36.slice(0, 6);
}

const URL_DIACRITICS_RE = /[\u0300-\u036f]/g;
const URL_NON_ALNUM_RE = /[^a-z0-9]+/g;
const URL_NON_ALNUM_DASH_RE = /[^a-z0-9-]+/g;
const URL_EDGE_DASH_RE = /^-+|-+$/g;
const URL_TRAILING_DASH_RE = /-+$/g;
const URL_SHORT_CODE_TAIL_RE = /-([a-z0-9]{6})$/;
const CLEAN_TEAM_SLUG_MEMO_MAX = 4_096;
const CLEAN_TEAM_SLUG_MEMO_MAX_LEN = 160;
const cleanTeamSlugMemo = new Map<string, string>();

function foldSlugAscii(raw: string): string {
  for (let i = 0; i < raw.length; i += 1) {
    if (raw.charCodeAt(i) > 0x7f) {
      return raw.normalize("NFD").replace(URL_DIACRITICS_RE, "").toLowerCase();
    }
  }
  return raw.toLowerCase();
}

function compactTeamSlugPart(team: UrlTeamLike): string {
  const raw = (team.slug?.includes(".") ? team.slug.split(".").slice(1).join("-") : team.slug) ||
    team.shortName ||
    team.name;
  const ascii = foldSlugAscii(raw)
    .replace(URL_NON_ALNUM_RE, "-")
    .replace(URL_EDGE_DASH_RE, "");
  const parts = ascii.split("-").filter(Boolean);
  const pruned = parts.length > 1 ? parts.filter((p) => !SLUG_NOISE.has(p)) : parts;
  const finalParts = pruned.length > 0 ? pruned : parts;
  const joined = finalParts.join("-").slice(0, 14).replace(URL_TRAILING_DASH_RE, "");
  return joined || "team";
}

export function cleanTeamRouteSlug(rawTeamSlugOrId: string): string {
  const cacheable = rawTeamSlugOrId.length <= CLEAN_TEAM_SLUG_MEMO_MAX_LEN;
  if (cacheable) {
    const cached = cleanTeamSlugMemo.get(rawTeamSlugOrId);
    if (cached !== undefined) {
      return cached;
    }
  }
  const trimmed = rawTeamSlugOrId.trim();
  const base = trimmed.includes(".") ? trimmed.split(".").slice(1).join("-") : trimmed;
  const cleaned = foldSlugAscii(base)
    .replace(URL_NON_ALNUM_DASH_RE, "-")
    .replace(URL_EDGE_DASH_RE, "");
  if (cacheable) {
    if (cleanTeamSlugMemo.size >= CLEAN_TEAM_SLUG_MEMO_MAX) {
      const oldest = cleanTeamSlugMemo.keys().next().value;
      if (oldest !== undefined) {
        cleanTeamSlugMemo.delete(oldest);
      }
    }
    cleanTeamSlugMemo.set(rawTeamSlugOrId, cleaned);
  }
  return cleaned;
}

export function canonicalGameSlug(game: UrlGameLike): string {
  const home = compactTeamSlugPart(game.home);
  const away = compactTeamSlugPart(game.away);
  const code = opaqueShortCode(game.id);
  return `${home}-vs-${away}-${code}`;
}

export function canonicalGameHref(league: string, game: UrlGameLike): string {
  return `/app/${encodeURIComponent(league)}/g/${canonicalGameSlug(game)}`;
}

export function canonicalTeamHref(league: string, teamSlugOrId: string): string {
  return `/app/${encodeURIComponent(league)}/t/${encodeURIComponent(cleanTeamRouteSlug(teamSlugOrId))}`;
}

export function canonicalPlayerHref(
  league: string,
  teamSlugOrId: string,
  playerSlug: string,
): string {
  return `${canonicalTeamHref(league, teamSlugOrId)}/p/${encodeURIComponent(playerSlug)}`;
}

export function resolveGameBySlugOrId<T extends UrlGameLike>(
  games: readonly T[],
  slugOrId: string,
): T | null {
  const needle = slugOrId.trim();
  if (!needle) return null;

  const exactId = games.find((g) => g.id === needle);
  if (exactId) return exactId;

  const lower = needle.toLowerCase();
  const exactSlug = games.find((g) => canonicalGameSlug(g) === lower);
  if (exactSlug) return exactSlug;

  const codeMatch = URL_SHORT_CODE_TAIL_RE.exec(lower);
  if (codeMatch) {
    const code = codeMatch[1]!;
    const byCode = games.filter((g) => opaqueShortCode(g.id) === code);
    if (byCode.length === 1) return byCode[0]!;
  }

  return null;
}

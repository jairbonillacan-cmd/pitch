import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  canonicalPlayerHref,
  canonicalTeamHref,
  isNationalCompetition,
} from "@pitchlab/contracts";
import { resolvePersonPhotoUrl } from "@pitchlab/sports-assets/client";
import { loadCachedLeagueSquads } from "./snapshot-sidecars";
import {
  getCachedFileMtimeMs,
  LEAGUE_LABELS,
  PRODUCT_LEAGUES,
  resolveSnapshotsRoot,
  type ProductLeague,
} from "./snapshots";

export interface PlayerSearchItem {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  jersey: string | null;
  positionGroup: "GK" | "DEF" | "MID" | "FWD";
  positionLabel: string;
  teamSlug: string;
  teamName: string;
  league: ProductLeague;
  leagueLabel: string;
  photoKey: string | null;
  fallbackPhotoKey: string | null;
  href: string;
  isNational: boolean;
  searchHaystack: string;
  searchName: string;
}

const ASCII_ONLY_RE = /^[\x00-\x7f]*$/;
const COMBINING_MARKS_RE = /[\u0300-\u036f]/g;
const NON_ALNUM_SPACE_RE = /[^a-z0-9\s]+/g;
const MULTI_SPACE_RE = /\s+/g;

function normSearch(raw: string): string {
  const folded = ASCII_ONLY_RE.test(raw)
    ? raw.toLowerCase()
    : raw.normalize("NFD").replace(COMBINING_MARKS_RE, "").toLowerCase();
  return folded.replace(NON_ALNUM_SPACE_RE, " ").replace(MULTI_SPACE_RE, " ").trim();
}

export interface TeamSearchItem {
  id: string;
  slug: string;
  name: string;
  league: ProductLeague;
  leagueLabel: string;
  href: string;
  isNational: boolean;
  searchName: string;
  searchHaystack: string;
}

interface SearchNgramIndex {
  readonly bigrams: Map<string, number[]>;
  readonly trigrams: Map<string, number[]>;
}

interface CachedSearchIndexes {
  readonly root: string;
  readonly stamp: string;
  readonly items: PlayerSearchItem[];
  readonly teams: TeamSearchItem[];
  readonly playerNgrams: SearchNgramIndex;
  readonly teamNgrams: SearchNgramIndex;
  readonly playersByLeague: Map<string, number[]>;
  readonly playersByLeagueTeam: Map<string, number[]>;
}

let cachedIndex: CachedSearchIndexes | null = null;
const byName = new Intl.Collator("es-MX");

function addNgramsForHaystack(
  haystack: string,
  idx: number,
  bigrams: Map<string, number[]>,
  trigrams: Map<string, number[]>,
): void {
  const seenBi = new Set<string>();
  const seenTri = new Set<string>();
  const words = haystack.split(" ");
  for (const word of words) {
    const len = word.length;
    if (len < 2) continue;
    for (let i = 0; i <= len - 2; i += 1) {
      const bi = word.slice(i, i + 2);
      if (!seenBi.has(bi)) {
        seenBi.add(bi);
        let list = bigrams.get(bi);
        if (!list) {
          list = [];
          bigrams.set(bi, list);
        }
        list.push(idx);
      }
    }
    for (let i = 0; i <= len - 3; i += 1) {
      const tri = word.slice(i, i + 3);
      if (!seenTri.has(tri)) {
        seenTri.add(tri);
        let list = trigrams.get(tri);
        if (!list) {
          list = [];
          trigrams.set(tri, list);
        }
        list.push(idx);
      }
    }
  }
}

function buildSearchNgramIndex<T extends { readonly searchHaystack: string }>(
  entries: readonly T[],
): SearchNgramIndex {
  const bigrams = new Map<string, number[]>();
  const trigrams = new Map<string, number[]>();
  for (let i = 0; i < entries.length; i += 1) {
    addNgramsForHaystack(entries[i]!.searchHaystack, i, bigrams, trigrams);
  }
  return { bigrams, trigrams };
}

function buildCachedSearchIndexes(
  root: string,
  stamp: string,
  items: PlayerSearchItem[],
  teams: TeamSearchItem[],
): CachedSearchIndexes {
  const playersByLeague = new Map<string, number[]>();
  const playersByLeagueTeam = new Map<string, number[]>();
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    let lgList = playersByLeague.get(item.league);
    if (!lgList) {
      lgList = [];
      playersByLeague.set(item.league, lgList);
    }
    lgList.push(i);
    const ltKey = `${item.league}|${item.teamSlug}`;
    let ltList = playersByLeagueTeam.get(ltKey);
    if (!ltList) {
      ltList = [];
      playersByLeagueTeam.set(ltKey, ltList);
    }
    ltList.push(i);
  }
  return {
    root,
    stamp,
    items,
    teams,
    playerNgrams: buildSearchNgramIndex(items),
    teamNgrams: buildSearchNgramIndex(teams),
    playersByLeague,
    playersByLeagueTeam,
  };
}

function computeSquadsStamp(root: string): string {
  const parts: string[] = [];
  for (const league of PRODUCT_LEAGUES) {
    const mtimeMs = getCachedFileMtimeMs(path.join(root, league, "squads.json"));
    if (mtimeMs > 0) {
      parts.push(`${league}:${mtimeMs}`);
    }
  }
  return parts.join("|");
}

function searchIndexDiskPath(root: string): string {
  const hash = crypto.createHash("sha256").update(root).digest("hex").slice(0, 16);
  return path.join(os.tmpdir(), `pitchlab-player-search-index-v1-${hash}.json`);
}

function readSearchIndexDisk(
  root: string,
  stamp: string,
): { readonly items: PlayerSearchItem[]; readonly teams: TeamSearchItem[] } | null {
  if (process.env.VITEST === "true") return null;
  try {
    const raw: unknown = JSON.parse(fs.readFileSync(searchIndexDiskPath(root), "utf8"));
    if (
      typeof raw !== "object" ||
      raw === null ||
      Array.isArray(raw) ||
      (raw as { schemaVersion?: unknown }).schemaVersion !== 1 ||
      (raw as { root?: unknown }).root !== root ||
      (raw as { stamp?: unknown }).stamp !== stamp ||
      !Array.isArray((raw as { items?: unknown }).items) ||
      !Array.isArray((raw as { teams?: unknown }).teams)
    ) {
      return null;
    }
    return {
      items: (raw as { items: PlayerSearchItem[] }).items,
      teams: (raw as { teams: TeamSearchItem[] }).teams,
    };
  } catch (err) {
    void err;
    return null;
  }
}

function writeSearchIndexDisk(
  root: string,
  stamp: string,
  items: PlayerSearchItem[],
  teams: TeamSearchItem[],
): void {
  if (process.env.VITEST === "true") return;
  const target = searchIndexDiskPath(root);
  const tmpPath = `${target}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(
      tmpPath,
      JSON.stringify({ schemaVersion: 1, root, stamp, items, teams }),
      "utf8",
    );
    fs.renameSync(tmpPath, target);
  } catch (err) {
    void err;
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      void 0;
    }
  }
}

function selectSmallestCandidateList(
  ngrams: SearchNgramIndex,
  tokens: readonly string[],
  initialList: readonly number[] | null = null,
): readonly number[] | null {
  let best = initialList;
  for (const tok of tokens) {
    if (tok.length >= 3) {
      for (let i = 0; i <= tok.length - 3; i += 1) {
        const list = ngrams.trigrams.get(tok.slice(i, i + 3));
        if (!list || list.length === 0) return [];
        if (best === null || list.length < best.length) {
          best = list;
        }
      }
    } else if (tok.length === 2) {
      const list = ngrams.bigrams.get(tok);
      if (!list || list.length === 0) return [];
      if (best === null || list.length < best.length) {
        best = list;
      }
    }
  }
  return best;
}

function getSearchIndexes(): CachedSearchIndexes {
  const root = resolveSnapshotsRoot();
  const stamp = computeSquadsStamp(root);
  if (cachedIndex && cachedIndex.root === root && cachedIndex.stamp === stamp) {
    return cachedIndex;
  }

  const fromDisk = readSearchIndexDisk(root, stamp);
  if (fromDisk) {
    cachedIndex = buildCachedSearchIndexes(root, stamp, fromDisk.items, fromDisk.teams);
    return cachedIndex;
  }

  const items: PlayerSearchItem[] = [];
  const teams: TeamSearchItem[] = [];

  for (const league of PRODUCT_LEAGUES) {
    const squads = loadCachedLeagueSquads(league, root);
    if (!squads) continue;
    const leagueLabel = LEAGUE_LABELS[league] ?? league;
    const isNat = isNationalCompetition(league);

    for (const team of squads.teams) {
      const teamSearchName = normSearch(team.teamName);
      teams.push({
        id: `${league}:${team.teamSlug}`,
        slug: team.teamSlug,
        name: team.teamName,
        league,
        leagueLabel,
        href: canonicalTeamHref(league, team.teamSlug),
        isNational: isNat,
        searchName: teamSearchName,
        searchHaystack: normSearch(`${team.teamName} ${team.teamSlug} ${leagueLabel}`),
      });
      for (const p of team.players) {
        const searchName = normSearch(`${p.name} ${p.shortName}`);
        const searchHaystack = normSearch(
          `${p.name} ${p.shortName} ${team.teamName} ${p.positionLabel} ${leagueLabel}`,
        );
        items.push({
          id: `${league}:${team.teamSlug}:${p.slug}`,
          slug: p.slug,
          name: p.name,
          shortName: p.shortName,
          jersey: p.jersey,
          positionGroup: p.positionGroup,
          positionLabel: p.positionLabel,
          teamSlug: team.teamSlug,
          teamName: team.teamName,
          league,
          leagueLabel,
          photoKey: p.photoKey && resolvePersonPhotoUrl(p.photoKey) ? p.photoKey : null,
          fallbackPhotoKey:
            p.fallbackPhotoKey && resolvePersonPhotoUrl(p.fallbackPhotoKey)
              ? p.fallbackPhotoKey
              : null,
          href: canonicalPlayerHref(league, team.teamSlug, p.slug),
          isNational: isNat,
          searchHaystack,
          searchName,
        });
      }
    }
  }

  writeSearchIndexDisk(root, stamp, items, teams);
  cachedIndex = buildCachedSearchIndexes(root, stamp, items, teams);
  return cachedIndex;
}

export function getPlayerSearchIndex(): readonly PlayerSearchItem[] {
  return getSearchIndexes().items;
}

export interface TeamSearchPublicHit {
  id: string;
  slug: string;
  name: string;
  league: ProductLeague;
  leagueLabel: string;
  href: string;
}

export function searchTeamsDirectory(rawQuery: string, requestedLimit = 8): TeamSearchPublicHit[] {
  const nq = normSearch(rawQuery);
  if (nq.length < 2) return [];
  const limit = Number.isFinite(requestedLimit) ? Math.max(1, Math.min(24, Math.ceil(requestedLimit))) : 8;
  const tokens = nq.split(" ").filter(Boolean);
  const indexes = getSearchIndexes();
  const candidates = selectSmallestCandidateList(indexes.teamNgrams, tokens);
  const ranked: Array<{ score: number; item: TeamSearchItem }> = [];
  const total = candidates ? candidates.length : indexes.teams.length;
  for (let i = 0; i < total; i += 1) {
    const item = candidates ? indexes.teams[candidates[i]!]! : indexes.teams[i]!;
    if (!tokens.every((tok) => item.searchHaystack.includes(tok))) continue;
    let score = 10;
    if (item.searchName === nq) score += 100;
    else if (item.searchName.startsWith(nq)) score += 60;
    else if (tokens.every((tok) => item.searchName.includes(tok))) score += 40;
    if (!item.isNational) score += 12;
    ranked.push({ score, item });
  }
  ranked.sort((a, b) => b.score - a.score || byName.compare(a.item.name, b.item.name));
  const seen = new Set<string>();
  const hits: TeamSearchPublicHit[] = [];
  for (const { item } of ranked) {
    const key = item.isNational ? `national:${item.slug}` : item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    hits.push({
      id: item.id,
      slug: item.slug,
      name: item.name,
      league: item.league,
      leagueLabel: item.leagueLabel,
      href: item.href,
    });
    if (hits.length >= limit) break;
  }
  return hits;
}

export interface PlayerSearchPublicHit {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  jersey: string | null;
  positionLabel: string;
  teamSlug: string;
  teamName: string;
  league: ProductLeague;
  leagueLabel: string;
  photoKey: string | null;
  fallbackPhotoKey: string | null;
  href: string;
}

export function searchPlayersDirectory(
  rawQuery: string,
  options: { league?: string | null; teamSlug?: string | null; limit?: number } = {},
): PlayerSearchPublicHit[] {
  const nq = normSearch(rawQuery);
  const leagueFilter = options.league?.trim().toLowerCase() || null;
  const teamFilter = options.teamSlug?.trim().toLowerCase() || null;
  const requested = options.limit ?? 8;
  const limit = Number.isFinite(requested) ? Math.max(1, Math.min(24, Math.ceil(requested))) : 8;

  if (!nq && !leagueFilter && !teamFilter) return [];

  const tokens = nq ? nq.split(" ").filter(Boolean) : [];
  const indexes = getSearchIndexes();
  let scopedCandidates: readonly number[] | null = null;
  if (leagueFilter && teamFilter) {
    scopedCandidates = indexes.playersByLeagueTeam.get(`${leagueFilter}|${teamFilter}`) ?? [];
  } else if (leagueFilter) {
    scopedCandidates = indexes.playersByLeague.get(leagueFilter) ?? [];
  }
  const candidates = selectSmallestCandidateList(indexes.playerNgrams, tokens, scopedCandidates);
  const ranked: Array<{ score: number; key: string; item: PlayerSearchItem }> = [];
  const total = candidates ? candidates.length : indexes.items.length;

  for (let i = 0; i < total; i += 1) {
    const item = candidates ? indexes.items[candidates[i]!]! : indexes.items[i]!;
    if (leagueFilter && item.league !== leagueFilter) continue;
    if (teamFilter && item.teamSlug !== teamFilter) continue;

    let score = item.photoKey ? 5 : 1;
    if (tokens.length > 0) {
      if (!tokens.every((tok) => item.searchHaystack.includes(tok))) continue;
      score = 10;
      if (item.searchName === nq) score += 100;
      else if (item.searchName.startsWith(nq)) score += 60;
      else if (tokens.every((tok) => item.searchName.includes(tok))) score += 40;
      if (item.photoKey) score += 8;
      if (!item.isNational) score += 12;
    }

    let position = ranked.length;
    while (position > 0) {
      const previous = ranked[position - 1]!;
      if (previous.score > score || (previous.score === score && byName.compare(previous.item.name, item.name) <= 0)) break;
      position--;
    }
    if (position >= limit) continue;
    const key = leagueFilter ? item.id : item.searchName;
    const duplicate = ranked.findIndex((hit) => hit.key === key);
    if (duplicate >= 0 && duplicate < position) continue;
    if (duplicate >= 0) ranked.splice(duplicate, 1);
    ranked.splice(position, 0, { score, key, item });
    if (ranked.length > limit) ranked.pop();
  }

  return ranked.map(({ item }) => ({
    id: item.id,
    slug: item.slug,
    name: item.name,
    shortName: item.shortName,
    jersey: item.jersey,
    positionLabel: item.positionLabel,
    teamSlug: item.teamSlug,
    teamName: item.teamName,
    league: item.league,
    leagueLabel: item.leagueLabel,
    photoKey: item.photoKey,
    fallbackPhotoKey: item.fallbackPhotoKey,
    href: item.href,
  }));
}

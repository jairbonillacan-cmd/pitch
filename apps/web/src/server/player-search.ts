import fs from "node:fs";
import path from "node:path";
import {
  canonicalPlayerHref,
  canonicalTeamHref,
  isNationalCompetition,
  LeagueSquadsFileSchema,
} from "@pitchlab/contracts";
import { resolvePersonPhotoUrl } from "@pitchlab/sports-assets";
import {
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

function normSearch(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

let cachedIndex: { builtAtMs: number; items: PlayerSearchItem[]; teams: TeamSearchItem[] } | null = null;
const INDEX_TTL_MS = 5 * 60 * 1000;
const byName = new Intl.Collator("es-MX");

function getSearchIndexes(): { items: PlayerSearchItem[]; teams: TeamSearchItem[] } {
  const now = Date.now();
  if (cachedIndex && now - cachedIndex.builtAtMs < INDEX_TTL_MS) {
    return cachedIndex;
  }

  const root = resolveSnapshotsRoot();
  const items: PlayerSearchItem[] = [];
  const teams: TeamSearchItem[] = [];

  for (const league of PRODUCT_LEAGUES) {
    const filePath = path.join(root, league, "squads.json");
    if (!fs.existsSync(filePath)) continue;
    try {
      const parsed = LeagueSquadsFileSchema.safeParse(
        JSON.parse(fs.readFileSync(filePath, "utf8")),
      );
      if (!parsed.success) continue;
      const leagueLabel = LEAGUE_LABELS[league] ?? league;
      const isNat = isNationalCompetition(league);

      for (const team of parsed.data.teams) {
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
    } catch (err) {
      void err;
    }
  }

  cachedIndex = { builtAtMs: now, items, teams };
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
  const ranked: Array<{ score: number; item: TeamSearchItem }> = [];
  for (const item of getSearchIndexes().teams) {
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
  const index = getPlayerSearchIndex();
  const ranked: Array<{ score: number; key: string; item: PlayerSearchItem }> = [];

  for (const item of index) {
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

import { mapBzzoiroTeamLogoUrl, type BzImageFields } from "./bzzoiro.js";
import type { ProviderClient } from "./http.js";
export type UsSport = "nba" | "nhl";
export const BZZOIRO_US = {
  nba: { path: "/basketball/api/v2/events/", league: 1 },
  nhl: { path: "/hockey/api/v2/matches/", league: 65 },
} as const;
interface BzUsTeam extends BzImageFields {
  id: number;
  name: string;
  short_name?: string | null;
  elo_rating?: number | null;
}
interface BzUsEvent {
  id: number;
  league?: { id: number; name?: string };
  home_team: BzUsTeam;
  away_team: BzUsTeam;
  event_date?: string;
  match_date?: string;
  status: string;
  home_score: number | null;
  away_score: number | null;
  is_overtime?: boolean | null;
  is_shootout?: boolean | null;
}
interface BzPage<T> {
  count: number;
  next: string | null;
  results: T[];
}
export interface UsGameRow {
  source: "bzzoiro";
  sport: UsSport;
  season: string;
  providerMatchId: number;
  kickoffUtc: string;
  status: string;
  home: { providerTeamId: number; name: string; shortName: string | null; logoUrl?: string };
  away: { providerTeamId: number; name: string; shortName: string | null; logoUrl?: string };
  homeScore: number | null;
  awayScore: number | null;
  overtime: boolean;
  shootout: boolean;
  providerEloHome: number | null;
  providerEloAway: number | null;
}
export function usSeasonOf(kickoffUtc: string): string {
  const year = Number.parseInt(kickoffUtc.slice(0, 4), 10);
  const month = Number.parseInt(kickoffUtc.slice(5, 7), 10);
  const start = month >= 8 ? year : year - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}
export function toUsGameRow(sport: UsSport, e: BzUsEvent): UsGameRow {
  const kickoffUtc = e.event_date ?? e.match_date ?? "";
  return {
    source: "bzzoiro",
    sport,
    season: usSeasonOf(kickoffUtc),
    providerMatchId: e.id,
    kickoffUtc,
    status: e.status,
    home: {
      providerTeamId: e.home_team.id,
      name: e.home_team.name,
      shortName: e.home_team.short_name ?? null,
      logoUrl: mapBzzoiroTeamLogoUrl(sport, "", { providerTeamId: e.home_team.id, raw: e.home_team }),
    },
    away: {
      providerTeamId: e.away_team.id,
      name: e.away_team.name,
      shortName: e.away_team.short_name ?? null,
      logoUrl: mapBzzoiroTeamLogoUrl(sport, "", { providerTeamId: e.away_team.id, raw: e.away_team }),
    },
    homeScore: num(e.home_score),
    awayScore: num(e.away_score),
    overtime: e.is_overtime === true,
    shootout: e.is_shootout === true,
    providerEloHome: num(e.home_team.elo_rating),
    providerEloAway: num(e.away_team.elo_rating),
  };
}
export async function collectUsSeason(
  client: ProviderClient,
  sport: UsSport,
  startYear: number,
  isCurrent: boolean,
): Promise<UsGameRow[]> {
  const { path, league } = BZZOIRO_US[sport];
  const rows: UsGameRow[] = [];
  const limit = 200;
  for (let offset = 0; offset < 10_000; offset += limit) {
    const page = await client.get<BzPage<BzUsEvent>>(
      `${path}?league=${league}&date_from=${startYear}-08-01&date_to=${startYear + 1}-07-31&limit=${limit}&offset=${offset}`,
      { cache: !isCurrent },
    );
    if (!page) break;
    rows.push(...page.results.filter((e) => e.league?.id === undefined || e.league.id === league).map((e) => toUsGameRow(sport, e)));
    if (!page.next || page.results.length < limit) break;
  }
  return rows.sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
}

export async function collectUsUpcomingEvents(
  client: ProviderClient,
  sport: UsSport,
  nowIso: string,
  options: { readonly lookbackDays?: number; readonly lookaheadDays?: number } = {},
): Promise<UsGameRow[]> {
  const { path, league } = BZZOIRO_US[sport];
  const baseMs = Date.parse(nowIso);
  const nowMs = Number.isFinite(baseMs) ? baseMs : Date.now();
  const lookbackDays = Math.max(0, options.lookbackDays ?? 1);
  const lookaheadDays = Math.max(1, options.lookaheadDays ?? 7);
  const fromIso = new Date(nowMs - lookbackDays * 86_400_000).toISOString().slice(0, 10);
  const toIso = new Date(nowMs + lookaheadDays * 86_400_000).toISOString().slice(0, 10);
  const rows: UsGameRow[] = [];
  const limit = 200;
  for (let offset = 0; offset < 600; offset += limit) {
    const page = await client.get<BzPage<BzUsEvent>>(
      `${path}?league=${league}&date_from=${fromIso}&date_to=${toIso}&limit=${limit}&offset=${offset}`,
      { cache: false },
    );
    if (!page) break;
    rows.push(
      ...page.results
        .filter((e) => e.league?.id === undefined || e.league.id === league)
        .map((e) => toUsGameRow(sport, e)),
    );
    if (!page.next || page.results.length < limit) break;
  }
  return rows.sort((a, b) => a.kickoffUtc.localeCompare(b.kickoffUtc));
}

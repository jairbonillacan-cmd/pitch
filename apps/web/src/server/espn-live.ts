import { parseStrictFiniteNumber, type LivePhase, type LiveScoreboardEntry } from "@pitchlab/contracts";

export const US_LIVE_LEAGUES = {
  nfl: { path: "football/nfl", period: "C", overtime: "TE" },
  nba: { path: "basketball/nba", period: "C", overtime: "TE" },
  nhl: { path: "hockey/nhl", period: "P", overtime: "TE" },
  mlb: { path: "baseball/mlb", period: "E", overtime: "E" },
} as const;

export type UsLiveLeague = keyof typeof US_LIVE_LEAGUES;

export function isUsLiveLeague(league: string): league is UsLiveLeague {
  return Object.prototype.hasOwnProperty.call(US_LIVE_LEAGUES, league);
}

const REGULATION_PERIODS: Record<UsLiveLeague, number> = { nfl: 4, nba: 4, nhl: 3, mlb: 9 };

export interface UsLiveCandidate {
  gameId: string;
  league: UsLiveLeague;
  kickoffUtc: string;
  homeName: string;
  awayName: string;
  homeCode: string | null;
  awayCode: string | null;
}

export interface EspnTeamSide {
  name: string;
  abbreviation: string | null;
  score: number | null;
}

export interface EspnEvent {
  startUtc: string;
  home: EspnTeamSide;
  away: EspnTeamSide;
  phase: LivePhase;
  clock: string | null;
}

const MATCH_WINDOW_MS = 6 * 3_600_000;

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function integer(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : parseStrictFiniteNumber(typeof value === "string" ? value : undefined);
  return parsed !== null && Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function normalizeTeamName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function phaseFrom(status: Record<string, unknown> | null): LivePhase {
  const type = record(status?.type);
  const name = text(type?.name) ?? "";
  const state = text(type?.state) ?? "";
  if (name.includes("POSTPONED")) return "postponed";
  if (name.includes("CANCELED") || name.includes("CANCELLED")) return "cancelled";
  if (state === "post" || type?.completed === true) return "final";
  if (state === "in") return name === "STATUS_HALFTIME" ? "halftime" : "live";
  if (state === "pre") return "scheduled";
  return "unknown";
}

const MLB_HALF: Record<string, string> = { top: "Alta", bot: "Baja", bottom: "Baja", mid: "Mitad", middle: "Mitad", end: "Fin" };

function clockFrom(league: UsLiveLeague, status: Record<string, unknown> | null, phase: LivePhase): string | null {
  if (phase !== "live") return null;
  const type = record(status?.type);
  const period = integer(status?.period);
  if (league === "mlb") {
    const detail = text(type?.shortDetail) ?? text(type?.detail) ?? "";
    const match = /^(top|bot|bottom|mid|middle|end)\w*\s+(\d+)/i.exec(detail);
    if (match) return `${MLB_HALF[match[1].toLowerCase()] ?? "Ent."} ${match[2]}`;
    return period !== null ? `Ent. ${period}` : null;
  }
  if (period === null) return null;
  const cfg = US_LIVE_LEAGUES[league];
  const label = period > REGULATION_PERIODS[league] ? cfg.overtime : `${cfg.period}${period}`;
  if ((text(type?.name) ?? "") === "STATUS_END_PERIOD") return `Fin ${label}`;
  const displayClock = text(status?.displayClock);
  return displayClock ? `${label} ${displayClock}` : label;
}

function side(competitor: Record<string, unknown>, phase: LivePhase): EspnTeamSide | null {
  const team = record(competitor.team);
  const name = text(team?.displayName) ?? text(team?.name);
  if (!name) return null;
  const tracksScore = phase === "live" || phase === "halftime" || phase === "final";
  return {
    name,
    abbreviation: text(team?.abbreviation),
    score: tracksScore ? integer(competitor.score) : null,
  };
}

export function parseEspnScoreboard(league: UsLiveLeague, body: unknown): EspnEvent[] {
  const events = record(body)?.events;
  if (!Array.isArray(events)) return [];
  const out: EspnEvent[] = [];
  for (const raw of events) {
    const event = record(raw);
    const competitions = event?.competitions;
    const competition = Array.isArray(competitions) ? record(competitions[0]) : null;
    const competitors = competition?.competitors;
    const startUtc = text(competition?.date) ?? text(event?.date);
    if (!startUtc || !Number.isFinite(Date.parse(startUtc)) || !Array.isArray(competitors)) continue;
    const status = record(competition?.status) ?? record(event?.status);
    const phase = phaseFrom(status);
    let home: EspnTeamSide | null = null;
    let away: EspnTeamSide | null = null;
    for (const c of competitors) {
      const competitor = record(c);
      if (!competitor) continue;
      if (competitor.homeAway === "home") home = side(competitor, phase);
      else if (competitor.homeAway === "away") away = side(competitor, phase);
    }
    if (!home || !away) continue;
    out.push({ startUtc: new Date(Date.parse(startUtc)).toISOString(), home, away, phase, clock: clockFrom(league, status, phase) });
  }
  return out;
}

function nickname(name: string): string {
  const words = name.trim().split(/\s+/);
  return normalizeTeamName(words[words.length - 1] ?? "");
}

function sameTeam(name: string, code: string | null, team: EspnTeamSide): boolean {
  if (normalizeTeamName(name) === normalizeTeamName(team.name)) return true;
  if (code && team.abbreviation && code.toUpperCase() === team.abbreviation.toUpperCase()) return true;
  const nick = nickname(name);
  return nick.length >= 3 && nick === nickname(team.name);
}

export function matchEspnEvent(candidate: UsLiveCandidate, events: readonly EspnEvent[]): EspnEvent | null {
  const kickoff = Date.parse(candidate.kickoffUtc);
  let best: EspnEvent | null = null;
  let bestGap = Number.POSITIVE_INFINITY;
  for (const event of events) {
    const gap = Math.abs(Date.parse(event.startUtc) - kickoff);
    if (gap > MATCH_WINDOW_MS || gap >= bestGap) continue;
    if (!sameTeam(candidate.homeName, candidate.homeCode, event.home)) continue;
    if (!sameTeam(candidate.awayName, candidate.awayCode, event.away)) continue;
    best = event;
    bestGap = gap;
  }
  return best;
}

export function toUsScoreboardEntry(candidate: UsLiveCandidate, event: EspnEvent | null): LiveScoreboardEntry {
  const scored = event && event.home.score !== null && event.away.score !== null;
  return {
    gameId: candidate.gameId,
    league: candidate.league,
    phase: event?.phase ?? "scheduled",
    clock: event?.clock ?? null,
    minute: null,
    score: scored ? { home: event.home.score ?? 0, away: event.away.score ?? 0 } : null,
    htScore: null,
    redCards: null,
    kickoffUtc: candidate.kickoffUtc,
  };
}

const EASTERN_DAY = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function espnDateKey(iso: string): string {
  return EASTERN_DAY.format(new Date(Date.parse(iso))).replace(/-/g, "");
}

export function espnScoreboardPath(league: UsLiveLeague, dateKey: string): string {
  return `/apis/site/v2/sports/${US_LIVE_LEAGUES[league].path}/scoreboard?dates=${dateKey}`;
}

export const ESPN_SITE_ORIGINS = ["https://site.web.api.espn.com", "https://site.api.espn.com"] as const;

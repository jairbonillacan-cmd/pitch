import { opaqueShortCode } from "@pitchlab/contracts";
import { slugifyTeamName } from "../team-slug.js";
import type { BzLiveEvent } from "./bzzoiro-live.js";

function prefix(league: string, day: string, home: string, away: string) {
  return `${league}-${day}-${home.slice(0, 14)}-${away.slice(0, 14)}-`;
}

export function makeOpaqueGameId(league: string, dateIso: string, homeSlug: string, awaySlug: string, salt: string): string {
  const day = dateIso.slice(0, 10);
  const code = opaqueShortCode(`${league}|${day}|${homeSlug}|${awaySlug}|${salt}`);
  return prefix(league, day, homeSlug, awaySlug) + code;
}

export function expansionIdentity(league: string, kickoff: number, homeTeam: string, awayTeam: string, ids: readonly string[]) {
  const namespace = league + ".";
  if (!homeTeam.startsWith(namespace) || !awayTeam.startsWith(namespace)) return;
  const home = homeTeam.slice(namespace.length);
  const away = awayTeam.slice(namespace.length);
  const start = prefix(league, new Date(kickoff).toISOString().slice(0, 10), home, away);
  if (!ids.some((id) => id.startsWith(start) && /^[a-z0-9]{6}$/.test(id.slice(start.length)))) return;
  return (event: BzLiveEvent) => {
    const local = typeof event.home_team === "string" ? event.home_team : event.home_team?.name;
    const visitor = typeof event.away_team === "string" ? event.away_team : event.away_team?.name;
    if (!local || !visitor || !event.event_date || Date.parse(event.event_date) !== kickoff) return false;
    try {
      return slugifyTeamName(local) === home && slugifyTeamName(visitor) === away &&
        ids.includes(makeOpaqueGameId(league, event.event_date, home, away, String(event.id)));
    } catch {
      return false;
    }
  };
}

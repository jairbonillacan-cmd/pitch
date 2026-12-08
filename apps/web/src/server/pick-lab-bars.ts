import {
  cleanTeamRouteSlug,
  isSafePublicLabel,
  parseStrictFiniteNumber,
  type PlatformSport,
  type TeamSquadEntry,
} from "@pitchlab/contracts";
import type {
  PickLabMatchBar,
  PickLabResponsePayload,
  TeamMatchEvidenceRecord,
} from "@pitchlab/ui/picks-catalog";

export const FOOTBALL_STARTER_MIN_MINUTES = 45;
export const NBA_STARTER_MIN_MINUTES = 18;

export interface CachedTeamHistoryEntry extends TeamMatchEvidenceRecord {
  readonly id: string;
  readonly dateIso: string;
  readonly leagueLabel: string;
  readonly opponentSlug: string;
  readonly opponentName: string;
  readonly opponentShort: string;
}

const SHORT_DATE_MX = new Intl.DateTimeFormat("es-MX", {
  timeZone: "America/Mexico_City",
  day: "numeric",
  month: "short",
});

export function normalizeSearchToken(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseStatNumeric(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed || trimmed === "-" || trimmed === "—" || trimmed === "--") return null;
  if (trimmed.includes(":")) {
    const parts = trimmed.split(":");
    const mins = parseStrictFiniteNumber(parts[0]);
    const secs = parseStrictFiniteNumber(parts[1] ?? "0");
    if (mins !== null && mins >= 0) {
      return mins + (secs !== null && secs >= 0 ? secs / 60 : 0);
    }
    return null;
  }
  if (trimmed.includes("/")) {
    const first = parseStrictFiniteNumber(trimmed.split("/")[0]);
    return first !== null && first >= 0 ? first : null;
  }
  const parsed = parseStrictFiniteNumber(trimmed.replace(/%$/, ""));
  return parsed !== null && parsed >= 0 ? parsed : null;
}

export function formatShortDateMx(iso: string): string {
  const normalized = iso.length === 10 ? `${iso}T18:00:00Z` : iso;
  const ms = Date.parse(normalized);
  if (!Number.isFinite(ms)) return iso.slice(0, 10);
  try {
    return SHORT_DATE_MX.format(ms);
  } catch (err) {
    void err;
    return iso.slice(0, 10);
  }
}

export function buildAvailableLines(
  defaultLine: number,
  step: number,
  minVal: number,
  maxVal: number,
): readonly number[] {
  const candidates = new Set<number>();
  for (let offset = -2; offset <= 2; offset += 1) {
    const val = Math.round((defaultLine + offset * step) * 10) / 10;
    if (val >= minVal && val <= maxVal) {
      candidates.add(val);
    }
  }
  candidates.add(defaultLine);
  return Array.from(candidates).sort((a, b) => a - b);
}

export function playerRecentGamesToLabBars(params: {
  readonly player: TeamSquadEntry["players"][number];
  readonly sport: PlatformSport;
  readonly statKey: string;
  readonly leagueLabel: string;
}): readonly PickLabMatchBar[] {
  const { player: matchedPlayer, sport, statKey, leagueLabel } = params;
  if (!matchedPlayer.recentGames || matchedPlayer.recentGames.length === 0) return [];

  const minGuard =
    sport === "football"
      ? FOOTBALL_STARTER_MIN_MINUTES
      : sport === "basketball"
        ? NBA_STARTER_MIN_MINUTES
        : 0;

  const statMatchers: Record<string, readonly string[]> = {
    PTS: ["pts", "puntos"],
    REB: ["reb", "rebotes"],
    AST: ["ast", "asistencias"],
    "3PM": ["3pm", "tpm", "triples"],
    shots: ["tiros", "remates", "shot"],
    shots_on_target: ["puerta", "sot", "arco"],
    goal_or_assist: ["gol", "asist", "goal", "assist"],
    fouls: ["falta", "foul"],
    cards: ["amarill", "tarjeta", "yellow"],
  };
  const keys = statMatchers[statKey] ?? [statKey.toLowerCase()];

  const bars: PickLabMatchBar[] = [];
  for (let i = 0; i < matchedPlayer.recentGames.length; i += 1) {
    const rg = matchedPlayer.recentGames[i]!;
    const minHit = rg.stats.find((st) => {
      const u = st.label.trim().toUpperCase();
      return u === "MIN" || u === "MINS" || u === "MINUTOS";
    });
    const mins = minHit ? parseStatNumeric(minHit.value) : null;
    if (minGuard > 0 && (mins === null || mins < minGuard)) continue;

    let value: number | null = null;
    if (statKey === "goal_or_assist") {
      const gHit = rg.stats.find((st) => {
        const norm = normalizeSearchToken(st.label);
        return norm.includes("gol") || norm.includes("goal");
      });
      const aHit = rg.stats.find((st) => {
        const norm = normalizeSearchToken(st.label);
        return norm.includes("asist") || norm.includes("assist");
      });
      const gv = gHit ? parseStatNumeric(gHit.value) : null;
      const av = aHit ? parseStatNumeric(aHit.value) : null;
      if (gv !== null || av !== null) value = (gv ?? 0) + (av ?? 0);
    } else {
      const hit = rg.stats.find((st) => {
        const norm = normalizeSearchToken(st.label);
        return keys.some((k) => norm === k || norm.includes(k));
      });
      value = hit ? parseStatNumeric(hit.value) : null;
    }

    if (value === null) continue;
    const oppName = isSafePublicLabel(rg.opponent) ? rg.opponent : "Rival";
    const oppShort = rg.opponentAbbr && isSafePublicLabel(rg.opponentAbbr) ? rg.opponentAbbr : oppName;
    const oppSlug = cleanTeamRouteSlug(oppName.toLowerCase().replace(/[^a-z0-9]+/g, "-"));

    bars.push({
      id: `${matchedPlayer.slug}:${rg.dateIso}:${i}`,
      dateLabel: formatShortDateMx(rg.dateIso),
      opponentName: oppName,
      opponentShort: oppShort,
      opponentSlug: oppSlug,
      leagueLabel,
      isHome: rg.isHome !== false,
      value,
      minutesPlayed: mins !== null ? Math.round(mins) : null,
      scoreLabel: rg.score ?? null,
      gf: null,
      gc: null,
    });
  }

  return bars.reverse();
}

export function historyToLabBars(
  entries: readonly CachedTeamHistoryEntry[],
  mode: "total" | "for" | "against",
): readonly PickLabMatchBar[] {
  return entries
    .slice()
    .reverse()
    .map((rec) => ({
      id: rec.id,
      dateLabel: formatShortDateMx(rec.dateIso),
      opponentName: rec.opponentName,
      opponentShort: rec.opponentShort,
      opponentSlug: rec.opponentSlug,
      leagueLabel: rec.leagueLabel,
      isHome: rec.isHome,
      value:
        mode === "total"
          ? rec.goalsFor + rec.goalsAgainst
          : mode === "for"
            ? rec.goalsFor
            : rec.goalsAgainst,
      minutesPlayed: null,
      scoreLabel: `${rec.goalsFor}-${rec.goalsAgainst}`,
      gf: rec.goalsFor,
      gc: rec.goalsAgainst,
    }));
}

export function historyToRecentRows(
  entries: readonly CachedTeamHistoryEntry[],
  teamShortName: string,
): PickLabResponsePayload["recentHistory"] {
  return entries.slice(0, 12).map((rec) => ({
    id: rec.id,
    dateLabel: formatShortDateMx(rec.dateIso),
    matchLabel: rec.isHome
      ? `${teamShortName} vs ${rec.opponentShort}`
      : `${rec.opponentShort} vs ${teamShortName}`,
    scoreLabel: `${rec.goalsFor}-${rec.goalsAgainst}`,
    gf: rec.goalsFor,
    gc: rec.goalsAgainst,
    result: rec.goalsFor > rec.goalsAgainst ? "W" : rec.goalsFor < rec.goalsAgainst ? "L" : "D",
  }));
}

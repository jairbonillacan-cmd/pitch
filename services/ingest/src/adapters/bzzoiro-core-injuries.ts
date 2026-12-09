import type { TeamInjuryEntry } from "@pitchlab/contracts";
import { getBzzoiroTeamId } from "@pitchlab/sports-assets";
import { listAllTeamsForLeague, type TeamLeague } from "../mappings.js";
import {
  parseBzzoiroSquadAvailability,
  type BzSquadMemberRaw,
} from "../providers/bzzoiro-enrichment.js";

export interface BzzoiroCorePlayerRow {
  readonly name?: string | null;
  readonly full_name?: string | null;
  readonly position?: string | null;
  readonly availability?: string | null;
  readonly status?: string | null;
  readonly injury_type?: string | null;
  readonly reason?: string | null;
  readonly expected_return?: string | null;
  readonly injury_expected_return?: string | null;
  readonly return_date?: string | null;
}

export type BzzoiroPlayersFetcher = (providerTeamId: number) => Promise<readonly BzzoiroCorePlayerRow[]>;

function normalizeCorePlayerToSquadMember(row: BzzoiroCorePlayerRow): BzSquadMemberRaw {
  return {
    name: row.name,
    full_name: row.full_name,
    position: row.position,
    availability: row.availability,
    status: row.status,
    injury_type: row.injury_type,
    reason: row.reason,
    expected_return: row.injury_expected_return ?? row.expected_return ?? row.return_date,
    return_date: row.return_date,
  };
}

async function defaultFetchBzzoiroTeamPlayers(
  apiKey: string,
  providerTeamId: number,
): Promise<readonly BzzoiroCorePlayerRow[]> {
  const url = `https://sports.bzzoiro.com/api/v2/players/?team_id=${providerTeamId}&limit=100`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Token ${apiKey}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) return [];
  const raw = (await res.json()) as { results?: unknown } | unknown[];
  if (Array.isArray(raw)) return raw as BzzoiroCorePlayerRow[];
  if (raw && typeof raw === "object" && "results" in raw && Array.isArray(raw.results)) {
    return raw.results as BzzoiroCorePlayerRow[];
  }
  return [];
}

export async function collectBzzoiroCoreFootballInjuries(params: {
  readonly league: TeamLeague;
  readonly observedAtIso: string;
  readonly apiKey?: string;
  readonly concurrency?: number;
  readonly fetcher?: BzzoiroPlayersFetcher;
}): Promise<TeamInjuryEntry[]> {
  if (params.league === "nfl") return [];
  const apiKey = (params.apiKey ?? "").trim();
  if (!apiKey && !params.fetcher) return [];

  const teams = listAllTeamsForLeague(params.league);
  const targets: Array<{ readonly teamId: string; readonly providerTeamId: number }> = [];
  for (const team of teams) {
    const slug = team.id.includes(".") ? team.id.split(".").slice(1).join(".") : team.id;
    const bzId = getBzzoiroTeamId(params.league, slug);
    if (bzId !== null) {
      targets.push({ teamId: team.id, providerTeamId: bzId });
    }
  }
  if (targets.length === 0) return [];

  const fetchTeam =
    params.fetcher ?? ((providerTeamId: number) => defaultFetchBzzoiroTeamPlayers(apiKey, providerTeamId));
  const concurrency = Math.max(1, Math.min(params.concurrency ?? 4, targets.length));
  const collected: TeamInjuryEntry[] = [];
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (cursor < targets.length) {
      const idx = cursor++;
      const target = targets[idx];
      if (!target) continue;
      try {
        const players = await fetchTeam(target.providerTeamId);
        if (players.length === 0) continue;
        const parsed = parseBzzoiroSquadAvailability({
          league: params.league,
          teamId: target.teamId,
          squad: players.map(normalizeCorePlayerToSquadMember),
          observedAtIso: params.observedAtIso,
        });
        collected.push(...parsed);
      } catch (err) {
        void err;
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return collected;
}

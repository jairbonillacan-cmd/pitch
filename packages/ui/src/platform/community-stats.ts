import { sportHasDraw } from "@pitchlab/contracts/client";
import type { PlatformGame, SocialPost } from "./types";

export const CONSENSUS_MIN_PICKS = 10;
export const CONSENSUS_MIN_VOTES = 5;
export const CONSENSUS_AGREE_PTS = 3;
export const CONSENSUS_STRONG_PTS = 10;

export interface ConsensusOutcome {
  pickId: string;
  label: string;
  picks: number;
  fansPct: number;
  modelPct: number;
  diffPts: number;
}

export interface WinnerVoteTally {
  gameId: string;
  home: number;
  draw: number;
  away: number;
}

export interface ConsensusGame {
  game: PlatformGame;
  totalPicks: number;
  outcomes: ConsensusOutcome[];
  votes: { total: number; outcomes: ConsensusOutcome[]; top: ConsensusOutcome } | null;
  top: ConsensusOutcome;
}

export function voteConsensus(
  tally: WinnerVoteTally,
  game: PlatformGame,
): { total: number; outcomes: ConsensusOutcome[]; top: ConsensusOutcome } | null {
  if (!game.x12) return null;
  const hasDraw = sportHasDraw(game.sport);
  const rows = [
    { key: "home", label: game.home.shortName || game.home.name, n: tally.home, model: game.x12[0] },
    ...(hasDraw ? [{ key: "draw", label: "Empate", n: tally.draw, model: game.x12[1] }] : []),
    { key: "away", label: game.away.shortName || game.away.name, n: tally.away, model: game.x12[2] },
  ];
  const total = rows.reduce((s, r) => s + r.n, 0);
  if (total === 0) return null;
  const outcomes = rows.map((r) => {
    const fansPct = Math.round((r.n / total) * 100);
    const modelPct = Math.round(r.model * 100);
    return { pickId: `voto-${r.key}`, label: r.label, picks: r.n, fansPct, modelPct, diffPts: fansPct - modelPct };
  });
  const top = [...outcomes].sort((a, b) => b.picks - a.picks || b.modelPct - a.modelPct)[0]!;
  return { total, outcomes, top };
}

export function computeConsensus(
  posts: ReadonlyArray<Pick<SocialPost, "pick">>,
  games: ReadonlyArray<PlatformGame>,
  {
    minPicks = CONSENSUS_MIN_PICKS,
    voteTallies = [],
    minVotes = CONSENSUS_MIN_VOTES,
  }: { minPicks?: number; voteTallies?: ReadonlyArray<WinnerVoteTally>; minVotes?: number } = {},
): ConsensusGame[] {
  const byGame = new Map<string, Map<string, number>>();
  for (const post of posts) {
    const pick = post.pick;
    if (!pick || pick.status !== "open") continue;
    const counts = byGame.get(pick.gameId) ?? new Map<string, number>();
    counts.set(pick.pickId, (counts.get(pick.pickId) ?? 0) + 1);
    byGame.set(pick.gameId, counts);
  }
  const votesByGame = new Map(voteTallies.map((t) => [t.gameId, t]));
  const out: ConsensusGame[] = [];
  const gameIds = new Set([...byGame.keys(), ...votesByGame.keys()]);
  for (const gameId of gameIds) {
    const game = games.find((g) => g.id === gameId);
    if (!game || game.status === "FT") continue;
    const tally = votesByGame.get(gameId);
    const votes = tally ? voteConsensus(tally, game) : null;
    const counts = byGame.get(gameId) ?? new Map<string, number>();
    const rawTotal = [...counts.values()].reduce((s, n) => s + n, 0);
    const enoughPicks = rawTotal >= minPicks;
    const enoughVotes = votes !== null && votes.total >= minVotes;
    if (!enoughPicks && !enoughVotes) continue;
    const total = enoughPicks ? rawTotal : 0;
    const outcomes: ConsensusOutcome[] = [];
    for (const [pickId, n] of enoughPicks ? counts : []) {
      const pick = game.picks.find((p) => p.id === pickId);
      if (!pick) continue;
      const fansPct = Math.round((n / total) * 100);
      const modelPct = Math.round(pick.p * 100);
      outcomes.push({ pickId, label: pick.label, picks: n, fansPct, modelPct, diffPts: fansPct - modelPct });
    }
    outcomes.sort((a, b) => b.picks - a.picks || a.label.localeCompare(b.label));
    const shownVotes = enoughVotes ? votes : null;
    const top = outcomes[0] ?? shownVotes?.top;
    if (!top) continue;
    out.push({ game, totalPicks: total, outcomes, votes: shownVotes, top });
  }
  return out.sort(
    (a, b) =>
      Math.abs(b.top.diffPts) - Math.abs(a.top.diffPts) ||
      b.totalPicks + (b.votes?.total ?? 0) - (a.totalPicks + (a.votes?.total ?? 0)) ||
      a.game.kickoffUtc.localeCompare(b.game.kickoffUtc),
  );
}
export function formatDiffPts(diff: number): string {
  if (diff === 0) return "0 pts";
  return `${diff > 0 ? "+" : "−"}${Math.abs(diff)} pts`;
}

export function consensusReading(outcome: ConsensusOutcome): string {
  const abs = Math.abs(outcome.diffPts);
  if (abs < CONSENSUS_AGREE_PTS) return `Socios y modelo coinciden en «${outcome.label}».`;
  return `Los socios ven «${outcome.label}» ${abs} pts ${outcome.diffPts > 0 ? "más" : "menos"} probable que el modelo.`;
}

import "../../daily-calendar.css";
import "../../editorial-primitives.css";
import "../../record-v2.css";
import React, { Suspense } from "react";
import { PlatformGamesSupplement } from "@pitchlab/ui/games-supplement";
import { HistorialClubView } from "@pitchlab/ui/historial";
import { RecordSkeleton } from "@pitchlab/ui/route-skeletons";
import type { MatchPick, PlatformGame, PreGameIntel } from "@pitchlab/ui/types";
import { yieldForStreamFlush } from "../../../src/server/club-shell-viewer";
import { loadFinishedGames } from "../../../src/server/platform-data";

const EMPTY_PREGAME: PreGameIntel = {
  cortexSynthesis: "",
  tacticalKeys: [],
  lineupStatusLabel: "",
  lineupsConfirmed60m: false,
  absences: [],
  moneyFlow: null,
};

function resolveSlimBookLabel(pick: MatchPick): string | null {
  const direct = pick.marketBookLabel?.trim();
  if (direct) return direct;
  const best = pick.bookQuotes?.find((q) => q.isBest)?.bookLabel?.trim();
  if (best) return best;
  const first = pick.bookQuotes?.[0]?.bookLabel?.trim();
  return first || null;
}

function slimPickForHistorial(pick: MatchPick): MatchPick {
  const bookLabel = resolveSlimBookLabel(pick);
  return {
    id: pick.id,
    gameId: pick.gameId,
    league: pick.league,
    leagueLabel: pick.leagueLabel,
    matchLabel: "",
    kickoffLocal: pick.kickoffLocal,
    gameStatus: "FT",
    slotIndex: pick.slotIndex,
    category: pick.category,
    categoryLabel: "",
    risk: pick.risk,
    engineKey: pick.engineKey,
    engineName: "",
    marketGroup: pick.marketGroup,
    selectionKey: pick.selectionKey,
    ...(pick.market !== undefined ? { market: pick.market } : {}),
    ...(pick.line !== undefined ? { line: pick.line } : {}),
    conflictGroup: pick.conflictGroup,
    label: pick.label,
    rationale: "",
    p: pick.p,
    fairDecimal: pick.fairDecimal,
    fairAmerican: pick.fairAmerican,
    marketDecimal: pick.marketDecimal,
    marketAmerican: pick.marketAmerican,
    ...(bookLabel !== null ? { marketBookLabel: bookLabel } : {}),
    edgePts: pick.edgePts,
    confidenceScore: pick.confidenceScore,
    suggestedUnits: pick.suggestedUnits,
    ...(pick.result !== undefined ? { result: pick.result } : {}),
    ...(pick.isRedacted !== undefined ? { isRedacted: pick.isRedacted } : {}),
  };
}

function slimFinishedGameForHistorial(game: PlatformGame): PlatformGame {
  return {
    id: game.id,
    league: game.league,
    leagueLabel: game.leagueLabel,
    sport: game.sport,
    round: "",
    dayId: game.dayId,
    dayLabel: "",
    kickoffUtc: game.kickoffUtc,
    kickoffLocal: game.kickoffLocal,
    venue: "",
    status: "FT",
    ...(game.score !== undefined ? { score: game.score } : {}),
    home: {
      slug: game.home.slug,
      name: game.home.name,
      shortName: game.home.shortName,
      code: game.home.code,
      record: "",
    },
    away: {
      slug: game.away.slug,
      name: game.away.name,
      shortName: game.away.shortName,
      code: game.away.code,
      record: "",
    },
    x12: null,
    projection: null,
    confidenceScore: null,
    confidenceLevel: null,
    picks: game.picks.map(slimPickForHistorial),
    preGame: EMPTY_PREGAME,
    markets: [],
    factors: [],
    headToHead: [],
    updatedAtLabel: "",
    spacetime: null,
  };
}

async function HistorialStreamContent(): Promise<React.JSX.Element> {
  await yieldForStreamFlush();
  const finished = await loadFinishedGames();
  const slimFinished = finished
    .filter((game) => game.status === "FT")
    .map(slimFinishedGameForHistorial);
  return (
    <PlatformGamesSupplement games={slimFinished}>
      <HistorialClubView />
    </PlatformGamesSupplement>
  );
}

export default function ClubHistorialPage(): React.JSX.Element {
  return (
    <Suspense fallback={<RecordSkeleton />}>
      <HistorialStreamContent />
    </Suspense>
  );
}

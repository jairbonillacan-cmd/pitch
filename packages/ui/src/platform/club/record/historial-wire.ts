import { parseLeagueId, type LeagueId } from "@pitchlab/contracts/client";
import {
  gradeOfficialDailyParlays,
  type DailyParlayMode,
  type GradedParlayOutcome,
} from "../../daily-parlay";
import type { BookQuoteItem, MatchPick, PickConflictGroup, PlatformGame } from "../../types";

export const HISTORIAL_WIRE_VERSION = 1 as const;

export type HistorialResultCode = 0 | 1 | 2 | 3;

const RESULT_BY_CODE: readonly (MatchPick["result"] | undefined)[] = [
  undefined,
  "hit",
  "miss",
  null,
];

const CONFLICT_GROUPS: readonly PickConflictGroup[] = [
  "home_side",
  "away_side",
  "draw_side",
  "over_total",
  "under_total",
  "btts_yes",
  "btts_no",
  "independent",
];

const CONFLICT_GROUP_INDEX: ReadonlyMap<PickConflictGroup, number> = new Map(
  CONFLICT_GROUPS.map((group, idx) => [group, idx]),
);

const DEFAULT_CONFLICT_GROUP: PickConflictGroup = "independent";
const DEFAULT_CONFLICT_GROUP_INDEX =
  CONFLICT_GROUP_INDEX.get(DEFAULT_CONFLICT_GROUP) ?? 7;

export type HistorialWirePickTuple = readonly [
  label: string,
  marketIdx: number,
  marketGroupIdx: number,
  selectionKeyIdx: number,
  line: number | null,
  resultCode: HistorialResultCode,
  p: number,
  fairDecimal: number,
  marketDecimal: number | null,
  bookIdx: number,
  conflictGroupIdx: number,
];

export type HistorialWireGameTuple = readonly [
  id: string,
  leagueIdx: number,
  leagueLabelIdx: number,
  kickoffEpochSec: number,
  homeScore: number | null,
  awayScore: number | null,
  homeSlug: string,
  homeShortDiff: string,
  homeName: string,
  awaySlug: string,
  awayShortDiff: string,
  awayName: string,
  picks: readonly HistorialWirePickTuple[],
];

export interface SlimGradedParlayLeg {
  readonly id: string;
  readonly league: LeagueId;
  readonly leagueLabel: string;
  readonly label: string;
  readonly result?: MatchPick["result"];
}

export interface SlimGradedParlayEntry {
  readonly risk: DailyParlayMode;
  readonly outcome: GradedParlayOutcome;
  readonly hitLegs: number;
  readonly parlay: {
    readonly status: "ready" | "insufficient";
    readonly combinedProbability: number;
    readonly fairDecimal: number;
    readonly emptyReason?: string;
    readonly legs: readonly { readonly pick: SlimGradedParlayLeg }[];
  };
}

export interface SlimGradedParlayDay {
  readonly dayId: string;
  readonly entries: readonly SlimGradedParlayEntry[];
}

export interface HistorialWirePayload {
  readonly v: typeof HISTORIAL_WIRE_VERSION;
  readonly d: readonly string[];
  readonly g: readonly HistorialWireGameTuple[];
  readonly p: readonly SlimGradedParlayDay[];
}

export interface HistorialDecodedPick {
  readonly label: string;
  readonly market?: string;
  readonly marketGroup: string;
  readonly selectionKey: string;
  readonly conflictGroup: PickConflictGroup;
  readonly line?: number | null;
  readonly result?: MatchPick["result"];
  readonly p: number;
  readonly fairDecimal: number;
  readonly marketDecimal: number | null;
  readonly marketBookLabel?: string | null;
  readonly bookQuotes?: readonly BookQuoteItem[];
}

export interface HistorialDecodedGame {
  readonly id: string;
  readonly league: LeagueId;
  readonly leagueLabel: string;
  readonly status: "FT";
  readonly kickoffUtc: string;
  readonly score?: { readonly home: number; readonly away: number };
  readonly home: { readonly slug: string; readonly name: string; readonly shortName: string };
  readonly away: { readonly slug: string; readonly name: string; readonly shortName: string };
  readonly picks: readonly HistorialDecodedPick[];
}

function resolveSlimBookLabel(pick: MatchPick): string | null {
  const direct = pick.marketBookLabel?.trim();
  if (direct) return direct;
  const best = pick.bookQuotes?.find((q) => q.isBest)?.bookLabel?.trim();
  if (best) return best;
  const first = pick.bookQuotes?.[0]?.bookLabel?.trim();
  return first || null;
}

function encodeResultCode(result: MatchPick["result"]): HistorialResultCode {
  if (result === "hit") return 1;
  if (result === "miss") return 2;
  if (result === null) return 3;
  return 0;
}

function readDictEntry(dict: readonly string[], idx: number): string | undefined {
  if (idx < 0 || idx >= dict.length) return undefined;
  return dict[idx];
}

function slimGradedParlays(ftGames: readonly PlatformGame[]): readonly SlimGradedParlayDay[] {
  const normalized = ftGames.map((game) =>
    game.spacetime !== null ? { ...game, spacetime: null } : game,
  );
  const graded = gradeOfficialDailyParlays(normalized, 7);
  return graded.map((day) => ({
    dayId: day.dayId,
    entries: day.entries.map((entry) => ({
      risk: entry.risk,
      outcome: entry.outcome,
      hitLegs: entry.hitLegs,
      parlay: {
        status: entry.parlay.status,
        combinedProbability: entry.parlay.combinedProbability,
        fairDecimal: entry.parlay.fairDecimal,
        ...(entry.parlay.emptyReason !== undefined
          ? { emptyReason: entry.parlay.emptyReason }
          : {}),
        legs: entry.parlay.legs.map(({ pick }) => ({
          pick: {
            id: pick.id,
            league: pick.league,
            leagueLabel: pick.leagueLabel,
            label: pick.label,
            ...(pick.result !== undefined ? { result: pick.result } : {}),
          },
        })),
      },
    })),
  }));
}

export function encodeHistorialWire(ftGames: readonly PlatformGame[]): HistorialWirePayload {
  const finishedOnly = ftGames.filter((game) => game.status === "FT");
  const dict: string[] = [];
  const dictIndex = new Map<string, number>();

  const intern = (value: string | null | undefined): number => {
    if (value === undefined || value === null || value === "") return -1;
    const existing = dictIndex.get(value);
    if (existing !== undefined) return existing;
    const next = dict.length;
    dict.push(value);
    dictIndex.set(value, next);
    return next;
  };

  const games: HistorialWireGameTuple[] = finishedOnly.map((game) => {
    const kickoffMs = Date.parse(game.kickoffUtc);
    const kickoffEpochSec = Number.isFinite(kickoffMs) ? Math.floor(kickoffMs / 1000) : 0;
    const homeShortDiff = game.home.shortName === game.home.name ? "" : game.home.shortName;
    const awayShortDiff = game.away.shortName === game.away.name ? "" : game.away.shortName;
    const picks: HistorialWirePickTuple[] = game.picks.map((pick) => [
      pick.label,
      intern(pick.market),
      intern(pick.marketGroup),
      intern(pick.selectionKey),
      pick.line !== undefined ? pick.line : null,
      encodeResultCode(pick.result),
      pick.p,
      pick.fairDecimal,
      pick.marketDecimal,
      intern(resolveSlimBookLabel(pick)),
      CONFLICT_GROUP_INDEX.get(pick.conflictGroup) ?? DEFAULT_CONFLICT_GROUP_INDEX,
    ]);
    return [
      game.id,
      intern(game.league),
      intern(game.leagueLabel),
      kickoffEpochSec,
      game.score !== undefined ? game.score.home : null,
      game.score !== undefined ? game.score.away : null,
      game.home.slug,
      homeShortDiff,
      game.home.name,
      game.away.slug,
      awayShortDiff,
      game.away.name,
      picks,
    ];
  });

  return {
    v: HISTORIAL_WIRE_VERSION,
    d: dict,
    g: games,
    p: slimGradedParlays(finishedOnly),
  };
}

export function decodeHistorialWire(payload: HistorialWirePayload): HistorialDecodedGame[] {
  if (payload.v !== HISTORIAL_WIRE_VERSION) return [];
  const dict = payload.d;
  const decoded: HistorialDecodedGame[] = [];
  for (const row of payload.g) {
    const leagueRaw = readDictEntry(dict, row[1]);
    if (leagueRaw === undefined) continue;
    const league = parseLeagueId(leagueRaw);
    if (league === null) continue;
    const leagueLabel = readDictEntry(dict, row[2]) ?? leagueRaw;
    const kickoffUtc = new Date(row[3] * 1000).toISOString();
    const homeScore = row[4];
    const awayScore = row[5];
    const score =
      homeScore !== null && awayScore !== null ? { home: homeScore, away: awayScore } : undefined;
    const homeName = row[8];
    const awayName = row[11];
    const homeShort = row[7] || homeName;
    const awayShort = row[10] || awayName;
    const picks: HistorialDecodedPick[] = row[12].map((pickRow) => {
      const market = readDictEntry(dict, pickRow[1]);
      const marketGroup = readDictEntry(dict, pickRow[2]) ?? "";
      const selectionKey = readDictEntry(dict, pickRow[3]) ?? "";
      const line = pickRow[4];
      const resultCode = pickRow[5];
      const result = RESULT_BY_CODE[resultCode];
      const bookLabel = readDictEntry(dict, pickRow[9]);
      const conflictGroup = CONFLICT_GROUPS[pickRow[10]] ?? DEFAULT_CONFLICT_GROUP;
      return {
        label: pickRow[0],
        ...(market !== undefined ? { market } : {}),
        marketGroup,
        selectionKey,
        conflictGroup,
        ...(line !== null ? { line } : {}),
        ...(resultCode !== 0 ? { result } : {}),
        p: pickRow[6],
        fairDecimal: pickRow[7],
        marketDecimal: pickRow[8],
        ...(bookLabel !== undefined ? { marketBookLabel: bookLabel } : {}),
      };
    });
    decoded.push({
      id: row[0],
      league,
      leagueLabel,
      status: "FT",
      kickoffUtc,
      ...(score !== undefined ? { score } : {}),
      home: { slug: row[6], name: homeName, shortName: homeShort },
      away: { slug: row[9], name: awayName, shortName: awayShort },
      picks,
    });
  }
  return decoded;
}

export function toHistorialAuditMatchPick(
  game: HistorialDecodedGame,
  pick: HistorialDecodedPick,
  index: number,
): MatchPick {
  return {
    id: `${game.id}:h:${index}`,
    gameId: game.id,
    league: game.league,
    leagueLabel: game.leagueLabel,
    matchLabel: "",
    kickoffLocal: "",
    gameStatus: "FT",
    slotIndex: index,
    category: "principal",
    categoryLabel: "",
    risk: "medio",
    engineKey: "minkowski",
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
    fairAmerican: 0,
    marketDecimal: pick.marketDecimal,
    marketAmerican: null,
    ...(pick.marketBookLabel !== undefined ? { marketBookLabel: pick.marketBookLabel } : {}),
    ...(pick.bookQuotes !== undefined ? { bookQuotes: pick.bookQuotes } : {}),
    edgePts: null,
    confidenceScore: null,
    suggestedUnits: 0,
    ...(pick.result !== undefined ? { result: pick.result } : {}),
  };
}

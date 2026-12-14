import {
  asLeagueId,
  parseStrictFiniteNumber,
  sportHasDraw,
  sportScoringUnit,
  type LeagueId,
} from "@pitchlab/contracts/client";
import { checkParlayCompatibility, computeParlaySummary } from "../parlay-engine";
import { formatFairAmericanFromProb, formatFairDecimalFromProb } from "./fair-odds";
export { formatFairAmericanFromProb, formatFairDecimalFromProb } from "./fair-odds";
import {
  buildGoalModel,
  buildPointsModel,
  derivedMarketProbability,
} from "../spacetime-markets";
import type {
  MatchPick,
  PickConflictGroup,
  PlatformGame,
  PlatformLeagueSummary,
} from "../types";

export type LandingFormResult = "G" | "E" | "P";

export interface LandingHeroLeagueCard {
  league: LeagueId;
  status?: PlatformGame["status"];
  leagueShort: string;
  leagueLabel: string;
  leagueEmblemSrc?: string | null;
  roundLabel: string;
  whenLabel: string;
  venue?: string;
  projection?: {
    home: string;
    away: string;
    total: string;
    unitLabel: string;
  };
  cortexHighlight?: string;
  home: {
    slug: string;
    name: string;
    note: string;
    emblemSrc?: string | null;
    form?: readonly LandingFormResult[];
  };
  away: {
    slug: string;
    name: string;
    note: string;
    emblemSrc?: string | null;
    form?: readonly LandingFormResult[];
  };
  splitProbabilities: readonly number[];
  splitLabels: readonly string[];
  mostProbable: {
    label: string;
    p: number;
    fairAmerican: string;
    fairDecimal: string;
  };
  otherMarkets: ReadonlyArray<{
    label: string;
    p: number;
    fairAmerican: string;
  }>;
}

export interface LandingFinishedResultItem {
  id: string;
  league: LeagueId;
  leagueLabel: string;
  leagueEmblemSrc?: string | null;
  metaLabel: string;
  scoreLabel: string;
  home: { slug: string; name: string; emblemSrc?: string | null };
  away: { slug: string; name: string; emblemSrc?: string | null };
  pickLabel: string;
  p: number;
  fairAmerican: string;
  hit: boolean;
  kickoffUtc?: string;
  score?: { home: number; away: number };
}

export interface LandingParlayDemoData {
  isExample: boolean;
  legs: ReadonlyArray<{
    league: LeagueId;
    teamSlug: string;
    teamName: string;
    label: string;
    matchLabel: string;
    p: number;
  }>;
  blockedLeg: {
    label: string;
    conflictWithLabel: string;
  };
  combinedProbability: number;
  fairAmerican: string;
  note: string;
}

export interface LandingFeaturedCommunityPick {
  league: LeagueId;
  teamSlug: string;
  teamName: string;
  pickLabel: string;
  matchLabel: string;
  p: number;
  fairAmerican: string;
}

const LEAGUE_PRIORITY_ORDER: readonly LeagueId[] = [
  asLeagueId("liga-mx"),
  asLeagueId("nfl"),
  asLeagueId("premier-league"),
  asLeagueId("laliga"),
  asLeagueId("bundesliga"),
  asLeagueId("serie-a"),
  asLeagueId("ligue-1"),
  asLeagueId("nba"),
  asLeagueId("nhl"),
  asLeagueId("ncaaf"),
  asLeagueId("mlb"),
];

const LEAGUE_SHORT_NAMES: Readonly<Record<string, string>> = {
  "liga-mx": "Liga MX",
  nfl: "NFL",
  "premier-league": "Premier",
  laliga: "LaLiga",
  bundesliga: "Bundesliga",
  "serie-a": "Serie A",
  "ligue-1": "Ligue 1",
  nba: "NBA",
  nhl: "NHL",
  ncaaf: "NCAAF",
  mlb: "MLB",
};

export function formatPctEs(p: number): string {
  return `${(p * 100).toFixed(1)} %`;
}

function formatSignedAmericanInt(american: number): string {
  const rounded = Math.round(american);
  if (rounded < 0) {
    return `\u2212${Math.abs(rounded)}`;
  }
  return `+${rounded}`;
}

function formatTypographicMinus(label: string): string {
  return label
    .replace(/^-(\d)/, "\u2212$1")
    .replace(/(\s)-(\d)/g, "$1\u2212$2");
}

function teamDisplayName(team: { name: string; shortName: string }): string {
  return team.shortName || team.name;
}

function buildWhenLabel(game: PlatformGame): string {
  const ko = (game.kickoffLocal || "").trim();
  const day = (game.dayLabel || "").trim();
  if (!ko) return day;
  if (!day) return ko;
  if (ko.toLowerCase().includes(day.toLowerCase()) || ko.includes("·")) {
    return ko;
  }
  return `${day} · ${ko}`;
}

function buildRoundLabel(game: PlatformGame, summary?: PlatformLeagueSummary): string {
  const leagueTitle = summary?.label || game.leagueLabel;
  const round = (game.round || summary?.roundLabel || "").trim();
  if (!round) return leagueTitle;
  if (round.toLowerCase().includes(leagueTitle.toLowerCase())) {
    return round;
  }
  return `${leagueTitle} · ${round}`;
}

function normalizeFormToken(token: string): LandingFormResult | null {
  const upper = token.trim().toUpperCase();
  if (upper === "G" || upper === "W") return "G";
  if (upper === "E" || upper === "D") return "E";
  if (upper === "P" || upper === "L") return "P";
  return null;
}

function extractTeamForm(
  game: PlatformGame,
  side: "home" | "away",
): readonly LandingFormResult[] | undefined {
  const team = side === "home" ? game.home : game.away;
  if (team.form && team.form.length > 0) {
    const parsed = team.form
      .map(normalizeFormToken)
      .filter((item): item is LandingFormResult => item !== null)
      .slice(-5);
    if (parsed.length > 0) return parsed;
  }
  const factorNeedle = side === "home" ? "forma local" : "forma visitante";
  const formFactor = game.factors.find((factor) =>
    factor.label.toLowerCase().includes(factorNeedle),
  );
  if (!formFactor) return undefined;
  const sequencePart = formFactor.value.split("·")[0] ?? "";
  const parsed = sequencePart
    .split(/[-–\s,]+/)
    .map(normalizeFormToken)
    .filter((item): item is LandingFormResult => item !== null)
    .slice(-5);
  return parsed.length > 0 ? parsed : undefined;
}

function buildProjectionSummary(
  game: PlatformGame,
): LandingHeroLeagueCard["projection"] {
  if (!game.projection) return undefined;
  const unit = sportScoringUnit(game.sport);
  return {
    home: game.projection.home.toFixed(1),
    away: game.projection.away.toFixed(1),
    total: game.projection.total.toFixed(1),
    unitLabel: unit.short,
  };
}

function buildCortexHighlight(game: PlatformGame): string | undefined {
  const raw = (game.preGame?.cortexSynthesis ?? "").trim();
  const match = /Factores con más peso:\s*([^.]+)\./i.exec(raw);
  if (match && match[1]) {
    const cleaned = match[1]
      .trim()
      .replace(/\bxg\b/gi, "xG")
      .replace(/\bqb\b/gi, "QB");
    if (cleaned.length > 0) {
      return `Factores clave: ${cleaned}.`;
    }
  }
  const homePos = game.factors.find((f) =>
    f.label.toLowerCase().includes("posición local"),
  );
  const awayPos = game.factors.find((f) =>
    f.label.toLowerCase().includes("posición visitante"),
  );
  if (homePos && awayPos) {
    return `Tabla: ${homePos.value} frente a ${awayPos.value}.`;
  }
  return undefined;
}

function buildTeamNote(
  game: PlatformGame,
  side: "home" | "away",
): string {
  const team = side === "home" ? game.home : game.away;
  if (team.record && team.record.trim().length > 0) {
    return team.record.trim();
  }
  if (!game.projection) {
    return side === "home" ? "Local" : "Visitante";
  }
  const unit = sportScoringUnit(game.sport);
  const projVal = side === "home" ? game.projection.home : game.projection.away;
  return `${side === "home" ? "Local" : "Visitante"} · proy. ${projVal.toFixed(1)} ${unit.short}`;
}

function readableMarketLabel(row: { group: string; market: string; label: string; selection: string }): string {
  const label = row.label.trim();
  if (/^(sí|si|no)$/i.test(label)) return `${row.group}: ${label}`;
  if (row.market === "totals" && /^(más|menos)( de [\d.]+)?$/i.test(label)) {
    const line = /[\d.]+/.exec(row.selection)?.[0] ?? /[\d.]+/.exec(row.group)?.[0];
    const base = /de [\d.]+/.test(label) ? label : `${label} de ${line ?? ""}`.trim();
    return `${base} ${/punto|total \d/i.test(row.group) ? "puntos" : "goles"}`;
  }
  return label;
}

function deriveOtherMarketsForGame(
  game: PlatformGame,
  mostProbableLabel: string,
): Array<{ label: string; p: number; fairAmerican: string }> {
  const homeName = teamDisplayName(game.home);
  const awayName = teamDisplayName(game.away);

  if (game.markets && game.markets.length > 0) {
    const filtered = game.markets.filter(
      (row) =>
        row.market !== "h2h" &&
        row.label !== mostProbableLabel &&
        row.p >= 0.18 &&
        row.p <= 0.94,
    );
    const bestByMarket = new Map<string, (typeof filtered)[number]>();
    for (const row of filtered) {
      const current = bestByMarket.get(row.market);
      if (!current || row.p > current.p) bestByMarket.set(row.market, row);
    }
    const chosen = Array.from(bestByMarket.values())
      .slice(0, 3)
      .map((row) => ({
        label: formatTypographicMinus(readableMarketLabel(row)),
        p: row.p,
        fairAmerican: formatFairAmericanFromProb(row.p),
      }));
    if (chosen.length >= 3) return chosen;
  }

  if (!game.x12 || !game.projection) {
    return [];
  }

  const [pHome, pDraw, pAway] = game.x12;
  const fallbackRows: Array<{ label: string; p: number }> = [];
  const hasDraw = sportHasDraw(game.sport);

  if (!hasDraw) {
    const isPointsSport = sportScoringUnit(game.sport).short === "pts";
    const margin = game.projection.home - game.projection.away;
    const pointsModel = isPointsSport
      ? buildPointsModel(game.projection.total, margin, pHome)
      : buildGoalModel(game.projection.total, margin);
    if (pointsModel) {
      const spreadHalf = Math.round(Math.abs(margin)) + 0.5;
      const favIsHome = pHome >= pAway;
      const dogSpreadP = derivedMarketProbability(
        pointsModel,
        "spreads",
        favIsHome ? "away" : "home",
        spreadHalf,
      );
      if (dogSpreadP !== null) {
        fallbackRows.push({
          label: `${favIsHome ? awayName : homeName} +${spreadHalf}`,
          p: dogSpreadP,
        });
      }
      const totalHalf = Math.floor(game.projection.total) + 0.5;
      const overP = derivedMarketProbability(pointsModel, "totals", "over", totalHalf);
      if (overP !== null) {
        const useOver = overP >= 0.5;
        fallbackRows.push({
          label: `${useOver ? "Más" : "Menos"} de ${totalHalf} ${isPointsSport ? "puntos" : "goles"}`,
          p: useOver ? overP : 1 - overP,
        });
      }
      const favTeamHalf =
        Math.floor(favIsHome ? game.projection.home : game.projection.away) + 0.5;
      const teamOverP = derivedMarketProbability(
        pointsModel,
        "team_totals",
        favIsHome ? "home_over" : "away_over",
        favTeamHalf,
      );
      if (teamOverP !== null) {
        fallbackRows.push({
          label: `${favIsHome ? homeName : awayName} más de ${favTeamHalf} ${isPointsSport ? "pts" : "goles"}`,
          p: teamOverP,
        });
      }
    }
    const dogP = Math.min(pHome, pAway);
    const dogName = pHome < pAway ? homeName : awayName;
    if (fallbackRows.length < 3 && dogP > 0.02) {
      fallbackRows.push({ label: `${dogName} gana`, p: dogP });
    }
  } else {
    const favIsHome = pHome >= pAway;
    const dcFavP = Math.min(0.97, (favIsHome ? pHome : pAway) + pDraw);
    fallbackRows.push({
      label: `${favIsHome ? homeName : awayName} o empate`,
      p: dcFavP,
    });

    const goalModel = buildGoalModel(
      game.projection.total,
      game.projection.home - game.projection.away,
    );
    if (goalModel) {
      const over15 = derivedMarketProbability(goalModel, "totals", "over_1.5", 1.5);
      if (over15 !== null) {
        fallbackRows.push({ label: "Más de 1.5 goles", p: over15 });
      }
      const over25 = derivedMarketProbability(goalModel, "totals", "over_2.5", 2.5);
      if (over25 !== null) {
        fallbackRows.push({ label: "Más de 2.5 goles", p: over25 });
      }
      const bttsYes = derivedMarketProbability(goalModel, "btts", "yes", undefined);
      if (bttsYes !== null && fallbackRows.length < 3) {
        fallbackRows.push({ label: "Ambos anotan", p: bttsYes });
      }
    } else {
      const eitherWins = Math.min(0.97, pHome + pAway);
      fallbackRows.push({ label: `${homeName} o ${awayName}`, p: eitherWins });
      const dcOther = Math.min(0.97, (favIsHome ? pAway : pHome) + pDraw);
      fallbackRows.push({
        label: `${favIsHome ? awayName : homeName} o empate`,
        p: dcOther,
      });
    }
  }

  return fallbackRows
    .filter((row) => row.label !== mostProbableLabel && row.p > 0.02 && row.p < 0.99)
    .slice(0, 3)
    .map((row) => ({
      label: formatTypographicMinus(row.label),
      p: row.p,
      fairAmerican: formatFairAmericanFromProb(row.p),
    }));
}

function pickPreferredHeroGame(
  league: LeagueId,
  leagueGames: readonly PlatformGame[],
): PlatformGame | undefined {
  const withForecast = leagueGames.filter(
    (game) =>
      game.hasForecast !== false &&
      game.x12 !== null &&
      game.x12[0] + game.x12[1] + game.x12[2] > 0 &&
      game.projection !== null,
  );
  if (withForecast.length === 0) return undefined;
  const upcoming = withForecast.filter((game) => game.status === "NS");
  const live = withForecast.filter((game) => game.status === "LIVE");
  const pool = upcoming.length ? upcoming : live.length ? live : withForecast;

  if (league === "liga-mx") {
    const qroMty = pool.find(
      (g) =>
        (g.home.slug.includes("queretaro") || g.home.name.includes("Querétaro")) &&
        (g.away.slug.includes("monterrey") || g.away.name.includes("Monterrey")),
    );
    if (qroMty) return qroMty;
  }

  if (league === "nfl") {
    const nygWas = pool.find(
      (g) =>
        (g.home.slug.includes("giants") || g.home.name.includes("Giants")) &&
        (g.away.slug.includes("commanders") ||
          g.away.slug.includes("washington") ||
          g.away.name.includes("Washington")),
    );
    if (nygWas) return nygWas;
  }

  return pool[0];
}

export function buildHeroLeagueCards(
  games: readonly PlatformGame[],
  leagues?: readonly PlatformLeagueSummary[],
): LandingHeroLeagueCard[] {
  const summaryByLeague = new Map<LeagueId, PlatformLeagueSummary>();
  for (const lg of leagues ?? []) {
    summaryByLeague.set(lg.league, lg);
  }

  const presentLeagues = new Set<LeagueId>(games.map((g) => g.league));
  const orderedLeagues: LeagueId[] = [
    ...LEAGUE_PRIORITY_ORDER.filter((lg) => presentLeagues.has(lg)),
    ...Array.from(presentLeagues).filter((lg) => !LEAGUE_PRIORITY_ORDER.includes(lg)),
  ];

  const cards: LandingHeroLeagueCard[] = [];

  for (const league of orderedLeagues) {
    const leagueGames = games.filter((g) => g.league === league);
    const chosen = pickPreferredHeroGame(league, leagueGames);
    if (!chosen || !chosen.x12) continue;

    const summary = summaryByLeague.get(league);
    const homeName = teamDisplayName(chosen.home);
    const awayName = teamDisplayName(chosen.away);
    const hasDraw = sportHasDraw(chosen.sport);

    const [rawHome, rawDraw, rawAway] = chosen.x12;
    const splitProbabilities = !hasDraw
      ? [rawHome, rawAway]
      : [rawHome, rawDraw, rawAway];
    const splitLabels = !hasDraw
      ? [homeName, awayName]
      : [homeName, "Empate", awayName];

    const h2hCandidates = !hasDraw
      ? [
          { label: `${homeName} gana`, p: rawHome },
          { label: `${awayName} gana`, p: rawAway },
        ]
      : [
          { label: `${homeName} gana`, p: rawHome },
          { label: "Empate", p: rawDraw },
          { label: `${awayName} gana`, p: rawAway },
        ];

    const best = h2hCandidates.reduce(
      (acc, cur) => (cur.p > acc.p ? cur : acc),
      h2hCandidates[0]!,
    );

    cards.push({
      league,
      status: chosen.status,
      leagueShort: LEAGUE_SHORT_NAMES[league] ?? summary?.label ?? chosen.leagueLabel,
      leagueLabel: summary?.label ?? chosen.leagueLabel,
      roundLabel: buildRoundLabel(chosen, summary),
      whenLabel: buildWhenLabel(chosen),
      venue: chosen.venue?.trim() || undefined,
      projection: buildProjectionSummary(chosen),
      cortexHighlight: buildCortexHighlight(chosen),
      home: {
        slug: chosen.home.slug,
        name: homeName,
        note: buildTeamNote(chosen, "home"),
        form: extractTeamForm(chosen, "home"),
      },
      away: {
        slug: chosen.away.slug,
        name: awayName,
        note: buildTeamNote(chosen, "away"),
        form: extractTeamForm(chosen, "away"),
      },
      splitProbabilities,
      splitLabels,
      mostProbable: {
        label: best.label,
        p: best.p,
        fairAmerican: formatFairAmericanFromProb(best.p),
        fairDecimal: formatFairDecimalFromProb(best.p),
      },
      otherMarkets: deriveOtherMarketsForGame(chosen, best.label),
    });
  }

  return cards;
}

export function buildFinishedResultItems(
  finishedGames: readonly PlatformGame[],
  limit?: number,
): LandingFinishedResultItem[] {
  const completed = finishedGames
    .filter(
      (game) =>
        game.status === "FT" &&
        game.score !== undefined &&
        game.picks.length > 0 &&
        (game.picks[0]?.result === "hit" || game.picks[0]?.result === "miss"),
    )
    .slice()
    .sort((a, b) => {
      const ta = Date.parse(a.kickoffUtc);
      const tb = Date.parse(b.kickoffUtc);
      if (Number.isFinite(ta) && Number.isFinite(tb) && tb !== ta) {
        return tb - ta;
      }
      return 0;
    });

  const items: LandingFinishedResultItem[] = completed.map((game) => {
    const fpk = game.picks[0]!;
    const homeName = teamDisplayName(game.home);
    const awayName = teamDisplayName(game.away);
    const score = game.score!;

    return {
      id: game.id,
      league: game.league,
      leagueLabel: game.leagueLabel,
      metaLabel: `${game.leagueLabel} · ${game.dayLabel}`,
      scoreLabel: `${homeName} ${score.home}\u2013${score.away} ${awayName}`,
      home: { slug: game.home.slug, name: homeName },
      away: { slug: game.away.slug, name: awayName },
      pickLabel: formatTypographicMinus(fpk.label),
      p: fpk.p,
      fairAmerican: formatFairAmericanFromProb(fpk.p),
      hit: fpk.result === "hit",
      kickoffUtc: game.kickoffUtc,
      score: { home: score.home, away: score.away },
    };
  });

  return typeof limit === "number" ? items.slice(0, limit) : items;
}

function buildOpposingSyntheticPick(
  game: PlatformGame,
  referenceLeg: MatchPick,
): MatchPick {
  const homeName = teamDisplayName(game.home);
  const awayName = teamDisplayName(game.away);
  const pHome = game.x12?.[0] ?? 0.5;
  const pAway = game.x12?.[2] ?? 0.5;
  let conflictGroup: PickConflictGroup = "home_side";
  let label = `${homeName} gana`;
  let p = pHome;

  switch (referenceLeg.conflictGroup) {
    case "away_side":
      conflictGroup = "home_side";
      label = `${homeName} gana`;
      p = pHome;
      break;
    case "home_side":
      conflictGroup = "away_side";
      label = `${awayName} gana`;
      p = pAway;
      break;
    case "draw_side":
      conflictGroup = pHome >= pAway ? "home_side" : "away_side";
      label =
        conflictGroup === "home_side" ? `${homeName} gana` : `${awayName} gana`;
      p = conflictGroup === "home_side" ? pHome : pAway;
      break;
    case "over_total":
      conflictGroup = "under_total";
      label = referenceLeg.label.replace(/^Más/i, "Menos");
      p = Math.max(0.05, 1 - referenceLeg.p);
      break;
    case "under_total":
      conflictGroup = "over_total";
      label = referenceLeg.label.replace(/^Menos/i, "Más");
      p = Math.max(0.05, 1 - referenceLeg.p);
      break;
    case "btts_yes":
      conflictGroup = "btts_no";
      label = "Ambos anotan: No";
      p = Math.max(0.05, 1 - referenceLeg.p);
      break;
    case "btts_no":
      conflictGroup = "btts_yes";
      label = "Ambos anotan: Sí";
      p = Math.max(0.05, 1 - referenceLeg.p);
      break;
    case "independent":
      conflictGroup = "away_side";
      label = `${awayName} gana`;
      p = pAway;
      break;
  }

  return {
    ...referenceLeg,
    id: `${game.id}-opposing-demo`,
    conflictGroup,
    label,
    p,
    fairDecimal: parseStrictFiniteNumber(formatFairDecimalFromProb(p)) ?? 2,
    isRedacted: false,
  };
}

function buildExampleParlayFallback(): LandingParlayDemoData {
  const ligaMxId = asLeagueId("liga-mx");
  const basePick: MatchPick = {
    id: "example-leg-1",
    gameId: "example-qro-mty",
    league: ligaMxId,
    leagueLabel: "Liga MX",
    matchLabel: "Querétaro vs Monterrey",
    kickoffLocal: "Sáb · 17:00",
    gameStatus: "NS",
    slotIndex: 0,
    category: "conservador",
    categoryLabel: "Doble oportunidad",
    risk: "conservador",
    engineKey: "singularity",
    engineName: "PitchLab Singularity",
    marketGroup: "double_chance",
    selectionKey: "x2",
    conflictGroup: "away_side",
    label: "Monterrey o empate",
    rationale: "Ejemplo demostrativo",
    p: 0.723,
    fairDecimal: 1.38,
    fairAmerican: -261,
    marketDecimal: null,
    marketAmerican: null,
    edgePts: null,
    confidenceScore: 72,
    suggestedUnits: 1,
  };
  const secondPick: MatchPick = {
    ...basePick,
    id: "example-leg-2",
    slotIndex: 1,
    category: "totales",
    categoryLabel: "Totales",
    marketGroup: "totals",
    selectionKey: "over_1.5",
    conflictGroup: "over_total",
    label: "Más de 1.5 goles",
    p: 0.804,
    fairDecimal: 1.24,
    fairAmerican: -410,
  };
  const opposingPick: MatchPick = {
    ...basePick,
    id: "example-leg-blocked",
    conflictGroup: "home_side",
    selectionKey: "home",
    label: "Querétaro gana",
    p: 0.277,
    fairDecimal: 3.61,
    fairAmerican: 261,
  };

  void checkParlayCompatibility([{ pick: basePick }], opposingPick, true);
  const summary = computeParlaySummary([{ pick: basePick }, { pick: secondPick }]);

  return {
    isExample: true,
    legs: [
      {
        league: ligaMxId,
        teamSlug: "monterrey",
        teamName: "Monterrey",
        label: basePick.label,
        matchLabel: basePick.matchLabel,
        p: basePick.p,
      },
      {
        league: ligaMxId,
        teamSlug: "monterrey",
        teamName: "Monterrey",
        label: secondPick.label,
        matchLabel: secondPick.matchLabel,
        p: secondPick.p,
      },
    ],
    blockedLeg: {
      label: opposingPick.label,
      conflictWithLabel: basePick.label,
    },
    combinedProbability: summary.combinedProbability,
    fairAmerican: formatSignedAmericanInt(summary.fairAmerican),
    note: "Las dos son del mismo partido: la probabilidad combinada tiene en cuenta que van juntas.",
  };
}

export function buildParlayDemoData(
  games: readonly PlatformGame[],
): LandingParlayDemoData {
  const upcoming = games.filter((game) => game.status !== "FT");
  if (upcoming.length === 0) {
    return buildExampleParlayFallback();
  }

  const prioritized = upcoming.slice().sort((a, b) => {
    const aQroMty =
      a.league === "liga-mx" &&
      a.home.slug.includes("queretaro") &&
      a.away.slug.includes("monterrey")
        ? 0
        : a.league === "liga-mx"
          ? 1
          : 2;
    const bQroMty =
      b.league === "liga-mx" &&
      b.home.slug.includes("queretaro") &&
      b.away.slug.includes("monterrey")
        ? 0
        : b.league === "liga-mx"
          ? 1
          : 2;
    return aQroMty - bQroMty;
  });

  for (const game of prioritized) {
    const unlocked = game.picks.filter(
      (pk) => !pk.isRedacted && pk.gameStatus !== "FT",
    );
    if (unlocked.length < 2) continue;

    for (let i = 0; i < unlocked.length; i += 1) {
      const legA = unlocked[i]!;
      if (legA.conflictGroup === "independent") continue;

      const legB = unlocked.find(
        (cand, idx) =>
          idx !== i &&
          cand.conflictGroup !== legA.conflictGroup &&
          checkParlayCompatibility([{ pick: legA }], cand, true).allowed,
      );
      if (!legB) continue;

      const existingConflict = unlocked.find(
        (cand) =>
          cand.id !== legA.id &&
          cand.id !== legB.id &&
          !checkParlayCompatibility([{ pick: legA }], cand, true).allowed,
      );
      const opposingCandidate =
        existingConflict ?? buildOpposingSyntheticPick(game, legA);
      const compatCheck = checkParlayCompatibility(
        [{ pick: legA }],
        opposingCandidate,
        true,
      );
      if (compatCheck.allowed) continue;

      const summary = computeParlaySummary([{ pick: legA }, { pick: legB }]);
      const homeName = teamDisplayName(game.home);
      const awayName = teamDisplayName(game.away);
      const matchLabel = `${homeName} vs ${awayName}`;
      const pHome = game.x12?.[0] ?? 0.5;
      const pAway = game.x12?.[2] ?? 0.5;
      const favTeam = pAway > pHome ? game.away : game.home;

      return {
        isExample: false,
        legs: [legA, legB].map((pk) => {
          const team =
            pk.conflictGroup === "away_side"
              ? game.away
              : pk.conflictGroup === "home_side"
                ? game.home
                : favTeam;
          return {
            league: game.league,
            teamSlug: team.slug,
            teamName: teamDisplayName(team),
            label: formatTypographicMinus(pk.label),
            matchLabel,
            p: pk.p,
          };
        }),
        blockedLeg: {
          label: formatTypographicMinus(opposingCandidate.label),
          conflictWithLabel: formatTypographicMinus(legA.label),
        },
        combinedProbability: summary.combinedProbability,
        fairAmerican: formatSignedAmericanInt(summary.fairAmerican),
        note: "Las dos son del mismo partido: la probabilidad combinada tiene en cuenta que van juntas.",
      };
    }
  }

  return buildExampleParlayFallback();
}

export const DEFAULT_FEATURED_COMMUNITY_PICK: LandingFeaturedCommunityPick = {
  league: asLeagueId("nfl"),
  teamSlug: "washington-commanders",
  teamName: "Washington",
  pickLabel: "Washington +7.5",
  matchLabel: "NY Giants vs Washington · NFL",
  p: 0.639,
  fairAmerican: "\u2212177",
};

export function buildFeaturedCommunityPick(
  games: readonly PlatformGame[],
  tipsterWeeklyPickId?: string,
): LandingFeaturedCommunityPick {
  if (tipsterWeeklyPickId) {
    for (const game of games) {
      const weekly = game.picks.find(
        (pk) => pk.id === tipsterWeeklyPickId && !pk.isRedacted,
      );
      if (weekly) {
        const team =
          weekly.conflictGroup === "away_side" ? game.away : game.home;
        return {
          league: game.league,
          teamSlug: team.slug,
          teamName: teamDisplayName(team),
          pickLabel: formatTypographicMinus(weekly.label),
          matchLabel: `${teamDisplayName(game.home)} vs ${teamDisplayName(game.away)} · ${game.leagueLabel}`,
          p: weekly.p,
          fairAmerican: formatFairAmericanFromProb(weekly.p),
        };
      }
    }
  }

  const nflGame =
    games.find((g) => g.league === "nfl" && g.status !== "FT" && g.x12 !== null) ??
    games.find((g) => g.league === "nfl" && g.x12 !== null) ??
    games.find((g) => g.status !== "FT" && g.x12 !== null);

  if (nflGame) {
    const openPick = nflGame.picks.find((pk) => !pk.isRedacted);
    if (openPick) {
      const team =
        openPick.conflictGroup === "away_side" ? nflGame.away : nflGame.home;
      return {
        league: nflGame.league,
        teamSlug: team.slug,
        teamName: teamDisplayName(team),
        pickLabel: formatTypographicMinus(openPick.label),
        matchLabel: `${teamDisplayName(nflGame.home)} vs ${teamDisplayName(nflGame.away)} · ${nflGame.leagueLabel}`,
        p: openPick.p,
        fairAmerican: formatFairAmericanFromProb(openPick.p),
      };
    }

    if (nflGame.x12) {
      const favHome = nflGame.x12[0] >= nflGame.x12[2];
      const team = favHome ? nflGame.home : nflGame.away;
      const p = favHome ? nflGame.x12[0] : nflGame.x12[2];
      return {
        league: nflGame.league,
        teamSlug: team.slug,
        teamName: teamDisplayName(team),
        pickLabel: `${teamDisplayName(team)} gana`,
        matchLabel: `${teamDisplayName(nflGame.home)} vs ${teamDisplayName(nflGame.away)} · ${nflGame.leagueLabel}`,
        p,
        fairAmerican: formatFairAmericanFromProb(p),
      };
    }
  }

  return DEFAULT_FEATURED_COMMUNITY_PICK;
}

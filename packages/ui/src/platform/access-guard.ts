import type {
  MatchPick,
  OddsFormat,
  PlatformDataset,
  PlatformGame,
  ViewerRole,
} from "./types";
import { profileRecord } from "./profile-stats";

export function isPickUnlocked(
  pick: Pick<MatchPick, "isDailyOpenPromo" | "isTipsterWeeklyOpen" | "isRedacted">,
  gameStatus: "NS" | "FT" | "LIVE",
  viewerRole: ViewerRole,
): boolean {
  if (pick.isRedacted) {
    return false;
  }
  if (gameStatus === "FT") {
    return true;
  }
  if (viewerRole !== "visitor") {
    return true;
  }
  return Boolean(pick.isDailyOpenPromo || pick.isTipsterWeeklyOpen);
}
export function isPreGameIntelUnlocked(
  game: Pick<PlatformGame, "status" | "picks" | "preGame">,
  viewerRole: ViewerRole,
): boolean {
  if (game.preGame.isRedacted) {
    return false;
  }
  if (game.status === "FT") {
    return true;
  }
  if (viewerRole !== "visitor") {
    return true;
  }
  return game.picks.some((p) => p.isDailyOpenPromo || p.isTipsterWeeklyOpen);
}
export function canRevealPickOnShare(
  gameStatus: "NS" | "FT" | "LIVE",
  viewerRole: ViewerRole,
  isTipsterPromoShare: boolean,
): boolean {
  if (gameStatus === "FT") {
    return true;
  }
  if (isTipsterPromoShare && (viewerRole === "tipster" || viewerRole === "admin")) {
    return true;
  }
  return false;
}
export function redactDatasetForVisitor(
  dataset: PlatformDataset,
  extraUnlockedPickIds: ReadonlySet<string> = new Set(),
  extraTipsterSlugsByPickId?: ReadonlyMap<string, string>,
): PlatformDataset {
  const games: PlatformGame[] = dataset.games.map((game) => {
    if (game.status === "FT") {
      return game;
    }
    const hasPromoOpenPick = game.picks.some(
      (p) => Boolean(p.isDailyOpenPromo) || Boolean(p.isTipsterWeeklyOpen),
    );
    const keepHeroProjection = hasPromoOpenPick;
    return {
      id: game.id,
      league: game.league,
      leagueLabel: game.leagueLabel,
      ...(game.leagueLogoUrl ? { leagueLogoUrl: game.leagueLogoUrl } : {}),
      sport: game.sport,
      round: game.round,
      dayId: game.dayId,
      dayLabel: game.dayLabel,
      kickoffUtc: game.kickoffUtc,
      kickoffLocal: game.kickoffLocal,
      venue: game.venue,
      ...(game.referee ? { referee: game.referee } : {}),
      status: game.status,
      ...(game.score ? { score: game.score } : {}),
      home: game.home,
      away: game.away,
      hasForecast: game.hasForecast,
      x12: !game.x12 ? null : keepHeroProjection ? game.x12 : [0, 0, 0],
      projection: !game.projection
        ? null
        : keepHeroProjection
          ? game.projection
          : { home: 0, away: 0, total: 0 },
      goalLine: hasPromoOpenPick ? (game.goalLine ?? null) : null,
      confidenceScore: game.confidenceScore === null ? null : hasPromoOpenPick ? game.confidenceScore : 0,
      confidenceLevel: game.confidenceLevel === null ? null : hasPromoOpenPick ? game.confidenceLevel : "media",
      picks: game.picks.map((pick) => {
        const extraSlug = extraTipsterSlugsByPickId?.get(pick.id);
        const open =
          Boolean(pick.isDailyOpenPromo) ||
          Boolean(pick.isTipsterWeeklyOpen) ||
          extraUnlockedPickIds.has(pick.id);
        if (open) {
          return extraSlug
            ? { ...pick, isTipsterWeeklyOpen: true, tipsterSlug: extraSlug, isRedacted: false }
            : pick;
        }
        return {
          id: pick.id,
          gameId: pick.gameId,
          league: pick.league,
          leagueLabel: pick.leagueLabel,
          matchLabel: pick.matchLabel,
          kickoffLocal: pick.kickoffLocal,
          gameStatus: pick.gameStatus,
          slotIndex: pick.slotIndex,
          category: pick.category,
          categoryLabel: pick.categoryLabel,
          risk: "medio",
          engineKey: "singularity",
          engineName: "PitchLab Spacetime Suite",
          marketGroup: "locked",
          selectionKey: "locked",
          conflictGroup: "independent",
          label: "Selección reservada Pase PitchLab Ultra",
          rationale:
            "Activa tu prueba gratis de Pase PitchLab Ultra para desbloquear todos los picks del partido.",
          p: 0,
          fairDecimal: 0,
          fairAmerican: 0,
          marketDecimal: null,
          marketAmerican: null,
          edgePts: null,
          confidenceScore: 0,
          suggestedUnits: 0,
          result: null,
          isDailyOpenPromo: false,
          isTipsterWeeklyOpen: false,
          isRedacted: true,
        };
      }),
      parlayCandidates: [],
      preGame: hasPromoOpenPick
        ? {
            cortexSynthesis: game.preGame.cortexSynthesis,
            tacticalKeys: game.preGame.tacticalKeys,
            lineupStatusLabel: game.preGame.lineupStatusLabel,
            lineupsConfirmed60m: false,
            confirmedLineups: null,
            absences: [],
            moneyFlow: null,
            isRedacted: false,
          }
        : {
            cortexSynthesis:
              "Radiografía ejecutiva de PitchLab Cortex IA y reporte de bajas 60m reservados para socios con Pase PitchLab Ultra activo.",
            tacticalKeys: [
              "Síntesis cuantitativa bloqueada en vista visitante",
              "Reporte de convocatoria 60m protegido",
            ],
            lineupStatusLabel: "Convocatoria 60m reservada",
            lineupsConfirmed60m: false,
            confirmedLineups: null,
            absences: [],
            moneyFlow: null,
            isRedacted: true,
          },
      markets: [],
      factors: [],
      headToHead: game.headToHead,
      ...(game.restDays ? { restDays: game.restDays } : {}),
      updatedAtLabel: game.updatedAtLabel,
      spacetime: null,
    };
  });
  return {
    generatedAt: dataset.generatedAt,
    ...(dataset.serverNowUtc ? { serverNowUtc: dataset.serverNowUtc } : {}),
    leagues: dataset.leagues,
    games,
    playerProps: [],
    dailyPromoPickId: dataset.dailyPromoPickId,
    tipsterWeeklyPickId: dataset.tipsterWeeklyPickId,
    tipsterWeeklySlug: dataset.tipsterWeeklySlug,
    isServerRedactedForVisitor: true,
  };
}
export interface WatermarkIdentity {
  handle: string;

  referralCode?: string | null;
}
export function getSessionWatermark(
  viewerRole: ViewerRole,
  identity: WatermarkIdentity | null = null,
): string {
  if (viewerRole === "visitor") return "PITCHLAB · VISTA PREVIA";
  if (identity) {
    const code = identity.referralCode?.trim();
    return code ? `@${identity.handle} · ${code}` : `@${identity.handle}`;
  }
  return "PITCHLAB · SOCIO BETA";
}
const ZW_ZERO = "​";
const ZW_ONE = "‌";
const ZW_EDGE = "⁠";

export function encodeForensicTag(text: string): string {
  const bits = Array.from(new TextEncoder().encode(text))
    .map((b) => b.toString(2).padStart(8, "0"))
    .join("");
  return ZW_EDGE + bits.replace(/0/g, ZW_ZERO).replace(/1/g, ZW_ONE) + ZW_EDGE;
}
export function decodeForensicTag(text: string): string | null {
  const m = new RegExp(`${ZW_EDGE}([${ZW_ZERO}${ZW_ONE}]+)${ZW_EDGE}`).exec(text);
  if (!m || m[1]!.length % 8 !== 0) return null;
  const bits = m[1]!.replace(new RegExp(ZW_ZERO, "g"), "0").replace(new RegExp(ZW_ONE, "g"), "1");
  const bytes = new Uint8Array(bits.length / 8);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return new TextDecoder().decode(bytes);
}
export { containsExternalLink, isDisposableEmailDomain, normalizeTrialEmail } from "@pitchlab/contracts";

export function formatOddsValue(
  decimalOdds: number,
  format: OddsFormat,
): string {
  const safeDec = Math.max(1.02, decimalOdds);
  if (format === "decimal") {
    return safeDec.toFixed(2);
  }
  if (safeDec >= 2.0) {
    const am = Math.round((safeDec - 1) * 100);
    return `+${am}`;
  }
  const am = Math.round(-100 / (safeDec - 1));
  return `${am}`;
}
export function decimalToAmericanInt(decimalOdds: number): number {
  const safeDec = Math.max(1.02, decimalOdds);
  if (safeDec >= 2.0) {
    return Math.round((safeDec - 1) * 100);
  }
  return Math.round(-100 / (safeDec - 1));
}
export function pickReferenceDecimal(pick: {
  marketDecimal: number | null;
  fairDecimal: number;
}): number {
  return pick.marketDecimal ?? pick.fairDecimal;
}
export function hasBookOdds(pick: { marketDecimal: number | null }): boolean {
  return pick.marketDecimal !== null;
}
export function formatEdgePts(edgePts: number | null): string {
  if (edgePts === null) return "Sin momio";
  return `${edgePts >= 0 ? "+" : ""}${edgePts.toFixed(1)} pts`;
}
export function journalRecord(
  journal: ReadonlyArray<{
    status: "pending" | "won" | "lost" | "void";
    units: number;
    userDecimal: number;
    clvPct?: number | null;
  }>,
): { settled: number; netUnits: number; avgClvPct: number | null; label: string } {
  const { settled, netUnits, avgClvPct } = profileRecord(journal);
  const units = `${netUnits >= 0 ? "+" : ""}${netUnits.toFixed(1)}u`;
  return {
    settled,
    netUnits,
    avgClvPct,
    label: settled === 0 ? "Sin picks liquidados" : `${units} · ${settled} picks`,
  };
}

export type PickProfile = "conservadora" | "intermedia" | "arriesgada";
export interface PickCandidate {
  market: string;
  selection: string;
  line?: number;
  p: number;
  fairOdds: number;
  label: string;
}
export interface Pick extends PickCandidate {
  profile: PickProfile;
}
export const PICK_PROFILES: ReadonlyArray<{
  profile: PickProfile;
  min: number;
  max: number;
  minFairOdds?: number;
}> = [
  { profile: "intermedia", min: 0.52, max: 0.7 },
  { profile: "conservadora", min: 0.7, max: 0.97 },
  { profile: "arriesgada", min: 0.3, max: 0.52, minFairOdds: 1.9 },
];
const EXCLUDED_MARKETS = new Set(["correct_score"]);
export { selectionHolds } from "@pitchlab/contracts";
import { selectionHolds } from "@pitchlab/contracts";
export function picksCompatible(
  picks: ReadonlyArray<Pick | PickCandidate>,
  maxScore: number,
): boolean {
  if (picks.length < 2) return true;
  for (let h = 0; h <= maxScore; h++) {
    for (let a = 0; a <= maxScore; a++) {
      if (picks.every((p) => selectionHolds(p, h, a) === true)) return true;
    }
  }
  return false;
}
export function selectPicks(
  candidates: readonly PickCandidate[],
  options: { maxScore: number },
): Pick[] {
  const eligible = candidates.filter(
    (c) => !EXCLUDED_MARKETS.has(c.market) && selectionHolds(c, 0, 0) !== null,
  );
  const chosen: Pick[] = [];
  for (const rule of PICK_PROFILES) {
    const inBand = eligible
      .filter(
        (c) =>
          c.p >= rule.min &&
          c.p < rule.max &&
          (rule.minFairOdds === undefined || c.fairOdds >= rule.minFairOdds),
      )
      .sort((a, b) => b.p - a.p || a.market.localeCompare(b.market));
    const pick = inBand.find((c) =>
      picksCompatible([...chosen, { ...c, profile: rule.profile }], options.maxScore),
    );
    if (pick) chosen.push({ ...pick, profile: rule.profile });
  }
  const order: Record<PickProfile, number> = { conservadora: 0, intermedia: 1, arriesgada: 2 };
  return chosen.sort((a, b) => order[a.profile] - order[b.profile]);
}
const TOTAL_UNIT_RE = /\b(goles?|puntos?|carreras?|c[oó]rners?|faltas?|tarjetas?|tiros?|remates?)\b/i;
function inferTotalUnitFromGroup(
  groupName: string,
  market: string,
  line: number | undefined,
  allGroupNames: string,
): string {
  const m = market.toLowerCase();
  if (m.includes("corner")) return "córners";
  if (m.includes("foul")) return "faltas";
  if (m.includes("card") || m.includes("yellow")) return "tarjetas";
  if (m.includes("shot")) return "tiros";
  const g = groupName.toLowerCase();
  if (g.includes("carrera") || g.includes("run")) return "carreras";
  if (g.includes("gol")) return "goles";
  if (g.includes("punto") || g.includes("pts")) return "puntos";
  if (g.includes("córner") || g.includes("corner")) return "córners";
  if (g.includes("falta")) return "faltas";
  if (g.includes("tarjeta")) return "tarjetas";
  if (allGroupNames.includes("carrera") || allGroupNames.includes("run line")) return "carreras";
  if (
    allGroupNames.includes("puck") ||
    allGroupNames.includes("ambos anotan") ||
    allGroupNames.includes("gol")
  ) {
    return "goles";
  }
  if (typeof line === "number" && Number.isFinite(line) && line <= 6.5) return "goles";
  if (typeof line === "number" && Number.isFinite(line) && line <= 14.5) return "carreras";
  return "puntos";
}
function normalizeTotalCandidateLabel(
  label: string,
  line: number | undefined,
  unit: string,
): string {
  const trimmed = label.trim();
  if (trimmed === "Más" || trimmed === "Menos") {
    return line !== undefined && Number.isFinite(line)
      ? `${trimmed} de ${line} ${unit}`
      : `${trimmed} ${unit}`;
  }
  if (TOTAL_UNIT_RE.test(trimmed)) return trimmed;
  if (/\d/.test(trimmed)) return `${trimmed} ${unit}`;
  if (line !== undefined && Number.isFinite(line)) return `${trimmed} ${line} ${unit}`;
  return `${trimmed} ${unit}`;
}
export function candidatesFromGroups(
  groups: ReadonlyArray<{
    group: string;
    rows: ReadonlyArray<{
      market: string;
      selection: string;
      label: string;
      line?: number;
      p: number;
      fairOdds: number;
    }>;
  }>,
): PickCandidate[] {
  const allGroupNames = groups.map((g) => g.group.toLowerCase()).join(" ");
  return groups.flatMap((group) =>
    group.rows.map((row) => {
      let label = row.label;
      const isTotalLike =
        row.market === "totals" ||
        row.market === "team_totals" ||
        row.market.startsWith("totals_") ||
        row.market === "corners_total" ||
        row.market === "fouls_total" ||
        row.market === "cards_total" ||
        row.market === "yellow_total";
      if (row.market === "btts") {
        label = row.label.toLowerCase().startsWith("ambos anotan")
          ? row.label
          : `Ambos anotan: ${row.label}`;
      } else if (isTotalLike) {
        const unit = inferTotalUnitFromGroup(group.group, row.market, row.line, allGroupNames);
        label = normalizeTotalCandidateLabel(row.label, row.line, unit);
      }
      return {
        market: row.market,
        selection: row.selection,
        line: row.line,
        p: row.p,
        fairOdds: row.fairOdds,
        label,
      };
    }),
  );
}
export function featuredPick(picks: readonly Pick[]): Pick | undefined {
  return (
    picks.find((p) => p.profile === "intermedia") ??
    picks.find((p) => p.profile === "conservadora")
  );
}
export type ConfidenceLevel = "alta" | "media" | "baja";
export interface ConfidenceInputs {
  favorite: number;
  minGamesPlayed: number;
  intervalWidth?: number;
  disagreement?: number;
  outcomes: 2 | 3;
}

export interface Confidence {
  score: number;
  level: ConfidenceLevel;
  reasons: string[];
}
export const CONFIDENCE_THRESHOLDS = { alta: 62, media: 45 } as const;
function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
export function confidenceIndex(input: ConfidenceInputs): Confidence {
  const floor = input.outcomes === 3 ? 0.34 : 0.5;
  const ceil = input.outcomes === 3 ? 0.75 : 0.85;
  const fav = clamp01((input.favorite - floor) / (ceil - floor));
  const sample = clamp01(input.minGamesPlayed / 10);
  const parts: Array<{ w: number; v: number }> = [
    { w: 0.5, v: fav },
    { w: 0.2, v: sample },
  ];
  const hasInterval =
    typeof input.intervalWidth === "number" && Number.isFinite(input.intervalWidth);
  const hasDisagreement =
    typeof input.disagreement === "number" && Number.isFinite(input.disagreement);
  if (hasInterval) {
    parts.push({ w: 0.15, v: clamp01(1 - (input.intervalWidth! - 0.15) / 0.35) });
  }
  if (hasDisagreement) {
    parts.push({ w: 0.15, v: clamp01(1 - input.disagreement! / 0.2) });
  }
  const weight = parts.reduce((acc, p) => acc + p.w, 0);
  const rawScore = weight > 0 ? (100 * parts.reduce((acc, p) => acc + p.w * p.v, 0)) / weight : 0;
  const score = Number.isFinite(rawScore) ? Math.round(rawScore) : 0;
  const level: ConfidenceLevel =
    score >= CONFIDENCE_THRESHOLDS.alta ? "alta" : score >= CONFIDENCE_THRESHOLDS.media ? "media" : "baja";
  const reasons: string[] = [];
  if (fav >= 0.6) reasons.push("Favorito claro");
  else if (fav <= 0.2) reasons.push("Partido parejo");
  if (sample < 0.5) reasons.push("Poca muestra esta temporada");
  else if (sample >= 1) reasons.push("Muestra suficiente");
  if (hasDisagreement) {
    if (input.disagreement! >= 0.12) reasons.push("La temporada y la historia no coinciden");
    else if (input.disagreement! <= 0.05) reasons.push("Temporada e historia coinciden");
  }
  if (hasInterval && input.intervalWidth! >= 0.4) {
    reasons.push("Rango de incertidumbre amplio");
  }
  return { score, level, reasons: reasons.slice(0, 3) };
}
export function coherentScore(
  matrix: readonly (readonly number[])[],
  totalLine = 2.5,
): { home: number; away: number; p: number } {
  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let pOver = 0;
  matrix.forEach((row, i) =>
    row.forEach((p, j) => {
      if (i > j) pHome += p;
      else if (i === j) pDraw += p;
      else pAway += p;
      if (i + j > totalLine) pOver += p;
    }),
  );
  const outcome = pHome >= pDraw && pHome >= pAway ? "home" : pAway >= pDraw ? "away" : "draw";
  const over = pOver >= 0.5;
  const inOutcome = (i: number, j: number): boolean =>
    outcome === "home" ? i > j : outcome === "away" ? j > i : i === j;
  let best = { home: 0, away: 0, p: -1 };
  let fallback = { home: 0, away: 0, p: -1 };
  matrix.forEach((row, i) =>
    row.forEach((p, j) => {
      if (!inOutcome(i, j)) return;
      if (p > fallback.p) fallback = { home: i, away: j, p };
      if ((i + j > totalLine) === over && p > best.p) best = { home: i, away: j, p };
    }),
  );
  return best.p >= 0 ? best : fallback;
}

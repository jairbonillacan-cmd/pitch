import { parseStrictFiniteNumber } from "@pitchlab/contracts/client";

export interface OddsComparisonResult {
  kind: "empty" | "invalid" | "valid";
  tone: "muted" | "positive" | "negative";
  colorVar: string;
  impliedProbability: number | null;
  diffPts: number | null;
  text: string;
}

export function formatPctOneDecimal(p: number): string {
  return `${(p * 100).toFixed(1)} %`;
}

export function compareUserOddsInput(
  mostProbableP: number,
  rawInput: string,
): OddsComparisonResult {
  const trimmed = String(rawInput ?? "").trim();
  if (!trimmed) {
    return {
      kind: "empty",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe el momio de tu casa (americano o decimal) para compararlo.",
    };
  }
  const normalized = trimmed.replace(/^[\u2212\u2013]/, "-").replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) {
    return {
      kind: "invalid",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe un momio válido, como \u2212200, +150 o 1.50.",
    };
  }
  const value = parseStrictFiniteNumber(normalized);
  if (value === null) {
    return {
      kind: "invalid",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe un momio válido, como \u2212200, +150 o 1.50.",
    };
  }
  const hasExplicitSign = /^[+-]/.test(normalized);
  let implied: number | null = null;

  if (hasExplicitSign) {
    if (value <= -100) {
      implied = -value / (-value + 100);
    } else if (value >= 100) {
      implied = 100 / (value + 100);
    }
  } else if (value >= 1.01 && value <= 99) {
    implied = 1 / value;
  } else if (value >= 100 && value <= 10000 && Number.isInteger(value)) {
    implied = 100 / (value + 100);
  }
  if (implied === null || !(implied > 0 && implied < 1)) {
    return {
      kind: "invalid",
      tone: "muted",
      colorVar: "var(--pl-text-muted)",
      impliedProbability: null,
      diffPts: null,
      text: "Escribe un momio válido, como \u2212200, +150 o 1.50.",
    };
  }
  const diff = (mostProbableP - implied) * 100;
  const impLabel = (implied * 100).toFixed(1);
  const absDiffLabel = Math.abs(diff).toFixed(1);
  if (diff >= 0) {
    return {
      kind: "valid",
      tone: "positive",
      colorVar: "var(--pl-success)",
      impliedProbability: implied,
      diffPts: diff,
      text: `Probabilidad implícita ${impLabel} %. Tu momio paga más que el justo: +${absDiffLabel} pts.`,
    };
  }
  return {
    kind: "valid",
    tone: "negative",
    colorVar: "var(--pl-text-secondary)",
    impliedProbability: implied,
    diffPts: diff,
    text: `Probabilidad implícita ${impLabel} %. Tu momio paga menos que el justo: \u2212${absDiffLabel} pts.`,
  };
}

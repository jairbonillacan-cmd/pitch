const GRAPHEME_SEGMENTER: Intl.Segmenter | null =
  typeof Intl !== "undefined" && typeof Intl.Segmenter === "function"
    ? new Intl.Segmenter("und", { granularity: "grapheme" })
    : null;

const TRAILING_NAME_SUFFIX_RE = /^(?:jr|sr|ii|iii|iv|v|phd|ph\.d|md|m\.d)$/i;
const LETTER_RE = /\p{L}/u;
const LETTER_OR_NUMBER_RE = /[\p{L}\p{N}]/u;
const VISIBLE_SYMBOL_RE = /[^\p{Z}\p{C}\p{P}]/u;

function splitGraphemes(value: string): string[] {
  if (GRAPHEME_SEGMENTER) {
    const out: string[] = [];
    for (const part of GRAPHEME_SEGMENTER.segment(value)) {
      out.push(part.segment);
    }
    return out;
  }
  return Array.from(value);
}

function isNameSuffixToken(token: string): boolean {
  const cleaned = token.replace(/[.,;:]+$/g, "");
  return cleaned.length > 0 && TRAILING_NAME_SUFFIX_RE.test(cleaned);
}

function firstMatchingGrapheme(token: string, pattern: RegExp): string {
  for (const grapheme of splitGraphemes(token)) {
    if (pattern.test(grapheme)) return grapheme;
  }
  return "";
}

function leadingMatchingGraphemes(value: string, pattern: RegExp, limit: number): string {
  const picked: string[] = [];
  for (const grapheme of splitGraphemes(value)) {
    if (pattern.test(grapheme)) {
      picked.push(grapheme);
      if (picked.length >= limit) break;
    }
  }
  return picked.join("");
}

export function computePersonInitials(
  displayName: string | null | undefined,
  fallbackHandle?: string | null,
): string {
  const trimmed = (displayName ?? "").trim();
  if (trimmed.length > 0) {
    const tokens = trimmed.split(/\s+/).filter(Boolean);
    while (tokens.length > 1 && isNameSuffixToken(tokens[tokens.length - 1] ?? "")) {
      tokens.pop();
    }

    const letterTokens = tokens.filter((token) => LETTER_RE.test(token));
    if (letterTokens.length >= 2) {
      const first = firstMatchingGrapheme(letterTokens[0] ?? "", LETTER_RE);
      const last = firstMatchingGrapheme(letterTokens[letterTokens.length - 1] ?? "", LETTER_RE);
      const pair = (first + last).toUpperCase();
      if (pair.length > 0) return pair;
    }

    if (letterTokens.length === 1) {
      const pair = leadingMatchingGraphemes(letterTokens[0] ?? "", LETTER_OR_NUMBER_RE, 2).toUpperCase();
      if (pair.length > 0) return pair;
    }

    const alnumPair = leadingMatchingGraphemes(trimmed, LETTER_OR_NUMBER_RE, 2).toUpperCase();
    if (alnumPair.length > 0) return alnumPair;

    const firstSymbol = firstMatchingGrapheme(trimmed, VISIBLE_SYMBOL_RE);
    if (firstSymbol.length > 0) return firstSymbol;
  }

  const handleTrimmed = (fallbackHandle ?? "").trim().replace(/^@+/, "");
  if (handleTrimmed.length > 0) {
    const handlePair = leadingMatchingGraphemes(handleTrimmed, LETTER_OR_NUMBER_RE, 2).toUpperCase();
    if (handlePair.length > 0) return handlePair;
  }

  return "PL";
}

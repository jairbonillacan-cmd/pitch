const STRICT_CANONICAL_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

export function parseStrictDbNumber(raw: unknown): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? (raw === 0 ? 0 : raw) : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!STRICT_CANONICAL_NUMBER_RE.test(trimmed)) return null;
    const parsed = Number.parseFloat(trimmed);
    return Number.isFinite(parsed) ? (parsed === 0 ? 0 : parsed) : null;
  }
  return null;
}

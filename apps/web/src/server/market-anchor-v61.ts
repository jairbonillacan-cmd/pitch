import {
  isPermittedMarketQuoteBook,
  isSafePublicLabel,
  MAX_POSITIVE_DECIMAL_ODDS,
  type MatchAnalysis,
} from "@pitchlab/contracts";
import type {
  MarketAnchorSourceV61,
  NhlGoalieConfirmationInputV61,
  SoccerMarketAnchorInputV61,
  UsMarketAnchorInputV61,
} from "@pitchlab/spacetime/v6";
import { isMarketBookLabelPermitted, isMarketQuoteFreshWithin72h } from "@pitchlab/ui/picks-catalog";
import type { BookQuoteItem, PlatformMarketRow, PreGameIntel, SpacetimeSignal } from "@pitchlab/ui/types";

const SHARP_BOOK_KEYS = ["pinnacle", "betcris", "betonline"] as const;

function normalizeBook(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function isPinnacleBook(bookKey: string): boolean {
  return bookKey.includes("pinnacle");
}

function isSharpBook(bookKey: string): boolean {
  return SHARP_BOOK_KEYS.some((tok) => bookKey.includes(tok));
}

function validDecimal(v: unknown): v is number {
  return (
    typeof v === "number" &&
    Number.isFinite(v) &&
    v >= 1.01 &&
    v <= MAX_POSITIVE_DECIMAL_ODDS
  );
}

function collectFreshQuotesByBook(
  row: PlatformMarketRow | undefined,
  nowIso: string | null,
): Map<string, number> {
  const out = new Map<string, number>();
  if (!row) return out;
  const quotes: readonly BookQuoteItem[] = row.bookQuotes ?? [];
  for (const q of quotes) {
    if (!validDecimal(q.decimal)) continue;
    if (!isSafePublicLabel(q.bookLabel)) continue;
    if (!isMarketBookLabelPermitted(q.bookLabel)) continue;
    if (!isPermittedMarketQuoteBook(q.book, q.bookLabel)) continue;
    if (!isMarketQuoteFreshWithin72h(q.capturedAtUtc, nowIso)) continue;
    const key = normalizeBook(q.book || q.bookLabel);
    if (key && !out.has(key)) out.set(key, q.decimal);
  }
  if (
    out.size === 0 &&
    validDecimal(row.currentDecimal) &&
    typeof row.quoteBookLabel === "string" &&
    row.quoteBookLabel.trim().length > 0 &&
    isSafePublicLabel(row.quoteBookLabel) &&
    isMarketBookLabelPermitted(row.quoteBookLabel) &&
    isPermittedMarketQuoteBook(row.quoteBookLabel.split(/[·|]/)[0]?.trim() ?? row.quoteBookLabel, row.quoteBookLabel) &&
    isMarketQuoteFreshWithin72h(row.quoteCapturedAtUtc, nowIso)
  ) {
    const key = normalizeBook(row.quoteBookLabel.split(/[·|]/)[0] ?? row.quoteBookLabel);
    if (key) out.set(key, row.currentDecimal);
  }
  return out;
}

function devigSameBookTriplet(
  homeMap: Map<string, number>,
  drawMap: Map<string, number>,
  awayMap: Map<string, number>,
): { readonly source: MarketAnchorSourceV61; readonly probs: readonly [number, number, number] } | null {
  const common: Array<{ book: string; pH: number; pD: number; pA: number }> = [];
  for (const [book, dH] of homeMap.entries()) {
    const dD = drawMap.get(book);
    const dA = awayMap.get(book);
    if (!dD || !dA) continue;
    const invH = 1 / dH;
    const invD = 1 / dD;
    const invA = 1 / dA;
    const over = invH + invD + invA;
    if (!Number.isFinite(over) || over <= 0.9 || over > 1.35) continue;
    common.push({ book, pH: invH / over, pD: invD / over, pA: invA / over });
  }
  if (common.length === 0) return null;
  const pin = common.find((c) => isPinnacleBook(c.book));
  if (pin) return { source: "pinnacle", probs: [pin.pH, pin.pD, pin.pA] };
  const sharp = common.find((c) => isSharpBook(c.book));
  if (sharp && common.length === 1) return { source: "consensus", probs: [sharp.pH, sharp.pD, sharp.pA] };
  if (common.length >= 2) {
    const n = common.length;
    const mH = common.reduce((a, c) => a + c.pH, 0) / n;
    const mD = common.reduce((a, c) => a + c.pD, 0) / n;
    const mA = common.reduce((a, c) => a + c.pA, 0) / n;
    const s = mH + mD + mA;
    return { source: "consensus", probs: [mH / s, mD / s, mA / s] };
  }
  const only = common[0]!;
  return { source: "soft", probs: [only.pH, only.pD, only.pA] };
}

function devigSameBookPair(
  firstMap: Map<string, number>,
  secondMap: Map<string, number>,
): { readonly source: MarketAnchorSourceV61; readonly pFirst: number } | null {
  const common: Array<{ book: string; pFirst: number }> = [];
  for (const [book, d1] of firstMap.entries()) {
    const d2 = secondMap.get(book);
    if (!d2) continue;
    const inv1 = 1 / d1;
    const inv2 = 1 / d2;
    const over = inv1 + inv2;
    if (!Number.isFinite(over) || over <= 0.9 || over > 1.35) continue;
    common.push({ book, pFirst: inv1 / over });
  }
  if (common.length === 0) return null;
  const pin = common.find((c) => isPinnacleBook(c.book));
  if (pin) return { source: "pinnacle", pFirst: pin.pFirst };
  if (common.length >= 2) {
    const mean = common.reduce((a, c) => a + c.pFirst, 0) / common.length;
    return { source: "consensus", pFirst: mean };
  }
  const only = common[0]!;
  return { source: isSharpBook(only.book) ? "consensus" : "soft", pFirst: only.pFirst };
}

export function extractSoccerMarketAnchorFromPulseV61(
  pulse: MatchAnalysis["marketPulse"] | undefined,
): SoccerMarketAnchorInputV61 | null {
  if (!pulse || pulse.thin || !Array.isArray(pulse.sides) || pulse.sides.length < 3) return null;
  const h = pulse.sides.find((s) => s.side === "home")?.price;
  const d = pulse.sides.find((s) => s.side === "draw")?.price;
  const a = pulse.sides.find((s) => s.side === "away")?.price;
  if (
    typeof h !== "number" ||
    typeof d !== "number" ||
    typeof a !== "number" ||
    !Number.isFinite(h) ||
    !Number.isFinite(d) ||
    !Number.isFinite(a) ||
    h <= 0.01 ||
    d <= 0.01 ||
    a <= 0.01 ||
    h >= 0.99 ||
    d >= 0.99 ||
    a >= 0.99
  ) {
    return null;
  }
  const sum = h + d + a;
  if (sum < 0.85 || sum > 1.25) return null;
  return Object.freeze({
    source: "polymarket",
    x12: [h / sum, d / sum, a / sum] as const,
  });
}

export function extractSoccerMarketAnchorFromSignalV61(
  signalMarket: SpacetimeSignal["market"] | null | undefined,
): SoccerMarketAnchorInputV61 | null {
  if (!signalMarket) return null;
  const { home, draw, away } = signalMarket.noVig;
  if (
    !Number.isFinite(home) ||
    !Number.isFinite(draw) ||
    !Number.isFinite(away) ||
    home <= 0.01 ||
    draw <= 0.01 ||
    away <= 0.01
  ) {
    return null;
  }
  const sum = home + draw + away;
  const bookKey = normalizeBook(signalMarket.bookLabel);
  const source: MarketAnchorSourceV61 = isPinnacleBook(bookKey)
    ? "pinnacle"
    : isSharpBook(bookKey)
      ? "consensus"
      : "soft";
  return Object.freeze({
    source,
    x12: [home / sum, draw / sum, away / sum] as const,
  });
}

export function extractUsMarketAnchorFromPulseOrSignalV61(params: {
  readonly pulse?: MatchAnalysis["marketPulse"];
  readonly signalMarket?: SpacetimeSignal["market"] | null;
}): UsMarketAnchorInputV61 | null {
  if (params.signalMarket) {
    const h = params.signalMarket.noVig.home;
    const a = params.signalMarket.noVig.away;
    if (Number.isFinite(h) && Number.isFinite(a) && h > 0.01 && a > 0.01) {
      const sum = h + a;
      const bookKey = normalizeBook(params.signalMarket.bookLabel);
      const source: MarketAnchorSourceV61 = isPinnacleBook(bookKey)
        ? "pinnacle"
        : isSharpBook(bookKey)
          ? "consensus"
          : "soft";
      return Object.freeze({
        source,
        pHomeMarket: h / sum,
      });
    }
  }
  const pulse = params.pulse;
  if (pulse && !pulse.thin && Array.isArray(pulse.sides) && pulse.sides.length >= 2) {
    const h = pulse.sides.find((s) => s.side === "home")?.price;
    const a = pulse.sides.find((s) => s.side === "away")?.price;
    if (
      typeof h === "number" &&
      typeof a === "number" &&
      Number.isFinite(h) &&
      Number.isFinite(a) &&
      h > 0.01 &&
      a > 0.01 &&
      h < 0.99 &&
      a < 0.99
    ) {
      const sum = h + a;
      if (sum >= 0.85 && sum <= 1.25) {
        return Object.freeze({
          source: "polymarket",
          pHomeMarket: h / sum,
        });
      }
    }
  }
  return null;
}

export function extractSoccerMarketAnchorFromRowsV61(
  markets: readonly PlatformMarketRow[],
  nowIso: string | null,
  _moneyFlow?: PreGameIntel["moneyFlow"],
): SoccerMarketAnchorInputV61 | null {
  const findRow = (marketList: readonly string[], sel: string, line?: number) =>
    markets.find((r) => {
      const m = r.market.trim().toLowerCase();
      const s = r.selection.trim().toLowerCase();
      if (!marketList.includes(m)) return false;
      if (line !== undefined) {
        const lineOk =
          (typeof r.line === "number" && Math.abs(r.line - line) < 1e-6) ||
          s === `${sel}_${line}`;
        return lineOk && (s === sel || s.startsWith(`${sel}_`));
      }
      return s === sel;
    });

  const h1 = collectFreshQuotesByBook(findRow(["1x2", "h2h"], "home"), nowIso);
  const d1 = collectFreshQuotesByBook(findRow(["1x2", "h2h"], "draw"), nowIso);
  const a1 = collectFreshQuotesByBook(findRow(["1x2", "h2h"], "away"), nowIso);
  const tri = devigSameBookTriplet(h1, d1, a1);

  const o25 = collectFreshQuotesByBook(findRow(["totals", "totals_2_5"], "over", 2.5), nowIso);
  const u25 = collectFreshQuotesByBook(findRow(["totals", "totals_2_5"], "under", 2.5), nowIso);
  const tot25 = devigSameBookPair(o25, u25);

  const bYes = collectFreshQuotesByBook(findRow(["btts"], "yes"), nowIso);
  const bNo = collectFreshQuotesByBook(findRow(["btts"], "no"), nowIso);
  const btts = devigSameBookPair(bYes, bNo);

  const source: MarketAnchorSourceV61 | null =
    tri?.source ?? tot25?.source ?? btts?.source ?? null;

  if (source) {
    return Object.freeze({
      source,
      ...(tri ? { x12: tri.probs } : {}),
      ...(tot25 ? { over25: tot25.pFirst } : {}),
      ...(btts ? { bttsYes: btts.pFirst } : {}),
    });
  }

  return null;
}

function selectMainTwoWayLineV61(
  pairs: readonly {
    readonly line: number;
    readonly devig: { readonly source: MarketAnchorSourceV61; readonly pFirst: number };
  }[],
): {
  readonly line: number;
  readonly source: MarketAnchorSourceV61;
  readonly pFirst: number;
} | null {
  let best: {
    readonly line: number;
    readonly source: MarketAnchorSourceV61;
    readonly pFirst: number;
    readonly dist: number;
  } | null = null;
  for (const item of pairs) {
    const dist = Math.abs(item.devig.pFirst - 0.5);
    if (dist > 0.16) continue;
    if (!best || dist < best.dist - 1e-9) {
      best = {
        line: item.line,
        source: item.devig.source,
        pFirst: item.devig.pFirst,
        dist,
      };
    }
  }
  return best ? { line: best.line, source: best.source, pFirst: best.pFirst } : null;
}

export function extractUsMarketAnchorFromRowsV61(
  markets: readonly PlatformMarketRow[],
  nowIso: string | null,
  _moneyFlow?: PreGameIntel["moneyFlow"],
): UsMarketAnchorInputV61 | null {
  const findRow = (marketList: readonly string[], sel: string) =>
    markets.find((r) => {
      const m = r.market.trim().toLowerCase();
      const s = r.selection.trim().toLowerCase();
      return marketList.includes(m) && (s === sel || s.startsWith(`${sel}_`));
    });

  const hMl = collectFreshQuotesByBook(findRow(["moneyline", "h2h", "1x2"], "home"), nowIso);
  const aMl = collectFreshQuotesByBook(findRow(["moneyline", "h2h", "1x2"], "away"), nowIso);
  const ml = devigSameBookPair(hMl, aMl);

  const spreadHomeRows = markets.filter((r) => {
    const m = r.market.trim().toLowerCase();
    return (
      (m === "spread" || m === "spreads" || m === "handicap") &&
      r.selection.trim().toLowerCase().startsWith("home") &&
      typeof r.line === "number" &&
      Number.isFinite(r.line)
    );
  });
  const spreadCandidates: Array<{
    readonly line: number;
    readonly devig: { readonly source: MarketAnchorSourceV61; readonly pFirst: number };
  }> = [];
  for (const hRow of spreadHomeRows) {
    const hLine = hRow.line!;
    const aRow = markets.find((r) => {
      const m = r.market.trim().toLowerCase();
      return (
        (m === "spread" || m === "spreads" || m === "handicap") &&
        r.selection.trim().toLowerCase().startsWith("away") &&
        typeof r.line === "number" &&
        Math.abs(r.line + hLine) < 1e-6
      );
    });
    if (!aRow) continue;
    const pair = devigSameBookPair(
      collectFreshQuotesByBook(hRow, nowIso),
      collectFreshQuotesByBook(aRow, nowIso),
    );
    if (pair) spreadCandidates.push({ line: hLine, devig: pair });
  }
  const bestSpread = selectMainTwoWayLineV61(spreadCandidates);

  const totalOverRows = markets.filter(
    (r) =>
      r.market.trim().toLowerCase() === "totals" &&
      r.selection.trim().toLowerCase().startsWith("over") &&
      typeof r.line === "number" &&
      Number.isFinite(r.line),
  );
  const totalCandidates: Array<{
    readonly line: number;
    readonly devig: { readonly source: MarketAnchorSourceV61; readonly pFirst: number };
  }> = [];
  for (const oRow of totalOverRows) {
    const tLine = oRow.line!;
    const uRow = markets.find(
      (r) =>
        r.market.trim().toLowerCase() === "totals" &&
        r.selection.trim().toLowerCase().startsWith("under") &&
        typeof r.line === "number" &&
        Math.abs(r.line - tLine) < 1e-6,
    );
    if (!uRow) continue;
    const pair = devigSameBookPair(
      collectFreshQuotesByBook(oRow, nowIso),
      collectFreshQuotesByBook(uRow, nowIso),
    );
    if (pair) totalCandidates.push({ line: tLine, devig: pair });
  }
  const bestTotal = selectMainTwoWayLineV61(totalCandidates);

  const source = ml?.source ?? bestSpread?.source ?? bestTotal?.source ?? null;
  if (!source) return null;

  return Object.freeze({
    source,
    ...(ml ? { pHomeMarket: ml.pFirst } : {}),
    ...(bestSpread ? { marketSpreadHome: bestSpread.line } : {}),
    ...(bestTotal ? { marketTotalLine: bestTotal.line, pOverMarket: bestTotal.pFirst } : {}),
  });
}

export function extractNhlGoalieConfirmationV61(
  preGame: PreGameIntel | null | undefined,
): NhlGoalieConfirmationInputV61 | null {
  if (!preGame) return null;
  const cl = preGame.confirmedLineups;
  const isConfirmed = Boolean(
    preGame.lineupsConfirmed60m || cl?.confirmed || cl?.status === "confirmed",
  );
  if (!isConfirmed || !cl) return null;
  const hasGoalie = (starters: readonly { readonly position?: string }[] | undefined): boolean =>
    Boolean(
      starters?.some((p) => {
        const pos = (p.position ?? "").trim().toUpperCase();
        return pos === "G" || pos === "GK" || pos === "GOALIE" || pos === "PORTERO";
      }),
    );
  const homeConfirmed = hasGoalie(cl.homeStarters);
  const awayConfirmed = hasGoalie(cl.awayStarters);
  if (!homeConfirmed && !awayConfirmed) return null;
  return Object.freeze({
    homeConfirmed,
    awayConfirmed,
  });
}

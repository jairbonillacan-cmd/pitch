import {
  MAX_POSITIVE_DECIMAL_ODDS,
  isPermittedMarketQuoteBook,
  parseStrictFiniteNumber,
  sportScoringUnit,
} from "@pitchlab/contracts";
import { resolvePersonPhotoUrl } from "@pitchlab/sports-assets";
import { normalCdf } from "../spacetime-markets";
import type {
  BookQuoteItem,
  MatchPick,
  PickConflictGroup,
  PlatformGame,
  PlatformMarketRow,
} from "../types";
import {
  type CatalogBuildContext,
  type EvidenceWindowStat,
  type FootballPlayerPropStatKey,
  type LineupConfirmationStatus,
  type MarketFamilyId,
  type NbaPlayerPropStatKey,
  type PickAxisKey,
  type PickDirection,
  type PlayerPropMeta,
} from "./catalog-types";
import { isMarketBookLabelPermitted, isMarketQuoteFreshWithin72h } from "./evidence-engine";

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function clampProb(p: number): number {
  return clamp(Number.isFinite(p) ? p : 0.5, 0.015, 0.985);
}

export function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

export function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export function roundToHalf(n: number): number {
  return Math.round(n - 0.5) + 0.5;
}

export function formatSignedLine(line: number): string {
  const clean = Number.isInteger(line) ? line.toFixed(1).replace(/\.0$/, ".0") : String(line);
  return line > 0 ? `+${clean}` : clean;
}

export function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function logGamma(z: number): number {
  const g = 7;
  const coef = [
    0.9999999999998099,
    676.5203681218851,
    -1259.1392167224028,
    771.3234287776531,
    -176.6150291621406,
    12.507343278686905,
    -0.13857109526572012,
    9.984369578019572e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = coef[0]!;
  for (let i = 1; i < g + 2; i += 1) {
    x += coef[i]! / (zm + i);
  }
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

export function negBinomPmfArray(mu: number, r: number, maxK: number): number[] {
  const safeMu = Number.isFinite(mu) ? Math.max(0.001, mu) : 0.02;
  const safeR = Number.isFinite(r) ? Math.max(0.001, r) : 0.5;
  const safeMaxK = Number.isFinite(maxK) ? Math.max(1, Math.min(110, Math.floor(maxK))) : 25;
  const logP = Math.log(safeR / (safeR + safeMu));
  const logQ = Math.log(safeMu / (safeR + safeMu));
  const lgR = logGamma(safeR);

  const pmf = new Array<number>(safeMaxK + 1);
  let sum = 0;
  for (let k = 0; k <= safeMaxK; k += 1) {
    const lp = logGamma(k + safeR) - logGamma(k + 1) - lgR + safeR * logP + k * logQ;
    const val = Number.isFinite(lp) ? Math.exp(lp) : 0;
    pmf[k] = val;
    sum += val;
  }
  if (sum > 0 && Number.isFinite(sum)) {
    for (let k = 0; k <= safeMaxK; k += 1) pmf[k] = pmf[k]! / sum;
  } else {
    pmf.fill(0);
    pmf[0] = 1;
  }
  return pmf;
}

export function negBinomOverUnder(
  mu: number,
  dispersionR: number,
  line: number,
): { readonly pOver: number; readonly pUnder: number; readonly pPush: number } {
  const safeMu = Number.isFinite(mu) ? Math.max(0.001, mu) : 0.001;
  const safeR = Number.isFinite(dispersionR) ? Math.max(0.001, dispersionR) : 0.5;
  const safeLine = Number.isFinite(line) ? line : 0.5;
  const variance = safeMu + (safeMu * safeMu) / safeR;
  const rawMaxK = Math.ceil(safeMu + 6 * Math.sqrt(Math.max(0, variance)) + 8);
  const maxK = Number.isFinite(rawMaxK) ? clamp(rawMaxK, 25, 110) : 110;
  const pmf = negBinomPmfArray(safeMu, safeR, maxK);
  const isInt = Math.abs(safeLine - Math.round(safeLine)) < 1e-6;
  const intLine = Math.round(safeLine);

  let pUnder = 0;
  let pPush = 0;
  let pOver = 0;
  for (let k = 0; k < pmf.length; k += 1) {
    const pk = pmf[k]!;
    if (isInt && k === intLine) pPush += pk;
    else if (k < safeLine) pUnder += pk;
    else pOver += pk;
  }
  const active = Math.max(1e-6, pOver + pUnder);
  return {
    pOver: clampProb(pOver / active),
    pUnder: clampProb(pUnder / active),
    pPush,
  };
}

export function normalInvCdf(p: number): number {
  const safe = clamp(p, 0.005, 0.995);
  let lo = -5;
  let hi = 5;
  for (let i = 0; i < 48; i += 1) {
    const mid = (lo + hi) * 0.5;
    if (normalCdf(mid) < safe) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

export function buildCoherentFootballMatrix(
  lamHome: number,
  lamAway: number,
  x12: readonly [number, number, number] | null,
  rho = -0.075,
  maxGoals = 10,
): number[][] {
  const lh = clamp(lamHome, 0.15, 5.2);
  const la = clamp(lamAway, 0.15, 5.2);

  const ph = new Array<number>(maxGoals + 1);
  const pa = new Array<number>(maxGoals + 1);
  ph[0] = Math.exp(-lh);
  pa[0] = Math.exp(-la);
  for (let k = 1; k <= maxGoals; k += 1) {
    ph[k] = (ph[k - 1]! * lh) / k;
    pa[k] = (pa[k - 1]! * la) / k;
  }

  const matrix: number[][] = [];
  let sum = 0;
  for (let h = 0; h <= maxGoals; h += 1) {
    const row: number[] = [];
    for (let a = 0; a <= maxGoals; a += 1) {
      let tau = 1;
      if (h === 0 && a === 0) tau = 1 - lh * la * rho;
      else if (h === 0 && a === 1) tau = 1 + lh * rho;
      else if (h === 1 && a === 0) tau = 1 + la * rho;
      else if (h === 1 && a === 1) tau = 1 - rho;
      const cell = Math.max(0, tau) * ph[h]! * pa[a]!;
      row.push(cell);
      sum += cell;
    }
    matrix.push(row);
  }
  if (sum > 0) {
    for (let h = 0; h <= maxGoals; h += 1) {
      for (let a = 0; a <= maxGoals; a += 1) {
        matrix[h]![a] = matrix[h]![a]! / sum;
      }
    }
  }

  if (x12) {
    const [rH, rD, rA] = x12;
    const xSum = rH + rD + rA;
    if (Number.isFinite(xSum) && xSum > 0 && rH > 0 && rD > 0 && rA > 0) {
      const tH = rH / xSum;
      const tD = rD / xSum;
      const tA = rA / xSum;
      let sH = 0;
      let sD = 0;
      let sA = 0;
      for (let h = 0; h <= maxGoals; h += 1) {
        for (let a = 0; a <= maxGoals; a += 1) {
          const p = matrix[h]![a]!;
          if (h > a) sH += p;
          else if (h === a) sD += p;
          else sA += p;
        }
      }
      if (sH > 1e-6 && sD > 1e-6 && sA > 1e-6) {
        for (let h = 0; h <= maxGoals; h += 1) {
          for (let a = 0; a <= maxGoals; a += 1) {
            const scale = h > a ? tH / sH : h === a ? tD / sD : tA / sA;
            matrix[h]![a] = matrix[h]![a]! * scale;
          }
        }
      }
    }
  }

  return matrix;
}

export function sumMatrix(matrix: readonly (readonly number[])[], pred: (h: number, a: number) => boolean): number {
  let acc = 0;
  for (let h = 0; h < matrix.length; h += 1) {
    const row = matrix[h]!;
    for (let a = 0; a < row.length; a += 1) {
      if (pred(h, a)) acc += row[a]!;
    }
  }
  return acc;
}

export function sanitizeSafePhotoKey(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return null;
  return resolvePersonPhotoUrl(trimmed) ? trimmed : null;
}

export interface IndexedQuote {
  readonly decimal: number;
  readonly bookLabel: string | null;
  readonly capturedAtUtc: string | null;
  readonly bookQuotes?: readonly BookQuoteItem[];
  readonly publishedProb?: number;
}

export function selectPermittedFreshBookQuotes(
  bookQuotes: readonly BookQuoteItem[] | undefined,
  nowIso: string | null,
): readonly BookQuoteItem[] {
  if (!bookQuotes || bookQuotes.length === 0) return [];
  const valid = bookQuotes
    .filter(
      (q) =>
        typeof q.decimal === "number" &&
        Number.isFinite(q.decimal) &&
        q.decimal >= 1.01 &&
        q.decimal <= MAX_POSITIVE_DECIMAL_ODDS &&
        isPermittedMarketQuoteBook(q.book, q.bookLabel) &&
        isMarketQuoteFreshWithin72h(q.capturedAtUtc, nowIso),
    )
    .slice()
    .sort((a, b) => b.decimal - a.decimal);
  return valid.map((q, idx) => (idx === 0 ? { ...q, isBest: true } : { ...q, isBest: false }));
}

export const LINE_SCOPED_MARKETS: ReadonlySet<string> = new Set([
  "totals",
  "team_totals",
  "spread",
  "spreads",
  "handicap",
  "asian_handicap",
  "corners_total",
  "corners_team",
  "fouls_total",
  "cards_total",
  "yellow_total",
  "shots_total",
  "shots_on_target",
  "nba_totals",
  "nba_spread",
  "mlb_totals",
  "mlb_run_line",
  "nhl_totals",
  "nhl_puck_line",
  "nhl_puckline",
  "nfl_totals",
  "nfl_spread",
  "over_under",
]);

export const SHARP_COMPANION_BOOK_PRIORITY: readonly string[] = [
  "pinnacle",
  "betcris",
  "betonline",
  "betonlineag",
];

export function isLineScopedMarket(marketLower: string): boolean {
  return (
    LINE_SCOPED_MARKETS.has(marketLower) ||
    marketLower.startsWith("totals_") ||
    marketLower.startsWith("ah_") ||
    marketLower.startsWith("team_goals_")
  );
}

export function normalizeBookKey(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export function buildQuoteIndex(
  game: PlatformGame,
  markets: readonly PlatformMarketRow[],
  nowIso: string | null,
): Map<string, IndexedQuote> {
  const index = new Map<string, IndexedQuote>();

  const put = (key: string, val: IndexedQuote) => {
    if (!index.has(key)) index.set(key, val);
  };

  for (const row of markets) {
    const cleanQuotes = selectPermittedFreshBookQuotes(row.bookQuotes, nowIso);
    const bestFromQuotes = cleanQuotes[0] ?? null;

    const fallbackAllowed =
      typeof row.currentDecimal === "number" &&
      Number.isFinite(row.currentDecimal) &&
      row.currentDecimal >= 1.01 &&
      row.currentDecimal <= MAX_POSITIVE_DECIMAL_ODDS &&
      isMarketBookLabelPermitted(row.quoteBookLabel) &&
      isMarketQuoteFreshWithin72h(row.quoteCapturedAtUtc, nowIso);

    const dec = bestFromQuotes
      ? bestFromQuotes.decimal
      : fallbackAllowed
        ? row.currentDecimal
        : null;
    const bookLabel = bestFromQuotes
      ? bestFromQuotes.bookLabel
      : fallbackAllowed
        ? (row.quoteBookLabel ?? null)
        : null;
    const capturedAtUtc = bestFromQuotes
      ? bestFromQuotes.capturedAtUtc
      : fallbackAllowed
        ? (row.quoteCapturedAtUtc ?? null)
        : null;

    if (dec === null && !Number.isFinite(row.p)) continue;

    const entry: IndexedQuote = {
      decimal: dec ?? 0,
      bookLabel,
      capturedAtUtc,
      ...(cleanQuotes.length > 0 ? { bookQuotes: cleanQuotes } : {}),
      publishedProb: Number.isFinite(row.p) && row.p > 0.005 && row.p < 0.995 ? row.p : undefined,
    };
    const m = row.market.toLowerCase();
    const s = row.selection.toLowerCase();
    const explicitLine =
      typeof row.line === "number" && Number.isFinite(row.line) ? row.line : null;
    const resolvedLine = explicitLine ?? parseLineFromKey(s) ?? parseLineFromKey(m);

    if (isLineScopedMarket(m)) {
      if (resolvedLine === null) continue;
      const l = String(resolvedLine);
      put(`${m}|${s}|${l}`, entry);
      const baseSel = s.replace(/_[+-]?\d+(?:[._]\d+)?$/, "");
      if (baseSel && baseSel !== s) {
        put(`${m}|${baseSel}|${l}`, entry);
      }
    } else {
      const l = resolvedLine !== null ? String(resolvedLine) : "";
      if (l.length > 0) {
        put(`${m}|${s}|${l}`, entry);
      }
      put(`${m}|${s}`, entry);
    }
  }

  const stMarket = game.spacetime?.market;
  if (stMarket) {
    const book = stMarket.bookLabel.split(" · ")[0]?.trim() ?? stMarket.bookLabel;
    if (
      isMarketBookLabelPermitted(stMarket.bookLabel) &&
      isMarketQuoteFreshWithin72h(stMarket.asOfUtc, nowIso)
    ) {
      if (stMarket.odds.home >= 1.01 && stMarket.odds.home <= MAX_POSITIVE_DECIMAL_ODDS) {
        put("1x2|home", {
          decimal: stMarket.odds.home,
          bookLabel: book,
          capturedAtUtc: stMarket.asOfUtc,
        });
        put("h2h|home", {
          decimal: stMarket.odds.home,
          bookLabel: book,
          capturedAtUtc: stMarket.asOfUtc,
        });
      }
      if (
        stMarket.odds.draw !== null &&
        stMarket.odds.draw >= 1.01 &&
        stMarket.odds.draw <= MAX_POSITIVE_DECIMAL_ODDS
      ) {
        put("1x2|draw", {
          decimal: stMarket.odds.draw,
          bookLabel: book,
          capturedAtUtc: stMarket.asOfUtc,
        });
        put("h2h|draw", {
          decimal: stMarket.odds.draw,
          bookLabel: book,
          capturedAtUtc: stMarket.asOfUtc,
        });
      }
      if (stMarket.odds.away >= 1.01 && stMarket.odds.away <= MAX_POSITIVE_DECIMAL_ODDS) {
        put("1x2|away", {
          decimal: stMarket.odds.away,
          bookLabel: book,
          capturedAtUtc: stMarket.asOfUtc,
        });
        put("h2h|away", {
          decimal: stMarket.odds.away,
          bookLabel: book,
          capturedAtUtc: stMarket.asOfUtc,
        });
      }
    }
  }

  return index;
}

export function lookupQuote(
  quoteIndex: ReadonlyMap<string, IndexedQuote>,
  keys: readonly string[],
): IndexedQuote | null {
  for (const k of keys) {
    const found = quoteIndex.get(k);
    if (found && found.decimal >= 1.01) return found;
  }
  return null;
}

export function lookupPublishedProb(
  quoteIndex: ReadonlyMap<string, IndexedQuote>,
  keys: readonly string[],
): number | null {
  for (const k of keys) {
    const found = quoteIndex.get(k);
    if (found && typeof found.publishedProb === "number") return found.publishedProb;
  }
  return null;
}

export function resolveSameBookCompanionDecimals(
  legs: ReadonlyArray<IndexedQuote | null>,
): readonly number[] | null {
  if (legs.length < 2) return null;
  const present: IndexedQuote[] = [];
  for (const leg of legs) {
    if (!leg || !Number.isFinite(leg.decimal) || leg.decimal < 1.01) return null;
    present.push(leg);
  }

  const legBookMaps = present.map((leg) => {
    const map = new Map<string, number>();
    for (const q of leg.bookQuotes ?? []) {
      if (!Number.isFinite(q.decimal) || q.decimal < 1.01) continue;
      const key = normalizeBookKey(q.book || q.bookLabel);
      if (key && !map.has(key)) map.set(key, q.decimal);
    }
    if (map.size === 0 && leg.bookLabel) {
      const primary = normalizeBookKey(leg.bookLabel.split(/[·|]/)[0] ?? leg.bookLabel);
      if (primary) map.set(primary, leg.decimal);
    }
    return map;
  });

  const firstMap = legBookMaps[0];
  if (firstMap) {
    const commonBooks: string[] = [];
    for (const key of firstMap.keys()) {
      if (legBookMaps.every((m) => m.has(key))) {
        commonBooks.push(key);
      }
    }
    if (commonBooks.length > 0) {
      commonBooks.sort((a, b) => {
        const pa = SHARP_COMPANION_BOOK_PRIORITY.findIndex((t) => a.includes(t));
        const pb = SHARP_COMPANION_BOOK_PRIORITY.findIndex((t) => b.includes(t));
        const ra = pa >= 0 ? pa : 99;
        const rb = pb >= 0 ? pb : 99;
        if (ra !== rb) return ra - rb;
        return a.localeCompare(b);
      });
      const chosenBook = commonBooks[0]!;
      return legBookMaps.map((m) => m.get(chosenBook)!);
    }
  }

  return null;
}

export function parseLineFromKey(key: string): number | null {
  const trimmed = key.trim().toLowerCase();
  const direct = trimmed.match(/(?:_|\s)([+-]?\d+(?:\.\d+)?)$/);
  if (direct?.[1]) {
    const n = parseStrictFiniteNumber(direct[1]);
    if (n !== null) return n;
  }
  const underscoreDec = trimmed.match(/(?:_|\s)([+-]?\d+)_(\d+)$/);
  if (underscoreDec?.[1] && underscoreDec?.[2]) {
    const n = parseStrictFiniteNumber(`${underscoreDec[1]}.${underscoreDec[2]}`);
    if (n !== null) return n;
  }
  return null;
}

export function findMatchingPrimaryPick(
  game: PlatformGame,
  family: MarketFamilyId,
  selectionKey: string,
  line: number | null,
  claimedPrimaryIds: ReadonlySet<string>,
): MatchPick | null {
  const sNorm = selectionKey.toLowerCase();
  const targetTotalDir =
    sNorm === "over" || sNorm.startsWith("over_")
      ? "over"
      : sNorm === "under" || sNorm.startsWith("under_")
        ? "under"
        : null;

  for (const pk of game.picks) {
    if (claimedPrimaryIds.has(pk.id)) continue;
    const pm = (pk.market ?? "").toLowerCase();
    const ps = pk.selectionKey.toLowerCase();
    const explicitPkLine =
      typeof pk.line === "number" && Number.isFinite(pk.line) ? pk.line : null;
    const psLine = parseLineFromKey(ps);
    const pmLine = parseLineFromKey(pm);
    if (explicitPkLine !== null && psLine !== null && Math.abs(explicitPkLine - psLine) >= 0.01) {
      continue;
    }
    const pkLine = explicitPkLine ?? psLine ?? pmLine;
    const sameLine =
      line === null
        ? true
        : family === "dnb"
          ? pkLine === null || Math.abs(pkLine - line) < 0.01
          : pkLine !== null && Math.abs(pkLine - line) < 0.01;

    if (!sameLine) continue;
    if (
      (family === "1x2" ||
        family === "nba_moneyline" ||
        family === "mlb_moneyline" ||
        family === "nhl_moneyline" ||
        family === "nfl_moneyline") &&
      (pm === "h2h" || pm === "1x2" || pm === "moneyline" || pm === "ml") &&
      ps === sNorm
    ) {
      return pk;
    }
    if (family === "double_chance" && pm === "double_chance" && ps === sNorm) return pk;
    if (family === "dnb" && (pm === "dnb" || pm === "draw_no_bet") && ps === sNorm) return pk;
    if (family === "btts" && pm === "btts" && ps === sNorm) return pk;
    if (
      (family === "totals" ||
        family === "nba_totals" ||
        family === "mlb_totals" ||
        family === "nhl_totals" ||
        family === "nfl_totals") &&
      (pm === "totals" || pm === family || pm.startsWith("totals_") || pm === "over_under")
    ) {
      const pkTotalDir =
        ps === "over" || ps.startsWith("over_")
          ? "over"
          : ps === "under" || ps.startsWith("under_")
            ? "under"
            : null;
      if (ps === sNorm || (targetTotalDir !== null && pkTotalDir === targetTotalDir)) {
        return pk;
      }
    }
    if (
      family === "team_totals" &&
      pm.startsWith("team_") &&
      (ps === sNorm || ps === sNorm.replace(/_[+-]?\d+(?:\.\d+)?$/, ""))
    ) {
      return pk;
    }
    if (
      (family === "asian_handicap" ||
        family === "nba_spread" ||
        family === "mlb_run_line" ||
        family === "nhl_puck_line" ||
        family === "nfl_spread") &&
      (pm.includes("spread") || pm.includes("handicap") || pm.includes("puck") || pm.includes("run")) &&
      (ps === sNorm || ((ps === "home" || ps === "away") && sNorm.startsWith(`${ps}_`)))
    ) {
      return pk;
    }
  }
  return null;
}

export function resolveLineupStatusForPlayer(
  game: PlatformGame,
  playerName: string,
  teamSide: "home" | "away",
  explicit?: LineupConfirmationStatus,
): { readonly status: LineupConfirmationStatus; readonly isRuledOut: boolean } {
  const normP = normalizeName(playerName);
  const absences = game.preGame?.absences ?? [];
  for (const abs of absences) {
    if (abs.teamSide !== teamSide) continue;
    const normAbs = normalizeName(abs.player);
    if (normAbs && (normAbs === normP || normAbs.includes(normP) || normP.includes(normAbs))) {
      if (abs.status === "Baja") {
        return { status: "unknown", isRuledOut: true };
      }
    }
  }

  const confirmed = game.preGame?.confirmedLineups;
  if (confirmed) {
    const list = teamSide === "home" ? confirmed.homeStarters : confirmed.awayStarters;
    const hit = list.some((s) => {
      const ns = normalizeName(s.name);
      return ns === normP || ns.includes(normP) || normP.includes(ns);
    });
    if (hit) return { status: "confirmed", isRuledOut: false };
  }

  const probable = game.preGame?.probableLineups;
  if (probable) {
    const list = teamSide === "home" ? probable.homeStarters : probable.awayStarters;
    const hit = list.some((s) => {
      const ns = normalizeName(s.name);
      return ns === normP || ns.includes(normP) || normP.includes(ns);
    });
    if (hit) return { status: "probable", isRuledOut: false };
  }

  return { status: explicit ?? "unknown", isRuledOut: false };
}

export function conflictGroupFor(
  family: MarketFamilyId,
  selectionKey: string,
  direction: PickDirection,
): PickConflictGroup {
  const s = selectionKey.toLowerCase();
  if (family === "btts") return direction === "no" ? "btts_no" : "btts_yes";
  if (
    family === "totals" ||
    family === "nba_totals" ||
    family === "mlb_totals" ||
    family === "nhl_totals" ||
    family === "nfl_totals"
  ) {
    return direction === "under" ? "under_total" : "over_total";
  }
  if (
    family === "1x2" ||
    family === "double_chance" ||
    family === "dnb" ||
    family === "nba_moneyline" ||
    family === "mlb_moneyline" ||
    family === "nhl_moneyline" ||
    family === "nfl_moneyline"
  ) {
    if (s === "draw" || s === "x") return "draw_side";
    if (s.includes("home") || s === "1" || s === "1x") return "home_side";
    if (s.includes("away") || s === "2" || s === "x2") return "away_side";
  }
  return "independent";
}


export const FOOTBALL_POS_PRIORS: Readonly<
  Record<string, Readonly<Record<FootballPlayerPropStatKey, { readonly rate: number; readonly r: number }>>>
> = {
  FWD: {
    shots: { rate: 2.35, r: 4.5 },
    shots_on_target: { rate: 0.95, r: 3.5 },
    goal_or_assist: { rate: 0.52, r: 2.8 },
    fouls: { rate: 1.05, r: 4.0 },
    cards: { rate: 0.16, r: 2.0 },
  },
  MID: {
    shots: { rate: 1.35, r: 4.0 },
    shots_on_target: { rate: 0.48, r: 3.2 },
    goal_or_assist: { rate: 0.28, r: 2.6 },
    fouls: { rate: 1.35, r: 4.5 },
    cards: { rate: 0.24, r: 2.2 },
  },
  DEF: {
    shots: { rate: 0.55, r: 3.2 },
    shots_on_target: { rate: 0.18, r: 2.5 },
    goal_or_assist: { rate: 0.11, r: 2.2 },
    fouls: { rate: 1.15, r: 4.2 },
    cards: { rate: 0.22, r: 2.2 },
  },
  GK: {
    shots: { rate: 0.05, r: 2.0 },
    shots_on_target: { rate: 0.02, r: 2.0 },
    goal_or_assist: { rate: 0.01, r: 2.0 },
    fouls: { rate: 0.1, r: 2.0 },
    cards: { rate: 0.08, r: 2.0 },
  },
};

export const FOOTBALL_PROP_STAT_LABELS: Readonly<Record<FootballPlayerPropStatKey, string>> = {
  shots: "Tiros",
  shots_on_target: "Tiros a puerta",
  goal_or_assist: "Gol o asistencia",
  fouls: "Faltas cometidas",
  cards: "Tarjeta recibida",
};

export const NBA_PROP_STAT_LABELS: Readonly<Record<NbaPlayerPropStatKey, string>> = {
  PTS: "Puntos (PTS)",
  REB: "Rebotes (REB)",
  AST: "Asistencias (AST)",
  "3PM": "Triples (3PM)",
};

export const NBA_PROP_DEFAULT_SD: Readonly<Record<NbaPlayerPropStatKey, number>> = {
  PTS: 6.4,
  REB: 2.9,
  AST: 2.4,
  "3PM": 1.35,
};

export function mapPlayerPropItemToFootballStat(statLabel: string): FootballPlayerPropStatKey | null {
  const s = normalizeName(statLabel);
  if (s.includes("puerta") || s.includes("sot")) return "shots_on_target";
  if (s.includes("tiro") || s.includes("remate") || s.includes("shot")) return "shots";
  if (s.includes("anota") || s.includes("gol") || s.includes("asiste")) return "goal_or_assist";
  if (s.includes("falta") || s.includes("foul")) return "fouls";
  if (s.includes("tarjeta") || s.includes("amarilla") || s.includes("card")) return "cards";
  return null;
}

export function mapPlayerPropItemToNbaStat(statLabel: string): NbaPlayerPropStatKey | null {
  const s = statLabel.trim().toUpperCase();
  if (s === "PTS" || s.includes("PUNTO") || s.includes("POINT")) return "PTS";
  if (s === "REB" || s.includes("REBOTE") || s.includes("REBOUND")) return "REB";
  if (s === "AST" || s.includes("ASIST") || s.includes("ASSIST")) return "AST";
  if (s === "3PM" || s.includes("TRIPLE") || s.includes("3P")) return "3PM";
  return null;
}


export interface EmitPickArgs {
  readonly family: MarketFamilyId;
  readonly selectionKey: string;
  readonly label: string;
  readonly line: number | null;
  readonly direction: PickDirection;
  readonly axisOverride?: PickAxisKey;
  readonly p: number;
  readonly marketDecimal?: number | null;
  readonly companionMarketDecimals?: readonly number[] | null;
  readonly companionIndex?: number;
  readonly companionProbSum?: number;
  readonly marketBookLabel?: string | null;
  readonly marketCapturedAtUtc?: string | null;
  readonly bookQuotes?: readonly BookQuoteItem[];
  readonly isDerived: boolean;
  readonly contextBullets?: readonly string[];
  readonly precomputedWindows?: readonly EvidenceWindowStat[];
  readonly playerMeta?: PlayerPropMeta | null;
  readonly engineName?: string;
}

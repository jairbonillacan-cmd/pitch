import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isPermittedMarketQuoteBook, parseStrictFiniteNumber } from "@pitchlab/contracts";
import { normalizeLine, type OddsSnapshotRow } from "@pitchlab/spacetime";
import { resolveCanonicalTeam, type CanonicalLeague } from "../mappings.js";
import { PERMITTED_BOOK_IDS, validateOddsTickBatch } from "../validation/snapshot-validator.js";
import {
  assertSourceLegallyAllowed,
  buildCanonicalOddsEventId,
  CleanHttpTransport,
  normalizeUtcIsoSeconds,
  resolveOddsTeamSlug,
  sha256Hex,
  SOURCE_LEGAL_REGISTRY,
  type OddsSourceAdapter,
} from "./legal-registry.js";
export const THE_ODDS_API_BASE_URL = "https://api.the-odds-api.com/v4";
export const DEFAULT_THE_ODDS_API_REGIONS = "eu";
export const DEFAULT_THE_ODDS_API_MARKETS = "h2h";
export const THE_ODDS_API_BUDGET_FILENAME = "the_odds_api_budget.json";
export type UsOddsLeague = "nba" | "nhl" | "mlb" | "nfl";
export const US_LEAGUE_TO_THE_ODDS_SPORT_KEY: Readonly<Record<UsOddsLeague, string>> = {
  nba: "basketball_nba",
  nhl: "icehockey_nhl",
  mlb: "baseball_mlb",
  nfl: "americanfootball_nfl",
};
export const DEFAULT_THE_ODDS_API_US_REGIONS = "us";
export const DEFAULT_THE_ODDS_API_US_MARKETS = "h2h,spreads,totals";
export interface UsCompactMarketLine {
  readonly gameId: string;
  readonly homeName: string;
  readonly awayName: string;
  readonly market: "moneyline" | "spread" | "totals";
  readonly outcome: "home" | "away" | "over" | "under";
  readonly line: number | null;
  readonly book: string;
  readonly decimal: number;
  readonly capturedAtUtc: string;
}
export interface UsSnapshotGameTarget {
  readonly id: string;
  readonly startTime: string;
  readonly home: { readonly id: string; readonly name: string };
  readonly away: { readonly id: string; readonly name: string };
}
export const LEAGUE_TO_THE_ODDS_SPORT_KEY: Readonly<Record<CanonicalLeague, string>> = {
  "liga-mx": "soccer_mexico_ligamx",
  "premier-league": "soccer_epl",
  laliga: "soccer_spain_la_liga",
  bundesliga: "soccer_germany_bundesliga",
  "serie-a": "soccer_italy_serie_a",
  "ligue-1": "soccer_france_ligue_one",
  nfl: "americanfootball_nfl",
};
const BOOKMAKER_KEY_MAP: Readonly<Record<string, string>> = {

  pinnacle: "pinnacle",
  smarkets: "smarkets",
  betfair_ex_eu: "betfair_exchange",
  betfair_ex_uk: "betfair_exchange",
  betfair_ex_au: "betfair_exchange",
  bet365: "bet365",
  draftkings: "draftkings",
  fanduel: "fanduel",
  betmgm: "betmgm",
  betrivers: "betrivers",
  bwin: "bwin",
  williamhill: "william_hill",
  williamhill_us: "william_hill",
  codere_it: "codere",
  unibet_eu: "unibet",
  betonlineag: "betonline",
};
interface RawOutcome {
  name?: unknown;
  price?: unknown;
  point?: unknown;
}
interface RawMarket {
  key?: unknown;
  outcomes?: unknown;
}
interface RawBookmaker {
  key?: unknown;
  markets?: unknown;
}
interface RawOddsEvent {
  home_team?: unknown;
  away_team?: unknown;
  commence_time?: unknown;
  bookmakers?: unknown;
}

export function parseTheOddsApiEvents(params: {
  eventsPayload: readonly unknown[];
  appLeague: CanonicalLeague;
  capturedAtIso: string;
  rawSha256: string;
  nowMs?: number;
}): OddsSnapshotRow[] {
  const capturedIso = normalizeUtcIsoSeconds(params.capturedAtIso);
  const candidates: OddsSnapshotRow[] = [];
  for (const rawEv of params.eventsPayload) {
    if (!rawEv || typeof rawEv !== "object") continue;
    const ev = rawEv as RawOddsEvent;
    const homeRaw = String(ev.home_team ?? "").trim();
    const awayRaw = String(ev.away_team ?? "").trim();
    const commenceRaw = String(ev.commence_time ?? "").trim();
    if (!homeRaw || !awayRaw || !commenceRaw) continue;
    let resolvedEvent: ReturnType<typeof buildCanonicalOddsEventId>;
    try {
      resolvedEvent = buildCanonicalOddsEventId({
        appLeague: params.appLeague,
        commenceTimeIso: commenceRaw,
        homeTeamRaw: homeRaw,
        awayTeamRaw: awayRaw,
      });
    } catch (err) {
      void err;
      continue;
    }
    if (!resolvedEvent) continue;
    const bookmakers = Array.isArray(ev.bookmakers) ? ev.bookmakers : [];
    for (const rawBm of bookmakers) {
      if (!rawBm || typeof rawBm !== "object") continue;
      const bm = rawBm as RawBookmaker;
      const bmKey = String(bm.key ?? "").trim().toLowerCase();
      const canonBook = BOOKMAKER_KEY_MAP[bmKey];
      if (!canonBook) continue;
      const markets = Array.isArray(bm.markets) ? bm.markets : [];
      for (const rawMkt of markets) {
        if (!rawMkt || typeof rawMkt !== "object") continue;
        const mkt = rawMkt as RawMarket;
        const mKey = String(mkt.key ?? "").trim().toLowerCase();
        const outcomes = (Array.isArray(mkt.outcomes) ? mkt.outcomes : []).filter(
          (o): o is RawOutcome => Boolean(o && typeof o === "object"),
        );
        if (outcomes.length === 0) continue;
        if (mKey === "h2h") {
          const hasDraw = outcomes.some((o) => {
            const n = String(o.name ?? "").trim().toLowerCase();
            return n === "draw" || n === "tie";
          });
          const canonMkt =
            hasDraw || resolvedEvent.sport === "football" ? "1x2" : "moneyline";
          for (const out of outcomes) {
            const oName = String(out.name ?? "").trim();
            const oLow = oName.toLowerCase();
            let sel: string | null = null;
            if (oLow === "draw" || oLow === "tie") {
              if (canonMkt !== "1x2") continue;
              sel = "draw";
            } else {
              const oSlug = resolveOddsTeamSlug(params.appLeague, oName);
              if (oSlug === resolvedEvent.homeSlug) sel = "home";
              else if (oSlug === resolvedEvent.awaySlug) sel = "away";
            }
            if (!sel) continue;
            candidates.push({
              event_id: resolvedEvent.eventId,
              sport: resolvedEvent.sport,
              league: resolvedEvent.leagueCode,
              market: canonMkt,
              line: null,
              selection: sel,
              book: canonBook,
              price_decimal: parseStrictFiniteNumber(out.price) ?? Number.NaN,
              ts_captured: capturedIso,
              ts_event_start: resolvedEvent.tsEventStart,
              source: "scraped_ws",
            });
          }
        } else if (mKey === "spreads") {
          const canonMkt = resolvedEvent.sport === "football" ? "ah" : "spread";
          const mappedSides: Array<{ sel: string; price: number }> = [];
          let homeLine: number | null = null;
          for (const out of outcomes) {
            const oName = String(out.name ?? "").trim();
            const oSlug = resolveOddsTeamSlug(params.appLeague, oName);
            const pt = normalizeLine(parseStrictFiniteNumber(out.point));
            if (oSlug === resolvedEvent.homeSlug) {
              if (pt !== null) homeLine = pt;
              mappedSides.push({ sel: "home", price: parseStrictFiniteNumber(out.price) ?? Number.NaN });
            } else if (oSlug === resolvedEvent.awaySlug) {
              if (homeLine === null && pt !== null) homeLine = normalizeLine(-pt);
              mappedSides.push({ sel: "away", price: parseStrictFiniteNumber(out.price) ?? Number.NaN });
            }
          }
          if (homeLine === null) continue;
          for (const side of mappedSides) {
            candidates.push({
              event_id: resolvedEvent.eventId,
              sport: resolvedEvent.sport,
              league: resolvedEvent.leagueCode,
              market: canonMkt,
              line: homeLine,
              selection: side.sel,
              book: canonBook,
              price_decimal: side.price,
              ts_captured: capturedIso,
              ts_event_start: resolvedEvent.tsEventStart,
              source: "scraped_ws",
            });
          }
        } else if (mKey === "totals") {
          for (const out of outcomes) {
            const oLow = String(out.name ?? "").trim().toLowerCase();
            if (oLow !== "over" && oLow !== "under") continue;
            const pt = normalizeLine(parseStrictFiniteNumber(out.point));
            if (pt === null) continue;
            candidates.push({
              event_id: resolvedEvent.eventId,
              sport: resolvedEvent.sport,
              league: resolvedEvent.leagueCode,
              market: "totals",
              line: pt,
              selection: oLow,
              book: canonBook,
              price_decimal: parseStrictFiniteNumber(out.price) ?? Number.NaN,
              ts_captured: capturedIso,
              ts_event_start: resolvedEvent.tsEventStart,
              source: "scraped_ws",
            });
          }
        } else if (mKey === "btts" && resolvedEvent.sport === "football") {
          for (const out of outcomes) {
            const oLow = String(out.name ?? "").trim().toLowerCase();
            if (oLow !== "yes" && oLow !== "no") continue;
            candidates.push({
              event_id: resolvedEvent.eventId,
              sport: resolvedEvent.sport,
              league: resolvedEvent.leagueCode,
              market: "btts",
              line: null,
              selection: oLow,
              book: canonBook,
              price_decimal: parseStrictFiniteNumber(out.price) ?? Number.NaN,
              ts_captured: capturedIso,
              ts_event_start: resolvedEvent.tsEventStart,
              source: "scraped_ws",
            });
          }
        }
      }
    }
  }
  return validateOddsTickBatch(candidates, { nowMs: params.nowMs }).acceptedRows;
}
const MAX_US_KICKOFF_DELTA_MS = 18 * 3_600_000;
const MAX_US_MARKET_LINE_AGE_MS = 72 * 3_600_000;
function round3Decimal(value: number): number {
  return Math.round(value * 1000) / 1000;
}
function safeResolveUsTeamId(league: UsOddsLeague, rawName: string): string | null {
  try {
    return resolveCanonicalTeam(league, rawName).id;
  } catch (err) {
    void err;
    return null;
  }
}
export function parseTheOddsApiUsMarketLines(params: {
  eventsPayload: readonly unknown[];
  league: UsOddsLeague;
  targetGames: readonly UsSnapshotGameTarget[];
  capturedAtIso: string;
}): UsCompactMarketLine[] {
  if (params.targetGames.length === 0 || params.eventsPayload.length === 0) {
    return [];
  }
  const capturedIso = normalizeUtcIsoSeconds(params.capturedAtIso);
  const targetsWithMs = params.targetGames
    .map((game) => ({ game, startMs: Date.parse(game.startTime) }))
    .filter((entry) => Number.isFinite(entry.startMs));
  const out: UsCompactMarketLine[] = [];
  const seenKeys = new Set<string>();

  for (const rawEv of params.eventsPayload) {
    if (!rawEv || typeof rawEv !== "object") continue;
    const ev = rawEv as RawOddsEvent;
    const homeRaw = String(ev.home_team ?? "").trim();
    const awayRaw = String(ev.away_team ?? "").trim();
    const commenceRaw = String(ev.commence_time ?? "").trim();
    const commenceMs = Date.parse(commenceRaw);
    if (!homeRaw || !awayRaw || !Number.isFinite(commenceMs)) continue;

    const homeId = safeResolveUsTeamId(params.league, homeRaw);
    const awayId = safeResolveUsTeamId(params.league, awayRaw);
    if (!homeId || !awayId) continue;

    let bestTarget: UsSnapshotGameTarget | null = null;
    let bestDelta = Number.POSITIVE_INFINITY;
    for (const candidate of targetsWithMs) {
      if (candidate.game.home.id !== homeId || candidate.game.away.id !== awayId) continue;
      const delta = Math.abs(candidate.startMs - commenceMs);
      if (delta <= MAX_US_KICKOFF_DELTA_MS && delta < bestDelta) {
        bestDelta = delta;
        bestTarget = candidate.game;
      }
    }
    if (!bestTarget) continue;

    const bookmakers = Array.isArray(ev.bookmakers) ? ev.bookmakers : [];
    for (const rawBm of bookmakers) {
      if (!rawBm || typeof rawBm !== "object") continue;
      const bm = rawBm as RawBookmaker;
      const bmKey = String(bm.key ?? "").trim().toLowerCase();
      const canonBook = BOOKMAKER_KEY_MAP[bmKey];
      if (!canonBook || !PERMITTED_BOOK_IDS.has(canonBook) || !isPermittedMarketQuoteBook(canonBook)) {
        continue;
      }
      const markets = Array.isArray(bm.markets) ? bm.markets : [];
      for (const rawMkt of markets) {
        if (!rawMkt || typeof rawMkt !== "object") continue;
        const mkt = rawMkt as RawMarket;
        const mKey = String(mkt.key ?? "").trim().toLowerCase();
        const outcomes = (Array.isArray(mkt.outcomes) ? mkt.outcomes : []).filter(
          (o): o is RawOutcome => Boolean(o && typeof o === "object"),
        );
        if (outcomes.length === 0) continue;

        if (mKey === "h2h" || mKey === "spreads") {
          const market: "moneyline" | "spread" = mKey === "h2h" ? "moneyline" : "spread";
          for (const outItem of outcomes) {
            const outName = String(outItem.name ?? "").trim();
            const outTeamId = safeResolveUsTeamId(params.league, outName);
            const outcome: "home" | "away" | null =
              outTeamId === homeId ? "home" : outTeamId === awayId ? "away" : null;
            if (!outcome) continue;
            const price = parseStrictFiniteNumber(outItem.price);
            if (price === null || price <= 1.01 || price > 500) continue;
            const line = market === "spread" ? normalizeLine(parseStrictFiniteNumber(outItem.point)) : null;
            if (market === "spread" && line === null) continue;
            const dedupKey = `${bestTarget.id}|${market}|${outcome}|${line ?? ""}|${canonBook}`;
            if (seenKeys.has(dedupKey)) continue;
            seenKeys.add(dedupKey);
            out.push({
              gameId: bestTarget.id,
              homeName: bestTarget.home.name,
              awayName: bestTarget.away.name,
              market,
              outcome,
              line,
              book: canonBook,
              decimal: round3Decimal(price),
              capturedAtUtc: capturedIso,
            });
          }
        } else if (mKey === "totals") {
          for (const outItem of outcomes) {
            const outLow = String(outItem.name ?? "").trim().toLowerCase();
            if (outLow !== "over" && outLow !== "under") continue;
            const price = parseStrictFiniteNumber(outItem.price);
            if (price === null || price <= 1.01 || price > 500) continue;
            const line = normalizeLine(parseStrictFiniteNumber(outItem.point));
            if (line === null) continue;
            const dedupKey = `${bestTarget.id}|totals|${outLow}|${line}|${canonBook}`;
            if (seenKeys.has(dedupKey)) continue;
            seenKeys.add(dedupKey);
            out.push({
              gameId: bestTarget.id,
              homeName: bestTarget.home.name,
              awayName: bestTarget.away.name,
              market: "totals",
              outcome: outLow,
              line,
              book: canonBook,
              decimal: round3Decimal(price),
              capturedAtUtc: capturedIso,
            });
          }
        }
      }
    }
  }
  return out;
}
export function writeUsMarketLinesSnapshotFile(params: {
  snapshotsRoot: string;
  league: UsOddsLeague;
  incomingLines: readonly UsCompactMarketLine[];
  activeGameIds: ReadonlySet<string>;
  updatedAtIso: string;
  nowMs?: number;
}): { wrote: boolean; totalLines: number; clearedExpired: boolean } {
  const dir = join(params.snapshotsRoot, params.league);
  const filePath = join(dir, "market-lines.json");
  const nowMs = params.nowMs ?? Date.parse(params.updatedAtIso);
  const byKey = new Map<string, UsCompactMarketLine>();
  let hadExpiredExisting = false;

  if (existsSync(filePath)) {
    try {
      const existing = JSON.parse(readFileSync(filePath, "utf8")) as {
        updatedAt?: unknown;
        lines?: unknown;
      };
      const fallbackCaptured =
        typeof existing.updatedAt === "string" ? existing.updatedAt : "";
      if (Array.isArray(existing.lines)) {
        for (const rawLine of existing.lines) {
          if (!rawLine || typeof rawLine !== "object") continue;
          const lineObj = rawLine as Partial<UsCompactMarketLine>;
          const captured =
            typeof lineObj.capturedAtUtc === "string" && lineObj.capturedAtUtc.length > 0
              ? lineObj.capturedAtUtc
              : fallbackCaptured;
          const capMs = Date.parse(captured);
          const isFresh =
            Number.isFinite(capMs) &&
            Number.isFinite(nowMs) &&
            nowMs - capMs <= MAX_US_MARKET_LINE_AGE_MS;
          if (
            !isFresh ||
            typeof lineObj.gameId !== "string" ||
            !params.activeGameIds.has(lineObj.gameId)
          ) {
            hadExpiredExisting = true;
            continue;
          }
          if (
            typeof lineObj.homeName !== "string" ||
            typeof lineObj.awayName !== "string" ||
            (lineObj.market !== "moneyline" &&
              lineObj.market !== "spread" &&
              lineObj.market !== "totals") ||
            (lineObj.outcome !== "home" &&
              lineObj.outcome !== "away" &&
              lineObj.outcome !== "over" &&
              lineObj.outcome !== "under") ||
            typeof lineObj.book !== "string" ||
            typeof lineObj.decimal !== "number" ||
            !Number.isFinite(lineObj.decimal)
          ) {
            continue;
          }
          const key = `${lineObj.gameId}|${lineObj.market}|${lineObj.outcome}|${lineObj.line ?? ""}|${lineObj.book}`;
          byKey.set(key, {
            gameId: lineObj.gameId,
            homeName: lineObj.homeName,
            awayName: lineObj.awayName,
            market: lineObj.market,
            outcome: lineObj.outcome,
            line: typeof lineObj.line === "number" && Number.isFinite(lineObj.line) ? lineObj.line : null,
            book: lineObj.book,
            decimal: lineObj.decimal,
            capturedAtUtc: captured,
          });
        }
      }
    } catch (err) {
      void err;
    }
  }

  for (const line of params.incomingLines) {
    const key = `${line.gameId}|${line.market}|${line.outcome}|${line.line ?? ""}|${line.book}`;
    byKey.set(key, line);
  }

  const merged = [...byKey.values()];
  if (merged.length === 0 && !hadExpiredExisting) {
    return { wrote: false, totalLines: 0, clearedExpired: false };
  }
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    filePath,
    JSON.stringify(
      {
        schemaVersion: 1,
        league: params.league,
        updatedAt: params.updatedAtIso,
        lines: merged,
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
  return {
    wrote: true,
    totalLines: merged.length,
    clearedExpired: merged.length === 0 && hadExpiredExisting,
  };
}
export interface OddsApiBudgetConfig {
  monthlyCredits: number | null;
  reserveCredits: number;
  minIntervalMinutes: number;
  lookaheadHours: number;
}
export const UNLIMITED_ODDS_API_BUDGET: OddsApiBudgetConfig = {
  monthlyCredits: null,
  reserveCredits: 0,
  minIntervalMinutes: 0,
  lookaheadHours: 48,
};
export interface OddsApiBudgetReport {
  creditsPerCall: number;
  regions: string;
  markets: string;
  leaguesFetched: string[];
  leaguesSkipped: Record<string, string>;
  monthCreditsUsed: number;
  todayCreditsUsed: number;
  todayAllowance: number | null;
  remainingHeader: number | null;
}

function readEnvNumber(
  env: Readonly<Record<string, string | undefined>>,
  name: string,
  fallback: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const parsed = parseStrictFiniteNumber(raw);
  if (parsed === null) {
    throw new Error(`${name} debe ser numérico; se recibió '${raw}'.`);
  }
  return parsed;
}
function csvCount(value: string): number {
  return value
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean).length;
}
function parseIntHeader(value: string | undefined): number | null {
  if (!value) return null;
  const parsed = parseStrictFiniteNumber(value);
  return parsed !== null ? Math.trunc(parsed) : null;
}
function utcMonthKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
function utcDayKey(ms: number): string {
  const d = new Date(ms);
  return `${utcMonthKey(ms)}-${String(d.getUTCDate()).padStart(2, "0")}`;
}
export function resolveOddsApiBudgetConfig(
  env: Readonly<Record<string, string | undefined>>,
): OddsApiBudgetConfig {
  const monthly = Math.trunc(readEnvNumber(env, "THE_ODDS_API_MONTHLY_CREDITS", 500));
  return {
    monthlyCredits: monthly > 0 ? monthly : null,
    reserveCredits: Math.trunc(readEnvNumber(env, "THE_ODDS_API_RESERVE_CREDITS", 25)),
    minIntervalMinutes: readEnvNumber(env, "THE_ODDS_API_MIN_INTERVAL_MINUTES", 180),
    lookaheadHours: readEnvNumber(env, "THE_ODDS_API_LOOKAHEAD_HOURS", 48),
  };
}
export class OddsApiBudget {
  month = "";
  creditsUsed = 0;
  byDay: Record<string, number> = {};
  lastCallByLeague: Record<string, string> = {};
  remainingHeader: number | null = null;
  constructor(
    readonly config: OddsApiBudgetConfig,
    readonly path: string | null = null,
  ) {}
  static load(config: OddsApiBudgetConfig, path: string | null = null): OddsApiBudget {
    const budget = new OddsApiBudget(config, path);
    if (path && existsSync(path)) {
      const raw = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
      budget.month = typeof raw.month === "string" ? raw.month : "";
      budget.creditsUsed = parseStrictFiniteNumber(raw.credits_used) ?? 0;
      if (raw.by_day && typeof raw.by_day === "object") {
        for (const [k, v] of Object.entries(raw.by_day as Record<string, unknown>)) {
          const n = parseStrictFiniteNumber(v);
          if (n !== null) budget.byDay[k] = n;
        }
      }
      if (raw.last_call_by_league && typeof raw.last_call_by_league === "object") {
        for (const [k, v] of Object.entries(raw.last_call_by_league as Record<string, unknown>)) {
          if (typeof v === "string") budget.lastCallByLeague[k] = v;
        }
      }
      if (raw.remaining_header !== null && raw.remaining_header !== undefined) {
        const rem = parseStrictFiniteNumber(raw.remaining_header);
        budget.remainingHeader = rem !== null ? Math.trunc(rem) : null;
      }
    }
    return budget;
  }
  private rollMonth(nowMs: number): void {
    const m = utcMonthKey(nowMs);
    if (this.month !== m) {
      this.month = m;
      this.creditsUsed = 0;
      this.byDay = {};
      this.remainingHeader = null;
    }
  }
  dailyAllowance(nowMs: number): number | null {
    if (this.config.monthlyCredits === null) return null;
    this.rollMonth(nowMs);
    const today = utcDayKey(nowMs);
    const usedToday = this.byDay[today] ?? 0;
    const available =
      this.config.monthlyCredits - this.config.reserveCredits - (this.creditsUsed - usedToday);
    const d = new Date(nowMs);
    const daysInMonth = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const daysLeft = Math.max(1, daysInMonth - d.getUTCDate() + 1);
    return Math.max(0, available / daysLeft);
  }
  check(sportKey: string, cost: number, nowMs: number): string | null {
    this.rollMonth(nowMs);
    const lastIso = this.lastCallByLeague[sportKey];
    if (lastIso && this.config.minIntervalMinutes > 0) {
      const lastMs = Date.parse(lastIso);
      if (Number.isFinite(lastMs) && nowMs - lastMs < this.config.minIntervalMinutes * 60_000) {
        return "intervalo_minimo";
      }
    }
    if (this.config.monthlyCredits === null) return null;
    if (
      this.remainingHeader !== null &&
      this.remainingHeader - cost < this.config.reserveCredits
    ) {
      return "reserva_mensual";
    }
    const allowance = this.dailyAllowance(nowMs);
    const usedToday = this.byDay[utcDayKey(nowMs)] ?? 0;
    if (allowance !== null && usedToday + cost > allowance) {
      return "tope_diario";
    }
    return null;
  }
  record(sportKey: string, cost: number, nowMs: number, remaining: number | null): void {
    this.rollMonth(nowMs);
    const today = utcDayKey(nowMs);
    this.creditsUsed += cost;
    this.byDay[today] = (this.byDay[today] ?? 0) + cost;
    this.lastCallByLeague[sportKey] = normalizeUtcIsoSeconds(new Date(nowMs).toISOString());
    if (remaining !== null && Number.isFinite(remaining)) {
      this.remainingHeader = Math.trunc(remaining);
    }
  }
  save(): void {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    const payload = {
      month: this.month,
      credits_used: this.creditsUsed,
      by_day: this.byDay,
      last_call_by_league: this.lastCallByLeague,
      remaining_header: this.remainingHeader,
      monthly_credits: this.config.monthlyCredits,
      reserve_credits: this.config.reserveCredits,
    };
    writeFileSync(this.path, JSON.stringify(payload, null, 2) + "\n", "utf8");
  }
}
export class TheOddsApiAdapter implements OddsSourceAdapter {
  readonly metadata = SOURCE_LEGAL_REGISTRY.the_odds_api!;
  readonly lastQuotaHeaders: Record<string, string> = {};
  lastBudgetReport: OddsApiBudgetReport | null = null;
  private readonly transport: CleanHttpTransport;
  private readonly regions: string;
  private readonly markets: string;
  private readonly budgetConfig: OddsApiBudgetConfig;
  private readonly budgetPath: string | null;
  private readonly precheckEvents: boolean;
  private readonly leagueFilter: Set<string> | null;
  private memoryBudget: OddsApiBudget | null = null;
  constructor(
    private readonly options: {
      env?: Readonly<Record<string, string | undefined>>;
      transport?: CleanHttpTransport;
      regions?: string;
      markets?: string;
      excludeLeagues?: readonly CanonicalLeague[];
      budget?: OddsApiBudgetConfig;
      budgetPath?: string | null;
      precheckEvents?: boolean;
    } = {},
  ) {
    const env = options.env ?? process.env;
    this.transport =
      options.transport ??
      new CleanHttpTransport({ rateLimitRps: this.metadata.rateLimitRps });
    this.regions =
      options.regions?.trim() ||
      env.THE_ODDS_API_REGIONS?.trim() ||
      DEFAULT_THE_ODDS_API_REGIONS;
    this.markets =
      options.markets?.trim() ||
      env.THE_ODDS_API_MARKETS?.trim() ||
      DEFAULT_THE_ODDS_API_MARKETS;
    this.budgetConfig = options.budget ?? resolveOddsApiBudgetConfig(env);
    this.budgetPath = options.budgetPath ?? null;
    this.precheckEvents = options.precheckEvents ?? true;
    const rawFilter = env.THE_ODDS_API_LEAGUES?.trim();
    this.leagueFilter = rawFilter
      ? new Set(rawFilter.split(",").map((p) => p.trim()).filter(Boolean))
      : null;
  }
  get creditsPerCall(): number {
    return Math.max(1, csvCount(this.markets)) * Math.max(1, csvCount(this.regions));
  }
  private async hasEventsInWindow(
    apiKey: string,
    sportKey: string,
    nowMs: number,
  ): Promise<boolean> {
    const fromIso = normalizeUtcIsoSeconds(new Date(nowMs).toISOString());
    const toIso = normalizeUtcIsoSeconds(
      new Date(nowMs + this.budgetConfig.lookaheadHours * 3600_000).toISOString(),
    );
    const resp = await this.transport.request({
      method: "GET",
      url: `${THE_ODDS_API_BASE_URL}/sports/${sportKey}/events`,
      query: {
        apiKey,
        dateFormat: "iso",
        commenceTimeFrom: fromIso,
        commenceTimeTo: toIso,
      },
    });
    const payload = JSON.parse(resp.bodyText) as unknown;
    return Array.isArray(payload) && payload.length > 0;
  }
  async fetchSnapshots(
    params: {
      activeLeagues?: readonly CanonicalLeague[];
      capturedAtIso?: string;
    } = {},
  ): Promise<OddsSnapshotRow[]> {
    const env = this.options.env ?? process.env;
    assertSourceLegallyAllowed(this.metadata.sourceId, env);
    const apiKey = env.THE_ODDS_API_KEY!.trim();
    const capturedAtIso = normalizeUtcIsoSeconds(
      params.capturedAtIso ?? new Date().toISOString(),
    );
    const nowMs = Date.parse(capturedAtIso);
    if (this.budgetPath !== null || this.memoryBudget === null) {
      this.memoryBudget = OddsApiBudget.load(this.budgetConfig, this.budgetPath);
    }
    const budget = this.memoryBudget;
    const cost = this.creditsPerCall;
    const fetched: string[] = [];
    const skipped: Record<string, string> = {};
    const targetLeagues: readonly CanonicalLeague[] =
      params.activeLeagues ??
      (Object.keys(LEAGUE_TO_THE_ODDS_SPORT_KEY) as CanonicalLeague[]);

    const allRows: OddsSnapshotRow[] = [];
    try {
      for (const league of targetLeagues) {
        if (this.options.excludeLeagues?.includes(league)) continue;
        const sportKey = LEAGUE_TO_THE_ODDS_SPORT_KEY[league];
        if (!sportKey) continue;
        if (this.leagueFilter && !this.leagueFilter.has(sportKey) && !this.leagueFilter.has(league)) {
          continue;
        }
        let skipReason = budget.check(sportKey, cost, nowMs);
        if (skipReason === null && this.precheckEvents) {
          const hasUpcoming = await this.hasEventsInWindow(apiKey, sportKey, nowMs);
          if (!hasUpcoming) {
            skipReason = "sin_partidos_en_ventana";
          }
        }
        if (skipReason !== null) {
          skipped[sportKey] = skipReason;
          continue;
        }

        const resp = await this.transport.request({
          method: "GET",
          url: `${THE_ODDS_API_BASE_URL}/sports/${sportKey}/odds`,
          query: {
            apiKey,
            regions: this.regions,
            markets: this.markets,
            oddsFormat: "decimal",
            dateFormat: "iso",
          },
        });

        for (const qk of ["x-requests-remaining", "x-requests-used", "x-requests-last"]) {
          if (resp.headers[qk]) {
            this.lastQuotaHeaders[qk] = resp.headers[qk]!;
          }
        }
        const actualCost = parseIntHeader(resp.headers["x-requests-last"]) ?? cost;
        const remaining = parseIntHeader(resp.headers["x-requests-remaining"]);
        budget.record(sportKey, actualCost, nowMs, remaining);
        fetched.push(sportKey);
        const payload = JSON.parse(resp.bodyText) as unknown;
        if (Array.isArray(payload)) {
          const rows = parseTheOddsApiEvents({
            eventsPayload: payload,
            appLeague: league,
            capturedAtIso,
            rawSha256: resp.sha256 || sha256Hex(resp.bodyText),
            nowMs,
          });
          allRows.push(...rows);
        }
      }
    } finally {
      budget.save();
    }
    const allowance = budget.dailyAllowance(nowMs);
    this.lastBudgetReport = {
      creditsPerCall: cost,
      regions: this.regions,
      markets: this.markets,
      leaguesFetched: fetched,
      leaguesSkipped: skipped,
      monthCreditsUsed: budget.creditsUsed,
      todayCreditsUsed: budget.byDay[utcDayKey(nowMs)] ?? 0,
      todayAllowance: allowance === null ? null : Math.round(allowance * 100) / 100,
      remainingHeader: budget.remainingHeader,
    };
    return allRows;
  }
  async fetchUsMarketLines(params: {
    targetsByLeague: Partial<Record<UsOddsLeague, readonly UsSnapshotGameTarget[]>>;
    capturedAtIso?: string;
    regions?: string;
    markets?: string;
  }): Promise<{
    linesByLeague: Partial<Record<UsOddsLeague, UsCompactMarketLine[]>>;
    fetched: string[];
    skipped: Record<string, string>;
  }> {
    const env = this.options.env ?? process.env;
    assertSourceLegallyAllowed(this.metadata.sourceId, env);
    const apiKey = env.THE_ODDS_API_KEY!.trim();
    const capturedAtIso = normalizeUtcIsoSeconds(
      params.capturedAtIso ?? new Date().toISOString(),
    );
    const nowMs = Date.parse(capturedAtIso);
    if (this.budgetPath !== null || this.memoryBudget === null) {
      this.memoryBudget = OddsApiBudget.load(this.budgetConfig, this.budgetPath);
    }
    const budget = this.memoryBudget;
    const usRegions =
      params.regions?.trim() ||
      env.THE_ODDS_API_US_REGIONS?.trim() ||
      DEFAULT_THE_ODDS_API_US_REGIONS;
    const usMarkets =
      params.markets?.trim() ||
      env.THE_ODDS_API_US_MARKETS?.trim() ||
      DEFAULT_THE_ODDS_API_US_MARKETS;
    const cost = Math.max(1, csvCount(usMarkets)) * Math.max(1, csvCount(usRegions));
    const linesByLeague: Partial<Record<UsOddsLeague, UsCompactMarketLine[]>> = {};
    const fetched: string[] = [];
    const skipped: Record<string, string> = {};

    try {
      const leagues = Object.keys(params.targetsByLeague) as UsOddsLeague[];
      for (const league of leagues) {
        const sportKey = US_LEAGUE_TO_THE_ODDS_SPORT_KEY[league];
        if (!sportKey) continue;
        if (this.leagueFilter && !this.leagueFilter.has(sportKey) && !this.leagueFilter.has(league)) {
          continue;
        }
        const targets = params.targetsByLeague[league] ?? [];
        if (targets.length === 0) {
          skipped[sportKey] = "sin_partidos_en_snapshot";
          continue;
        }
        let skipReason = budget.check(sportKey, cost, nowMs);
        if (skipReason === null && this.precheckEvents) {
          const hasUpcoming = await this.hasEventsInWindow(apiKey, sportKey, nowMs);
          if (!hasUpcoming) {
            skipReason = "sin_partidos_en_ventana";
          }
        }
        if (skipReason !== null) {
          skipped[sportKey] = skipReason;
          continue;
        }

        const resp = await this.transport.request({
          method: "GET",
          url: `${THE_ODDS_API_BASE_URL}/sports/${sportKey}/odds`,
          query: {
            apiKey,
            regions: usRegions,
            markets: usMarkets,
            oddsFormat: "decimal",
            dateFormat: "iso",
          },
        });
        for (const qk of ["x-requests-remaining", "x-requests-used", "x-requests-last"]) {
          if (resp.headers[qk]) {
            this.lastQuotaHeaders[qk] = resp.headers[qk]!;
          }
        }
        const actualCost = parseIntHeader(resp.headers["x-requests-last"]) ?? cost;
        const remaining = parseIntHeader(resp.headers["x-requests-remaining"]);
        budget.record(sportKey, actualCost, nowMs, remaining);
        fetched.push(sportKey);
        const payload = JSON.parse(resp.bodyText) as unknown;
        if (Array.isArray(payload)) {
          linesByLeague[league] = parseTheOddsApiUsMarketLines({
            eventsPayload: payload,
            league,
            targetGames: targets,
            capturedAtIso,
          });
        }
      }
    } finally {
      budget.save();
    }

    return { linesByLeague, fetched, skipped };
  }
}

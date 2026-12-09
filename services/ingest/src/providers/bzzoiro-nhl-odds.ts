import { isPermittedMarketQuoteBook } from "@pitchlab/contracts";
import type { OddsLineMovement, OddsSnapshotRow } from "@pitchlab/spacetime";
import { normalizeLine } from "@pitchlab/spacetime";
import { resolveCanonicalTeam } from "../mappings.js";
import { BZZOIRO_COMPARISON_BOOK_META, classifyLineMovement } from "../odds/bzzoiro-odds.js";
import type { UsCompactMarketLine } from "../odds/the-odds-api.js";
import { PERMITTED_BOOK_IDS } from "../validation/snapshot-validator.js";
import {
  flattenBzzoiroUsOddsEnvelope,
  type BzNbaOddsRowRaw,
  type BzUsOddsEnvelope,
} from "./bzzoiro-nba-rich.js";
import type { ProviderClient } from "./http.js";

export interface NhlOddsEventTarget {
  readonly providerMatchId: number;
  readonly gameId: string;
  readonly homeTeamName: string;
  readonly awayTeamName: string;
  readonly kickoffUtc: string;
}

const NHL_BOOK_MAP: Readonly<Record<string, string>> = {
  pinnacle: "pinnacle",
  pinnacle_sports: "pinnacle",
  bet365: "bet365",
  codere: "codere",
  betcris: "betcris",
  draftkings: "draftkings",
  fanduel: "fanduel",
  betmgm: "betmgm",
  bwin: "bwin",
  "william-hill": "william_hill",
  william_hill: "william_hill",
  williamhill: "william_hill",
  unibet: "unibet",
  unibet_eu: "unibet",
  unibet_uk: "unibet",
  betonline: "betonline",
  betonlineag: "betonline",
  betway: "betway",
  novibet: "novibet",
};

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function teamSlugOf(teamId: string): string {
  const dot = teamId.indexOf(".");
  return dot >= 0 ? teamId.slice(dot + 1) : teamId;
}

function mapNhlRow(row: BzNbaOddsRowRaw): {
  market: "moneyline" | "spread" | "totals";
  selection: "home" | "away" | "over" | "under";
  line: number | null;
} | null {
  const mkt = String(row.market ?? "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const sel = String(row.outcome ?? row.selection ?? "").trim().toLowerCase();
  if (mkt === "moneyline" || mkt === "h2h" || mkt === "winner" || mkt === "dnb") {
    if (sel === "home" || sel === "away") {
      return { market: "moneyline", selection: sel, line: null };
    }
    return null;
  }
  if (mkt === "spread" || mkt === "handicap" || mkt === "ah" || mkt === "asian_handicap") {
    const rawLine = typeof row.line === "number" && Number.isFinite(row.line) ? normalizeLine(row.line) : null;
    if (rawLine !== null && (sel === "home" || sel === "away")) {
      return { market: "spread", selection: sel, line: rawLine };
    }
    return null;
  }
  if (mkt === "totals" || mkt === "total" || mkt === "over_under" || mkt === "ou") {
    const rawLine = typeof row.line === "number" && Number.isFinite(row.line) ? normalizeLine(row.line) : null;
    if (rawLine !== null && rawLine > 0 && (sel === "over" || sel === "under")) {
      return { market: "totals", selection: sel, line: rawLine };
    }
    return null;
  }
  return null;
}

export function parseBzzoiroNhlOdds(params: {
  homeTeamRaw: string;
  awayTeamRaw: string;
  kickoffUtc: string;
  capturedAtUtc: string;
  raw: BzUsOddsEnvelope | null | undefined;
}): OddsSnapshotRow[] {
  let homeSlug = params.homeTeamRaw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  let awaySlug = params.awayTeamRaw.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  try {
    homeSlug = teamSlugOf(resolveCanonicalTeam("nhl", params.homeTeamRaw).id);
    awaySlug = teamSlugOf(resolveCanonicalTeam("nhl", params.awayTeamRaw).id);
  } catch (err) {
    void err;
  }
  if (!homeSlug || !awaySlug || homeSlug === awaySlug) return [];

  const flatRows = flattenBzzoiroUsOddsEnvelope(params.raw, {
    sport: "nhl",
    maxSpreadLines: 4,
    maxTotalLines: 3,
  });
  const ymd = params.kickoffUtc.slice(0, 10).replace(/-/g, "");
  const eventId = `ws:icehockey:NHL:${ymd}:${homeSlug}:${awaySlug}`;
  const out: OddsSnapshotRow[] = [];

  for (const row of flatRows) {
    if (row.is_live === true) continue;
    const rawBook = String(row.bookmaker_slug ?? row.bookmaker ?? "").trim().toLowerCase().replace(/\s+/g, "_");
    const book = NHL_BOOK_MAP[rawBook] ?? NHL_BOOK_MAP[rawBook.replace(/_/g, "-")];
    if (!book || !PERMITTED_BOOK_IDS.has(book)) continue;
    const label = BZZOIRO_COMPARISON_BOOK_META[book]?.label ?? book;
    if (!isPermittedMarketQuoteBook(book, label)) continue;

    const price =
      typeof row.decimal_odds === "number" && Number.isFinite(row.decimal_odds)
        ? row.decimal_odds
        : typeof row.odds === "number" && Number.isFinite(row.odds)
          ? row.odds
          : null;
    if (price === null || price < 1.01 || price > 1000) continue;

    const mapped = mapNhlRow(row);
    if (!mapped) continue;

    const openRaw =
      typeof row.opening_price === "number" && Number.isFinite(row.opening_price)
        ? row.opening_price
        : typeof row.opening_odds === "number" && Number.isFinite(row.opening_odds)
          ? row.opening_odds
          : null;
    const hasOpen = openRaw !== null && openRaw >= 1.01 && openRaw <= 1000;
    const rawMov =
      typeof (row.movement ?? row.movement_direction) === "string"
        ? String(row.movement ?? row.movement_direction).trim()
        : null;
    const mv = classifyLineMovement({
      openingDecimal: hasOpen ? openRaw : null,
      currentDecimal: price,
      rawMovement: rawMov,
    });
    const movement: OddsLineMovement | undefined = hasOpen || rawMov ? mv.legacyDirection : undefined;

    out.push({
      event_id: eventId,
      sport: "icehockey",
      league: "NHL",
      market: mapped.market,
      line: mapped.line,
      selection: mapped.selection,
      book,
      price_decimal: round3(price),
      ...(mv.openingDecimal !== null ? { opening_price: mv.openingDecimal } : {}),
      ...(movement ? { movement_direction: movement } : {}),
      ts_captured: params.capturedAtUtc,
      ts_event_start: params.kickoffUtc,
      source: "scraped_ws",
    });
  }

  return out;
}

export async function fetchBzzoiroNhlOdds(
  client: ProviderClient,
  params: {
    providerMatchId: number;
    homeTeamRaw: string;
    awayTeamRaw: string;
    kickoffUtc: string;
    capturedAtUtc: string;
  },
): Promise<OddsSnapshotRow[]> {
  let raw: BzUsOddsEnvelope | null = null;
  try {
    raw = await client.get<BzUsOddsEnvelope>(
      `/hockey/api/v2/matches/${params.providerMatchId}/odds/`,
      { cache: false },
    );
  } catch (err) {
    void err;
    return [];
  }
  return parseBzzoiroNhlOdds({
    homeTeamRaw: params.homeTeamRaw,
    awayTeamRaw: params.awayTeamRaw,
    kickoffUtc: params.kickoffUtc,
    capturedAtUtc: params.capturedAtUtc,
    raw,
  });
}

export async function collectBzzoiroNhlMarketLines(options: {
  readonly client: ProviderClient;
  readonly upcomingEvents: readonly NhlOddsEventTarget[];
  readonly nowIso: string;
  readonly maxEvents?: number;
}): Promise<UsCompactMarketLine[]> {
  const maxEvents = Math.max(0, options.maxEvents ?? 16);
  const marketLines: UsCompactMarketLine[] = [];
  const seenKeys = new Set<string>();

  for (const ev of options.upcomingEvents.slice(0, maxEvents)) {
    const rows = await fetchBzzoiroNhlOdds(options.client, {
      providerMatchId: ev.providerMatchId,
      homeTeamRaw: ev.homeTeamName,
      awayTeamRaw: ev.awayTeamName,
      kickoffUtc: ev.kickoffUtc,
      capturedAtUtc: options.nowIso,
    });
    for (const row of rows) {
      if (row.market !== "moneyline" && row.market !== "spread" && row.market !== "totals") continue;
      if (
        row.selection !== "home" &&
        row.selection !== "away" &&
        row.selection !== "over" &&
        row.selection !== "under"
      ) {
        continue;
      }
      const dedupKey = `${ev.gameId}|${row.market}|${row.selection}|${row.line ?? ""}|${row.book}`;
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      marketLines.push({
        gameId: ev.gameId,
        homeName: ev.homeTeamName,
        awayName: ev.awayTeamName,
        market: row.market,
        outcome: row.selection,
        line: row.line,
        book: row.book,
        decimal: row.price_decimal,
        ...(row.opening_price != null ? { openingDecimal: row.opening_price } : {}),
        ...(row.movement_direction != null ? { movement: row.movement_direction } : {}),
        capturedAtUtc: row.ts_captured,
      });
    }
  }

  return marketLines;
}

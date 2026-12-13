import {
  bzLeagueId, list, toScoreboardEntry,
  type BzList, type BzLiveEvent, type BzLiveStats,
} from "@pitchlab/ingest/providers/bzzoiro-live";
import type { FinalMatchScore } from "./final-scores";
import { verifiedStats } from "./final-stats";
import { finalStatsIdentity } from "./final-stats-identity";
import { providerGet, type LiveDeps } from "./live";

const MAX_REQUESTS = 12;
const MAX_DURATION_MS = 12_000;
const RECOVERY_TTL_MS = 60_000;
const eligibleMarkets = new Set([
  "corners_total", "corners_team", "shots_total", "shots_on_target", "fouls_total",
  "cards_total", "booking_points", "half_time_result", "second_half_result",
]);

type ExpectedFixture = NonNullable<ReturnType<typeof finalStatsIdentity>>;

function matchesEvent(event: BzLiveEvent, expected: ExpectedFixture) {
  const home = event.home_team_id ?? (typeof event.home_team === "object" ? event.home_team?.id : null);
  const away = event.away_team_id ?? (typeof event.away_team === "object" ? event.away_team?.id : null);
  if (!Number.isSafeInteger(event.id) || event.id <= 0 || !expected.leagues.includes(bzLeagueId(event) ?? -1) ||
    Date.parse(event.event_date ?? "") !== expected.fixture.kickoff) return false;
  if (expected.expanded) return expected.expanded(event);
  return home === expected.home && away === expected.away;
}

export function createFinalStatsRecovery(feed: LiveDeps) {
  const report = { requests: 0, recovered: 0, unavailable: 0, deferred: 0, failed: 0 };
  const fetch = feed.fetch;
  const metered = { ...feed, fetch: fetch && ((path: string) => {
    report.requests++;
    return fetch(path);
  }) };
  const attempted = new Set<string>();
  const days = new Map<string, BzLiveEvent[]>();
  let deadline: number | undefined;
  let paused = false;
  const budgetExceeded = () => paused || report.requests >= MAX_REQUESTS ||
    (deadline !== undefined && feed.now().getTime() >= deadline);

  async function request<T>(path: string) {
    if (budgetExceeded()) return;
    deadline ??= feed.now().getTime() + MAX_DURATION_MS;
    return providerGet<T>(metered, path);
  }

  async function lookup(expected: ExpectedFixture, known?: string) {
    if (known) {
      const event = await request<BzLiveEvent>("/events/" + known + "/");
      return event && String(event.id) === known && matchesEvent(event, expected) ? event : null;
    }
    const date = new Date(expected.fixture.kickoff).toISOString().slice(0, 10);
    const candidates = new Map<number, BzLiveEvent>();
    for (const league of expected.leagues) {
      const path = `/events/?league=${league}&date_from=${date}&date_to=${date}&limit=100`;
      let events = days.get(path);
      if (!events) {
        const response = await request<BzList<BzLiveEvent> & { next?: string | null }>(path);
        if (!response || response.next) return null;
        events = list(response);
        days.set(path, events);
      }
      for (const event of events) {
        if (matchesEvent(event, expected)) candidates.set(event.id, event);
      }
    }
    return candidates.size === 1 ? candidates.values().next().value : null;
  }

  async function collect(score: FinalMatchScore, expected: ExpectedFixture) {
    const { fixture } = expected;
    const links = await feed.store.links(fixture.ids);
    if (links.size > 1) return false;
    const gameId = links.keys().next().value ?? expected.key;
    if (!/^[a-z0-9._-]{1,128}$/.test(gameId)) return false;
    const event = await lookup(expected, links.get(gameId));
    if (!event || event.extra_time_score || event.penalty_shootout ||
      !["finished", "ended", "ft"].includes(event.status?.toLowerCase() ?? "")) return false;
    const finalEntry = toScoreboardEntry(event, gameId, fixture.league, new Date(fixture.kickoff).toISOString());
    if (finalEntry.score?.home !== score.home || finalEntry.score.away !== score.away) return false;
    const providerEventId = String(event.id);
    const raw = await request<BzLiveStats>("/events/" + providerEventId + "/stats/");
    if (!raw || raw.event_id !== event.id) return false;
    const payload = { finalEntry, raw: { event_id: raw.event_id, stats: raw.stats } };
    if (!verifiedStats(payload, { ...score, gameId }, providerEventId)) return false;
    if (!links.size) {
      await feed.store.saveLinks([{ gameId, providerEventId, method: "final+teams+kickoff" }], feed.now());
      if ((await feed.store.links([gameId])).get(gameId) !== providerEventId) return false;
    }
    await feed.store.write("live:stats-recovered:" + gameId, payload, feed.now(), RECOVERY_TTL_MS);
    return true;
  }

  async function recover(score: FinalMatchScore, market: string) {
    if (!eligibleMarkets.has(market)) return false;
    const expected = finalStatsIdentity(score);
    if (!expected || expected.fixture.kickoff > feed.now().getTime()) return false;
    const id = expected.key;
    if (attempted.has(id)) return false;
    attempted.add(id);
    if (budgetExceeded()) {
      report.deferred++;
      return false;
    }
    const key = "live:recover:" + id;
    try {
      if (!await feed.store.claim(key, feed.now())) return false;
      try {
        if ((await feed.store.read(key, feed.now()))?.fresh) {
          await feed.store.release(key);
          return false;
        }
        const saved = await collect(score, expected);
        if (saved) report.recovered++;
        else if (budgetExceeded()) report.deferred++;
        else report.unavailable++;
        await feed.store.write(key, { saved }, feed.now(), RECOVERY_TTL_MS);
        return saved;
      } catch (error) {
        await feed.store.release(key);
        throw error;
      }
    } catch {
      report.failed++;
      paused = true;
      return false;
    }
  }

  return { recover, report };
}

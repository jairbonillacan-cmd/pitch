import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { asGameId } from "@pitchlab/contracts";
import type { OddsSnapshotRow } from "@pitchlab/spacetime";
import { hydrateOddsOnlyForLeagues } from "./bzzoiro-expansion-cli.js";
import { loadRootEnvFiles } from "./env.js";
import {
  evaluateAndReportDataHealth,
  type RuntimeIncidentInput,
} from "./health/health-monitor.js";
import { buildPermittedActiveOddsAdapters } from "./odds/betfair-exchange.js";
import {
  THE_ODDS_API_BUDGET_FILENAME,
  TheOddsApiAdapter,
  writeUsMarketLinesSnapshotFile,
  type UsOddsLeague,
  type UsSnapshotGameTarget,
} from "./odds/the-odds-api.js";
import {
  buildOddsCadencePlan,
  type OddsRefreshWindowMode,
} from "./odds/cadence-scheduler.js";
import {
  loadQuotesLatestLedger,
  regenerateLiveMatchdaySnapshot,
} from "./odds/regenerate-live-snapshot.js";
import { loadPreviousSnapshot } from "./pipeline.js";
import {
  collectBzzoiroNbaRichBundle,
  type NbaRichEventTarget,
} from "./providers/bzzoiro-nba-rich.js";
import {
  collectBzzoiroNhlMarketLines,
  type NhlOddsEventTarget,
} from "./providers/bzzoiro-nhl-odds.js";
import { collectUsUpcomingEvents } from "./providers/bzzoiro-us.js";
import { readProviderConfigs } from "./providers/config.js";
import { createProviderClient } from "./providers/http.js";
import { writeNbaRichSidecarFiles } from "./us-snapshot-cli.js";
import { usTeam } from "./us-snapshot.js";

const ROOT_DIR = resolve(import.meta.dirname, "..", "..", "..");
const SNAPSHOTS_ROOT = resolve(ROOT_DIR, "data", "snapshots");
const QUOTES_LATEST_PATH = resolve(ROOT_DIR, "data", "odds_timeseries", "quotes_latest.json");
const THE_ODDS_API_BUDGET_PATH = resolve(
  ROOT_DIR,
  "data",
  "odds_timeseries",
  THE_ODDS_API_BUDGET_FILENAME,
);

export interface OddsRefreshCliFlags {
  readonly windowMode: OddsRefreshWindowMode;
  readonly force: boolean;
  readonly dryRun: boolean;
  readonly oddsOnly: boolean;
  readonly includeExpansion: boolean;
  readonly tier1CupsOnly: boolean;
  readonly skipTier1Cups: boolean;
  readonly skipNba: boolean;
}

export function parseOddsRefreshCliFlags(argv: readonly string[]): OddsRefreshCliFlags {
  let windowMode: OddsRefreshWindowMode = "auto";
  let force = false;
  let dryRun = false;
  let oddsOnly = false;
  let includeExpansion = false;
  let tier1CupsOnly = false;
  let skipTier1Cups = false;
  let skipNba = false;

  for (const arg of argv) {
    if (arg === "--force") force = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--odds-only") oddsOnly = true;
    else if (arg === "--include-expansion") includeExpansion = true;
    else if (arg === "--tier1-cups-only") tier1CupsOnly = true;
    else if (arg === "--skip-tier1-cups") skipTier1Cups = true;
    else if (arg === "--skip-nba") skipNba = true;
    else if (arg.startsWith("--window=")) {
      const val = arg.slice("--window=".length).trim();
      if (val === "auto" || val === "all" || val === "matchday" || val === "prekickoff") {
        windowMode = val;
      } else {
        throw new Error(`--window inválido (${val}); se esperaba auto|all|matchday|prekickoff.`);
      }
    }
  }

  return {
    windowMode,
    force,
    dryRun,
    oddsOnly,
    includeExpansion,
    tier1CupsOnly,
    skipTier1Cups,
    skipNba,
  };
}

async function refreshNbaRichOddsAndProps(
  now: Date,
  nowIso: string,
  fastPrekickoffOnly: boolean,
): Promise<{ marketLines: number; propSeeds: number } | null> {
  const bzzoiroCfg = readProviderConfigs().bzzoiro;
  if (!bzzoiroCfg.enabled || process.env.PITCHLAB_OFFLINE === "1") return null;
  const previous = loadPreviousSnapshot(SNAPSHOTS_ROOT, "nba");
  if (!previous) return null;

  const upcomingIds = new Set<string>(
    previous.games.filter((g) => g.status !== "final").map((g) => g.id),
  );
  if (upcomingIds.size === 0) return null;

  const client = createProviderClient(
    { ...bzzoiroCfg, baseUrl: bzzoiroCfg.baseUrl.replace(/\/api\/v2$/, "") },
    {
      cacheDir: resolve(ROOT_DIR, "data", "history", "raw"),
      minIntervalMs: bzzoiroCfg.unlimitedQuota ? 150 : 1_000,
      maxRequests: bzzoiroCfg.unlimitedQuota ? 250 : 30,
      offline: false,
      log: (m) => console.log(`[odds:refresh:nba] ${m}`),
    },
  );
  const seasonRows = await collectUsUpcomingEvents(client, "nba", nowIso, {
    lookbackDays: 1,
    lookaheadDays: 7,
  });
  const seen = new Set<string>();
  const upcomingEvents: NbaRichEventTarget[] = [];
  for (const row of seasonRows) {
    if (!row.kickoffUtc) continue;
    const ms = Date.parse(row.kickoffUtc);
    if (!Number.isFinite(ms)) continue;
    const home = usTeam("nba", row.home);
    const away = usTeam("nba", row.away);
    const gameId = asGameId(`nba-${row.kickoffUtc.slice(0, 10)}-${away.code}-${home.code}`.toLowerCase());
    if (!upcomingIds.has(gameId) || seen.has(gameId)) continue;
    seen.add(gameId);
    upcomingEvents.push({
      providerMatchId: row.providerMatchId,
      gameId,
      homeTeamId: home.id,
      homeTeamName: home.name,
      homeProviderTeamId: row.home.providerTeamId,
      awayTeamId: away.id,
      awayTeamName: away.name,
      awayProviderTeamId: row.away.providerTeamId,
      kickoffUtc: new Date(ms).toISOString(),
    });
  }
  if (upcomingEvents.length === 0) return null;

  const rich = await collectBzzoiroNbaRichBundle({
    client,
    upcomingEvents,
    nowIso,
    includeStandings: false,
    includePregame: false,
    includeOdds: true,
    includePlayerProps: !fastPrekickoffOnly && bzzoiroCfg.unlimitedQuota === true,
    maxEvents: fastPrekickoffOnly ? 10 : bzzoiroCfg.unlimitedQuota ? 18 : 12,
    maxTeamsForProps: !fastPrekickoffOnly && bzzoiroCfg.unlimitedQuota ? 16 : 0,
    maxPlayersPerTeam: 8,
  });
  const writeLinesRes = writeUsMarketLinesSnapshotFile({
    snapshotsRoot: SNAPSHOTS_ROOT,
    league: "nba",
    incomingLines: rich.marketLines,
    activeGameIds: upcomingIds,
    updatedAtIso: nowIso,
    nowMs: now.getTime(),
  });
  if (rich.propSeeds.length > 0) {
    writeNbaRichSidecarFiles(
      SNAPSHOTS_ROOT,
      { ...rich, marketLines: [] },
      nowIso,
    );
  }
  return { marketLines: writeLinesRes.totalLines, propSeeds: rich.propSeeds.length };
}

async function refreshNhlBzzoiroOdds(
  now: Date,
  nowIso: string,
): Promise<{ marketLines: number; eventsChecked: number } | null> {
  const bzzoiroCfg = readProviderConfigs().bzzoiro;
  if (!bzzoiroCfg.enabled || process.env.PITCHLAB_OFFLINE === "1") return null;
  const previous = loadPreviousSnapshot(SNAPSHOTS_ROOT, "nhl");
  if (!previous) return null;

  const upcomingIds = new Set<string>(
    previous.games.filter((g) => g.status !== "final").map((g) => g.id),
  );
  if (upcomingIds.size === 0) return null;

  const client = createProviderClient(
    { ...bzzoiroCfg, baseUrl: bzzoiroCfg.baseUrl.replace(/\/api\/v2$/, "") },
    {
      cacheDir: resolve(ROOT_DIR, "data", "history", "raw"),
      minIntervalMs: bzzoiroCfg.unlimitedQuota ? 150 : 1_000,
      maxRequests: bzzoiroCfg.unlimitedQuota ? 120 : 25,
      offline: false,
      log: (m) => console.log(`[odds:refresh:nhl] ${m}`),
    },
  );
  const seasonRows = await collectUsUpcomingEvents(client, "nhl", nowIso, {
    lookbackDays: 1,
    lookaheadDays: 7,
  });
  const seen = new Set<string>();
  const upcomingEvents: NhlOddsEventTarget[] = [];
  for (const row of seasonRows) {
    if (!row.kickoffUtc) continue;
    const ms = Date.parse(row.kickoffUtc);
    if (!Number.isFinite(ms)) continue;
    const home = usTeam("nhl", row.home);
    const away = usTeam("nhl", row.away);
    const gameId = asGameId(`nhl-${row.kickoffUtc.slice(0, 10)}-${away.code}-${home.code}`.toLowerCase());
    if (!upcomingIds.has(gameId) || seen.has(gameId)) continue;
    seen.add(gameId);
    upcomingEvents.push({
      providerMatchId: row.providerMatchId,
      gameId,
      homeTeamName: home.name,
      awayTeamName: away.name,
      kickoffUtc: new Date(ms).toISOString(),
    });
  }
  if (upcomingEvents.length === 0) return null;

  const lines = await collectBzzoiroNhlMarketLines({
    client,
    upcomingEvents,
    nowIso,
    maxEvents: bzzoiroCfg.unlimitedQuota ? 24 : 15,
  });
  const writeRes = writeUsMarketLinesSnapshotFile({
    snapshotsRoot: SNAPSHOTS_ROOT,
    league: "nhl",
    incomingLines: lines,
    activeGameIds: upcomingIds,
    updatedAtIso: nowIso,
    nowMs: now.getTime(),
  });
  return { marketLines: writeRes.totalLines, eventsChecked: upcomingEvents.length };
}

async function refreshUsTheOddsApiMarketLines(
  nowMs: number,
  nowIso: string,
  skipNba: boolean,
  fastPrekickoffOnly: boolean,
): Promise<{ leaguesUpdated: number; totalLines: number; skipped: Record<string, string> } | null> {
  const apiKey = process.env.THE_ODDS_API_KEY?.trim() ?? "";
  if (!apiKey || process.env.PITCHLAB_OFFLINE === "1") return null;

  const leagues: readonly UsOddsLeague[] = skipNba
    ? ["nhl", "mlb", "nfl"]
    : ["nba", "nhl", "mlb", "nfl"];
  const targetsByLeague: Partial<Record<UsOddsLeague, UsSnapshotGameTarget[]>> = {};
  const activeIdsByLeague = new Map<UsOddsLeague, Set<string>>();

  for (const league of leagues) {
    const snap = loadPreviousSnapshot(SNAPSHOTS_ROOT, league);
    const upcoming = (snap?.games ?? []).filter((g) => g.status !== "final");
    const hasImminentGame =
      !fastPrekickoffOnly ||
      upcoming.some((g) => {
        const mins = (Date.parse(g.startTime) - nowMs) / 60_000;
        return Number.isFinite(mins) && mins >= -15 && mins <= 150;
      });
    const scoped = hasImminentGame ? upcoming : [];
    targetsByLeague[league] = scoped.map((g) => ({
      id: g.id,
      startTime: g.startTime,
      home: { id: g.home.id, name: g.home.name },
      away: { id: g.away.id, name: g.away.name },
    }));
    activeIdsByLeague.set(league, new Set(upcoming.map((g) => g.id)));
  }

  const adapter = new TheOddsApiAdapter({
    env: process.env,
    budgetPath: THE_ODDS_API_BUDGET_PATH,
  });
  const res = await adapter.fetchUsMarketLines({
    targetsByLeague,
    capturedAtIso: nowIso,
  });

  let leaguesUpdated = 0;
  let totalLines = 0;
  for (const league of leagues) {
    const incoming = res.linesByLeague[league] ?? [];
    const writeRes = writeUsMarketLinesSnapshotFile({
      snapshotsRoot: SNAPSHOTS_ROOT,
      league,
      incomingLines: incoming,
      activeGameIds: activeIdsByLeague.get(league) ?? new Set(),
      updatedAtIso: nowIso,
      nowMs,
    });
    if (writeRes.wrote) {
      leaguesUpdated += 1;
      totalLines += writeRes.totalLines;
    }
  }
  return { leaguesUpdated, totalLines, skipped: res.skipped };
}

function materializeNflMarketLinesFromLedger(
  nowMs: number,
  nowIso: string,
): { wrote: boolean; totalLines: number } {
  const nflSnap = loadPreviousSnapshot(SNAPSHOTS_ROOT, "nfl");
  const upcoming = (nflSnap?.games ?? []).filter((g) => g.status !== "final");
  if (upcoming.length === 0) return { wrote: false, totalLines: 0 };
  const ledger = loadQuotesLatestLedger(QUOTES_LATEST_PATH);
  const ticks = (ledger?.ticks ?? []).filter((t) => String(t.league).toUpperCase() === "NFL");
  if (ticks.length === 0) return { wrote: false, totalLines: 0 };

  const activeIds = new Set(upcoming.map((g) => g.id));
  const incomingLines: Array<{
    readonly gameId: string;
    readonly homeName: string;
    readonly awayName: string;
    readonly market: "moneyline" | "spread" | "totals";
    readonly outcome: "home" | "away" | "over" | "under";
    readonly line: number | null;
    readonly book: string;
    readonly decimal: number;
    readonly capturedAtUtc: string;
  }> = [];

  for (const tick of ticks) {
    const startMs = Date.parse(tick.ts_event_start);
    const match = upcoming.find((g) => {
      const delta = Math.abs(Date.parse(g.startTime) - startMs);
      if (!Number.isFinite(delta) || delta > 18 * 3_600_000) return false;
      const evLow = tick.event_id.toLowerCase();
      const homeTail = g.home.id.split(".")[1] ?? g.home.id;
      const awayTail = g.away.id.split(".")[1] ?? g.away.id;
      return evLow.includes(homeTail.toLowerCase()) && evLow.includes(awayTail.toLowerCase());
    });
    if (!match) continue;
    const mRaw = String(tick.market).toLowerCase();
    const market: "moneyline" | "spread" | "totals" | null =
      mRaw === "moneyline" || mRaw === "h2h"
        ? "moneyline"
        : mRaw === "spread" || mRaw === "spreads"
          ? "spread"
          : mRaw === "totals" || mRaw === "total"
            ? "totals"
            : null;
    const sRaw = String(tick.selection).toLowerCase();
    const outcome: "home" | "away" | "over" | "under" | null =
      sRaw === "home" || sRaw === "away" || sRaw === "over" || sRaw === "under" ? sRaw : null;
    if (!market || !outcome) continue;
    incomingLines.push({
      gameId: match.id,
      homeName: match.home.name,
      awayName: match.away.name,
      market,
      outcome,
      line: typeof tick.line === "number" && Number.isFinite(tick.line) ? tick.line : null,
      book: tick.book,
      decimal: tick.price_decimal,
      capturedAtUtc: tick.ts_captured,
    });
  }

  if (incomingLines.length === 0) return { wrote: false, totalLines: 0 };
  const writeRes = writeUsMarketLinesSnapshotFile({
    snapshotsRoot: SNAPSHOTS_ROOT,
    league: "nfl",
    incomingLines,
    activeGameIds: activeIds,
    updatedAtIso: nowIso,
    nowMs,
  });
  return { wrote: writeRes.wrote, totalLines: writeRes.totalLines };
}

async function main(): Promise<void> {
  const startedAt = performance.now();
  loadRootEnvFiles(ROOT_DIR);
  const flags = parseOddsRefreshCliFlags(process.argv.slice(2));
  const { windowMode, force, dryRun, oddsOnly, includeExpansion, tier1CupsOnly, skipTier1Cups, skipNba } = flags;
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const nowMs = Date.parse(nowIso);
  const isOffline = process.env.PITCHLAB_OFFLINE === "1";

  const runtimeIncidents: RuntimeIncidentInput[] = [];
  const incomingTicks: OddsSnapshotRow[] = [];
  let regenOk = true;
  let allAdaptersFailed = false;
  let activeAdaptersCount = 0;

  if (!tier1CupsOnly) {
    const existingLedger = loadQuotesLatestLedger(QUOTES_LATEST_PATH);
    const plan = buildOddsCadencePlan({
      snapshotsRoot: SNAPSHOTS_ROOT,
      existingTicks: existingLedger?.ticks ?? [],
      windowMode,
      force,
      nowMs,
    });

    console.log(
      `[odds:refresh] ${nowIso} · ventana=${windowMode} · oddsOnly=${oddsOnly} · ligas por refrescar=${plan.leaguesToFetch.length}/${plan.decisions.length}`,
    );
    for (const dec of plan.decisions) {
      console.log(
        `  - ${dec.league.padEnd(15)} [${dec.regime.padEnd(14)}] fetch=${dec.shouldFetch ? "SÍ" : "NO"} · ${dec.reason}`,
      );
    }

    const permitted: ReturnType<typeof buildPermittedActiveOddsAdapters> = isOffline
      ? { adapters: [], skipped: [] }
      : buildPermittedActiveOddsAdapters(process.env, {
          theOddsApiBudgetPath: THE_ODDS_API_BUDGET_PATH,
        });
    const { adapters, skipped } = permitted;
    activeAdaptersCount = adapters.length;
    for (const sk of skipped) {
      if (sk.status !== "blocked_pending_owner_decision") {
        console.log(`[odds:refresh] Fuente omitida (${sk.sourceId}): ${sk.reason}`);
      }
    }

    if (adapters.length > 0 && plan.leaguesToFetch.length > 0) {
      for (const adapter of adapters) {
        try {
          const rows = await adapter.fetchSnapshots({
            activeLeagues: plan.leaguesToFetch,
            capturedAtIso: nowIso,
          });
          console.log(
            `[odds:refresh] ${adapter.metadata.sourceId}: ${rows.length} filas válidas capturadas.`,
          );
          if (adapter instanceof TheOddsApiAdapter && adapter.lastBudgetReport) {
            const r = adapter.lastBudgetReport;
            console.log(
              `[odds:refresh] Presupuesto The Odds API: consultadas=${r.leaguesFetched.length}, omitidas=${JSON.stringify(r.leaguesSkipped)}, usadasMes=${r.monthCreditsUsed}, restanteHeader=${r.remainingHeader ?? "n/d"}`,
            );
          }
          incomingTicks.push(...rows);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          console.error(`[odds:refresh] Falla en ${adapter.metadata.sourceId}: ${msg}`);
          runtimeIncidents.push({
            incidentKey: `source::odds-refresh::${adapter.metadata.sourceId}`,
            kind: "source_failure",
            severity: "critical",
            targetLabel: adapter.metadata.displayName,
            workflowId: "odds-refresh",
            message: msg,
          });
        }
      }
    } else if (adapters.length === 0) {
      console.log(
        isOffline
          ? "[odds:refresh] PITCHLAB_OFFLINE=1; se omite consulta remota y se valida el snapshot vigente."
          : "[odds:refresh] Sin credenciales activas (BZZOIRO_API_KEY / THE_ODDS_API_KEY / BETFAIR_*); se verifica caducidad de 72 h sobre el snapshot vigente.",
      );
    }

    const regen = regenerateLiveMatchdaySnapshot({
      rootDir: ROOT_DIR,
      incomingTicks,
      activeSources: adapters.map((a) => a.metadata.sourceId),
      nowIso,
      dryRun,
    });
    regenOk = regen.ok;

    if (!regen.ok) {
      const summaryMsg = regen.rejectedIssues
        .slice(0, 3)
        .map((i) => `${i.code}: ${i.message}`)
        .join(" | ");
      console.error(
        `[odds:refresh] Validación Parte 3 rechazó el snapshot candidato; se conserva el anterior (${summaryMsg}).`,
      );
      runtimeIncidents.push({
        incidentKey: "validation::momios::live_snapshot",
        kind: "validation_rejected",
        severity: "critical",
        targetLabel: "Snapshot global de momios (v3.2)",
        dataType: "momios",
        workflowId: "odds-refresh",
        message: summaryMsg || "Candidato rechazado por invariantes de Parte 3.",
      });
    } else {
      console.log(
        `[odds:refresh] Resultado: validTicks=${regen.validTicksCount}, conCuotaVigente=${regen.nWithFreshQuotesLt72h}/${regen.nOutlooksTotal} (cobertura=${regen.nUpcomingFixturesCovered}/${regen.nUpcomingFixturesSeen}, status=${regen.captureStatus}), wroteSnapshot=${regen.wroteLiveSnapshot}, wroteQuotes=${regen.wroteQuotesLedger}`,
      );
      if (!dryRun) {
        const nflLedger = materializeNflMarketLinesFromLedger(nowMs, nowIso);
        if (nflLedger.wrote) {
          console.log(`[odds:refresh] NFL market-lines desde ledger: ${nflLedger.totalLines} líneas.`);
        }
      }
      if (
        regen.validTicksCount > 0 &&
        regen.nUpcomingFixturesCovered > 0 &&
        regen.nWithFreshQuotesLt72h === 0
      ) {
        runtimeIncidents.push({
          incidentKey: "odds::live_outlooks::zero_matched_quotes",
          kind: "stale_data",
          severity: "warning",
          targetLabel: "Panorama vivo Spacetime (live-outlooks.json)",
          dataType: "momios",
          workflowId: "odds-refresh",
          message: `Hay ${regen.validTicksCount} cuotas frescas (< 72 h) y ${regen.nUpcomingFixturesCovered} partidos abiertos, pero 0 partidos emparejaron cuotas.`,
        });
      }
    }

    allAdaptersFailed =
      adapters.length > 0 &&
      plan.leaguesToFetch.length > 0 &&
      runtimeIncidents.filter((i) => i.kind === "source_failure").length === adapters.length;
  }

  const bzApiKey = process.env.BZZOIRO_API_KEY?.trim() ?? "";
  const bzUnlimitedRaw = (process.env.BZZOIRO_UNLIMITED ?? "").trim().toLowerCase();
  const bzUnlimited = bzUnlimitedRaw === "1" || bzUnlimitedRaw === "true" || bzUnlimitedRaw === "yes";

  if (bzApiKey && !dryRun && !isOffline && !skipTier1Cups) {
    try {
      const onlyTier1Cups = tier1CupsOnly || (!includeExpansion && !bzUnlimited);
      const expansionOdds = await hydrateOddsOnlyForLeagues({
        token: bzApiKey,
        unlimited: bzUnlimited,
        tier1CupsOnly: onlyTier1Cups,
        now: new Date(nowMs),
        snapshotsRoot: SNAPSHOTS_ROOT,
      });
      console.log(
        `[odds:refresh] Copas Tier 1${onlyTier1Cups ? "" : " + expansión"}: ${expansionOdds.leaguesWithOdds} ligas (${expansionOdds.totalLines} líneas, ${expansionOdds.totalRequests} solicitudes).`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[odds:refresh] Error en momios de copas Tier 1/expansión: ${msg}`);
    }
  }

  const isFastPrekickoff = windowMode === "prekickoff";

  if (bzApiKey && !dryRun && !isOffline && !skipNba && !tier1CupsOnly) {
    try {
      const nbaRes = await refreshNbaRichOddsAndProps(new Date(nowMs), nowIso, isFastPrekickoff);
      if (nbaRes) {
        console.log(
          `[odds:refresh] NBA rich: ${nbaRes.marketLines} líneas · ${nbaRes.propSeeds} props guardadas.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[odds:refresh] Error en NBA rich odds/props: ${msg}`);
    }
  }

  if (bzApiKey && !dryRun && !isOffline && !tier1CupsOnly) {
    try {
      const nhlRes = await refreshNhlBzzoiroOdds(new Date(nowMs), nowIso);
      if (nhlRes) {
        console.log(
          `[odds:refresh] NHL Bzzoiro: ${nhlRes.marketLines} líneas vigentes (${nhlRes.eventsChecked} partidos).`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[odds:refresh] Error en NHL Bzzoiro odds: ${msg}`);
    }
  }

  if (process.env.THE_ODDS_API_KEY?.trim() && !dryRun && !isOffline && !tier1CupsOnly) {
    try {
      const usRes = await refreshUsTheOddsApiMarketLines(
        nowMs,
        nowIso,
        skipNba,
        isFastPrekickoff,
      );
      if (usRes) {
        console.log(
          `[odds:refresh] Deportes US (The Odds API): ${usRes.leaguesUpdated} ligas actualizadas (${usRes.totalLines} líneas vigentes), omitidas=${JSON.stringify(usRes.skipped)}.`,
        );
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[odds:refresh] Error en momios US (The Odds API): ${msg}`);
    }
  }

  const durationMs = performance.now() - startedAt;
  const wfStatus = !regenOk || allAdaptersFailed
    ? "failed"
    : runtimeIncidents.length > 0
      ? "degraded"
      : activeAdaptersCount === 0
        ? "pending_credentials"
        : "ok";

  if (!dryRun && !oddsOnly && !tier1CupsOnly) {
    const health = await evaluateAndReportDataHealth({
      rootDir: ROOT_DIR,
      nowIso,
      clearTransientScopes: ["odds"],
      runtimeIncidents,
      workflowUpdate: {
        workflowId: "odds-refresh",
        status: wfStatus,
        runAtUtc: nowIso,
        durationMs,
        errorMessage: runtimeIncidents[0]?.message ?? null,
      },
    });
    console.log(
      `[odds:refresh] Salud de datos=${health.report.overallStatus} · incidencias activas=${health.report.activeIncidents.length} · correo enviado=${health.emailSent} · duración=${Math.round(durationMs)} ms`,
    );
  }

  if (!regenOk || allAdaptersFailed) {
    process.exitCode = 1;
  }
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  main().catch((err) => {
    console.error("[odds:refresh] Error fatal:", err);
    process.exit(1);
  });
}

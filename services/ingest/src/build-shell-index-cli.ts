import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CLIENT_MATCH_CONTEXT_FACTOR_LABELS,
  COMPETITION_BY_ID,
  LeagueInjuriesFileSchema,
  LeagueSnapshotSchema,
  MarketPulseFileSchema,
  isSafePublicLabel,
  parseCanonicalPublicSlug,
  snapshotToMatchAnalyses,
  sportForLeague,
  toMarketPulseView,
  type MarketPulseView,
  type MatchAnalysis,
  type TeamInjuryEntry,
} from "@pitchlab/contracts";
import { buildQuotesByLeagueShards } from "./build-quotes-by-league.js";
import {
  getBzzoiroLeagueEmblemUrl,
  getBzzoiroTeamEmblemUrl,
  getOfficialEspnLeagueLogoUrl,
  getOfficialEspnTeamLogoUrl,
} from "@pitchlab/sports-assets";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "../../..");
const SNAPSHOTS_ROOT = join(REPO_ROOT, "data/snapshots");

const MATCH_CONTEXT_FACTORS: ReadonlySet<string> = new Set(CLIENT_MATCH_CONTEXT_FACTOR_LABELS);

function trimMatchForClient({ steps: _steps, why: _why, ...match }: MatchAnalysis): MatchAnalysis {
  return {
    ...match,
    factors: match.factors.filter(({ label }) => MATCH_CONTEXT_FACTORS.has(label)),
    trace: [],
    confidence: match.confidence ? { ...match.confidence, reasons: [] } : undefined,
  };
}

function loadPulseMap(file: string): Map<string, MarketPulseView> {
  const map = new Map<string, MarketPulseView>();
  if (!existsSync(file)) return map;
  try {
    const parsed = MarketPulseFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    for (const entry of parsed.entries) map.set(entry.gameId, toMarketPulseView(entry));
  } catch (err) {
    void err;
  }
  return map;
}

function loadInjuriesMap(file: string): Map<string, TeamInjuryEntry[]> {
  const map = new Map<string, TeamInjuryEntry[]>();
  if (!existsSync(file)) return map;
  try {
    const parsed = LeagueInjuriesFileSchema.parse(JSON.parse(readFileSync(file, "utf8")));
    for (const entry of parsed.entries) {
      const bucket = map.get(entry.teamId) ?? [];
      bucket.push(entry);
      map.set(entry.teamId, bucket);
    }
  } catch (err) {
    void err;
  }
  return map;
}

interface ShellEnvelopeLike {
  readonly state: "ready" | "empty" | "error";
  readonly data?: {
    readonly league: string;
    readonly leagueLabel: string;
    readonly logoUrl?: string;
    readonly sport: string;
    readonly season: string;
    readonly roundLabel: string;
    readonly generatedAt: string;
    readonly standings?: readonly {
      readonly teamId: string;
      readonly name: string;
      readonly shortName: string;
      readonly points?: number;
    }[];
    readonly games: readonly MatchAnalysis[];
  };
  readonly generatedAt?: string;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function slugifyRefereeName(rawName: string): string {
  return rawName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96)
    .replace(/-+$/g, "");
}

function isValidRefereeName(rawRefName: string): boolean {
  const trimmed = rawRefName.trim();
  if (!trimmed || !isSafePublicLabel(trimmed)) return false;
  const refSlug = slugifyRefereeName(trimmed);
  return Boolean(refSlug && parseCanonicalPublicSlug(refSlug));
}

function writeFileIfChanged(filePath: string, content: string): boolean {
  if (existsSync(filePath) && readFileSync(filePath, "utf8") === content) {
    return false;
  }
  writeFileSync(filePath, content, "utf8");
  return true;
}

function emitDerivedShellIndices(
  leagues: Readonly<Record<string, ShellEnvelopeLike>>,
  indexSize: number,
  indexBuiltAt: string,
): void {
  const metaLeagues: Record<string, unknown> = {};
  const calendarLeagues: Record<string, unknown> = {};

  for (const [leagueKey, env] of Object.entries(leagues)) {
    if (!env) continue;
    const data = env.data;
    if (!data) {
      calendarLeagues[leagueKey] = { state: env.state };
      continue;
    }

    let upcomingCount = 0;
    let finishedCount = 0;
    let hasLive = false;
    let hasReferee = false;
    const upcomingDaysSet = new Set<string>();

    const calGames = data.games.map((g) => {
      if (g.status === "FT") {
        finishedCount += 1;
      } else {
        upcomingCount += 1;
        if (g.status === "LIVE") hasLive = true;
        const day = g.day || (g.kickoffUtc ? g.kickoffUtc.slice(0, 10) : "");
        if (day) upcomingDaysSet.add(day);
      }
      if (!hasReferee && isValidRefereeName(g.referee ?? g.matchContext?.referee ?? "")) {
        hasReferee = true;
      }
      const hasSignalOrPicks = Boolean(g.x12 || g.projection || (g.picks?.length ?? 0) > 0);
      return {
        id: g.id,
        league: g.league,
        sport: g.sport,
        status: g.status,
        day: g.day,
        kickoffUtc: g.kickoffUtc,
        ...(g.hasForecast !== undefined ? { hasForecast: g.hasForecast } : {}),
        ...(hasSignalOrPicks ? { hasSignalOrPicks: true } : {}),
        home: { slug: g.home.slug, name: g.home.name, shortName: g.home.shortName },
        away: { slug: g.away.slug, name: g.away.name, shortName: g.away.shortName },
      };
    });

    const leader = data.standings?.[0];
    const standingTeams =
      data.standings && data.standings.length > 0
        ? data.standings.map((row) => ({
            teamId: row.teamId,
            name: row.name,
            shortName: row.shortName,
          }))
        : undefined;

    calendarLeagues[leagueKey] = {
      state: env.state,
      data: {
        league: data.league,
        leagueLabel: data.leagueLabel,
        ...(data.logoUrl ? { logoUrl: data.logoUrl } : {}),
        sport: data.sport,
        season: data.season,
        roundLabel: data.roundLabel,
        generatedAt: data.generatedAt,
        ...(leader?.name ? { leaderName: leader.name } : {}),
        ...(leader?.points !== undefined ? { leaderPoints: leader.points } : {}),
        ...(standingTeams ? { standingTeams } : {}),
        games: calGames,
      },
    };

    if (env.state === "ready") {
      metaLeagues[leagueKey] = {
        season: data.season,
        roundLabel: data.roundLabel,
        generatedAt: data.generatedAt,
        ...(data.logoUrl ? { logoUrl: data.logoUrl } : {}),
        totalGames: upcomingCount + finishedCount,
        upcomingCount,
        finishedCount,
        hasLive,
        upcomingDays: Array.from(upcomingDaysSet).sort(),
        ...(leader?.name ? { leaderName: leader.name } : {}),
        ...(leader?.points !== undefined ? { leaderPoints: leader.points } : {}),
        hasReferee,
      };
    }
  }

  const metaJson = JSON.stringify({
    schemaVersion: 1,
    indexSize,
    indexBuiltAt,
    leagues: metaLeagues,
  });
  const calendarJson = JSON.stringify({
    schemaVersion: 1,
    indexSize,
    indexBuiltAt,
    leagues: calendarLeagues,
  });

  const metaWrote = writeFileIfChanged(join(SNAPSHOTS_ROOT, "shell-league-meta.json"), metaJson);
  const calWrote = writeFileIfChanged(
    join(SNAPSHOTS_ROOT, "shell-calendar-index.json"),
    calendarJson,
  );
  console.log(
    `[shell-index] Derivados: shell-league-meta.json (${Buffer.byteLength(metaJson, "utf8")} B, wrote=${metaWrote}), shell-calendar-index.json (${Buffer.byteLength(calendarJson, "utf8")} B, wrote=${calWrote}).`,
  );
}

function main(): void {
  const started = Date.now();
  const derivedOnly = process.argv.includes("--derived-only");
  const outPath = join(SNAPSHOTS_ROOT, "shell-index.json");

  if (derivedOnly) {
    if (!existsSync(outPath)) {
      throw new Error(`--derived-only requiere ${outPath}`);
    }
    const existingRaw = readFileSync(outPath, "utf8");
    const existingParsed: unknown = JSON.parse(existingRaw);
    if (!isPlainRecord(existingParsed) || !isPlainRecord(existingParsed.leagues)) {
      throw new Error("shell-index.json invalido para --derived-only");
    }
    const existingBuiltAt = typeof existingParsed.builtAt === "string" ? existingParsed.builtAt : "";
    const existingSize = Buffer.byteLength(existingRaw, "utf8");
    emitDerivedShellIndices(
      existingParsed.leagues as Readonly<Record<string, ShellEnvelopeLike>>,
      existingSize,
      existingBuiltAt,
    );
    const quotesRes = buildQuotesByLeagueShards(REPO_ROOT);
    if (!quotesRes.skipped) {
      console.log(
        `[shell-index] quotes by-league: ${quotesRes.leagueCount} ligas, ${quotesRes.totalShardBytes} B, escritos=${quotesRes.filesWritten}.`,
      );
    }
    return;
  }

  const builtAt = new Date().toISOString();
  const dirs = readdirSync(SNAPSHOTS_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const leagues: Record<string, ShellEnvelopeLike> = {};
  let readyCount = 0;
  let totalGames = 0;

  for (const leagueKey of dirs) {
    const dir = join(SNAPSHOTS_ROOT, leagueKey);
    const latestPath = join(dir, "latest.json");
    if (!existsSync(latestPath)) continue;

    try {
      const raw = JSON.parse(readFileSync(latestPath, "utf8")) as unknown;
      const parsed = LeagueSnapshotSchema.parse(raw);
      const { days, matches } = snapshotToMatchAnalyses(parsed);
      const pulses = loadPulseMap(join(dir, "market-pulse.json"));
      const injuriesByTeam = loadInjuriesMap(join(dir, "injuries.json"));

      const leagueLogoUrl =
        parsed.logoUrl ??
        getBzzoiroLeagueEmblemUrl(parsed.league) ??
        getOfficialEspnLeagueLogoUrl(parsed.league) ??
        undefined;
      const teamLogo = (slug: string, existing?: string): string | undefined =>
        existing ??
        getBzzoiroTeamEmblemUrl(parsed.league, slug) ??
        getOfficialEspnTeamLogoUrl(parsed.league, slug) ??
        undefined;

      const standingsWithLogos = parsed.standings?.map((row) => {
        const slug = row.teamId.includes(".") ? row.teamId.split(".")[1]! : row.teamId;
        const logoUrl = teamLogo(slug, row.logoUrl);
        return logoUrl ? { ...row, logoUrl } : row;
      });

      const games = matches.map((m) => {
        const marketPulse = pulses.get(m.id);
        const homeTeamId = `${parsed.league}.${m.home.slug}`;
        const awayTeamId = `${parsed.league}.${m.away.slug}`;
        const homeInjuries = injuriesByTeam.get(homeTeamId) ?? injuriesByTeam.get(m.home.slug) ?? [];
        const awayInjuries = injuriesByTeam.get(awayTeamId) ?? injuriesByTeam.get(m.away.slug) ?? [];
        const hasInjuries = homeInjuries.length > 0 || awayInjuries.length > 0;
        const base = trimMatchForClient(m);
        const homeLogo = teamLogo(base.home.slug, base.home.logoUrl);
        const awayLogo = teamLogo(base.away.slug, base.away.logoUrl);
        const resolvedLeagueLogo = base.leagueLogoUrl ?? leagueLogoUrl;
        const resolvedLeagueLabel = COMPETITION_BY_ID[parsed.league]?.label ?? base.leagueLabel;
        return {
          ...base,
          leagueLabel: resolvedLeagueLabel,
          ...(resolvedLeagueLogo ? { leagueLogoUrl: resolvedLeagueLogo } : {}),
          home: { ...base.home, ...(homeLogo ? { logoUrl: homeLogo } : {}) },
          away: { ...base.away, ...(awayLogo ? { logoUrl: awayLogo } : {}) },
          ...(marketPulse ? { marketPulse } : {}),
          ...(hasInjuries ? { injuries: { home: homeInjuries, away: awayInjuries } } : {}),
        };
      });

      const clientSafe = {
        schemaVersion: 1 as const,
        league: parsed.league,
        leagueLabel: COMPETITION_BY_ID[parsed.league]?.label ?? parsed.league,
        ...(leagueLogoUrl ? { logoUrl: leagueLogoUrl } : {}),
        sport: sportForLeague(parsed.league),
        season: parsed.seasonLabel,
        roundLabel: parsed.periodLabel,
        generatedAt: parsed.updatedAt,
        days,
        games,
        ...(standingsWithLogos ? { standings: standingsWithLogos } : {}),
      };

      leagues[leagueKey] = {
        state: games.length > 0 ? "ready" : "empty",
        data: clientSafe,
        generatedAt: clientSafe.generatedAt,
      };
      if (games.length > 0) readyCount += 1;
      totalGames += games.length;
    } catch (err) {
      console.warn(`[shell-index] omitido ${leagueKey}:`, err instanceof Error ? err.message : String(err));
    }
  }

  const json = JSON.stringify({
    schemaVersion: 1,
    builtAt,
    leagueCount: Object.keys(leagues).length,
    leagues,
  });
  let effectiveBuiltAt = builtAt;
  let effectiveSize = Buffer.byteLength(json, "utf8");
  let wroteShellIndex = false;
  if (existsSync(outPath)) {
    const previous = readFileSync(outPath, "utf8");
    if (previous.replace(/"builtAt":"[^"]+"/, '"builtAt":"' + builtAt + '"') === json) {
      const prevMatch = /"builtAt":"([^"]+)"/.exec(previous);
      effectiveBuiltAt = prevMatch?.[1] ?? builtAt;
      effectiveSize = Buffer.byteLength(previous, "utf8");
    } else {
      writeFileSync(outPath, json);
      wroteShellIndex = true;
    }
  } else {
    writeFileSync(outPath, json);
    wroteShellIndex = true;
  }
  emitDerivedShellIndices(leagues, effectiveSize, effectiveBuiltAt);
  const quotesRes = buildQuotesByLeagueShards(REPO_ROOT);
  if (!quotesRes.skipped) {
    console.log(
      `[shell-index] quotes by-league: ${quotesRes.leagueCount} ligas, ${quotesRes.totalShardBytes} B, escritos=${quotesRes.filesWritten}.`,
    );
  }
  if (!wroteShellIndex) return;
  const sizeKb = Math.round(effectiveSize / 1024);
  console.log(
    `[shell-index] Generado ${outPath}: ${Object.keys(leagues).length} ligas (${readyCount} con partidos, ${totalGames} partidos, ${sizeKb} KB) en ${Date.now() - started} ms.`,
  );
}

main();

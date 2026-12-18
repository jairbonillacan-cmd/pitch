import fs from "node:fs";
import path from "node:path";
import { parseStrictFiniteNumber } from "@pitchlab/contracts";
import {
  buildLiveMultisportCausalStateV61,
  buildLiveSoccerCausalStateV61,
  LIVE_CAUSAL_STATE_V61_SCHEMA_VERSION,
  NBA_V61_PHYSICS,
  NFL_V61_PHYSICS,
  normalizeSoccerTeamKeyV61,
  resolveMultiSportFranchiseCodeV60,
  type CausalMultisportMatchResultInputV61,
  type CausalSoccerMatchResultInputV61,
  type LiveCausalStateV61,
  type LiveNbaWeightedInjuryV61,
  type LiveNflTeamEpaPriorV61,
  type MultiSportLeagueV60,
  type MultiSportModelArtifactV60,
  type Soccer57ModelArtifactV60,
} from "@pitchlab/spacetime/v6";

interface RawSeasonResultMatch {
  readonly date?: unknown;
  readonly startTime?: unknown;
  readonly round?: unknown;
  readonly homeTeam?: unknown;
  readonly awayTeam?: unknown;
  readonly homeScore?: unknown;
  readonly awayScore?: unknown;
  readonly neutralSite?: unknown;
}

interface RawSeasonResultsFile {
  readonly league?: unknown;
  readonly matches?: readonly RawSeasonResultMatch[];
  readonly results?: readonly RawSeasonResultMatch[];
}

interface RawNflLatestFile {
  readonly updatedAt?: unknown;
  readonly teamRates?: Record<
    string,
    {
      readonly code?: unknown;
      readonly adjustedFor?: unknown;
      readonly adjustedAgainst?: unknown;
      readonly gamesPlayed?: unknown;
    }
  >;
}

interface RawNflEpaPriorsFile {
  readonly updatedAt?: unknown;
  readonly teams?: Record<
    string,
    {
      readonly off_epa_per_play?: unknown;
      readonly def_epa_per_play?: unknown;
      readonly net_epa_per_play?: unknown;
      readonly games_sampled?: unknown;
    }
  >;
}

interface RawNbaInjuriesFile {
  readonly observedAt?: unknown;
  readonly entries?: ReadonlyArray<{
    readonly teamId?: unknown;
    readonly player?: unknown;
    readonly status?: unknown;
    readonly reportedAt?: unknown;
  }>;
}

interface RawSquadsFile {
  readonly teams?: ReadonlyArray<{
    readonly teamId?: unknown;
    readonly players?: ReadonlyArray<{
      readonly name?: unknown;
      readonly seasonMetrics?: ReadonlyArray<{
        readonly key?: unknown;
        readonly label?: unknown;
        readonly value?: unknown;
      }>;
    }>;
  }>;
}

const LEAGUE_ALIAS_MAP: Readonly<Record<string, string>> = {
  "la-liga": "laliga",
};

const SOCCER_HISTORY_FILES: Readonly<Record<string, string>> = {
  "premier-league.jsonl": "premier-league",
  "la-liga.jsonl": "laliga",
  "bundesliga.jsonl": "bundesliga",
  "serie-a.jsonl": "serie-a",
  "ligue-1.jsonl": "ligue-1",
  "liga-mx.jsonl": "liga-mx",
  "international.jsonl": "amistosos",
};

const SOCCER_HISTORY_MIN_DATE = "2022-07-01";
const NFL_HISTORY_MIN_DATE = "2022-09-01";

interface RawHistoryJsonlRow {
  readonly date?: unknown;
  readonly home_team?: unknown;
  readonly away_team?: unknown;
  readonly homeTeam?: unknown;
  readonly awayTeam?: unknown;
  readonly home?: unknown;
  readonly away?: unknown;
  readonly home_goals?: unknown;
  readonly away_goals?: unknown;
  readonly homeGoals?: unknown;
  readonly awayGoals?: unknown;
  readonly home_score?: unknown;
  readonly away_score?: unknown;
  readonly homeScore?: unknown;
  readonly awayScore?: unknown;
  readonly neutral?: unknown;
  readonly neutralSite?: unknown;
}

function readJsonlRowsSafe(filePath: string): RawHistoryJsonlRow[] {
  if (!fs.existsSync(filePath)) return [];
  const rows: RawHistoryJsonlRow[] = [];
  const raw = fs.readFileSync(filePath, "utf8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = JSON.parse(trimmed) as RawHistoryJsonlRow;
      if (parsed && typeof parsed === "object") rows.push(parsed);
    } catch (err) {
      void err;
    }
  }
  return rows;
}

function loadCausalHistorySoccerMatches(params: {
  readonly historyRoot: string;
  readonly soccerArtifact: Soccer57ModelArtifactV60;
  readonly existingKeys: Set<string>;
  readonly asOfDate: string;
  readonly strictCutoffDate: string | null;
}): CausalSoccerMatchResultInputV61[] {
  if (!fs.existsSync(params.historyRoot)) return [];
  const out: CausalSoccerMatchResultInputV61[] = [];
  for (const [fileName, league] of Object.entries(SOCCER_HISTORY_FILES)) {
    if (!Object.prototype.hasOwnProperty.call(params.soccerArtifact.competitions, league)) continue;
    const rows = readJsonlRowsSafe(path.join(params.historyRoot, fileName));
    for (const row of rows) {
      const dateStr =
        typeof row.date === "string" && row.date.length >= 10 ? row.date.slice(0, 10) : null;
      if (!dateStr || dateStr < SOCCER_HISTORY_MIN_DATE) continue;
      if (params.strictCutoffDate && dateStr >= params.strictCutoffDate) continue;
      if (!params.strictCutoffDate && dateStr > params.asOfDate) continue;
      const homeTeam =
        typeof row.home_team === "string"
          ? row.home_team.trim()
          : typeof row.homeTeam === "string"
            ? row.homeTeam.trim()
            : typeof row.home === "string"
              ? row.home.trim()
              : "";
      const awayTeam =
        typeof row.away_team === "string"
          ? row.away_team.trim()
          : typeof row.awayTeam === "string"
            ? row.awayTeam.trim()
            : typeof row.away === "string"
              ? row.away.trim()
              : "";
      const homeGoals = parseStrictFiniteNumber(row.home_goals ?? row.homeGoals ?? row.homeScore);
      const awayGoals = parseStrictFiniteNumber(row.away_goals ?? row.awayGoals ?? row.awayScore);
      if (!homeTeam || !awayTeam || homeGoals === null || awayGoals === null) continue;
      if (homeGoals < 0 || awayGoals < 0) continue;
      const hKey = normalizeSoccerTeamKeyV61(homeTeam);
      const aKey = normalizeSoccerTeamKeyV61(awayTeam);
      if (!hKey || !aKey || hKey === aKey) continue;
      const dedupKey = `${league}|${dateStr}|${hKey}|${aKey}`;
      if (params.existingKeys.has(dedupKey)) continue;
      params.existingKeys.add(dedupKey);
      out.push({
        league,
        date: dateStr,
        homeTeam,
        awayTeam,
        homeGoals,
        awayGoals,
        neutralSite: Boolean(row.neutral ?? row.neutralSite ?? false),
        round: null,
      });
    }
  }
  return out;
}

function loadCausalHistoryNflMatches(params: {
  readonly historyRoot: string;
  readonly multisportArtifact: MultiSportModelArtifactV60;
  readonly existingNflKeys: Set<string>;
  readonly asOfDate: string;
  readonly strictCutoffDate: string | null;
}): CausalMultisportMatchResultInputV61[] {
  const nflPath = path.join(params.historyRoot, "nfl.jsonl");
  if (!fs.existsSync(nflPath)) return [];
  const out: CausalMultisportMatchResultInputV61[] = [];
  for (const row of readJsonlRowsSafe(nflPath)) {
    const dateStr =
      typeof row.date === "string" && row.date.length >= 10 ? row.date.slice(0, 10) : null;
    if (!dateStr || dateStr < NFL_HISTORY_MIN_DATE) continue;
    if (params.strictCutoffDate && dateStr >= params.strictCutoffDate) continue;
    if (!params.strictCutoffDate && dateStr > params.asOfDate) continue;
    const homeTeam =
      typeof row.home_team === "string"
        ? row.home_team.trim()
        : typeof row.homeTeam === "string"
          ? row.homeTeam.trim()
          : typeof row.home === "string"
            ? row.home.trim()
            : "";
    const awayTeam =
      typeof row.away_team === "string"
        ? row.away_team.trim()
        : typeof row.awayTeam === "string"
          ? row.awayTeam.trim()
          : typeof row.away === "string"
            ? row.away.trim()
            : "";
    const homeScore = parseStrictFiniteNumber(
      row.home_score ?? row.homeScore ?? row.home_goals ?? row.homeGoals,
    );
    const awayScore = parseStrictFiniteNumber(
      row.away_score ?? row.awayScore ?? row.away_goals ?? row.awayGoals,
    );
    if (!homeTeam || !awayTeam || homeScore === null || awayScore === null) continue;
    if (homeScore < 0 || awayScore < 0) continue;
    let hCode: string | null = null;
    let aCode: string | null = null;
    try {
      hCode = resolveMultiSportFranchiseCodeV60("nfl", homeTeam, params.multisportArtifact);
    } catch (err) {
      void err;
    }
    try {
      aCode = resolveMultiSportFranchiseCodeV60("nfl", awayTeam, params.multisportArtifact);
    } catch (err) {
      void err;
    }
    if (!hCode || !aCode || hCode === aCode) continue;
    const dedupKey = `nfl|${dateStr}|${hCode}|${aCode}`;
    if (params.existingNflKeys.has(dedupKey)) continue;
    params.existingNflKeys.add(dedupKey);
    out.push({
      sport: "nfl",
      date: dateStr,
      homeTeam: hCode,
      awayTeam: aCode,
      homeScore,
      awayScore,
      neutralSite: Boolean(row.neutral ?? row.neutralSite ?? false),
    });
  }
  return out;
}

function isUsSport(league: string): league is MultiSportLeagueV60 {
  return league === "mlb" || league === "nhl" || league === "nba" || league === "nfl";
}

function readJsonSafe<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8")) as T;
  } catch (err) {
    void err;
    return null;
  }
}

function normalizePlayerLookupKey(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${toIso.slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((b - a) / 86_400_000);
}

function loadNflCausalEpaPriors(
  snapshotsRoot: string,
  multisportArtifact: MultiSportModelArtifactV60,
  multisportResults: readonly CausalMultisportMatchResultInputV61[],
  asOfDate: string,
  strictCutoffDate: string | null,
): Record<string, LiveNflTeamEpaPriorV61> {
  const out: Record<string, LiveNflTeamEpaPriorV61> = {};
  const explicitPath = path.join(snapshotsRoot, "nfl", "epa-priors.json");
  const explicit = readJsonSafe<RawNflEpaPriorsFile>(explicitPath);
  if (explicit?.teams) {
    const updated =
      typeof explicit.updatedAt === "string" && explicit.updatedAt.length >= 10
        ? explicit.updatedAt.slice(0, 10)
        : null;
    const cutoffOk =
      updated !== null &&
      (strictCutoffDate ? updated < strictCutoffDate : updated <= asOfDate);
    if (cutoffOk) {
      for (const [code, row] of Object.entries(explicit.teams)) {
        const off = parseStrictFiniteNumber(row.off_epa_per_play);
        const def = parseStrictFiniteNumber(row.def_epa_per_play);
        const net = parseStrictFiniteNumber(row.net_epa_per_play);
        const games = parseStrictFiniteNumber(row.games_sampled);
        if (off === null || def === null || net === null || games === null || games <= 0) continue;
        const upper = code.trim().toUpperCase();
        out[upper] = Object.freeze({
          team_code: upper,
          off_epa_per_play: Math.round(off * 10_000) / 10_000,
          def_epa_per_play: Math.round(def * 10_000) / 10_000,
          net_epa_per_play: Math.round(net * 10_000) / 10_000,
          games_sampled: Math.round(games),
          updated_as_of: updated,
          source: "nflverse",
        });
      }
      if (Object.keys(out).length >= 24) return out;
    }
  }

  const acc = new Map<string, { pf: number; pa: number; gp: number; lastDate: string }>();
  for (const m of multisportResults) {
    if (m.sport !== "nfl") continue;
    const d = m.date.slice(0, 10);
    if (strictCutoffDate && d >= strictCutoffDate) continue;
    if (!strictCutoffDate && d > asOfDate) continue;
    let hCode: string | null = null;
    let aCode: string | null = null;
    try {
      hCode = resolveMultiSportFranchiseCodeV60("nfl", m.homeTeam, multisportArtifact);
    } catch (err) {
      void err;
    }
    try {
      aCode = resolveMultiSportFranchiseCodeV60("nfl", m.awayTeam, multisportArtifact);
    } catch (err) {
      void err;
    }
    if (!hCode || !aCode || hCode === aCode) continue;
    const hs = acc.get(hCode) ?? { pf: 0, pa: 0, gp: 0, lastDate: d };
    hs.pf += m.homeScore;
    hs.pa += m.awayScore;
    hs.gp += 1;
    if (d > hs.lastDate) hs.lastDate = d;
    acc.set(hCode, hs);

    const as = acc.get(aCode) ?? { pf: 0, pa: 0, gp: 0, lastDate: d };
    as.pf += m.awayScore;
    as.pa += m.homeScore;
    as.gp += 1;
    if (d > as.lastDate) as.lastDate = d;
    acc.set(aCode, as);
  }
  if (acc.size < 16) return out;

  const priorPts = multisportArtifact.physics_config.nfl.walkforward.prior_team_pts;
  const kappa = 4.0;
  let totalPts = 0;
  let totalTeamGames = 0;
  for (const s of acc.values()) {
    totalPts += s.pf;
    totalTeamGames += s.gp;
  }
  const lgMeanPts = totalTeamGames > 0 ? totalPts / totalTeamGames : priorPts;
  const playsScale = NFL_V61_PHYSICS.epaPtsPerPlayScale;
  for (const [code, s] of acc.entries()) {
    if (s.gp < 3) continue;
    const adjFor = (s.pf + kappa * lgMeanPts) / (s.gp + kappa);
    const adjAg = (s.pa + kappa * lgMeanPts) / (s.gp + kappa);
    const offEpa = Math.max(-0.25, Math.min(0.25, (adjFor - lgMeanPts) / playsScale));
    const defEpa = Math.max(-0.25, Math.min(0.25, (lgMeanPts - adjAg) / playsScale));
    const netEpa = Math.max(-0.35, Math.min(0.35, offEpa + defEpa));
    out[code] = Object.freeze({
      team_code: code,
      off_epa_per_play: Math.round(offEpa * 10_000) / 10_000,
      def_epa_per_play: Math.round(defEpa * 10_000) / 10_000,
      net_epa_per_play: Math.round(netEpa * 10_000) / 10_000,
      games_sampled: s.gp,
      updated_as_of: s.lastDate,
      source: "causal_scoring_proxy",
    });
  }
  return out;
}

function loadNbaWeightedInjuries(
  snapshotsRoot: string,
  multisportArtifact: MultiSportModelArtifactV60,
  asOfDate: string,
  strictCutoffDate: string | null,
): Record<string, LiveNbaWeightedInjuryV61> {
  const out: Record<string, LiveNbaWeightedInjuryV61> = {};
  const injFile = readJsonSafe<RawNbaInjuriesFile>(
    path.join(snapshotsRoot, "nba", "injuries.json"),
  );
  const squadsFile = readJsonSafe<RawSquadsFile>(path.join(snapshotsRoot, "nba", "squads.json"));
  if (!injFile?.entries || !squadsFile?.teams) return out;

  const observedAt =
    typeof injFile.observedAt === "string" && injFile.observedAt.length >= 10
      ? injFile.observedAt
      : `${asOfDate}T00:00:00.000Z`;
  if (strictCutoffDate && observedAt.slice(0, 10) >= strictCutoffDate) {
    return out;
  }
  const minByTeamPlayer = new Map<string, number>();
  for (const team of squadsFile.teams) {
    const tid = typeof team.teamId === "string" ? team.teamId.trim().toLowerCase() : "";
    if (!tid) continue;
    for (const p of team.players ?? []) {
      const pName = typeof p.name === "string" ? normalizePlayerLookupKey(p.name) : "";
      if (!pName) continue;
      const minMetric = (p.seasonMetrics ?? []).find((m) => {
        const key = typeof m.key === "string" ? m.key.toLowerCase() : "";
        const lbl = typeof m.label === "string" ? m.label.toLowerCase() : "";
        return key === "min" || key === "minutes" || lbl === "min";
      });
      const mpg = parseStrictFiniteNumber(minMetric?.value);
      if (mpg !== null && mpg > 0) {
        minByTeamPlayer.set(`${tid}::${pName}`, mpg);
      }
    }
  }
  if (minByTeamPlayer.size === 0) return out;

  const aliases = multisportArtifact.team_slug_aliases.nba;
  const acc = new Map<
    string,
    { missingPts: number; questPts: number; startersOut: number }
  >();

  for (const entry of injFile.entries) {
    const tid = typeof entry.teamId === "string" ? entry.teamId.trim().toLowerCase() : "";
    const player = typeof entry.player === "string" ? normalizePlayerLookupKey(entry.player) : "";
    const status = typeof entry.status === "string" ? entry.status.trim().toLowerCase() : "";
    const reportedAt =
      typeof entry.reportedAt === "string" && entry.reportedAt.length >= 10
        ? entry.reportedAt
        : null;
    if (!tid || !player || !reportedAt) continue;
    if (strictCutoffDate && reportedAt.slice(0, 10) >= strictCutoffDate) continue;

    const ageDays = daysBetweenIso(reportedAt, asOfDate);
    if (ageDays < 0 || ageDays > NBA_V61_PHYSICS.maxInjuryFreshnessDays) continue;

    const mpg = minByTeamPlayer.get(`${tid}::${player}`);
    if (mpg === undefined || mpg < NBA_V61_PHYSICS.minStarterMinutesForInjuryWeight) continue;

    const slug = tid.includes(".") ? tid.slice(tid.indexOf(".") + 1) : tid;
    const code = aliases[slug] ?? aliases[slug.replace(/-/g, "")];
    if (!code) continue;

    const weightPts = Math.min(3.4, Math.max(0.55, ((mpg - 16.0) / 20.0) * 2.2));
    const cur = acc.get(code) ?? { missingPts: 0, questPts: 0, startersOut: 0 };
    if (status === "baja" || status === "out") {
      cur.missingPts += weightPts;
      cur.startersOut += 1;
    } else if (status === "duda" || status === "questionable" || status === "day-to-day") {
      cur.questPts += weightPts * 0.5;
    }
    acc.set(code, cur);
  }

  for (const [code, v] of acc.entries()) {
    out[code] = Object.freeze({
      team_code: code,
      observed_at_utc: observedAt,
      missing_impact_pts: Math.round(Math.min(7.5, v.missingPts) * 100) / 100,
      questionable_impact_pts: Math.round(Math.min(4.0, v.questPts) * 100) / 100,
      starters_out_count: v.startersOut,
      verified_by_minutes: true,
    });
  }
  return out;
}

export interface RefreshLiveCausalStateOptions {
  readonly repoRoot: string;
  readonly asOfUtc?: string;
  readonly strictCutoffDate?: string | null;
}

export interface RefreshLiveCausalStateResult {
  readonly state: LiveCausalStateV61;
  readonly outputPath: string;
  readonly soccerMatches: number;
  readonly multisportMatches: number;
  readonly nflEpaTeams: number;
  readonly nbaWeightedInjuryTeams: number;
}

export function buildLiveCausalStateFromRepo(
  options: RefreshLiveCausalStateOptions,
): RefreshLiveCausalStateResult {
  const nowUtc = options.asOfUtc ?? new Date().toISOString();
  const asOfDate = options.strictCutoffDate?.slice(0, 10) ?? nowUtc.slice(0, 10);
  const spacetimeDataDir = path.join(options.repoRoot, "packages", "spacetime", "data");
  const snapshotsRoot = path.join(options.repoRoot, "data", "snapshots");

  const soccerArtifact = JSON.parse(
    fs.readFileSync(path.join(spacetimeDataDir, "model_soccer_57_v6_0_candidate.json"), "utf8"),
  ) as Soccer57ModelArtifactV60;
  const multisportArtifact = JSON.parse(
    fs.readFileSync(path.join(spacetimeDataDir, "model_multisport_v6_0_candidate.json"), "utf8"),
  ) as MultiSportModelArtifactV60;

  const soccerResults: CausalSoccerMatchResultInputV61[] = [];
  const multisportResults: CausalMultisportMatchResultInputV61[] = [];

  if (fs.existsSync(snapshotsRoot)) {
    const entries = fs.readdirSync(snapshotsRoot, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const resultsPath = path.join(snapshotsRoot, entry.name, "season-results.json");
      const parsed = readJsonSafe<RawSeasonResultsFile>(resultsPath);
      if (!parsed) continue;
      const rawLeague =
        typeof parsed.league === "string" && parsed.league.trim().length > 0
          ? parsed.league.trim().toLowerCase()
          : entry.name.trim().toLowerCase();
      const league = LEAGUE_ALIAS_MAP[rawLeague] ?? rawLeague;
      const list = Array.isArray(parsed.matches)
        ? parsed.matches
        : Array.isArray(parsed.results)
          ? parsed.results
          : [];

      for (const m of list) {
        const dateStr =
          typeof m.date === "string" && m.date.length >= 10
            ? m.date.slice(0, 10)
            : typeof m.startTime === "string" && m.startTime.length >= 10
              ? m.startTime.slice(0, 10)
              : null;
        if (!dateStr) continue;
        if (options.strictCutoffDate && dateStr >= options.strictCutoffDate.slice(0, 10)) {
          continue;
        }
        if (typeof m.startTime === "string" && m.startTime.length >= 10) {
          const stMs = Date.parse(m.startTime);
          const nowMs = Date.parse(nowUtc);
          if (Number.isFinite(stMs) && Number.isFinite(nowMs) && stMs > nowMs) continue;
        }
        const homeTeam = typeof m.homeTeam === "string" ? m.homeTeam.trim() : "";
        const awayTeam = typeof m.awayTeam === "string" ? m.awayTeam.trim() : "";
        const homeScore = parseStrictFiniteNumber(m.homeScore);
        const awayScore = parseStrictFiniteNumber(m.awayScore);
        if (!homeTeam || !awayTeam || homeScore === null || awayScore === null) continue;
        if (homeScore < 0 || awayScore < 0) continue;

        if (isUsSport(league)) {
          multisportResults.push({
            sport: league,
            date: dateStr,
            homeTeam,
            awayTeam,
            homeScore,
            awayScore,
            neutralSite: Boolean(m.neutralSite ?? false),
          });
        } else if (Object.prototype.hasOwnProperty.call(soccerArtifact.competitions, league)) {
          soccerResults.push({
            league,
            date: dateStr,
            homeTeam,
            awayTeam,
            homeGoals: homeScore,
            awayGoals: awayScore,
            neutralSite: Boolean(m.neutralSite ?? false),
            round: typeof m.round === "string" ? m.round : null,
          });
        }
      }
    }
  }

  const strictCut = options.strictCutoffDate ? options.strictCutoffDate.slice(0, 10) : null;
  const historyRoot = path.join(options.repoRoot, "data", "history");

  const soccerDedupKeys = new Set<string>();
  for (const m of soccerResults) {
    soccerDedupKeys.add(
      `${m.league}|${m.date.slice(0, 10)}|${normalizeSoccerTeamKeyV61(m.homeTeam)}|${normalizeSoccerTeamKeyV61(m.awayTeam)}`,
    );
  }
  const nflDedupKeys = new Set<string>();
  for (const m of multisportResults) {
    if (m.sport !== "nfl") continue;
    try {
      const hCode = resolveMultiSportFranchiseCodeV60("nfl", m.homeTeam, multisportArtifact);
      const aCode = resolveMultiSportFranchiseCodeV60("nfl", m.awayTeam, multisportArtifact);
      nflDedupKeys.add(`nfl|${m.date.slice(0, 10)}|${hCode}|${aCode}`);
    } catch (err) {
      void err;
    }
  }

  const historySoccerResults = loadCausalHistorySoccerMatches({
    historyRoot,
    soccerArtifact,
    existingKeys: soccerDedupKeys,
    asOfDate,
    strictCutoffDate: strictCut,
  });
  const historyNflResults = loadCausalHistoryNflMatches({
    historyRoot,
    multisportArtifact,
    existingNflKeys: nflDedupKeys,
    asOfDate,
    strictCutoffDate: strictCut,
  });

  const allSoccerResults = [...historySoccerResults, ...soccerResults];
  const allMultisportResults = [...historyNflResults, ...multisportResults];

  const nflEpaPriors = loadNflCausalEpaPriors(
    snapshotsRoot,
    multisportArtifact,
    multisportResults,
    asOfDate,
    strictCut,
  );
  const nbaWeightedInjuries = loadNbaWeightedInjuries(
    snapshotsRoot,
    multisportArtifact,
    asOfDate,
    strictCut,
  );

  const soccer = buildLiveSoccerCausalStateV61({
    results: allSoccerResults,
    soccer57Artifact: soccerArtifact,
    asOfDate: options.strictCutoffDate ?? null,
  });
  const multisport = buildLiveMultisportCausalStateV61({
    results: allMultisportResults,
    multisportArtifact,
    asOfDate: options.strictCutoffDate ?? null,
    nflEpaPriors,
    nbaWeightedInjuries,
  });

  const state: LiveCausalStateV61 = Object.freeze({
    schema_version: LIVE_CAUSAL_STATE_V61_SCHEMA_VERSION,
    generated_at_utc: nowUtc,
    as_of_date: asOfDate,
    total_results_ingested: allSoccerResults.length + allMultisportResults.length,
    soccer,
    multisport,
  });

  return {
    state,
    outputPath: path.join(spacetimeDataDir, "live_causal_state_v6_1.json"),
    soccerMatches: allSoccerResults.length,
    multisportMatches: allMultisportResults.length,
    nflEpaTeams: Object.keys(nflEpaPriors).length,
    nbaWeightedInjuryTeams: Object.keys(nbaWeightedInjuries).length,
  };
}

export function writeLiveCausalStateFile(result: RefreshLiveCausalStateResult): void {
  const dir = path.dirname(result.outputPath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${result.outputPath}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(result.state, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, result.outputPath);
}

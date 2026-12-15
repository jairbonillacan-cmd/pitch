import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fixtureIdentity, GameResultSchema, LeagueSnapshotSchema, SeasonFinalSchema } from "@pitchlab/contracts";
import { z } from "zod";
import { reviewAfricaFinal, supersededObservation, type SeasonEvidence } from "./reviewed-finals";
import { resolveSnapshotsRoot } from "./snapshots";

export interface FinalMatchScore {
  gameId: string;
  home: number;
  away: number;
  observedAt: string | null;
  fixture?: { league: string; kickoff: number; ids: readonly string[]; homeTeam?: string; awayTeam?: string };
}

const count = z.number().int().nonnegative();
const id = z.string().trim().min(1);
const historical = z.object({
  id, homeScore: count, awayScore: count, availableAt: z.string().nullish(), status: z.literal("final").optional(),
});
const legacy = z.object({
  id, status: z.literal("final"), result: z.object({ home: count, away: count, observedAt: z.string().nullish() }),
});
export const FINALS_ARCHIVE_FILE = "finals-archive.json";
export const ArchivedFinalSchema = z.object({
  id, league: id, season: id, homeId: id, awayId: id, startTime: id, snapshotLeague: id, result: GameResultSchema,
});
export const FinalsArchiveSchema = z.object({ schemaVersion: z.literal(1), finals: z.array(ArchivedFinalSchema) });
type ArchivedFinal = z.infer<typeof ArchivedFinalSchema>;
const seasonFile = z.object({
  schemaVersion: z.literal(1), league: id, season: id, updatedAt: z.iso.datetime({ offset: true }), matches: z.array(z.unknown()),
});

export function readFinalScores(
  snapshotsRoot = resolveSnapshotsRoot(),
  historyRoot = path.resolve(snapshotsRoot, "..", "history"),
) {
  const scores = new Map<string, FinalMatchScore>();
  const conflicts = new Set<string>();
  const fixtures = new Map<string, Set<string>>();
  const evidence = new Map<string, SeasonEvidence>();
  const africaFinal = reviewAfricaFinal();
  const issues = { files: 0, rows: 0, conflicts: 0 };
  let superseded = 0;
  function register(gameId: string, home: number, away: number, observedAt: string | null, key?: string) {
    if (key) {
      const ids = fixtures.get(key) ?? new Set<string>();
      ids.add(gameId);
      fixtures.set(key, ids);
    }
    const old = scores.get(gameId);
    if (old && (old.home !== home || old.away !== away)) conflicts.add(gameId);
    if (!old) scores.set(gameId, { gameId, home, away, observedAt });
  }

  function observeFinal(dirName: string, game: ArchivedFinal) {
    const { home, away, observedAt } = game.result;
    if (![home, away].every((n) => Number.isSafeInteger(n) && n >= 0)) {
      issues.rows++;
      return;
    }
    const key = fixtureIdentity(game.league, game.season, game.homeId, game.awayId, game.startTime);
    const season = evidence.get(game.id);
    if (season && supersededObservation(season, { key, id: game.id, home, away, observedAt: observedAt ?? null })) {
      superseded++;
      return;
    }
    if (dirName === "copa-africana" && game.snapshotLeague === dirName && africaFinal.defer(game.id, key, game.result)) return;
    register(game.id, home, away, observedAt ?? null, key);
  }

  for (const dir of existsSync(snapshotsRoot) ? readdirSync(snapshotsRoot, { withFileTypes: true }) : []) {
    if (!dir.isDirectory()) continue;
    const folder = path.join(snapshotsRoot, dir.name);
    const files = readdirSync(folder).filter((name) => /^(latest|\d{4}-\d{2}-\d{2})\.json$/.test(name)).sort().reverse();
    if (existsSync(path.join(folder, "season-results.json"))) files.unshift("season-results.json");
    for (const file of files) {
      try {
        const raw: unknown = JSON.parse(readFileSync(path.join(folder, file), "utf8"));
        if (file === "season-results.json") {
          const season = seasonFile.safeParse(raw);
          if (season.success && season.data.league === dir.name) {
            for (const item of season.data.matches) {
              const parsed = SeasonFinalSchema.safeParse(item);
              if (!parsed.success || Date.parse(parsed.data.startTime) > Date.parse(season.data.updatedAt)) {
                issues.rows++;
                continue;
              }
              const row = parsed.data;
              const key = fixtureIdentity(dir.name, season.data.season, row.homeTeam, row.awayTeam, row.startTime);
              const fixture = {
                league: dir.name, kickoff: Date.parse(row.startTime), ids: [row.id, ...row.aliases ?? []],
                homeTeam: row.homeTeam, awayTeam: row.awayTeam,
              };
              for (const alias of fixture.ids) {
                if (evidence.has(alias) && evidence.get(alias)?.key !== key) conflicts.add(alias);
                evidence.set(alias, { ...row, key, updatedAt: season.data.updatedAt });
                register(alias, row.homeScore, row.awayScore, season.data.updatedAt, key);
                const saved = scores.get(alias);
                if (saved) saved.fixture = fixture;
              }
            }
          } else {
            const rows = z.object({ games: z.array(z.unknown()) }).parse(raw);
            for (const item of rows.games) {
              const game = legacy.safeParse(item);
              if (!game.success) continue;
              const { home, away, observedAt } = game.data.result;
              register(game.data.id, home, away, observedAt ?? null);
            }
          }
          continue;
        }
        const snapshot = LeagueSnapshotSchema.parse(raw);
        if (snapshot.isDemo) continue;
        for (const game of snapshot.games) {
          if (game.status !== "final" || !game.result) continue;
          observeFinal(dir.name, {
            id: game.id, league: game.league, season: game.season, homeId: game.home.id, awayId: game.away.id,
            startTime: game.startTime, snapshotLeague: snapshot.league, result: game.result,
          });
        }
      } catch {
        issues.files++;
      }
    }
    const archive = path.join(folder, FINALS_ARCHIVE_FILE);
    if (existsSync(archive)) {
      try {
        const { finals } = FinalsArchiveSchema.parse(JSON.parse(readFileSync(archive, "utf8")));
        for (const row of finals) observeFinal(dir.name, row);
      } catch {
        issues.files++;
      }
    }
  }
  superseded += africaFinal.resolve(register);
  for (const name of existsSync(historyRoot) ? readdirSync(historyRoot) : []) {
    if (!name.endsWith(".jsonl")) continue;
    try {
      for (const line of readFileSync(path.join(historyRoot, name), "utf8").split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const raw: unknown = JSON.parse(line);
          const row = historical.parse(raw);
          if (africaFinal.supersedesHistory(name, row.id, raw)) {
            superseded++;
            continue;
          }
          register(row.id, row.homeScore, row.awayScore, row.availableAt ?? null);
        } catch {
          issues.rows++;
        }
      }
    } catch {
      issues.files++;
    }
  }
  for (const ids of fixtures.values()) {
    const outcomes = new Set([...ids].map((key) => {
      const score = scores.get(key);
      return [score?.home, score?.away].join("-");
    }));
    if (outcomes.size > 1 || [...ids].some((key) => conflicts.has(key))) {
      for (const key of ids) conflicts.add(key);
    }
  }
  issues.conflicts = conflicts.size;
  for (const key of conflicts) scores.delete(key);
  return { scores, issues, conflicts, superseded };
}

export function loadFinalMatchScores(snapshotsRoot?: string, historyRoot?: string): Map<string, FinalMatchScore> {
  return readFinalScores(snapshotsRoot, historyRoot).scores;
}

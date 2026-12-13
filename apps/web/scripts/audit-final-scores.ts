import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { LIVE_CAPABLE_BZZOIRO_LEAGUES, SeasonFinalSchema } from "@pitchlab/contracts";
import { finalStatsIdentity } from "../src/server/final-stats-identity";
import { readFinalScores } from "../src/server/final-scores";
import { resolveSnapshotsRoot } from "../src/server/snapshots";

const root = resolveSnapshotsRoot();
const { scores, conflicts, issues, superseded } = readFinalScores(root);
const totals = { files: 0, rows: 0, matched: 0, invalid: 0, disputed: 0, missing: 0 };
const recovery = { footballFinals: 0, eligible: 0, withoutIdentity: 0 };
for (const league of readdirSync(root)) {
  const file = path.join(root, league, "season-results.json");
  if (!existsSync(file)) continue;
  const { matches } = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(matches)) continue;
  totals.files++;
  for (const value of matches) {
    totals.rows++;
    const parsed = SeasonFinalSchema.safeParse(value);
    if (!parsed.success) {
      totals.invalid++;
      process.stdout.write(league + " · fila inválida " + String(value?.id ?? "sin clave") + "\n");
      continue;
    }
    const { id, homeScore, awayScore } = parsed.data;
    const result = scores.get(id);
    if (result?.home === homeScore && result.away === awayScore) {
      totals.matched++;
      if (LIVE_CAPABLE_BZZOIRO_LEAGUES[league]) {
        recovery.footballFinals++;
        if (finalStatsIdentity(result)) recovery.eligible++;
        else recovery.withoutIdentity++;
      }
    } else if (conflicts.has(id) && !result) {
      totals.disputed++;
      process.stdout.write(league + " · resultado en disputa " + id + "\n");
    } else {
      totals.missing++;
      process.stdout.write(league + " · revisar " + id + "\n");
    }
  }
}
process.stdout.write(JSON.stringify({ totals, issues, superseded, resolvedKeys: scores.size, recovery }) + "\n");
if (!totals.rows || totals.missing || issues.files || issues.rows || issues.conflicts || totals.disputed || totals.invalid) process.exitCode = 1;

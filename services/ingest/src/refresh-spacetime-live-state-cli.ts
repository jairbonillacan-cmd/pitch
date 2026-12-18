import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildLiveCausalStateFromRepo,
  writeLiveCausalStateFile,
} from "./refresh-spacetime-live-state.js";

function parseArg(prefix: string): string | null {
  const hit = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() || null : null;
}

function resolveRepoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../..");
}

function main(): void {
  const repoRoot = resolveRepoRoot();
  const cutoff = parseArg("--as-of=");
  const result = buildLiveCausalStateFromRepo({
    repoRoot,
    strictCutoffDate: cutoff,
  });
  writeLiveCausalStateFile(result);
  process.stdout.write(
    `[spacetime:refresh-state] Escrito ${path.relative(repoRoot, result.outputPath)} ` +
      `(as_of=${result.state.as_of_date}, soccer=${result.soccerMatches}, ` +
      `multisport=${result.multisportMatches}, nfl_epa=${result.nflEpaTeams}, ` +
      `nba_weighted_inj=${result.nbaWeightedInjuryTeams})\n`,
  );
}

main();

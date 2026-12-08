import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRootEnvFiles } from "./env.js";
import {
  loadQuotesLatestLedger,
  regenerateLiveMatchdaySnapshot,
} from "./odds/regenerate-live-snapshot.js";

const ROOT_DIR = resolve(import.meta.dirname, "..", "..", "..");
const QUOTES_LATEST_PATH = resolve(ROOT_DIR, "data", "odds_timeseries", "quotes_latest.json");

async function main(): Promise<void> {
  loadRootEnvFiles(ROOT_DIR);
  const dryRun = process.argv.includes("--dry-run");
  const force = process.argv.includes("--force");
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  const existingLedger = loadQuotesLatestLedger(QUOTES_LATEST_PATH);

  const result = regenerateLiveMatchdaySnapshot({
    rootDir: ROOT_DIR,
    incomingTicks: [],
    activeSources: existingLedger?.active_sources ?? [],
    nowIso,
    dryRun,
    forceSnapshotWrite: force,
  });

  if (!result.ok) {
    const summary = result.rejectedIssues
      .slice(0, 5)
      .map((i) => `${i.code}: ${i.message}`)
      .join(" | ");
    console.error(`[snapshot:live-outlooks] Rechazado por validación: ${summary}`);
    process.exitCode = 1;
    return;
  }

  console.log(
    `[snapshot:live-outlooks] ok=true · outlooks=${result.nOutlooksTotal}/${result.nUpcomingFixturesSeen} · conCuotaVigente=${result.nWithFreshQuotesLt72h} (sharp=${result.nWithFreshSharpQuotesLt72h}) · status=${result.captureStatus} · wrote=${result.wroteLiveSnapshot}`,
  );
}

const isDirectEntry =
  typeof process.argv[1] === "string" &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  main().catch((err) => {
    console.error("[snapshot:live-outlooks] Error fatal:", err);
    process.exit(1);
  });
}

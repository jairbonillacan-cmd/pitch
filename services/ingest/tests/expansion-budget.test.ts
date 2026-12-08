import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  EXPANSION_CI_DEFAULT_MAX_DURATION_MS,
  EXPANSION_DEFAULT_CONCURRENCY,
  clampExpansionConcurrency,
  formatExpansionBudgetReport,
  isExpansionDeadlineReached,
  parseExpansionBudgetOptions,
  resolveExpansionDeadline,
  runBudgetedPool,
} from "../src/expansion-budget.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const readWorkflow = (name: string) => readFileSync(resolve(REPO_ROOT, ".github/workflows", name), "utf8");

describe("workflows de datos", () => {
  it("acota el paso de expansión a 8 minutos sin bloquear pasos posteriores", () => {
    const workflow = readWorkflow("pre-mvp-snapshot.yml");
    const step = workflow.slice(
      workflow.indexOf("- name: Expansión fútbol clubes, copas Tier 1 y árbitros"),
      workflow.indexOf("- name: Guardar caché de Bzzoiro"),
    );
    expect(step).toContain("timeout-minutes: 8");
    expect(step).toContain("continue-on-error: true");
    expect(step).toContain('PITCHLAB_EXPANSION_MAX_DURATION_MS: "420000"');
  });

  it.each(["pre-mvp-snapshot.yml", "odds-refresh.yml"])("%s reintenta pull --rebase + push hasta 3 veces", (name) => {
    const workflow = readWorkflow(name);
    expect(workflow).toContain("for attempt in 1 2 3; do");
    expect(workflow).toContain("git rebase --abort 2>/dev/null || true");
    expect(workflow).not.toMatch(/git pull --rebase origin main\n\s+git push/);
  });
});

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const leagues = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `liga-${i + 1}` }));

describe("parseExpansionBudgetOptions", () => {
  it("aplica 420000 ms por defecto en CI y sin límite en local", () => {
    expect(parseExpansionBudgetOptions([], { CI: "true" })).toEqual({
      concurrency: EXPANSION_DEFAULT_CONCURRENCY,
      maxDurationMs: EXPANSION_CI_DEFAULT_MAX_DURATION_MS,
    });
    expect(parseExpansionBudgetOptions([], {})).toEqual({
      concurrency: EXPANSION_DEFAULT_CONCURRENCY,
      maxDurationMs: null,
    });
  });

  it("respeta --max-duration-ms y --concurrency acotada a 1..6", () => {
    expect(parseExpansionBudgetOptions(["--max-duration-ms=90000", "--concurrency=12"], {})).toEqual({
      concurrency: 6,
      maxDurationMs: 90_000,
    });
    expect(parseExpansionBudgetOptions(["--max-duration-ms=0"], { CI: "true" }).maxDurationMs).toBeNull();
    expect(parseExpansionBudgetOptions(["--concurrency=abc"], {}).concurrency).toBe(EXPANSION_DEFAULT_CONCURRENCY);
  });

  it("acota la concurrencia y rechaza valores no enteros", () => {
    expect(clampExpansionConcurrency(0)).toBe(1);
    expect(clampExpansionConcurrency(5)).toBe(5);
    expect(clampExpansionConcurrency(2.5)).toBe(EXPANSION_DEFAULT_CONCURRENCY);
    expect(clampExpansionConcurrency(null)).toBe(EXPANSION_DEFAULT_CONCURRENCY);
  });

  it("calcula el plazo absoluto", () => {
    expect(resolveExpansionDeadline(1_000, { concurrency: 4, maxDurationMs: 500 })).toBe(1_500);
    expect(resolveExpansionDeadline(1_000, { concurrency: 4, maxDurationMs: null })).toBeNull();
    expect(isExpansionDeadlineReached(1_500, 1_499)).toBe(false);
    expect(isExpansionDeadlineReached(1_500, 1_500)).toBe(true);
    expect(isExpansionDeadlineReached(null, Number.MAX_SAFE_INTEGER)).toBe(false);
  });
});

describe("runBudgetedPool", () => {
  it("procesa todo sin plazo y nunca supera la concurrencia", async () => {
    let active = 0;
    let peak = 0;
    const result = await runBudgetedPool({
      items: leagues(10),
      concurrency: 4,
      deadlineAtMs: null,
      worker: async (item) => {
        active += 1;
        peak = Math.max(peak, active);
        await delay(5);
        active -= 1;
        return item.id.length;
      },
    });
    expect(result.completed).toHaveLength(10);
    expect(result.pending).toEqual([]);
    expect(result.timedOut).toBe(false);
    expect(peak).toBeLessThanOrEqual(4);
    expect(peak).toBeGreaterThan(1);
  });

  it("deja de iniciar ligas al agotar el presupuesto y reporta pendientes", async () => {
    let clock = 0;
    const result = await runBudgetedPool({
      items: leagues(6),
      concurrency: 2,
      deadlineAtMs: 100,
      graceMs: 1_000,
      now: () => clock,
      worker: async () => {
        clock += 30;
        return true;
      },
    });
    expect(result.completed.map((entry) => entry.item.id)).toEqual(["liga-1", "liga-2", "liga-3", "liga-4"]);
    expect(result.pending).toEqual(["liga-5", "liga-6"]);
    expect(result.interrupted).toEqual([]);
    expect(result.timedOut).toBe(true);
    expect(formatExpansionBudgetReport("expansion", result)).toContain("liga-5, liga-6");
  });

  it("no cuelga ante una liga que nunca termina: la marca como interrumpida", async () => {
    const started = Date.now();
    const result = await runBudgetedPool({
      items: leagues(3),
      concurrency: 2,
      deadlineAtMs: Date.now() + 30,
      graceMs: 20,
      worker: (item) => (item.id === "liga-1" ? new Promise<never>(() => undefined) : delay(5).then(() => 1)),
    });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(result.interrupted).toEqual(["liga-1"]);
    expect(result.completed.map((entry) => entry.item.id)).toEqual(["liga-2", "liga-3"]);
    expect(result.timedOut).toBe(true);
  });

  it("aísla fallos por liga sin detener el resto", async () => {
    const result = await runBudgetedPool({
      items: leagues(3),
      concurrency: 3,
      deadlineAtMs: null,
      worker: async (item) => {
        if (item.id === "liga-2") throw new Error("429 persistente");
        return 1;
      },
    });
    expect(result.failed).toEqual([{ item: { id: "liga-2" }, message: "429 persistente" }]);
    expect(result.completed).toHaveLength(2);
    expect(result.timedOut).toBe(false);
    expect(formatExpansionBudgetReport("expansion", result)).toBeNull();
  });
});

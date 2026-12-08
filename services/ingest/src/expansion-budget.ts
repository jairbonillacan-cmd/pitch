import { parseStrictFiniteNumber } from "@pitchlab/contracts";

export const EXPANSION_MIN_CONCURRENCY = 1;
export const EXPANSION_MAX_CONCURRENCY = 6;
export const EXPANSION_DEFAULT_CONCURRENCY = 4;
export const EXPANSION_CI_DEFAULT_MAX_DURATION_MS = 420_000;
export const EXPANSION_DEFAULT_GRACE_MS = 20_000;

export interface ExpansionBudgetOptions {
  readonly concurrency: number;
  readonly maxDurationMs: number | null;
}

export interface BudgetedPoolItem {
  readonly id: string;
}

export interface BudgetedPoolResult<TItem extends BudgetedPoolItem, TValue> {
  readonly completed: ReadonlyArray<{ readonly item: TItem; readonly value: TValue }>;
  readonly failed: ReadonlyArray<{ readonly item: TItem; readonly message: string }>;
  readonly pending: readonly string[];
  readonly interrupted: readonly string[];
  readonly timedOut: boolean;
}

export interface BudgetedPoolOptions<TItem extends BudgetedPoolItem, TValue> {
  readonly items: readonly TItem[];
  readonly concurrency: number;
  readonly deadlineAtMs: number | null;
  readonly graceMs?: number;
  readonly now?: () => number;
  readonly worker: (item: TItem) => Promise<TValue>;
}

function readFlagValue(args: readonly string[], flag: string): string | undefined {
  const prefix = `--${flag}=`;
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

export function clampExpansionConcurrency(raw: number | null): number {
  if (raw === null || !Number.isInteger(raw)) return EXPANSION_DEFAULT_CONCURRENCY;
  return Math.min(EXPANSION_MAX_CONCURRENCY, Math.max(EXPANSION_MIN_CONCURRENCY, raw));
}

export function parseExpansionBudgetOptions(
  args: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
): ExpansionBudgetOptions {
  const concurrency = clampExpansionConcurrency(
    parseStrictFiniteNumber(readFlagValue(args, "concurrency") ?? env.PITCHLAB_EXPANSION_CONCURRENCY ?? null),
  );
  const rawDuration = readFlagValue(args, "max-duration-ms") ?? env.PITCHLAB_EXPANSION_MAX_DURATION_MS ?? null;
  const parsedDuration = parseStrictFiniteNumber(rawDuration);
  if (parsedDuration !== null && parsedDuration > 0) {
    return { concurrency, maxDurationMs: Math.floor(parsedDuration) };
  }
  if (parsedDuration === 0) return { concurrency, maxDurationMs: null };
  const isCi = (env.CI ?? "").trim().toLowerCase() === "true" || env.GITHUB_ACTIONS === "true";
  return { concurrency, maxDurationMs: isCi ? EXPANSION_CI_DEFAULT_MAX_DURATION_MS : null };
}

export function resolveExpansionDeadline(startedAtMs: number, options: ExpansionBudgetOptions): number | null {
  return options.maxDurationMs === null ? null : startedAtMs + options.maxDurationMs;
}

export function isExpansionDeadlineReached(deadlineAtMs: number | null, nowMs: number): boolean {
  return deadlineAtMs !== null && nowMs >= deadlineAtMs;
}

function waitUntil(ms: number): { readonly promise: Promise<"timeout">; readonly cancel: () => void } {
  let handle: ReturnType<typeof setTimeout> | undefined;
  const promise = new Promise<"timeout">((resolve) => {
    handle = setTimeout(() => resolve("timeout"), Math.max(0, ms));
    if (typeof handle === "object" && handle !== null && "unref" in handle) handle.unref();
  });
  return {
    promise,
    cancel: () => {
      if (handle !== undefined) clearTimeout(handle);
    },
  };
}

export async function runBudgetedPool<TItem extends BudgetedPoolItem, TValue>(
  options: BudgetedPoolOptions<TItem, TValue>,
): Promise<BudgetedPoolResult<TItem, TValue>> {
  const now = options.now ?? Date.now;
  const concurrency = clampExpansionConcurrency(options.concurrency);
  const graceMs = Math.max(0, options.graceMs ?? EXPANSION_DEFAULT_GRACE_MS);
  const completed: Array<{ item: TItem; value: TValue }> = [];
  const failed: Array<{ item: TItem; message: string }> = [];
  const started = new Set<string>();
  const settled = new Set<string>();
  let cursor = 0;
  let stoppedByDeadline = false;

  const nextItem = (): TItem | null => {
    if (cursor >= options.items.length) return null;
    if (isExpansionDeadlineReached(options.deadlineAtMs, now())) {
      stoppedByDeadline = true;
      return null;
    }
    const item = options.items[cursor];
    cursor += 1;
    return item ?? null;
  };

  const lane = async (): Promise<void> => {
    for (let item = nextItem(); item !== null; item = nextItem()) {
      started.add(item.id);
      try {
        const value = await options.worker(item);
        completed.push({ item, value });
      } catch (err) {
        failed.push({ item, message: err instanceof Error ? err.message : String(err) });
      } finally {
        settled.add(item.id);
      }
    }
  };

  const lanes = Promise.all(
    Array.from({ length: Math.min(concurrency, Math.max(1, options.items.length)) }, () => lane()),
  ).then(() => "done" as const);

  let outcome: "done" | "timeout" = "done";
  if (options.deadlineAtMs === null) {
    await lanes;
  } else {
    const timer = waitUntil(options.deadlineAtMs - now() + graceMs);
    outcome = await Promise.race([lanes, timer.promise]);
    timer.cancel();
  }

  const interrupted = [...started].filter((id) => !settled.has(id));
  const pending = options.items.slice(cursor).map((item) => item.id);
  return {
    completed: [...completed],
    failed: [...failed],
    pending,
    interrupted,
    timedOut: stoppedByDeadline || outcome === "timeout" || interrupted.length > 0 || pending.length > 0,
  };
}

export function formatExpansionBudgetReport(
  label: string,
  result: Pick<BudgetedPoolResult<BudgetedPoolItem, unknown>, "pending" | "interrupted" | "timedOut">,
): string | null {
  if (!result.timedOut) return null;
  const pending = [...result.interrupted, ...result.pending];
  return `[${label}] Presupuesto de tiempo agotado; progreso parcial guardado. Ligas pendientes (${pending.length}): ${pending.join(", ") || "ninguna"}`;
}

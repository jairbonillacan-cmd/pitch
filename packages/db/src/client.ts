import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Db } from "./billing";

export type DbTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbExecutor = Db | DbTransaction;

export type DbPoolEnv = Readonly<Record<string, string | undefined>>;

export interface CreateDbOptions {
  max?: number;
  prepare?: boolean;
  idle_timeout?: number;
  connect_timeout?: number;
  max_lifetime?: number;
  env?: DbPoolEnv;
}

export interface ResolvedDbPoolOptions {
  readonly max: number;
  readonly prepare: boolean;
  readonly idle_timeout: number;
  readonly connect_timeout: number;
  readonly max_lifetime: number;
}

const DEFAULT_DB_POOL_MAX = 5;
const MIN_DB_POOL_MAX = 1;
const MAX_DB_POOL_MAX = 50;

const DEFAULT_IDLE_TIMEOUT_SECONDS = 20;
const MIN_IDLE_TIMEOUT_SECONDS = 1;
const MAX_IDLE_TIMEOUT_SECONDS = 300;

const DEFAULT_CONNECT_TIMEOUT_SECONDS = 10;
const MIN_CONNECT_TIMEOUT_SECONDS = 1;
const MAX_CONNECT_TIMEOUT_SECONDS = 60;

const DEFAULT_MAX_LIFETIME_SECONDS = 1800;
const MIN_MAX_LIFETIME_SECONDS = 1;
const MAX_MAX_LIFETIME_SECONDS = 86400;

const STRICT_UINT_RE = /^\d+$/;

function clampBoundedInt(
  raw: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < min) return fallback;
  return Math.min(max, Math.trunc(raw));
}

function parseBoundedEnvInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  const trimmed = raw?.trim();
  if (!trimmed || !STRICT_UINT_RE.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed) || parsed < min) return fallback;
  return Math.min(max, parsed);
}

function parseBooleanFlag(raw: string | undefined): boolean | null {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === "1" || normalized === "true") return true;
  if (normalized === "0" || normalized === "false") return false;
  return null;
}

export function resolveDbPoolOptions(
  env: DbPoolEnv = process.env,
  defaultMax: number = DEFAULT_DB_POOL_MAX,
): ResolvedDbPoolOptions {
  const safeDefaultMax = clampBoundedInt(
    defaultMax,
    DEFAULT_DB_POOL_MAX,
    MIN_DB_POOL_MAX,
    MAX_DB_POOL_MAX,
  );
  const explicitPrepare = parseBooleanFlag(env.PITCHLAB_DB_PREPARED_STATEMENTS);
  const poolerMode = env.PITCHLAB_DB_POOLER_MODE?.trim().toLowerCase();
  const modePrepare = poolerMode === "session" || poolerMode === "direct";
  return {
    max: parseBoundedEnvInt(
      env.PITCHLAB_DB_POOL_MAX,
      safeDefaultMax,
      MIN_DB_POOL_MAX,
      MAX_DB_POOL_MAX,
    ),
    prepare: explicitPrepare !== null ? explicitPrepare : modePrepare,
    idle_timeout: parseBoundedEnvInt(
      env.PITCHLAB_DB_IDLE_TIMEOUT_SECONDS,
      DEFAULT_IDLE_TIMEOUT_SECONDS,
      MIN_IDLE_TIMEOUT_SECONDS,
      MAX_IDLE_TIMEOUT_SECONDS,
    ),
    connect_timeout: parseBoundedEnvInt(
      env.PITCHLAB_DB_CONNECT_TIMEOUT_SECONDS,
      DEFAULT_CONNECT_TIMEOUT_SECONDS,
      MIN_CONNECT_TIMEOUT_SECONDS,
      MAX_CONNECT_TIMEOUT_SECONDS,
    ),
    max_lifetime: parseBoundedEnvInt(
      env.PITCHLAB_DB_MAX_LIFETIME_SECONDS,
      DEFAULT_MAX_LIFETIME_SECONDS,
      MIN_MAX_LIFETIME_SECONDS,
      MAX_MAX_LIFETIME_SECONDS,
    ),
  };
}

export function createDb(url: string, options?: CreateDbOptions): Db {
  const envDefaults = resolveDbPoolOptions(options?.env ?? process.env);
  const max = clampBoundedInt(options?.max, envDefaults.max, MIN_DB_POOL_MAX, MAX_DB_POOL_MAX);
  const prepare = typeof options?.prepare === "boolean" ? options.prepare : envDefaults.prepare;
  const idle_timeout = clampBoundedInt(
    options?.idle_timeout,
    envDefaults.idle_timeout,
    MIN_IDLE_TIMEOUT_SECONDS,
    MAX_IDLE_TIMEOUT_SECONDS,
  );
  const connect_timeout = clampBoundedInt(
    options?.connect_timeout,
    envDefaults.connect_timeout,
    MIN_CONNECT_TIMEOUT_SECONDS,
    MAX_CONNECT_TIMEOUT_SECONDS,
  );
  const max_lifetime = clampBoundedInt(
    options?.max_lifetime,
    envDefaults.max_lifetime,
    MIN_MAX_LIFETIME_SECONDS,
    MAX_MAX_LIFETIME_SECONDS,
  );
  const sql = postgres(url, { max, prepare, idle_timeout, connect_timeout, max_lifetime });
  return drizzle(sql);
}

export function withDbTransaction<T>(
  db: Db,
  fn: (tx: Db) => Promise<T>,
): Promise<T> {
  return db.transaction((tx) => fn(tx));
}

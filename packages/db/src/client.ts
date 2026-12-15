import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Db } from "./billing";

export type DbTransaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbExecutor = Db | DbTransaction;

export interface CreateDbOptions {
  max?: number;
}

export function createDb(url: string, options?: CreateDbOptions): Db {
  const rawMax = options?.max;
  const max =
    typeof rawMax === "number" && Number.isFinite(rawMax) && rawMax >= 1
      ? Math.min(50, Math.trunc(rawMax))
      : 5;
  const sql = postgres(url, { max, prepare: false });
  return drizzle(sql);
}

export function withDbTransaction<T>(
  db: Db,
  fn: (tx: Db) => Promise<T>,
): Promise<T> {
  return db.transaction((tx) => fn(tx));
}

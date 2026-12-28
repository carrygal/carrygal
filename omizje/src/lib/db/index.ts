import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as { __omizjeSql?: postgres.Sql };

function createClient() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ni nastavljen.");
  return postgres(url, {
    max: Number(process.env.DATABASE_POOL_SIZE ?? 10),
    idle_timeout: 30,
    connect_timeout: 10,
    onnotice: () => {},
  });
}

// Created on first use, not at import: `next build` loads route modules without a database.
function client() {
  if (!globalForDb.__omizjeSql) globalForDb.__omizjeSql = createClient();
  return globalForDb.__omizjeSql;
}

function lazy<T extends object>(target: T, resolve: () => object): T {
  return new Proxy(target, {
    apply: (_t, thisArg, args) => Reflect.apply(resolve() as (...a: unknown[]) => unknown, thisArg, args),
    get: (_t, prop) => {
      const real = resolve() as Record<PropertyKey, unknown>;
      const value = real[prop];
      return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
    },
  });
}

const createDb = () => drizzle(client(), { schema, casing: undefined });
type DbInstance = ReturnType<typeof createDb>;
let dbInstance: DbInstance | undefined;

/** postgres.js client (tagged-template queries, LISTEN/NOTIFY). */
export const sql: postgres.Sql = lazy((() => {}) as unknown as postgres.Sql, client);
/** Drizzle query builder. */
export const db: DbInstance = lazy({} as DbInstance, () => (dbInstance ??= createDb()));
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export { schema };

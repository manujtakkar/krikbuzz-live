import path from "node:path";
import { existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema";

/** The one database type used everywhere. Postgres and PGlite both satisfy it. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;
/** Either the database or an open transaction. */
export type DbOrTx = Pick<Db, "select" | "insert" | "update" | "delete" | "execute">;

export interface Database {
  db: Db;
  kind: "postgres" | "pglite";
  close(): Promise<void>;
}

/** Any fixed number works. It stops two instances from migrating at the same time. */
const MIGRATION_LOCK_ID = 727_001;

/** `drizzle/` sits next to both `src/` (development) and `dist/` (production). */
function migrationsFolder(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  while (!existsSync(path.join(dir, "drizzle", "meta", "_journal.json"))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error("Could not find the drizzle migrations folder");
    dir = parent;
  }
  return path.join(dir, "drizzle");
}

/**
 * Opens Postgres when a URL is given, otherwise PGlite. Runs pending migrations before returning.
 * `dataDir: undefined` keeps PGlite in memory, which is what the tests use.
 */
export async function openDatabase(options: { url?: string; dataDir?: string }): Promise<Database> {
  const folder = { migrationsFolder: migrationsFolder() };

  if (options.url) {
    const pool = new pg.Pool({
      connectionString: options.url,
      max: 15,
      connectionTimeoutMillis: 5_000,
      // A stuck query must not freeze the ball loop.
      statement_timeout: 10_000,
      idle_in_transaction_session_timeout: 10_000,
    });
    // An idle connection that drops must not crash the process; the pool replaces it.
    pool.on("error", (error) => console.error("Idle Postgres connection failed:", error.message));
    const db = drizzlePg(pool, { schema });
    const lock = await pool.connect();
    try {
      await lock.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK_ID]);
      await migratePg(db, folder);
    } finally {
      await lock.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK_ID]).catch(() => {});
      lock.release();
    }
    return { db, kind: "postgres", close: () => pool.end() };
  }

  if (options.dataDir) mkdirSync(options.dataDir, { recursive: true });
  const client = await PGlite.create(options.dataDir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, folder);
  return { db, kind: "pglite", close: () => client.close() };
}

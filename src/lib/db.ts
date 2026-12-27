import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { withStandardSslMode } from "../../scripts/connection-string.mjs";

const globalForDb = globalThis as unknown as { pool?: Pool };

function createPool() {
  const connectionString = process.env.DATABASE_URL;
  // `next build` loads this file but never queries, so the build works without a database.
  const building = process.env.NEXT_PHASE === "phase-production-build";
  if (!connectionString && !building) throw new Error("DATABASE_URL is not set");
  const pool = new Pool({
    connectionString: connectionString && withStandardSslMode(connectionString),
    connectionTimeoutMillis: 10_000,
  });
  // Without a listener, an idle connection that drops (e.g. a database failover) ends the process.
  pool.on("error", (error) => console.error("Database connection lost", error.message));
  return pool;
}

const pool = globalForDb.pool ?? createPool();
if (process.env.NODE_ENV !== "production") globalForDb.pool = pool;

export const db = drizzle(pool);

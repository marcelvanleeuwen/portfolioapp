// Applies the migrations in drizzle/ to the database. Safe to run again, and by several copies of the app at once.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { withStandardSslMode } from "./connection-string.mjs";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));
const LOCK_ID = 727_001; // any fixed number, as long as every copy of the app uses the same one

export async function migrateDatabase() {
  if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");

  const client = new pg.Client({
    connectionString: withStandardSslMode(process.env.DATABASE_URL),
    connectionTimeoutMillis: 10_000,
  });
  // A dropped connection also rejects the running query; without a listener it would end the process.
  client.on("error", () => {});
  try {
    await client.connect();
    // Released when the connection closes.
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end().catch(() => {});
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await migrateDatabase();
  console.log("Database is up to date");
}

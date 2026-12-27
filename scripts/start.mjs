// Production start: runs the web server and applies database migrations next to it.
// Orbit ignores a failing pre-deploy.sh, and on Flux the database can come up later than the app
// (first start, or a standby node that becomes primary). So we keep trying until it works.
// The migration takes a database lock, so it is safe if several nodes do this at the same time.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { migrateDatabase } from "./migrate.mjs";

const RETRY_MS = 10_000;
const require = createRequire(import.meta.url);
const port = process.env.PORT || process.env.APP_PORT || "3000";

const next = join(dirname(require.resolve("next/package.json")), "dist/bin/next");

let stopping = false;

const server = spawn(process.execPath, [next, "start", "-p", port], { stdio: "inherit" });
server.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    stopping = true;
    server.kill(signal);
  });
}

while (!stopping) {
  try {
    await migrateDatabase();
    console.log("Database is up to date");
    break;
  } catch (error) {
    if (stopping) break;
    const reason = error.cause?.message || error.message || error.code;
    console.error(`Database migration failed (${reason}), trying again in ${RETRY_MS / 1000} seconds`);
    await sleep(RETRY_MS);
  }
}

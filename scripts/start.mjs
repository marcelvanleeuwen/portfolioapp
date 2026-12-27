// Production start: runs the web server and applies database migrations next to it.
// Orbit ignores a failing pre-deploy.sh, and on Flux the database can come up later than the app
// (first start, or a standby node that becomes primary). So we keep trying until it works.
// Prisma takes a database lock, so it is safe if several nodes do this at the same time.
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const RETRY_MS = 10_000;
const require = createRequire(import.meta.url);
const port = process.env.PORT || process.env.APP_PORT || "3000";

function run(pkg, bin, args) {
  const script = join(dirname(require.resolve(`${pkg}/package.json`)), bin);
  return spawn(process.execPath, [script, ...args], { stdio: "inherit" });
}

let migration;
let stopping = false;

const server = run("next", "dist/bin/next", ["start", "-p", port]);
server.on("exit", (code) => {
  migration?.kill();
  process.exit(code ?? 1);
});
for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    stopping = true;
    migration?.kill();
    server.kill(signal);
  });
}

while (!stopping) {
  migration = run("prisma", require("prisma/package.json").bin.prisma, ["migrate", "deploy"]);
  const code = await new Promise((resolve) => migration.on("exit", resolve));
  if (code === 0 || stopping) break;
  console.error(`Database migration failed, trying again in ${RETRY_MS / 1000} seconds`);
  await sleep(RETRY_MS);
}

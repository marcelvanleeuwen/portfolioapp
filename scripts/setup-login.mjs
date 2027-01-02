// Sets up the login: username, password and a 2FA code from an authenticator app.
//
//   npm run setup-login                    asks everything, shows a QR code, saves after a correct code
//   npm run setup-login -- --show          shows the QR code of the 2FA secret that is already saved
//   npm run setup-login -- path/to/envfile writes to that file (default: .env here)
//
// For the cluster, use scripts/set-portfolio-login.mjs in the gitops repository: it runs this script.
import { randomBytes, scrypt } from "node:crypto";
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import QRCode from "qrcode";
import { newSecret, otpauthUrl, verifyCode } from "./totp.mjs";

const args = process.argv.slice(2);
const show = args.includes("--show");
const file = args.find((a) => !a.startsWith("--")) ?? ".env";

/** Values from an env file; quotes removed. */
function readEnv(text) {
  const values = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (m) values[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return values;
}

/** Replaces KEY=... lines or adds them, and keeps everything else. Single quotes: no $ or other characters are changed. */
function writeEnv(text, values) {
  let out = text;
  for (const [key, value] of Object.entries(values)) {
    const line = `${key}='${value}'`;
    const re = new RegExp(`^\\s*${key}\\s*=.*$`, "m");
    out = re.test(out) ? out.replace(re, line) : `${out.replace(/\n?$/, "\n")}${line}\n`;
  }
  return out;
}

async function showQr(secret, username) {
  console.log(await QRCode.toString(otpauthUrl(secret, username), { type: "terminal", small: true }));
  console.log(`Or enter this key by hand: ${secret.match(/.{1,4}/g).join(" ")}\n`);
}

const rl = createInterface({ input: process.stdin, output: process.stdout });
let muted = false;
rl._writeToOutput = (s) => rl.output.write(muted ? "" : s);
const ask = (question) => new Promise((resolve) => rl.question(question, resolve));
const askHidden = async (question) => {
  const answer = ask(question);
  muted = true;
  const value = await answer;
  muted = false;
  process.stdout.write("\n");
  return value;
};
const stop = (message) => {
  console.error(message);
  rl.close();
  process.exit(1);
};

const text = existsSync(file) ? readFileSync(file, "utf8") : "";
const current = readEnv(text);

if (show) {
  if (!current.APP_TOTP_SECRET || !current.APP_USERNAME) stop(`No 2FA secret in ${file}. Run npm run setup-login first.`);
  console.log(`Scan this QR code with your authenticator app (user: ${current.APP_USERNAME}):\n`);
  await showQr(current.APP_TOTP_SECRET, current.APP_USERNAME);
  rl.close();
  process.exit(0);
}

console.log(`Login setup. This writes to ${file}.\n`);
const username = (await ask(`Username${current.APP_USERNAME ? ` [${current.APP_USERNAME}]` : ""}: `)).trim() || current.APP_USERNAME || "";
if (!/^[^\s']{1,64}$/.test(username)) stop("Use 1 to 64 characters, without spaces or single quotes.");

const password = await askHidden("Password (at least 12 characters): ");
if (password.length < 12) stop("Use at least 12 characters.");
if ((await askHidden("Password again: ")) !== password) stop("The passwords are not the same.");

const secret = newSecret();
console.log("\nScan this QR code with your authenticator app (1Password, Bitwarden, Google Authenticator, ...):\n");
await showQr(secret, username);

let confirmed = false;
for (let attempt = 0; attempt < 3 && !confirmed; attempt++) {
  confirmed = verifyCode(secret, await ask("Code shown in the app: ")) !== null;
  if (!confirmed) console.log("This code is not right. Check the time on your phone and try again.");
}
if (!confirmed) stop("Nothing was saved. Run npm run setup-login again.");

const salt = randomBytes(16);
const key = await new Promise((resolve, reject) => scrypt(password, salt, 64, (err, k) => (err ? reject(err) : resolve(k))));
writeFileSync(file, writeEnv(text, {
  APP_USERNAME: username,
  APP_PASSWORD_HASH: `scrypt:${salt.toString("hex")}:${key.toString("hex")}`,
  APP_TOTP_SECRET: secret,
}), { mode: 0o600 });
chmodSync(file, 0o600); // mode only applies to a new file; the hash and 2FA secret are for this user only
rl.close();
console.log(`\nSaved in ${file}.`);
console.log("Restart the app (npm run dev or npm start).");

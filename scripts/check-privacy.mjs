// Looks for secrets and personal data in everything that is, or would be, on GitHub: node scripts/check-privacy.mjs
// Prints where something was found, never the value itself. Exit code 1 if anything was found.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

process.chdir(fileURLToPath(new URL("..", import.meta.url)));
const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
const lines = (text) => text.split(/\r?\n/).filter(Boolean);
const findings = new Set();

const PATTERNS = {
  "e-mail address": /\b[\w.+-]+@(?!example\.|users\.noreply\.)[\w-]+(\.[\w-]+)*\.[a-z]{2,}\b/i,
  "private key": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "access token": /\b(gh[pousr]_\w{30,}|github_pat_\w{30,}|sk-[\w-]{20,}|AKIA[0-9A-Z]{16})\b/,
  "bank account (IBAN)": /\b[A-Z]{2}\d{2}[A-Z]{4}\d{10}\b/,
  "Interactive Brokers account": /\bU\d{7,8}\b/,
  "OKX account": /\bUID:\d{10,}/,
  "home folder with a name": /\/Users\/(?!you\b|name\b|Shared\b)[\w.-]+\//,
  "database address with a password": /postgres(ql)?:\/\/[^\s:/@]+:(?!password|user|\$|<)[^\s@]+@(?!localhost|127\.0\.0\.1)/i,
};

const files = lines(git("ls-files", "--cached", "--others", "--exclude-standard")).filter((f) => existsSync(f));
for (const file of files) {
  if (/(^|\/)\.env(?!\.example$)|\.(pem|key|csv|dump|bak)$|backup.*\.(json|sql)$/i.test(file)) {
    findings.add(`${file}: this kind of file should not be in Git`);
  }
}

// The values in the local .env files, except those that the example file also has
const example = existsSync(".env.example") ? Object.values(parseEnv(readFileSync(".env.example", "utf8"))) : [];
const secrets = new Map();
for (const file of readdirSync(".").filter((f) => f.startsWith(".env") && f !== ".env.example")) {
  const text = readFileSync(file, "utf8");
  const values = file.endsWith(".txt") ? lines(text).map((v, i) => [`line ${i + 1}`, v.trim()]) : Object.entries(parseEnv(text));
  for (const [name, value] of values) {
    if (value.length < 8 || example.includes(value)) continue;
    secrets.set(value, `${file} ${name}`);
    // The password inside a database address
    const password = /^\w+:\/\/[^:/@]+:([^@]+)@/.exec(value)?.[1];
    if (password && password.length >= 8) secrets.set(password, `${file} ${name} (password)`);
  }
}

for (const file of files.filter((f) => f !== "package-lock.json")) {
  const text = readFileSync(file, "utf8");
  if (text.includes("\0")) continue;
  text.split("\n").forEach((line, i) => {
    for (const [name, pattern] of Object.entries(PATTERNS)) if (pattern.test(line)) findings.add(`${file}:${i + 1}: ${name}`);
    for (const [value, name] of secrets) if (line.includes(value)) findings.add(`${file}:${i + 1}: the value of ${name}`);
  });
}

// Something removed later is still in the history. Only added lines, and not the names and addresses of the authors.
let commit = "";
let path = "";
for (const line of git("log", "--all", "-p", "--no-color", "--no-ext-diff", "--format=commit %h", "--", ".", ":!package-lock.json").split("\n")) {
  if (line.startsWith("commit ")) commit = line.slice(7);
  else if (line.startsWith("+++ ")) path = line.slice(6);
  else if (line.startsWith("+")) {
    for (const [name, pattern] of Object.entries(PATTERNS)) if (pattern.test(line)) findings.add(`history ${commit} ${path}: ${name}`);
    for (const [value, name] of secrets) if (line.includes(value)) findings.add(`history ${commit} ${path}: the value of ${name}`);
  }
}

console.log(findings.size ? [...findings].join("\n") : `Nothing found in ${files.length} files and the history (${secrets.size} secret values checked).`);
process.exitCode = findings.size ? 1 : 0;

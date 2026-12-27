// Usage: npm run hash-password   (asks for the password, prints APP_PASSWORD_HASH)
import { randomBytes, scrypt } from "node:crypto";
import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin, output: process.stdout });
rl.stdoutMuted = false;
rl._writeToOutput = (s) => rl.output.write(rl.stdoutMuted ? "" : s);
rl.question("Password: ", (password) => {
  rl.close();
  process.stdout.write("\n");
  if (password.length < 12) {
    console.error("Use at least 12 characters.");
    process.exit(1);
  }
  const salt = randomBytes(16);
  scrypt(password, salt, 64, (err, key) => {
    if (err) throw err;
    console.log(`APP_PASSWORD_HASH="scrypt:${salt.toString("hex")}:${key.toString("hex")}"`);
  });
});
rl.stdoutMuted = true;

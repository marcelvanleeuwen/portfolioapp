// Time-based one-time codes (TOTP, RFC 6238), as made by authenticator apps: HMAC-SHA1, 6 digits, 30 seconds.
// Plain JavaScript, so both the app and scripts/setup-login.mjs can use it.
import { createHmac, randomBytes } from "node:crypto";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const STEP_SECONDS = 30;
const DIGITS = 6;

/** @param {Buffer} bytes */
export function base32Encode(bytes) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

/** Accepts lower case, spaces and padding, as people copy keys. @param {string} text */
export function base32Decode(text) {
  const clean = text.toUpperCase().replace(/[\s=]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of clean) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error("The 2FA secret is not valid base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret: 20 bytes, as RFC 4226 recommends. */
export function newSecret() {
  return base32Encode(randomBytes(20));
}

/** The code for one 30-second step. @param {Buffer} key @param {number} counter */
export function codeAt(key, counter, digits = DIGITS) {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac("sha1", key).update(message).digest();
  const offset = hmac[hmac.length - 1] & 15;
  const number = (hmac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(number).padStart(digits, "0");
}

/**
 * Checks a code against the step of `now` and one step before and after (clock difference).
 * Returns the matching step, so a caller can refuse the same code twice, or null.
 * @param {string} secret base32 @param {string} code @param {number} [now] ms
 */
export function verifyCode(secret, code, now = Date.now()) {
  const clean = String(code).replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const key = base32Decode(secret);
  const step = Math.floor(now / 1000 / STEP_SECONDS);
  for (const counter of [step, step - 1, step + 1]) {
    if (codeAt(key, counter) === clean) return counter;
  }
  return null;
}

/** Link for authenticator apps, shown as a QR code. @param {string} secret @param {string} account */
export function otpauthUrl(secret, account, issuer = "Portfolioapp") {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { base32Decode, base32Encode, codeAt, newSecret, otpauthUrl, verifyCode } from "../../scripts/totp.mjs";

// RFC 6238 test key: the ASCII text "12345678901234567890"
const RFC_KEY = Buffer.from("12345678901234567890");
const RFC_SECRET = base32Encode(RFC_KEY);

test("codes match the RFC 6238 test values (SHA-1)", () => {
  assert.equal(codeAt(RFC_KEY, Math.floor(59 / 30), 8), "94287082");
  assert.equal(codeAt(RFC_KEY, Math.floor(1111111109 / 30), 8), "07081804");
  assert.equal(codeAt(RFC_KEY, Math.floor(2000000000 / 30), 8), "69279037");
  assert.equal(codeAt(RFC_KEY, Math.floor(59 / 30)), "287082");
});

test("base32 goes both ways and accepts spaces and lower case", () => {
  assert.equal(RFC_SECRET, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.deepEqual(base32Decode("gezd gnbv gy3t qojq gezd gnbv gy3t qojq"), RFC_KEY);
  assert.equal(base32Decode(newSecret()).length, 20);
});

test("a code is accepted within 30 seconds clock difference, not later", () => {
  const now = 1_766_916_000_000;
  const step = Math.floor(now / 30_000);
  const code = codeAt(RFC_KEY, step);
  assert.equal(verifyCode(RFC_SECRET, code, now), step);
  assert.equal(verifyCode(RFC_SECRET, code, now + 30_000), step);
  assert.equal(verifyCode(RFC_SECRET, code, now - 30_000), step);
  assert.equal(verifyCode(RFC_SECRET, code, now + 90_000), null);
  assert.equal(verifyCode(RFC_SECRET, "12345", now), null);
  assert.equal(verifyCode(RFC_SECRET, "abcdef", now), null);
});

test("the QR link has the secret and the account", () => {
  assert.equal(otpauthUrl("ABC", "admin"), "otpauth://totp/Portfolioapp%3Aadmin?secret=ABC&issuer=Portfolioapp&algorithm=SHA1&digits=6&period=30");
});

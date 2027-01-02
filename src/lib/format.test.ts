import assert from "node:assert/strict";
import { test } from "node:test";
import { isDate, money, plainNumber, price, today } from "./format.ts";

test("today follows the Dutch clock, not UTC", () => {
  assert.equal(today(new Date("2026-12-27T23:30:00Z")), "2026-12-28");
  assert.equal(today(new Date("2026-06-30T21:59:00Z")), "2026-06-30");
  assert.equal(today(new Date("2026-06-30T22:01:00Z")), "2026-07-01");
});

test("only days that exist are dates", () => {
  assert.ok(isDate("2024-02-29"));
  for (const text of ["2026-02-31", "2026-02-29", "2026-13-01", "26-01-01", "", "x"]) assert.ok(!isDate(text), text);
});

test("very small prices stay readable", () => {
  assert.equal(price(0.00000295, "EUR"), "€0.00000295");
  assert.equal(plainNumber(0.00000295), "0.00000295");
});

test("a rounding rest shows as zero, without a minus sign", () => {
  assert.equal(money(-1e-13, "EUR"), "€0.00");
});

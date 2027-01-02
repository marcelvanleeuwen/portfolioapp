import assert from "node:assert/strict";
import { test } from "node:test";
import { date, dateTime, isDate, money, number, percent, plainNumber, price, today } from "./format.ts";

// Intl puts a non-breaking space between the currency sign and the amount.
const nbsp = (text: string) => text.replaceAll(" ", "\u00a0");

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
  assert.equal(price(0.00000295, "EUR"), nbsp("€ 0,00000295"));
  assert.equal(plainNumber(0.00000295), "0,00000295");
});

test("a rounding rest shows as zero, without a minus sign", () => {
  assert.equal(money(-1e-13, "EUR"), nbsp("€ 0,00"));
});

test("Dutch notation for amounts, numbers, percentages and dates", () => {
  assert.equal(money(44994.5, "EUR"), nbsp("€ 44.994,50"));
  assert.equal(money(-36.48, "EUR"), nbsp("€ -36,48"));
  assert.equal(money(1234.5, "USDC"), "1.234,50 USDC");
  assert.equal(number(0.10218352), "0,10218352");
  assert.equal(percent(-0.0079), "-0,79%");
  assert.equal(plainNumber(44994.5), "44994,5");
  assert.equal(date(new Date("2027-01-02T00:00:00Z")), "02-01-2027");
  assert.equal(dateTime(new Date("2027-01-02T09:39:00Z")), "02-01-2027 10:39");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { parseNumber } from "./parse-number.ts";

test("accepts a decimal point or comma, with or without thousands separators", () => {
  const cases: [string, number][] = [
    ["10", 10], ["10.5", 10.5], ["10,5", 10.5], [" 0,125 ", 0.125], ["0.125", 0.125], ["1234,567", 1234.567],
    ["1,234", 1.234], ["10,125", 10.125], ["1234.567", 1234.567], ["44994,5", 44994.5], ["0,00000295", 0.00000295],
    ["1,234.56", 1234.56], ["1.234,56", 1234.56], ["1,234,567", 1234567], ["1.234.567", 1234567], ["1e-7", 1e-7],
  ];
  for (const [text, expected] of cases) assert.equal(parseNumber(text), expected, text);
});

test("does not guess when a dot can mean two things", () => {
  assert.equal(parseNumber("1.234"), "ambiguous");
  assert.equal(parseNumber("12.500"), "ambiguous");
});

test("rejects text that is not a number", () => {
  for (const text of ["", "abc", "-5", "1,2,3", "1.2.3", "12,34.5", "0x10"]) assert.ok(Number.isNaN(parseNumber(text)), text);
});

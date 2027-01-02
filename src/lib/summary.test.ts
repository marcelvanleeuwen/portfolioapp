import assert from "node:assert/strict";
import { test } from "node:test";
import { summarize, type SummaryInput } from "./summary.ts";

const holding = (name: string, h: Partial<SummaryInput>): SummaryInput => ({
  name, quantity: 1, realizedGain: 0, fxRate: 1, valueBase: 100, costBasisBase: 80, ...h,
});

test("an unknown purchase price counts in the value, not in invested and results", () => {
  const s = summarize([holding("ETF", {}), holding("BTC", { valueBase: 500, costBasisBase: null })], "EUR");
  assert.deepEqual([s.totalValue, s.totalCost, s.totalGain, s.totalGainPct, s.unknownCost, s.incomplete], [600, 80, 20, 0.25, ["BTC"], false]);
});

test("only unknown purchase prices: invested and result are unknown", () => {
  const s = summarize([holding("BTC", { costBasisBase: null }), holding("ETH", { costBasisBase: null, realizedGain: null })], "EUR");
  assert.deepEqual([s.totalValue, s.totalCost, s.totalGain, s.totalGainPct, s.realizedGain], [200, null, null, null, 0]);
  assert.deepEqual(s.unknownCost, ["BTC", "ETH"]);
});

test("an unknown realised result leaves the known part, and is unknown when nothing is known", () => {
  const sold = holding("SOL", { quantity: 0, realizedGain: null, valueBase: 0, costBasisBase: 0 });
  assert.equal(summarize([holding("ETF", { realizedGain: 5 }), sold], "EUR").realizedGain, 5);
  const only = summarize([sold], "EUR");
  assert.deepEqual([only.realizedGain, only.unknownCost, only.totalCost, only.totalGain], [null, ["SOL"], 0, 0]);
});

test("a missing price is still reported as incomplete, not as unknown", () => {
  const s = summarize([holding("ETF", {}), holding("X", { valueBase: null, costBasisBase: null })], "EUR");
  assert.deepEqual([s.totalValue, s.totalCost, s.unknownCost, s.incomplete], [100, 80, [], true]);
});

test("nothing at all gives zeros", () => {
  const s = summarize([], "EUR");
  assert.deepEqual([s.totalValue, s.totalCost, s.totalGain, s.realizedGain, s.unknownCost], [0, 0, 0, 0, []]);
});

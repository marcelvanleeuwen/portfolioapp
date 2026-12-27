import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePosition, sellsMoreThanHeld, type TradeInput } from "./holdings.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const buy = (date: string, quantity: number, unitPrice: number, fee = 0): TradeInput => ({ type: "BUY", date: d(date), quantity, unitPrice, fee });
const sell = (date: string, quantity: number, unitPrice: number, fee = 0): TradeInput => ({ type: "SELL", date: d(date), quantity, unitPrice, fee });

test("average cost includes fees", () => {
  const p = calculatePosition([buy("2026-01-01", 10, 100, 2), buy("2026-02-01", 10, 120, 2)]);
  assert.equal(p.quantity, 20);
  assert.equal(p.costBasis, 2204);
  assert.equal(p.averagePrice, 110.2);
  assert.equal(p.totalFees, 4);
});

test("selling realizes gain against the average price", () => {
  const p = calculatePosition([buy("2026-01-01", 10, 100), buy("2026-02-01", 10, 120), sell("2026-03-01", 5, 130, 1)]);
  assert.equal(p.quantity, 15);
  assert.equal(p.averagePrice, 110);
  assert.equal(p.costBasis, 1650);
  assert.equal(p.realizedGain, 5 * 130 - 1 - 5 * 110); // 99
});

test("order of input does not matter, dates do", () => {
  const p = calculatePosition([sell("2026-03-01", 10, 150), buy("2026-01-01", 10, 100)]);
  assert.equal(p.quantity, 0);
  assert.equal(p.costBasis, 0);
  assert.equal(p.realizedGain, 500);
});

test("buy and sell on the same day: buy counts first", () => {
  assert.equal(sellsMoreThanHeld([sell("2026-01-01", 5, 10), buy("2026-01-01", 5, 10)]), false);
});

test("detects selling more than held", () => {
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 5, 10), sell("2026-02-01", 6, 10)]), true);
  assert.equal(sellsMoreThanHeld([sell("2026-01-01", 1, 10), buy("2026-02-01", 5, 10)]), true);
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 5, 10), sell("2026-02-01", 5, 10)]), false);
});

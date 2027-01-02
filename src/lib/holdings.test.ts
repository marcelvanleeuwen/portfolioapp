import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePosition, replacedByStart, sellsMoreThanHeld, startDate, type TradeInput } from "./holdings.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const buy = (date: string, quantity: number, unitPrice: number, fee = 0, accountId = "a"): TradeInput => ({ accountId, type: "BUY", date: d(date), quantity, unitPrice, fee });
const sell = (date: string, quantity: number, unitPrice: number, fee = 0, accountId = "a"): TradeInput => ({ accountId, type: "SELL", date: d(date), quantity, unitPrice, fee });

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

test("accounts are calculated separately and added up", () => {
  const p = calculatePosition([buy("2026-01-01", 10, 100, 0, "a"), buy("2026-01-01", 10, 200, 0, "b"), sell("2026-02-01", 5, 210, 0, "b")]);
  assert.equal(p.quantity, 15);
  assert.equal(p.realizedGain, 50); // against 200, the average in account b
  assert.equal(p.costBasis, 2000);
});

test("you cannot sell units that are in another account", () => {
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 5, 10, 0, "a"), sell("2026-02-01", 5, 10, 0, "b")]), true);
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 5, 10, 0, "a"), sell("2026-02-01", 5, 10, 0, "a")]), false);
});

test("rounding errors do not matter for tiny or huge amounts", () => {
  const huge = [buy("2026-01-01", 1234567890.12, 1), buy("2026-01-02", 9876543210.77, 1), buy("2026-01-03", 0.33, 1)];
  const all = sell("2026-02-01", 11111111101.22, 2);
  assert.equal(sellsMoreThanHeld([...huge, all]), false);
  assert.equal(calculatePosition([...huge, all]).quantity, 0);
  assert.equal(sellsMoreThanHeld([...huge, sell("2026-02-01", 11111111102, 2)]), true);
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 0.1, 1), buy("2026-01-01", 0.2, 1), sell("2026-02-01", 0.3, 1)]), false);
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 0.1, 1), sell("2026-02-01", 0.10000001, 1)]), true);
});

test("rewards add units without costs", () => {
  const reward: TradeInput = { accountId: "a", type: "REWARD", date: d("2026-01-02"), quantity: 1, unitPrice: 0, fee: 0 };
  const p = calculatePosition([buy("2026-01-01", 9, 100), reward]);
  assert.deepEqual([p.quantity, p.costBasis, p.averagePrice], [10, 900, 90]);
  assert.equal(sellsMoreThanHeld([buy("2026-01-01", 9, 100), reward, sell("2026-01-02", 10, 100)]), false);
});

const start = (date: string, quantity: number, unitPrice: number, accountId = "a"): TradeInput => ({ accountId, type: "START", date: d(date), quantity, unitPrice, fee: 0 });

test("a starting amount replaces everything in the account up to and including its date", () => {
  const trades = [buy("2025-01-01", 3, 20000), sell("2025-06-01", 1, 30000), buy("2026-01-01", 9, 1), start("2026-01-01", 0.5, 40000), buy("2026-02-01", 0.5, 50000, 10)];
  const p = calculatePosition(trades);
  assert.equal(p.quantity, 1);
  assert.equal(p.costBasis, 0.5 * 40000 + 0.5 * 50000 + 10);
  assert.equal(p.realizedGain, 0); // the sale before the start no longer counts
  assert.equal(p.totalFees, 10);
  assert.deepEqual([...replacedByStart(trades)], trades.slice(0, 3));
});

test("a starting amount only affects its own account, and the newest one counts", () => {
  const trades = [buy("2025-01-01", 2, 100, 0, "b"), start("2025-06-01", 1, 200), start("2026-01-01", 3, 300), sell("2026-02-01", 1, 400)];
  const p = calculatePosition(trades);
  assert.equal(p.quantity, 2 + 2);
  assert.equal(p.realizedGain, 400 - 300);
  assert.deepEqual([...replacedByStart(trades)], [trades[1]]);
});

test("selling checks use the starting amount", () => {
  assert.equal(sellsMoreThanHeld([sell("2025-01-01", 5, 10), start("2026-01-01", 1, 10), sell("2026-02-01", 1, 10)]), false);
  assert.equal(sellsMoreThanHeld([start("2026-01-01", 1, 10), sell("2026-02-01", 2, 10)]), true);
});

test("two starting amounts on the same date: the one entered last counts, whatever the order", () => {
  const s1 = { ...start("2026-01-01", 1, 10), id: "x", createdAt: new Date("2026-01-02T10:00:00Z") };
  const s2 = { ...start("2026-01-01", 3, 10), id: "y", createdAt: new Date("2026-01-02T11:00:00Z") };
  assert.equal(calculatePosition([s1, s2]).quantity, 3);
  assert.equal(calculatePosition([s2, s1]).quantity, 3);
  assert.deepEqual([...replacedByStart([s2, s1])], [s1]);
});

test("startDate gives the newest starting amount of one account", () => {
  const trades = [start("2026-01-01", 1, 10), start("2026-03-01", 1, 10), start("2026-05-01", 1, 10, "b")];
  assert.deepEqual(startDate(trades, "a"), d("2026-03-01"));
  assert.equal(startDate(trades, "c"), undefined);
});

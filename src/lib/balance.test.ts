import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePosition, planMatch, planMove, type TradeInput } from "./holdings.ts";
import { yearlyReturns } from "./returns.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const trade = (type: TradeInput["type"], date: string, quantity: number, unitPrice: number, fee = 0, accountId = "bitvavo"): TradeInput => ({
  accountId, type, date: d(date), quantity, unitPrice, fee,
});
const near = (actual: number | null | undefined, expected: number) => assert.ok(actual != null && Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);

/** The two rows a move adds, as the server action does. */
function moved(trades: TradeInput[], date: string, quantity?: number) {
  const plan = planMove(trades, "bitvavo", d(date), quantity);
  assert.ok(!("error" in plan), JSON.stringify(plan));
  return [...trades, trade("SELL", date, plan.quantity, plan.unitPrice), trade("BUY", date, plan.quantity, plan.unitPrice, 0, "okx")];
}

const history = [trade("BUY", "2025-02-01", 0.2, 80000, 5), trade("BUY", "2025-08-01", 0.1, 100000, 2.5), trade("SELL", "2026-03-01", 0.05, 90000, 1)];

test("moving everything keeps the quantity and the cost, and gains nothing", () => {
  const before = calculatePosition(history);
  const after = moved(history, "2027-01-02");
  const all = calculatePosition(after);
  near(all.quantity, before.quantity);
  near(all.costBasis, before.costBasis);
  near(all.realizedGain, before.realizedGain);
  near(calculatePosition(after.filter((t) => t.accountId === "bitvavo")).quantity, 0);
  const okx = calculatePosition(after.filter((t) => t.accountId === "okx"));
  near(okx.quantity, 0.25);
  near(okx.averagePrice, before.averagePrice);
});

test("moving part, with fees and a price paid in another currency (already converted)", () => {
  const converted = [trade("BUY", "2025-02-01", 1, 0.95 * 90000, 0.95 * 10), ...history];
  const before = calculatePosition(converted);
  const after = moved(converted, "2027-01-02", 0.5);
  near(calculatePosition(after).costBasis, before.costBasis);
  near(calculatePosition(after.filter((t) => t.accountId === "okx")).quantity, 0.5);
});

test("a move is refused when the account had less, or none", () => {
  assert.ok("error" in planMove(history, "bitvavo", d("2027-01-02"), 1));
  assert.ok("error" in planMove(history, "bitvavo", d("2025-01-01")));
  assert.ok("error" in planMove(history, "okx", d("2027-01-02")));
});

test("the result and the return per year stay the same after a move", () => {
  const closes = new Map([[2025, 85000], [2026, 46872]]);
  const today = d("2027-01-10");
  const before = yearlyReturns(history, closes, 44637, today);
  const after = yearlyReturns(moved(history, "2026-06-01"), closes, 44637, today);
  assert.equal(after.length, before.length);
  for (const [i, row] of before.entries()) {
    near(after[i].result, row.result!);
    near(after[i].returnPct, row.returnPct!);
  }
});

test("matching the balance: lower sells the difference, equal does nothing, higher is refused", () => {
  const okx = moved(history, "2027-01-02");
  const lower = planMatch(okx, "okx", d("2027-01-02"), 0.1);
  assert.ok("quantity" in lower);
  near(lower.quantity, 0.15);
  assert.deepEqual(planMatch(okx, "okx", d("2027-01-02"), 0.25), { quantity: 0 });
  assert.ok("error" in planMatch(okx, "okx", d("2027-01-02"), 0.3));
  assert.ok("error" in planMatch(okx, "okx", d("2027-01-02"), -1));
});

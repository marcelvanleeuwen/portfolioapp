import assert from "node:assert/strict";
import { test } from "node:test";
import { calculatePosition, hasUnknownCost, replacedByStart, sellsMoreThanHeld, startDate, type TradeInput } from "./holdings.ts";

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

test("a starting amount without a price makes the cost and results unknown", () => {
  const p = calculatePosition([start("2026-01-01", 2, 0), buy("2026-02-01", 1, 100)]);
  assert.deepEqual([p.quantity, p.costBasis, p.averagePrice, p.realizedGain], [3, null, null, 0]);
  const sold = calculatePosition([start("2026-01-01", 2, 0), sell("2026-02-01", 1, 100)]);
  assert.deepEqual([sold.quantity, sold.costBasis, sold.realizedGain], [1, null, null]);
});

test("after selling everything, a new buy has a known cost again, but the old sale stays unknown", () => {
  const p = calculatePosition([start("2026-01-01", 2, 0), sell("2026-02-01", 2, 100), buy("2026-03-01", 1, 50, 1)]);
  assert.deepEqual([p.quantity, p.costBasis, p.averagePrice, p.realizedGain], [1, 51, 51, null]);
});

test("an unknown cost in one account makes the total unknown, other accounts keep theirs", () => {
  const trades = [start("2026-01-01", 1, 0), buy("2026-01-01", 2, 10, 0, "b"), sell("2026-02-01", 1, 20, 0, "b")];
  const p = calculatePosition(trades);
  assert.deepEqual([p.quantity, p.costBasis, p.realizedGain], [2, null, 10]);
  assert.deepEqual(calculatePosition(trades.filter((t) => t.accountId === "b")).costBasis, 10);
});

test("a newer starting amount with a price replaces one without", () => {
  const p = calculatePosition([start("2026-01-01", 1, 0), start("2026-02-01", 2, 30)]);
  assert.deepEqual([p.costBasis, p.averagePrice], [60, 30]);
  assert.equal(hasUnknownCost(start("2026-01-01", 1, 0)), true);
  assert.equal(hasUnknownCost(start("2026-01-01", 1, 5)), false);
  assert.equal(hasUnknownCost(buy("2026-01-01", 1, 0)), false);
});

test("random histories: without a price, only what depends on that price becomes unknown", () => {
  let seed = 42;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const day = (n: number) => `2026-${String(1 + Math.floor(n / 28)).padStart(2, "0")}-${String(1 + (n % 28)).padStart(2, "0")}`;
  for (let run = 0; run < 20000; run++) {
    const trades: TradeInput[] = [];
    const held = new Map<string, number>();
    const startDays = new Map<string, number>();
    for (let i = 0, n = 0; i < 1 + Math.floor(random() * 10); i++) {
      n += Math.floor(random() * 20);
      const account = random() < 0.7 ? "a" : "b";
      const have = held.get(account) ?? 0;
      const kind = random();
      const quantity = Math.round(random() * 100) / 10 + 0.1;
      const price = Math.round(random() * 1000) + 1;
      if (kind < 0.2 && (startDays.get(account) ?? -1) < n) {
        trades.push(start(day(n), quantity, 0, account));
        held.set(account, quantity);
        startDays.set(account, n);
      } else if (kind < 0.55 && have > 0) {
        const part = random() < 0.3 ? have : Math.min(have, quantity);
        trades.push(sell(day(n), part, price, Math.round(random() * 3), account));
        held.set(account, have - part);
      } else if ((startDays.get(account) ?? -1) < n) {
        trades.push(buy(day(n), quantity, price, Math.round(random() * 3), account));
        held.set(account, have + quantity);
      }
    }
    if (sellsMoreThanHeld(trades)) continue;
    const priced = trades.map((t) => (t.type === "START" ? { ...t, unitPrice: 123 } : t));
    const unknown = calculatePosition(trades);
    const known = calculatePosition(priced);
    const same = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b));
    assert.ok(same(unknown.quantity, known.quantity));
    assert.equal(unknown.totalFees, known.totalFees);
    // What stays known must not depend on the missing price: two different prices give the same answer.
    const other = calculatePosition(trades.map((t) => (t.type === "START" ? { ...t, unitPrice: 999 } : t)));
    if (unknown.costBasis != null) {
      assert.ok(same(unknown.costBasis, known.costBasis!) && same(unknown.averagePrice!, known.averagePrice!));
    } else assert.ok(unknown.quantity > 0 && !same(known.costBasis!, other.costBasis!));
    if (unknown.realizedGain != null) assert.ok(same(unknown.realizedGain, known.realizedGain!));
    else assert.ok(!same(known.realizedGain!, other.realizedGain!));
    if (!trades.some((t) => t.type === "START")) assert.deepEqual(unknown, known);
  }
});

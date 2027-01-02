import assert from "node:assert/strict";
import { test } from "node:test";
import type { TradeInput } from "./holdings.ts";
import { yearlyReturns, yearsNeedingClose } from "./returns.ts";

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const trade = (type: TradeInput["type"], date: string, quantity: number, unitPrice: number, fee = 0, accountId = "a"): TradeInput => ({
  accountId, type, date: d(date), quantity, unitPrice, fee,
});
const near = (actual: number | null, expected: number) => assert.ok(actual != null && Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);

test("a starting amount only: the result counts from its price", () => {
  const trades = [trade("START", "2026-01-01", 2, 100)];
  assert.deepEqual(yearsNeedingClose(trades, d("2027-03-01")), [2026]);
  const [y2027, y2026] = yearlyReturns(trades, new Map([[2026, 150]]), 120, d("2027-03-01"));
  assert.equal(y2026.year, 2026);
  assert.equal(y2026.startValue, 0);
  assert.equal(y2026.endValue, 300);
  assert.equal(y2026.result, 100);
  near(y2026.returnPct, 0.5);
  assert.equal(y2027.current, true);
  assert.equal(y2027.startValue, 300);
  assert.equal(y2027.endValue, 240);
  assert.equal(y2027.result, -60);
  near(y2027.returnPct, -0.2);
});

test("buying more halfway through the year does not change the percentage", () => {
  // 1 unit at 100 from the start, 1 more at 100 on 2 July; price 150 at the end of the year.
  const trades = [trade("BUY", "2025-12-31", 1, 100), trade("BUY", "2026-07-02", 1, 100)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 150]]), 150, d("2027-01-10")).find((r) => r.year === 2026)!;
  assert.equal(row.startValue, 100);
  assert.equal(row.endValue, 300);
  assert.equal(row.netFlow, 100);
  assert.equal(row.result, 100);
  near(row.returnPct, 0.5);
});

test("a large buy in December does not hide the return of what was held all year", () => {
  const trades = [trade("BUY", "2025-12-31", 1, 100), trade("BUY", "2026-12-01", 10, 150)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 150]]), 150, d("2027-01-10")).find((r) => r.year === 2026)!;
  assert.equal(row.result, 50);
  near(row.returnPct, 0.5);
});

test("a sale with profit, fees included", () => {
  const trades = [trade("BUY", "2026-01-01", 2, 100, 1), trade("SELL", "2026-06-01", 2, 130, 1)];
  const [row] = yearlyReturns(trades, new Map(), null, d("2026-12-01"));
  assert.equal(row.endValue, 0);
  assert.equal(row.netFlow, 201 - 259);
  assert.equal(row.result, 58);
  near(row.returnPct, 0.3); // the price went from 100 to 130; the fees are in the result
});

test("everything sold on 2 January: the return of those two days, not hundreds of percent", () => {
  const trades = [trade("BUY", "2025-06-01", 1, 900), trade("SELL", "2026-01-02", 1, 1002)];
  const row = yearlyReturns(trades, new Map([[2025, 1000]]), 1100, d("2026-06-01")).find((r) => r.year === 2026)!;
  assert.equal(row.result, 2);
  near(row.returnPct, 0.002);
});

test("selling everything or all but a crumb early in the year gives the same percentage", () => {
  const returnAfterSelling = (sold: number) =>
    yearlyReturns(
      [trade("BUY", "2025-01-01", 10, 100), trade("SELL", "2026-01-03", sold, 101)],
      new Map([[2025, 100], [2026, 110]]),
      110,
      d("2027-01-05"),
    ).find((r) => r.year === 2026)!.returnPct!;
  near(returnAfterSelling(10), 0.01);
  near(returnAfterSelling(9.99999999), 0.01);
});

test("bought and sold in the same week", () => {
  const trades = [trade("BUY", "2026-12-30", 1, 1000), trade("SELL", "2026-12-31", 1, 1010)];
  const [row] = yearlyReturns(trades, new Map(), 1100, d("2027-01-05")).filter((r) => r.year === 2026);
  assert.equal(row.result, 10);
  near(row.returnPct, 0.01);
});

test("selling part early in the year: the return of the investment over the whole year", () => {
  // 10 units at 100; part sold on 3 January at 101, the rest rising to 110: 1 % and then 8.9 %, 10 % in all.
  for (const sold of [8.9, 9, 9.5]) {
    const row = yearlyReturns(
      [trade("BUY", "2025-01-01", 10, 100), trade("SELL", "2026-01-03", sold, 101)],
      new Map([[2025, 100], [2026, 110]]),
      110,
      d("2027-01-05"),
    ).find((r) => r.year === 2026)!;
    near(row.returnPct, 0.1);
  }
});

test("fees are in the result, not in the return", () => {
  const trades = [trade("BUY", "2025-12-31", 1, 100), trade("BUY", "2026-06-01", 1, 120, 2)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 120]]), 120, d("2027-01-10")).find((r) => r.year === 2026)!;
  assert.equal(row.result, 18);
  near(row.returnPct, 0.2);
});

test("the fee of a big buy after a small first buy does not sink the percentage", () => {
  const trades = [trade("BUY", "2026-01-01", 0.1, 100), trade("BUY", "2026-06-01", 10, 100, 2.5)];
  const [row] = yearlyReturns(trades, new Map(), 100, d("2026-12-01"));
  near(row.result, -2.5);
  near(row.returnPct, 0);
});

test("a crumb left after a sale does not count, also with a fee on the next buy", () => {
  // 10 units; all but 0.0005 sold on 1 February at the same price; 10 bought again on 1 March with a fee of 1.
  const trades = [trade("BUY", "2025-01-01", 10, 100), trade("SELL", "2026-02-01", 9.9995, 100), trade("BUY", "2026-03-01", 10, 100, 1)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 100]]), 100, d("2027-01-05")).find((r) => r.year === 2026)!;
  near(row.returnPct, 0);
});

test("a crumb left after a sale at a profit does not turn the year into a loss", () => {
  // All but 0.005 sold on 1 February at +10 %; the price then falls 60 %.
  const trades = [trade("BUY", "2025-01-01", 10, 100), trade("SELL", "2026-02-01", 9.995, 110)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 44]]), 44, d("2027-01-05")).find((r) => r.year === 2026)!;
  near(row.result, 99.67);
  near(row.returnPct, 0.1);
});

test("a reward on a day with a buy counts as profit", () => {
  const trades = [trade("BUY", "2025-12-31", 1, 100), trade("BUY", "2026-06-01", 1, 100), trade("REWARD", "2026-06-01", 0.1, 0)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 100]]), 100, d("2027-01-10")).find((r) => r.year === 2026)!;
  near(row.result, 10);
  near(row.returnPct, 0.1);
});

test("a crumb left at the start of the year does not change the percentage of a buy in December", () => {
  const returnWith = (crumb: number) =>
    yearlyReturns(
      [trade("BUY", "2024-01-01", 1, 100), trade("SELL", "2024-06-01", 1 - crumb, 100), trade("BUY", "2026-12-01", 10, 100)],
      new Map([[2024, 100], [2025, 100], [2026, 105]]),
      105,
      d("2027-01-05"),
    ).find((r) => r.year === 2026)!.returnPct!;
  near(returnWith(0), 0.05);
  near(returnWith(1e-8), 0.05);
});

test("a buy and a sell on the same day at different prices: each at its own price", () => {
  // 10 bought at 100 and 9 sold at 110 on one day, close 105: 100 → 110 → 105 is +5 %.
  const trades = [trade("BUY", "2026-03-02", 10, 100), trade("SELL", "2026-03-02", 9, 110)];
  const [row] = yearlyReturns(trades, new Map(), 105, d("2026-12-01"));
  near(row.result, 95);
  near(row.returnPct, 0.05);
  // Sold higher than the close of the rest: still a sensible percentage, never null.
  const [row2] = yearlyReturns([trade("BUY", "2026-03-02", 10, 100), trade("SELL", "2026-03-02", 9, 120)], new Map(), 105, d("2026-12-01"));
  near(row2.returnPct, 1.2 * (105 / 120) - 1);
});

test("a real remainder after a large sale keeps counting", () => {
  // 1000 units worth 100 000; 995 sold, the 5 left (500) double in price.
  const trades = [trade("BUY", "2025-01-01", 1000, 100), trade("SELL", "2026-02-01", 995, 100)];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 200]]), 200, d("2027-01-05")).find((r) => r.year === 2026)!;
  near(row.result, 500);
  near(row.returnPct, 1);
});

test("a monthly savings plan with a fixed fee at a flat price: 0 %, the fees in the result", () => {
  const trades = Array.from({ length: 12 }, (_, m) => trade("BUY", `2026-${String(m + 1).padStart(2, "0")}-05`, 1, 100, 1));
  const [row] = yearlyReturns(trades, new Map(), 100, d("2026-12-20"));
  near(row.result, -12);
  near(row.returnPct, 0);
});

test("a crumb left after a sale stays a crumb in the next year", () => {
  // 9.95 of 10 sold in 2025; the 0.05 left (5) halves in 2026.
  const trades = [trade("BUY", "2025-01-01", 10, 100), trade("SELL", "2025-06-01", 9.95, 100)];
  const rows = yearlyReturns(trades, new Map([[2025, 100], [2026, 50]]), 50, d("2027-01-05"));
  const y2026 = rows.find((r) => r.year === 2026)!;
  near(y2026.result, -2.5);
  assert.equal(y2026.returnPct, null);
  near(rows.find((r) => r.year === 2025)!.returnPct, 0);
});

test("a move on one day, sold in one account and bought cheaper in another, is not a loss", () => {
  const trades = [
    trade("BUY", "2025-01-01", 10, 100, 0, "a"),
    trade("BUY", "2026-03-02", 10, 90, 0, "b"),
    trade("SELL", "2026-03-02", 10, 100, 0, "a"),
  ];
  const row = yearlyReturns(trades, new Map([[2025, 100], [2026, 90]]), 90, d("2027-01-05")).find((r) => r.year === 2026)!;
  near(row.result, 0);
  near(row.returnPct, 0);
});

test("a missing year-end price makes only the years around it unknown", () => {
  const trades = [trade("BUY", "2024-01-01", 1, 100)];
  const rows = yearlyReturns(trades, new Map([[2024, 110], [2026, 150]]), 150, d("2027-03-01"));
  const pct = (y: number) => rows.find((r) => r.year === y)!.returnPct;
  near(pct(2024), 0.1);
  assert.equal(pct(2025), null);
  assert.equal(pct(2026), null);
  near(pct(2027), 0);
});

test("a reward is profit", () => {
  const trades = [trade("BUY", "2026-01-01", 1, 100), trade("REWARD", "2026-05-01", 0.1, 0)];
  const [row] = yearlyReturns(trades, new Map(), 100, d("2026-12-01"));
  near(row.result, 10);
  near(row.returnPct, 0.1);
});

test("trades before a starting amount in the same account are left out", () => {
  const trades = [trade("BUY", "2024-03-01", 5, 10), trade("START", "2026-01-01", 1, 100)];
  const rows = yearlyReturns(trades, new Map(), 110, d("2026-06-01"));
  assert.deepEqual(rows.map((r) => r.year), [2026]);
  assert.equal(rows[0].result, 10);
});

test("two accounts are added together", () => {
  const trades = [trade("START", "2026-01-01", 1, 100, 0, "a"), trade("BUY", "2026-01-01", 1, 100, 0, "b")];
  const [row] = yearlyReturns(trades, new Map(), 120, d("2026-06-01"));
  assert.equal(row.endValue, 240);
  assert.equal(row.result, 40);
  near(row.returnPct, 0.2);
});

test("a missing year-end price leaves that year without a result", () => {
  const trades = [trade("BUY", "2025-06-01", 1, 100)];
  const [y2026, y2025] = yearlyReturns(trades, new Map(), 120, d("2026-06-01"));
  assert.equal(y2025.endValue, null);
  assert.equal(y2025.result, null);
  assert.equal(y2026.startValue, null);
  assert.equal(y2026.returnPct, null);
});

test("a year without units and without trades is skipped", () => {
  const trades = [trade("BUY", "2024-01-01", 1, 100), trade("SELL", "2024-06-01", 1, 110), trade("BUY", "2026-02-01", 1, 100)];
  assert.deepEqual(yearsNeedingClose(trades, d("2026-06-01")), []);
  const rows = yearlyReturns(trades, new Map(), 100, d("2026-06-01"));
  assert.deepEqual(rows.map((r) => r.year), [2026, 2024]);
  assert.equal(rows[1].result, 10);
});

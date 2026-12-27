import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBitvavoCsv } from "./bitvavo-csv.ts";

const HEADER =
  "Timezone,Date,Time,Type,Currency,Amount,Quote Currency,Quote Price,Received / Paid Currency,Received / Paid Amount,Fee currency,Fee amount,Status,Transaction ID,Address,Subtype,Group ID,Sub Account ID";
const csv = (...lines: string[]) => parseBitvavoCsv([HEADER, ...lines.map((l) => `Europe/Amsterdam,${l},,,,`)].join("\n"));

test("reads buys, sales and rewards", () => {
  const { trades, problems } = csv(
    "2024-03-03,10:00:00,sell,ETH,-0.5,EUR,3000,EUR,1496.25,EUR,3.75,Completed,c",
    "2024-02-02,10:00:00,staking,ETH,0.0001,,,,,,,Distributed,b",
    "2024-01-01,10:00:00.123,buy,ETH,1,EUR,2000,EUR,-2005,EUR,5,Completed,a",
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(trades, [
    { externalId: "c", type: "SELL", date: "2024-03-03", coin: "ETH", quantity: 0.5, unitPrice: 3000, fee: 3.75, currency: "EUR" },
    { externalId: "b", type: "REWARD", date: "2024-02-02", coin: "ETH", quantity: 0.0001, unitPrice: 0, fee: 0, currency: null },
    { externalId: "a", type: "BUY", date: "2024-01-01", coin: "ETH", quantity: 1, unitPrice: 2000, fee: 5, currency: "EUR" },
  ]);
});

test("skips euros and cancelled withdrawals, and reports real transfers", () => {
  const result = csv(
    "2024-01-05,10:00:00,withdrawal,ETH,-1,,,,,ETH,0.001,Completed,e",
    "2024-01-04,10:00:00,withdrawal_cancelled,ETH,1,,,,,,,Completed,d",
    "2024-01-03,10:00:00,withdrawal,ETH,-1,,,,,ETH,0.001,Completed,c",
    "2024-01-02,10:00:00,rebate,EUR,0.25,,,,,,,Completed,b",
    "2024-01-01,10:00:00,deposit,EUR,100,,,,,EUR,0,Completed,a",
  );
  assert.equal(result.skipped, 4);
  assert.deepEqual(result.transfers, [{ date: "2024-01-05", coin: "ETH", quantity: -1 }]);
  assert.deepEqual([result.trades, result.problems], [[], []]);
});

test("reports lines it does not understand instead of guessing", () => {
  const { trades, problems } = csv(
    "2024-02-31,10:00:00,buy,ETH,1,EUR,2000,EUR,-2000,EUR,0,Completed,e",
    "2024-01-04,10:00:00,loan,ETH,1,,,,,,,Completed,d",
    "2024-01-03,10:00:00,buy,ETH,1,EUR,2000,EUR,-2000,EUR,0,Pending,c",
    "2024-01-02,10:00:00,buy,ETH,1,EUR,,EUR,-2000,EUR,0,Completed,b",
    '2024-01-01,10:00:00,buy,ETH,"1,5",EUR,2000,EUR,-3000,EUR,0,Completed,a',
  );
  assert.equal(trades.length, 0);
  assert.equal(problems.length, 5);
});

test("a fee paid in the coin is converted", () => {
  assert.equal(csv("2024-01-01,10:00:00,buy,ETH,1,EUR,2000,EUR,-2000,ETH,0.01,Completed,a").trades[0].fee, 20);
});

test("refuses other files", () => {
  assert.throws(() => parseBitvavoCsv("a,b\n1,2"), /not a Bitvavo/);
  assert.throws(() => parseBitvavoCsv(""), /not a Bitvavo/);
});

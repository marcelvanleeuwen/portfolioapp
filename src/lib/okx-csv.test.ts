import assert from "node:assert/strict";
import { test } from "node:test";
import { parseOkxCsv } from "./okx-csv.ts";

const TRADING =
  "id,Order id,Time,Trade Type,Symbol,Action,Amount,Trading Unit,Filled Price,PnL,Fee,Fee Unit,Position Change,Position Balance,Balance Change,Balance,Balance Unit";
const FUNDING = "id,Time,Type,Amount,Before Balance,After Balance,Symbol";
const read = (...lines: string[]) => parseOkxCsv(lines.join("\n"));

test("puts the lines of an order together, and counts what you really got", () => {
  const { trades, problems, skipped } = read(
    "UID,1,Trading account,Time Zone:UTC+2",
    TRADING,
    "12,o1,2025-01-14 10:00:00,Spot,BTC-EUR,Buy,0.006,BTC,50000,0,-0.00001,BTC,0,0,0.00599,1,BTC",
    "11,o1,2025-01-14 10:00:00,Spot,BTC-EUR,Sell,300,BTC,50000,0,0E-8,EUR,0,0,-300,0,EUR",
    "10,o1,2025-01-14 10:00:00,Spot,BTC-EUR,Buy,0.004,BTC,50000,0,-0.00001,BTC,0,0,0.00399,1,BTC",
    "9,o1,2025-01-14 10:00:00,Spot,BTC-EUR,Sell,200,BTC,50000,0,0,EUR,0,0,-200,0,EUR",
    "8,,2025-01-13 10:00:00,Transfer,,Transfer in,500,EUR,,0,0,EUR,0,0,500,500,EUR",
  );
  assert.deepEqual([problems, skipped, trades.length], [[], 1, 1]);
  const [{ quantity, unitPrice, fee, ...rest }] = trades;
  assert.deepEqual(rest, { externalId: "okx:9", type: "BUY", date: "2025-01-14", coin: "BTC", currency: "EUR" });
  assert.ok(Math.abs(quantity - 0.00998) < 1e-12);
  assert.ok(Math.abs(unitPrice - 50000) < 1e-6);
  assert.ok(Math.abs(fee - 1) < 1e-6);
  assert.ok(Math.abs(quantity * unitPrice + fee - 500) < 1e-6); // exactly what was paid
});

test("reads a sale, and a conversion without an action", () => {
  const { trades } = read(
    TRADING,
    "2,o1,2025-01-14 10:00:00,Spot,SOL-USDC,Buy,200,SOL,100,0,-0.2,USDC,0,0,199.8,199.8,USDC",
    "1,o1,2025-01-14 10:00:00,Spot,SOL-USDC,Sell,2,SOL,100,0,0,SOL,0,0,-2,0,SOL",
    "3,o2,2025-01-15 10:00:00,Spot,ETH-EUR-CONVERT,,0.1,EUR,2000,0,0,ETH,0,0,0.1,0.1,ETH",
    "4,o2,2025-01-15 10:00:00,Spot,ETH-EUR-CONVERT,,200,EUR,2000,0,0,EUR,0,0,-200,0,EUR",
  );
  assert.deepEqual(trades.map((t) => [t.type, t.coin, t.quantity, t.unitPrice, +t.fee.toFixed(8), t.currency]), [
    ["SELL", "SOL", 2, 100, 0.2, "USDC"],
    ["BUY", "ETH", 0.1, 2000, 0, "EUR"],
  ]);
});

test("uses the Dutch day if the time zone is known", () => {
  const day = (first: string) =>
    read(first, FUNDING, "1,2025-07-02 03:00:00,Rewards,1,0,1,SOL").trades[0].date;
  assert.equal(day("UID,1,Funding account,Time Zone:UTC+8"), "2025-07-01");
  assert.equal(day("Exchange,OKX,Timezone,UTC-1"), "2025-07-02");
  assert.equal(day("UID,1,Funding account"), "2025-07-02");
});

test("reports orders it cannot use instead of guessing", () => {
  const { trades, problems, skipped } = read(
    TRADING,
    "1,o1,2025-01-14 10:00:00,Spot,ETH-BTC,Buy,1,ETH,0.05,0,0,ETH,0,0,1,1,ETH",
    "2,o1,2025-01-14 10:00:00,Spot,ETH-BTC,Sell,0.05,ETH,0.05,0,0,BTC,0,0,-0.05,0,BTC",
    "3,o2,2025-01-14 10:00:00,Spot,BTC-EUR,Buy,1,BTC,50000,0,0,BTC,0,0,1,1,BTC",
    "4,o3,2025-01-14 10:00:00,Futures,BTC-USDT-SWAP,Open long,2,Cont,50000,0,-1.5,USDT,2,2,-1.5,998,USDT",
    "5,o4,2025-01-14 10:00:00,Spot,BTC-EUR,Buy,1,BTC,50000,0,0,BTC,0,0,--,1,BTC",
    "6,o5,2025-01-14 10:00:00,Spot,USDC-EUR,Buy,100,USDC,0.9,0,0,USDC,0,0,100,100,USDC",
    "7,o5,2025-01-14 10:00:00,Spot,USDC-EUR,Sell,90,USDC,0.9,0,0,EUR,0,0,-90,0,EUR",
  );
  assert.deepEqual([trades.length, problems.length, skipped], [0, 4, 2]);
});

test("reads rewards and transfers from the funding history", () => {
  const { trades, transfers, skipped, problems } = read(
    FUNDING,
    "1,2025-01-01 10:00:00,Deposit,0.5,0,0.5,ETH",
    "2,2025-01-02 10:00:00,Withdrawal,-0.1,0.5,0.4,ETH",
    "3,2025-01-03 10:00:00,Stake,-0.4,0.4,0E-18,ETH",
    "4,2025-01-04 10:00:00,Deposit yield,0.001,0,0.001,ETH",
    "5,2025-01-05 10:00:00,BTC Yield+ subscription,-1,1,0,BTC",
    "6,2025-01-06 10:00:00,BTC Yield+ earnings,0.0001,0,0.0001,BTC",
    "7,2025-01-07 10:00:00,From unified trading account,1,0,1,SOL",
    "8,2025-01-08 10:00:00,Deposit,100,0,100,EUR",
    "9,2025-01-09 10:00:00,Something new,1,0,1,SOL",
  );
  assert.deepEqual(trades.map((t) => [t.type, t.coin, t.quantity, t.externalId]), [
    ["REWARD", "ETH", 0.001, "okx:4"],
    ["REWARD", "BTC", 0.0001, "okx:6"],
  ]);
  assert.deepEqual(transfers.map((t) => t.quantity), [0.5, -0.1]);
  assert.deepEqual([skipped, problems.length], [4, 1]);
});

test("knows sub-accounts, the smart wallet and USDG", () => {
  const { transfers, skipped, problems } = read(
    "UID:1,Account Type:Main,Time Zone:UTC+8",
    FUNDING + ",Amount-USD",
    "1,2026-01-01 10:00:00,Transferred to sub-account,-0.1,0.1,0,BTC,-1",
    "2,2026-01-02 10:00:00,Received from sub-account,0.1,0,0.1,BTC,1",
    "3,2026-01-03 10:00:00,Transfer from exchange to smart wallet,-50,50,0,USDG,-50",
    "4,2026-01-04 10:00:00,Transfer from exchange to smart wallet,-0.1,0.1,0,BTC,-1",
  );
  assert.deepEqual(transfers, [{ date: "2026-01-04", coin: "BTC", quantity: -0.1 }]);
  assert.deepEqual([skipped, problems], [3, []]);
});

test("refuses other files", () => {
  assert.throws(() => parseOkxCsv("a,b\n1,2"), /not a Trading History/);
  assert.throws(() => parseOkxCsv(""), /not a Trading History/);
});

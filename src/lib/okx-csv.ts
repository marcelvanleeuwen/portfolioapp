// Reads the two histories that you can export from OKX as CSV: "Trading History" (buys and sales) and "Funding History"
// (rewards, deposits and withdrawals). No database, no network.

import { parseCsv } from "./csv.ts";
import { isDate, today } from "./format.ts";

export type OkxTrade = {
  /** OKX's own id, used to recognise a transaction that was imported before */
  externalId: string;
  type: "BUY" | "SELL" | "REWARD";
  /** yyyy-mm-dd */
  date: string;
  coin: string;
  /** What was really added to or taken from the account */
  quantity: number;
  unitPrice: number;
  /** In `currency` */
  fee: number;
  /** What was paid with. Null for rewards. */
  currency: string | null;
};

export type OkxExport = {
  trades: OkxTrade[];
  /** Coins that were moved from or to another wallet */
  transfers: { date: string; coin: string; quantity: number }[];
  /** Moves within OKX, and money: euros, dollars, USDC, USDT and USDG */
  skipped: number;
  /** Lines that are not understood, in words */
  problems: string[];
};

/** The app sees these as money to pay with, not as investments. */
const MONEY = ["EUR", "USD", "USDC", "USDT", "USDG"];

const TO_WALLET = "transfer from exchange to smart wallet";

type Row = (column: string) => string;

/** Throws if this is not one of the two histories. */
export function parseOkxCsv(text: string): OkxExport {
  const lines = parseCsv(text).map((cells) => cells.map((c) => c.trim()));
  // The first line can be about the account, with the header below it.
  const findHeader = (...columns: string[]) => lines.findIndex((cells) => columns.every((c) => cells.includes(c)));
  const trading = findHeader("id", "Order id", "Time", "Trade Type", "Balance Change", "Balance Unit");
  const funding = findHeader("id", "Time", "Type", "Amount", "After Balance", "Symbol");
  const start = Math.max(trading, funding);
  if (start < 0) {
    throw new Error("This is not a Trading History or Funding History from OKX in English. Export one of those as CSV.");
  }

  const header = lines[start];
  const rows = lines.slice(start + 1).map((cells): Row => (column) => cells[header.indexOf(column)] ?? "");
  const offset = readOffset(lines.slice(0, start));
  const result: OkxExport = { trades: [], transfers: [], skipped: 0, problems: [] };
  if (trading >= 0) readTrading(rows, offset, result);
  else readFunding(rows, offset, result);
  return result;
}

/** An order has a line for what you got and one for what you gave, or more if it was filled in parts. */
function readTrading(rows: Row[], offset: number | null, result: OkxExport) {
  const orders = new Map<string, Row[]>();
  let otherProducts = 0;
  for (const row of rows) {
    const type = row("Trade Type").toLowerCase();
    if (type.startsWith("transfer")) result.skipped++;
    else if (type !== "spot") otherProducts++;
    else {
      const key = `${row("Order id") || row("Time") + row("Symbol")} ${toDay(row("Time"), offset)}`;
      orders.set(key, [...(orders.get(key) ?? []), row]);
    }
  }
  if (otherProducts > 0) result.problems.push(`${otherProducts} lines that are not spot trades, such as futures or margin`);

  for (const order of orders.values()) {
    const date = toDay(order[0]("Time"), offset);
    const problem = (reason: string) => result.problems.push(`${date} ${order[0]("Symbol")}: ${reason}`);

    // The amounts have a sign only in Balance Change, which already has the fee taken off.
    const changes = new Map<string, number>();
    const fees = new Map<string, number>();
    const add = (sums: Map<string, number>, unit: string, amount: number) => sums.set(unit, (sums.get(unit) ?? 0) + amount);
    for (const row of order) {
      const [change, fee, amount] = [row("Balance Change"), row("Fee") || "0", row("Amount")].map(toNumber);
      add(changes, row("Balance Unit"), change);
      // Costs are below 0. If they are not, the amounts tell whether this was a cost.
      if (fee !== 0) add(fees, row("Fee Unit") || row("Balance Unit"), fee > 0 && change > 0 && change < amount ? fee : -fee);
    }

    const units = [...changes.keys()];
    const coin = units.find((u) => !MONEY.includes(u));
    const currency = units.find((u) => MONEY.includes(u));
    const id = order.map((row) => row("id")).sort((a, b) => a.length - b.length || (a < b ? -1 : 1))[0];
    if (!isDate(date) || !id || [...changes.values(), ...fees.values()].some(Number.isNaN)) {
      problem("date or amounts cannot be read");
      continue;
    }
    if (units.length === 2 && !coin) {
      result.skipped += order.length;
      continue;
    }
    if (units.length === 2 && !currency) {
      problem("one coin was exchanged for another. Enter this as a sale and a buy yourself");
      continue;
    }
    if (units.length !== 2 || !coin || !currency) {
      problem("only one side of this order is in the file");
      continue;
    }
    if ([...fees.keys()].some((u) => u !== coin && u !== currency)) {
      problem("the fee was paid in another coin. Enter this trade yourself");
      continue;
    }

    const [coinChange, moneyChange] = [changes.get(coin)!, changes.get(currency)!];
    const [coinFee, moneyFee] = [fees.get(coin) ?? 0, fees.get(currency) ?? 0];
    // Without the fees, to find the price of the trade itself
    const [traded, money] = [Math.abs(coinChange + coinFee), Math.abs(moneyChange + moneyFee)];
    if (!(coinChange * moneyChange < 0) || !(traded > 0) || !(money > 0)) {
      problem("the amounts do not fit together");
      continue;
    }
    const unitPrice = money / traded;
    result.trades.push({
      externalId: `okx:${id}`,
      type: coinChange > 0 ? "BUY" : "SELL",
      date,
      coin,
      quantity: Math.abs(coinChange),
      unitPrice,
      fee: moneyFee + coinFee * unitPrice,
      currency,
    });
  }
}

function readFunding(rows: Row[], offset: number | null, result: OkxExport) {
  for (const row of rows) {
    const [id, type, coin, date] = [row("id"), row("Type").toLowerCase(), row("Symbol"), toDay(row("Time"), offset)];
    const amount = toNumber(row("Amount"));
    const problem = (reason: string) => result.problems.push(`${date} ${row("Type")} ${coin}: ${reason}`);

    if (MONEY.includes(coin) || isInternal(type)) result.skipped++;
    else if (!isDate(date) || !id || !coin || !(Math.abs(amount) > 0)) problem("date or amount cannot be read");
    else if (["deposit", "withdrawal", "received", "sent", TO_WALLET].includes(type)) {
      const isOut = ["withdrawal", "sent", TO_WALLET].includes(type);
      result.transfers.push({ date, coin, quantity: isOut ? -Math.abs(amount) : Math.abs(amount) });
    } else if (amount > 0 && /yield|earning|reward|interest|distribution|airdrop|rebate|bonus|dust/.test(type)) {
      result.trades.push({ externalId: `okx:${id}`, type: "REWARD", date, coin, quantity: amount, unitPrice: 0, fee: 0, currency: null });
    } else problem("this type is not supported");
  }
}

/** To and from the trading account or a sub-account, and in and out of staking or savings: the coins stay yours. */
function isInternal(type: string) {
  if (type.includes("dust")) return false;
  return /subscription|redemption|redeem|unstake|sub-account|^stake$|^(to|from) |^transfer (in|out)$/.test(type);
}

/** Minutes ahead of UTC, if the lines above the header have the time zone of the export. */
function readOffset(lines: string[][]) {
  const found = /time ?zone\W*UTC\s*(?:([+-])(\d{1,2})(?::?(\d{2}))?)?/i.exec(lines.flat().join(" "));
  if (!found) return null;
  const minutes = Number(found[2] ?? 0) * 60 + Number(found[3] ?? 0);
  return found[1] === "-" ? -minutes : minutes;
}

/** The day in the Netherlands, or the day in the file if its time zone is not known. */
function toDay(time: string, offset: number | null) {
  const local = new Date(`${time.replace(" ", "T")}Z`);
  if (offset == null || Number.isNaN(local.getTime())) return time.slice(0, 10);
  return today(new Date(local.getTime() - offset * 60_000));
}

/** Always a decimal point, and sometimes 0E-8 */
function toNumber(text: string) {
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
}

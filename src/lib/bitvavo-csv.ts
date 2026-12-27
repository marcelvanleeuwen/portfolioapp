// Reads the transaction history that you can export from Bitvavo as CSV. No database, no network.

import { isDate } from "./format.ts";

export type ImportedTrade = {
  /** Bitvavo's own id, used to recognise a transaction that was imported before */
  externalId: string;
  type: "BUY" | "SELL" | "REWARD";
  /** yyyy-mm-dd, in the time zone of the export */
  date: string;
  coin: string;
  quantity: number;
  unitPrice: number;
  fee: number;
  /** What was paid with. Null for rewards. */
  currency: string | null;
};

/** Coins that were moved from or to another wallet */
export type Transfer = { date: string; coin: string; quantity: number };

export type BitvavoExport = {
  trades: ImportedTrade[];
  transfers: Transfer[];
  /** Euro deposits, withdrawals and rebates, and cancelled withdrawals */
  skipped: number;
  /** Lines that are not understood, in words */
  problems: string[];
};

const REWARDS = ["staking", "fixed_staking", "affiliate", "distribution", "rebate"];
const TRANSFERS = ["deposit", "withdrawal"];
const DONE = ["completed", "distributed"];
const CASH = "EUR";
const REQUIRED = ["Date", "Type", "Currency", "Amount", "Quote Currency", "Quote Price", "Fee currency", "Fee amount", "Status", "Transaction ID"];

/** Throws if this is not a Bitvavo export. */
export function parseBitvavoCsv(text: string): BitvavoExport {
  const [header = [], ...lines] = parseCsv(text);
  if (REQUIRED.some((column) => !header.includes(column))) {
    throw new Error("This is not a Bitvavo transaction history. Export your full history as CSV and try again.");
  }
  // The export has the newest line first.
  const rows = lines.map((cells) => (column: string) => (cells[header.indexOf(column)] ?? "").trim());
  const cancelled = findCancelledWithdrawals(rows);

  const result: BitvavoExport = { trades: [], transfers: [], skipped: 0, problems: [] };
  const seen = new Set<string>();
  rows.forEach((row, i) => {
    const [type, coin, date] = [row("Type").toLowerCase(), row("Currency"), row("Date")];
    const quantity = Math.abs(toNumber(row("Amount")));
    const problem = (reason: string) => result.problems.push(`${date} ${type} ${coin}: ${reason}`);

    if (cancelled.has(i) || (coin === CASH && [...REWARDS, ...TRANSFERS, "withdrawal_cancelled"].includes(type))) {
      result.skipped++;
      return;
    }
    if (!DONE.includes(row("Status").toLowerCase())) return problem(`status is ${row("Status") || "empty"}`);
    if (!isDate(date) || !(quantity > 0)) return problem("date or amount cannot be read");
    if (TRANSFERS.includes(type)) {
      result.transfers.push({ date, coin, quantity: type === "deposit" ? quantity : -quantity });
      return;
    }

    const externalId = row("Transaction ID");
    if (!externalId) return problem("no transaction id");
    if (seen.has(externalId)) return problem("this transaction id is in the file twice");

    if (REWARDS.includes(type)) {
      result.trades.push({ externalId, type: "REWARD", date, coin, quantity, unitPrice: 0, fee: 0, currency: null });
    } else if (type === "buy" || type === "sell") {
      const [unitPrice, currency] = [toNumber(row("Quote Price")), row("Quote Currency")];
      const [feeAmount, feeCurrency] = [Math.abs(toNumber(row("Fee amount") || "0")), row("Fee currency")];
      if (!(unitPrice > 0) || !currency) return problem("price cannot be read");
      if (!(feeAmount >= 0) || (feeAmount > 0 && feeCurrency !== currency && feeCurrency !== coin)) return problem("fee cannot be read");
      const fee = feeCurrency === coin ? feeAmount * unitPrice : feeAmount;
      result.trades.push({ externalId, type: type === "buy" ? "BUY" : "SELL", date, coin, quantity, unitPrice, fee, currency });
    } else {
      return problem("this type is not supported");
    }
    seen.add(externalId);
  });
  return result;
}

/** Line numbers of cancelled withdrawals and of the lines that cancel them. Together they change nothing. */
function findCancelledWithdrawals(rows: ((column: string) => string)[]): Set<number> {
  const found = new Set<number>();
  rows.forEach((row, i) => {
    if (row("Type").toLowerCase() !== "withdrawal_cancelled") return;
    const original = rows.findIndex(
      (other, j) =>
        j > i &&
        !found.has(j) &&
        other("Type").toLowerCase() === "withdrawal" &&
        other("Currency") === row("Currency") &&
        Math.abs(toNumber(other("Amount"))) === Math.abs(toNumber(row("Amount"))),
    );
    if (original >= 0) found.add(i).add(original);
  });
  return found;
}

/** Exports always use a decimal point. */
function toNumber(text: string) {
  return /^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
}

/** Splits CSV text into cells. Supports quotes, and a comma or semicolon between cells. */
function parseCsv(text: string): string[][] {
  const input = text.replace(/^\uFEFF/, "");
  const firstLine = input.slice(0, input.search(/[\r\n]|$/));
  const separator = firstLine.split(";").length > firstLine.split(",").length ? ";" : ",";
  const rows: string[][] = [];
  let [row, cell, quoted]: [string[], string, boolean] = [[], "", false];
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c !== "")) rows.push(row);
    [row, cell] = [[], ""];
  };
  for (let i = 0; i < input.length; i++) {
    const c = input[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (input[i + 1] === '"') cell += input[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

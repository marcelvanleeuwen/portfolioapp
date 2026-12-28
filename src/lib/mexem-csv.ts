// Reads the transaction history and the activity statement that you can export from Mexem as CSV. No database, no network.
// Mexem uses the systems of Interactive Brokers, so this is their format: one file with many sections. Every line
// starts with the name of its section, and then "Header" or "Data".

import { parseCsv } from "./csv.ts";
import { isDate } from "./format.ts";

export type MexemTrade = {
  /** Made from the trade itself, because the statement has no ids */
  externalId: string;
  type: "BUY" | "SELL";
  /** yyyy-mm-dd */
  date: string;
  ticker: string;
  quantity: number;
  unitPrice: number;
  /** Below 0 if the exchange paid you */
  fee: number;
  currency: string;
};

/** Where to find an investment. One ticker can have several listings. */
export type Listing = {
  /** Possible symbols at Yahoo Finance, best one first */
  symbols: string[];
  isin: string | null;
  /** Set if the file does not say which exchange it is: the symbols are guesses, so the name must fit */
  description?: string;
};

export type MexemStatement = {
  trades: MexemTrade[];
  listings: Map<string, Listing>;
  /** Currency exchanges, deposits, dividends and other payments */
  skipped: number;
  /** Splits, transfers and gifts of shares: these change what you own, but are not trades */
  otherChanges: string[];
  /** Taxes on trades, which are not part of the normal fee */
  extraFees: string[];
  /** Lines that are not understood, in words */
  problems: string[];
};

/** What Yahoo puts behind the ticker, for each exchange name of Interactive Brokers. */
const YAHOO_SUFFIX: Record<string, string> = {
  AEB: ".AS",
  IBIS: ".DE",
  IBIS2: ".DE",
  FWB: ".F",
  FWB2: ".F",
  SWB: ".SG",
  SWB2: ".SG",
  SBF: ".PA",
  "ENEXT.BE": ".BR",
  BVL: ".LS",
  BVME: ".MI",
  "BVME.ETF": ".MI",
  BM: ".MC",
  EBS: ".SW",
  LSE: ".L",
  LSEETF: ".L",
  VSE: ".VI",
  SFB: ".ST",
  CPH: ".CO",
  OSE: ".OL",
  HEX: ".HE",
  NASDAQ: "",
  NYSE: "",
  ARCA: "",
  AMEX: "",
  BATS: "",
};

/** Exchanges to try if the file only has a currency, most likely one first. */
const SUFFIXES_BY_CURRENCY: Record<string, string[]> = {
  EUR: [".AS", ".DE", ".MI", ".PA", ".BR"],
  USD: ["", ".L", ".SW", ".AS"],
  GBP: [".L"],
  CHF: [".SW"],
};

type Row = (column: string) => string;

/** Throws if this is not a transaction history or activity statement in English. */
export function parseMexemCsv(text: string): MexemStatement {
  const sections = readSections(text);
  if (!sections.has("Statement")) {
    throw new Error("This is not a Mexem file in English. Export your transaction history as CSV, with English as the language.");
  }
  if (sections.has("Transaction History")) return readHistory(sections.get("Transaction History")!);
  if (!sections.has("Trades")) throw new Error("There are no trades in this file.");
  const rowsOf = (section: string) => sections.get(section) ?? [];
  const isShare = (row: Row) => row("Asset Category").startsWith("Stocks"); // ETFs are "Stocks" too

  const result: MexemStatement = {
    trades: [],
    listings: readListings(rowsOf("Financial Instrument Information").filter(isShare)),
    skipped: 0,
    otherChanges: [
      ...rowsOf("Corporate Actions").filter(isShare).map((r) => `${dayOf(r("Date/Time") || r("Report Date"))}: ${r("Description")}`),
      ...rowsOf("Transfers")
        .filter(isShare)
        .map((r) => `${dayOf(r("Date"))}: transfer ${r("Direction").toLowerCase()}, ${r("Qty") || r("Quantity")} ${r("Symbol")}`),
      ...rowsOf("Grant Activity")
        .filter((r) => isDate(dayOf(r("Report Date"))))
        .map((r) => `${dayOf(r("Report Date"))}: ${r("Description")}, ${r("Quantity")} ${r("Symbol")}`),
    ],
    extraFees: rowsOf("Transaction Fees")
      .filter(isShare)
      .map((r) => `${dayOf(r("Date/Time"))}: ${r("Description")}, ${r("Symbol")} ${r("Amount")} ${r("Currency")}`),
    problems: [],
  };

  const makeId = idMaker();
  for (const row of rowsOf("Trades")) {
    // An order can be followed by its parts ("Trade") and the lots it closed ("ClosedLot"). Those are not extra trades.
    if (row("DataDiscriminator") !== "Order") continue;
    if (row("Asset Category").startsWith("Forex")) {
      result.skipped++;
      continue;
    }
    const [ticker, currency, time] = [row("Symbol"), row("Currency"), row("Date/Time")];
    const date = dayOf(time);
    const [amount, unitPrice, commission] = [row("Quantity"), row("T. Price"), row("Comm/Fee") || "0"].map(toNumber);
    const problem = (reason: string) => result.problems.push(`${date} ${ticker}: ${reason}`);

    if (!isShare(row)) problem(`${row("Asset Category")} are not supported`);
    else if (row("Code").split(";").some((code) => code.trim() === "Ca")) {
      problem("this line cancels a trade. Leave out the original trade as well");
    } else if (!isDate(date) || !ticker || !currency || !(Math.abs(amount) > 0)) problem("date or quantity cannot be read");
    else if (!(unitPrice > 0)) problem("price cannot be read");
    else if (Number.isNaN(commission)) problem("fee cannot be read");
    else {
      result.trades.push({
        externalId: makeId(ticker, currency, date, amount, unitPrice),
        type: amount > 0 ? "BUY" : "SELL",
        date,
        ticker,
        quantity: Math.abs(amount),
        unitPrice,
        fee: commission === 0 ? 0 : -commission, // costs are below 0 in the statement
        currency,
      });
    }
  }
  return result;
}

/** The transaction history has one list with everything. The price is in the currency of the trade, the rest in your base currency. */
function readHistory(rows: Row[]): MexemStatement {
  const result: MexemStatement = { trades: [], listings: new Map(), skipped: 0, otherChanges: [], extraFees: [], problems: [] };
  const makeId = idMaker();
  for (const row of rows) {
    // A dash means empty.
    const cell = (column: string) => (row(column) === "-" ? "" : row(column));
    const [date, type, ticker, description] = [cell("Date"), cell("Transaction Type"), cell("Symbol"), cell("Description")];
    if (type !== "Buy" && type !== "Sell") {
      if (ticker && cell("Quantity") && !type.startsWith("Forex")) {
        result.otherChanges.push(`${date}: ${type}, ${cell("Quantity")} ${ticker} (${description})`);
      } else result.skipped++;
      continue;
    }

    const currency = cell("Price Currency");
    const [quantity, unitPrice, gross] = ["Quantity", "Price", "Gross Amount"].map((c) => Math.abs(toNumber(cell(c))));
    const [commission, rate, multiplier] = [
      toNumber(cell("Commission") || "0"),
      toNumber(cell("Exchange Rate") || "1"),
      toNumber(cell("Multiplier") || "1"),
    ];
    const problem = (reason: string) => result.problems.push(`${date} ${ticker}: ${reason}`);
    if (!isDate(date) || !ticker || !currency || !(quantity > 0)) problem("date or quantity cannot be read");
    else if (multiplier !== 1) problem("options and futures are not supported");
    else if (!(unitPrice > 0)) problem("price cannot be read");
    else if (Number.isNaN(commission) || !(rate > 0)) problem("fee cannot be read");
    // The fee is converted with this rate, so make sure that it is what we think it is.
    else if (!(Math.abs(quantity * unitPrice * rate - gross) <= gross * 0.01)) problem("quantity, price and amount do not fit together");
    else {
      const amount = type === "Buy" ? quantity : -quantity;
      result.trades.push({
        externalId: makeId(ticker, currency, date, amount, unitPrice),
        type: type === "Buy" ? "BUY" : "SELL",
        date,
        ticker,
        quantity,
        unitPrice,
        fee: commission === 0 ? 0 : Math.round((-commission / rate) * 1e4) / 1e4,
        currency,
      });
      if (cell("Transaction Fees")) result.extraFees.push(`${date}: ${ticker} ${cell("Transaction Fees")}`);
      const symbols = (SUFFIXES_BY_CURRENCY[currency] ?? []).map((suffix) => toYahooTicker(ticker) + suffix);
      const known = result.listings.get(ticker)?.symbols ?? [];
      result.listings.set(ticker, { symbols: [...new Set([...known, ...symbols])], isin: null, description });
    }
  }
  return result;
}

/**
 * Makes ids that are the same each time, and in both kinds of files. The history has no time, so that is left out.
 * Equal trades on one day get a number, so that all of them are imported.
 */
function idMaker() {
  const seen = new Map<string, number>();
  return (...parts: (string | number)[]) => {
    const id = ["ibkr", ...parts].join(":");
    const count = (seen.get(id) ?? 0) + 1;
    seen.set(id, count);
    return count > 1 ? `${id}#${count}` : id;
  };
}

/** All data lines by section. A section can have several headers, each for the lines below it. */
function readSections(text: string) {
  const sections = new Map<string, Row[]>();
  const headers = new Map<string, string[]>();
  for (const [section, kind, ...cells] of parseCsv(text)) {
    if (kind === "Header") {
      headers.set(section, cells.map((c) => c.trim()));
      if (!sections.has(section)) sections.set(section, []);
    } else if (kind === "Data") {
      const header = headers.get(section) ?? [];
      sections.get(section)?.push((column) => (cells[header.indexOf(column)] ?? "").trim());
    }
  }
  return sections;
}

function readListings(rows: Row[]) {
  const listings = new Map<string, Listing>();
  for (const row of rows) {
    const suffix = YAHOO_SUFFIX[row("Listing Exch")];
    // After a change of ticker, this column has both the new and the old one.
    const tickers = row("Symbol").split(",").map((t) => t.trim());
    const symbols =
      suffix == null ? [] : [...tickers, row("Underlying")].filter(Boolean).map((t) => toYahooTicker(t) + suffix);
    const isin = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(row("Security ID")) ? row("Security ID") : null;
    for (const ticker of tickers) {
      const known = listings.get(ticker);
      listings.set(ticker, {
        symbols: [...new Set([...(known?.symbols ?? []), ...symbols])],
        isin: known?.isin ?? isin,
      });
    }
  }
  return listings;
}

/** Interactive Brokers sometimes adds a small letter for the exchange (EXV1d), and writes BRK B for BRK-B. */
const toYahooTicker = (ticker: string) => ticker.replace(/(?<=[A-Z0-9])[a-z]$/, "").replace(" ", "-");

/** "2025-01-15, 11:20:05" → "2025-01-15" */
const dayOf = (time: string) => time.slice(0, 10);

/** Always a decimal point. Large numbers can have commas: 1,234.5 */
function toNumber(text: string) {
  return /^-?(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?(e[+-]?\d+)?$/i.test(text) && /\d/.test(text) ? Number(text.replaceAll(",", "")) : NaN;
}

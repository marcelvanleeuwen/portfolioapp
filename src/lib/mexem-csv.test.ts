import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMexemCsv } from "./mexem-csv.ts";

const START = "Statement,Header,Field Name,Field Value\nStatement,Data,Title,Activity Statement";
const TRADES =
  "Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code";
const INFO =
  "Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code";
const statement = (...lines: string[]) => parseMexemCsv([START, ...lines].join("\n"));

test("reads orders, and leaves out their parts and the totals", () => {
  const { trades, problems, skipped } = statement(
    TRADES,
    'Trades,Data,Order,Stocks,EUR,VWCE,"2025-01-15, 11:20:05","1,000",134.2,134.5,-134200,-3,134203,0,0,O',
    'Trades,Data,Trade,Stocks,EUR,VWCE,"2025-01-15, 11:20:05",600,134.2,134.5,-80520,-2,80522,0,0,O',
    'Trades,Data,Order,Stocks,EUR,VWCE,"2025-03-15, 11:20:05",-5.5,140,140,770,-1.25,-740,30,0,C;P',
    'Trades,Data,ClosedLot,Stocks,EUR,VWCE,"2025-01-15, 11:20:05",5.5,134.2,,,,740,30,,LT',
    "Trades,SubTotal,,Stocks,EUR,VWCE,,994.5,,,-133430,-4.25,133463,30,0,",
    "Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,,Proceeds,Comm in EUR,,,MTM in EUR,Code",
    'Trades,Data,Order,Forex,USD,EUR.USD,"2025-01-14, 10:00:00",100,1.03,,-103,-2,,,0,',
  );
  assert.deepEqual(problems, []);
  assert.equal(skipped, 1);
  assert.deepEqual(trades, [
    { externalId: "ibkr:VWCE:EUR:2025-01-15:1000:134.2", type: "BUY", date: "2025-01-15", ticker: "VWCE", quantity: 1000, unitPrice: 134.2, fee: 3, currency: "EUR" },
    { externalId: "ibkr:VWCE:EUR:2025-03-15:-5.5:140", type: "SELL", date: "2025-03-15", ticker: "VWCE", quantity: 5.5, unitPrice: 140, fee: 1.25, currency: "EUR" },
  ]);
});

test("equal orders on one day are both kept, with ids that stay the same", () => {
  const line = 'Trades,Data,Order,Stocks,EUR,VWCE,"2025-01-15, 11:20:05",1,134.2,134.5,-134.2,-3,137.2,0,0,O';
  const ids = () => statement(TRADES, line, line).trades.map((t) => t.externalId);
  assert.equal(new Set(ids()).size, 2);
  assert.deepEqual(ids(), ids());
});

test("finds the Yahoo symbols and ISIN", () => {
  const { listings } = statement(
    TRADES,
    INFO,
    "Financial Instrument Information,Data,Stocks,VWCE,VANG FTSE AW USDA,1,IE00BK5BQT80,VWCE,IBIS2,1,ETF,",
    "Financial Instrument Information,Data,Stocks,EXV1d,ISHR STOXX EUR 600 BANKS DE,2,DE000A0F5UJ7,,IBIS,1,ETF,",
    "Financial Instrument Information,Data,Stocks,SPYL,SPDR S&P 500 UCITS ETF ACC,3,IE000XZSV718,SPYL,IBIS2,1,ETF,",
    "Financial Instrument Information,Data,Stocks,SPYL,SPDR S&P 500 UCITS ETF ACC,4,IE000XZSV718,SPYL,EBS,1,ETF,",
    'Financial Instrument Information,Data,Stocks,"NEW, OLD",SOME ETF,5,IE00B4L5Y983,NEW,AEB,1,ETF,',
    "Financial Instrument Information,Data,Stocks,XYZ,SOME ETF,6,,XYZ,ELSEWHERE,1,ETF,",
    "Financial Instrument Information,Data,Stocks,VTI,VANGUARD TOTAL STOCK MKT,7,US9229087690,VTI,ARCA,1,ETF,",
  );
  assert.deepEqual(Object.fromEntries(listings), {
    VWCE: { symbols: ["VWCE.DE"], isin: "IE00BK5BQT80" },
    EXV1d: { symbols: ["EXV1.DE"], isin: "DE000A0F5UJ7" },
    SPYL: { symbols: ["SPYL.DE", "SPYL.SW"], isin: "IE000XZSV718" },
    NEW: { symbols: ["NEW.AS", "OLD.AS"], isin: "IE00B4L5Y983" },
    OLD: { symbols: ["NEW.AS", "OLD.AS"], isin: "IE00B4L5Y983" },
    XYZ: { symbols: [], isin: null },
    VTI: { symbols: ["VTI"], isin: "US9229087690" },
  });
});

test("reports what it does not import", () => {
  const result = statement(
    TRADES,
    'Trades,Data,Order,Equity and Index Options,USD,SPY 31MAR25 570 C,"2025-03-27, 10:30:15",1,1.22,2,-122,-1,123,0,87,O',
    'Trades,Data,Order,Stocks,EUR,VWCE,"2025-01-15, 11:20:05",-1,134.2,134.5,134.2,3,0,0,0,Ca',
    'Trades,Data,Order,Stocks,EUR,VWCE,"2025-02-31, 11:20:05",1,134.2,134.5,-134.2,-3,0,0,0,O',
    'Trades,Data,Order,Stocks,EUR,VWCE,"2025-01-15, 11:20:05",1,,134.5,-134.2,-3,0,0,0,O',
    "Corporate Actions,Header,Asset Category,Currency,Report Date,Date/Time,Description,Quantity,Proceeds,Value,Realized P/L,Code",
    'Corporate Actions,Data,Stocks,USD,2023-09-15,"2023-09-15, 13:27:45",ABC Split 10 for 1,225,0,0,0,',
    "Corporate Actions,Data,Total,,,,,,0,0,0,",
  );
  assert.equal(result.trades.length, 0);
  assert.equal(result.problems.length, 4);
  assert.deepEqual(result.otherChanges, ["2023-09-15: ABC Split 10 for 1"]);
});

test("refuses other files", () => {
  assert.throws(() => parseMexemCsv("a,b\n1,2"), /not a Mexem/);
  assert.throws(() => parseMexemCsv(""), /not a Mexem/);
});

const HISTORY =
  "Transaction History,Header,Date,Account,Description,Transaction Type,Symbol,Quantity,Price,Price Currency,Gross Amount ,Commission,Net Amount,Sub Type,Exchange Rate,Transaction Fees,Multiplier";

test("reads the transaction history, with fees converted to the currency of the trade", () => {
  const result = statement(
    HISTORY,
    "Transaction History,Data,2026-03-05,U***1,FX Translations P&L,Adjustment,-,-,-,-,-0.66,-,-0.66,-,1.0,-,1.0",
    "Transaction History,Data,2026-03-04,U***1,ISHARES CORE MSCI WORLD,Sell,IWDA,-1.0,120,EUR,132,-1.98,130.02,-,1.1,-,1.0",
    "Transaction History,Data,2026-03-03,U***1,ISHARES CORE MSCI WORLD,Buy,IWDA,2.0,100.005,EUR,-220,-2.2,-222.2,-,1.1,-,1.0",
    "Transaction History,Data,2026-03-02,U***1,Electronic Fund Transfer,Deposit,-,-,-,-,110,-,110,-,1.1,-,1.0",
  );
  assert.deepEqual([result.problems, result.otherChanges, result.skipped], [[], [], 2]);
  assert.deepEqual(result.trades, [
    { externalId: "ibkr:IWDA:EUR:2026-03-04:-1:120", type: "SELL", date: "2026-03-04", ticker: "IWDA", quantity: 1, unitPrice: 120, fee: 1.8, currency: "EUR" },
    { externalId: "ibkr:IWDA:EUR:2026-03-03:2:100.005", type: "BUY", date: "2026-03-03", ticker: "IWDA", quantity: 2, unitPrice: 100.005, fee: 2, currency: "EUR" },
  ]);
  assert.equal(result.listings.get("IWDA")?.symbols[0], "IWDA.AS");
});

test("does not trust a history line if the amounts do not fit", () => {
  const { trades, problems } = statement(
    HISTORY,
    "Transaction History,Data,2026-03-03,U***1,SOME ETF,Buy,ABC,2.0,100,EUR,-200,-2.2,-202.2,-,1.1,-,1.0",
    "Transaction History,Data,2026-03-03,U***1,SOME OPTION,Buy,ABC C,1.0,1,USD,-100,-1,-101,-,1.0,-,100.0",
  );
  assert.deepEqual([trades.length, problems.length], [0, 2]);
});

test("says so if there are no trades", () => {
  assert.throws(() => statement(), /no trades/);
});

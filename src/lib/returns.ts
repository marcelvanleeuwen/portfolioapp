// Pure math for the result of your own position per calendar year, no database.
// Result = value at the end - value at the start - what went in (buys, starting amounts) + what came out (sells).
// Fees are in the result.
// Return is the time-weighted return, without fees: one chain over all years, cut at every buy, sell and year
// end, each piece measured with the price at its end. Buying or selling more does not change it: it shows how
// the investment did while you held it.

import { calculatePosition, replacedByStart, type TradeInput } from "./holdings.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const EPSILON = 1e-9;

export type YearReturn = {
  year: number;
  /** True for this year: counted up to today, with the current price */
  current: boolean;
  startValue: number | null;
  endValue: number | null;
  /** What went in minus what came out during the year */
  netFlow: number;
  result: number | null;
  returnPct: number | null;
};

const yearOf = (date: Date) => date.getUTCFullYear();
const startOfYear = (year: number) => Date.UTC(year, 0, 1);

/** What still counts: not replaced by a later starting amount. */
function countedTrades(trades: TradeInput[]) {
  const replaced = replacedByStart(trades);
  return trades.filter((t) => !replaced.has(t));
}

/** Units held at the end of a day (a time in ms), in all accounts. */
function quantityAt(trades: TradeInput[], endMs: number) {
  const q = calculatePosition(trades.filter((t) => t.date.getTime() < endMs)).quantity;
  return q > EPSILON ? q : 0;
}

/** Money that went into the position (positive) or came out of it (negative). A reward cost nothing. */
function flowOf(t: TradeInput) {
  if (t.type === "SELL") return -(t.quantity * t.unitPrice - t.fee);
  if (t.type === "REWARD") return t.fee;
  return t.quantity * t.unitPrice + t.fee;
}

/** A position worth less than this (a cent) counts as empty. */
const DUST = 0.01;
/**
 * What is left after a sale counts as empty (a crumb, not holding) when it is worth less than 1 % of what was
 * there before the sale, and less than 10 in the currency of the investment. It stays a crumb in later years.
 */
const CRUMB_PART = 0.01;
const CRUMB_MAX = 10;

/**
 * The buys and sells of one day in the order they are counted. Only the date is known, not the time, so:
 * rewards first (they come from what was already held), then sells that the units of the start of the day
 * cover, then buys and starting amounts, then the other sells.
 */
function orderOfDay(trades: TradeInput[], quantityAtStart: number) {
  const rewards = trades.filter((t) => t.type === "REWARD");
  let quantity = quantityAtStart + rewards.reduce((sum, t) => sum + t.quantity, 0);
  const early: TradeInput[] = [];
  const late: TradeInput[] = [];
  for (const t of trades.filter((t) => t.type === "SELL")) {
    if (t.quantity <= quantity + EPSILON) {
      early.push(t);
      quantity -= t.quantity;
    } else {
      late.push(t);
    }
  }
  return [...rewards, ...early, ...trades.filter((t) => t.type === "BUY" || t.type === "START"), ...late];
}

/**
 * The time-weighted return of each year, in one chain over all years, so that a crumb stays a crumb after
 * the new year. Each piece grows by value at its end / value at its start, both at the same moment's price:
 * the price of the buy or sell that ends it, or the price at the end of the year. Rewards add units without
 * money, so they show as growth. A year is null if nothing was held, or if a price it needs is missing.
 */
function timeWeightedReturns(kept: TradeInput[], years: number[], yearEndPrice: (year: number) => number | null) {
  const returns = new Map<number, number | null>();
  let quantity = 0;
  /** Value at the start of the running piece; 0 when nothing (or only a crumb) is held, null when unknown. */
  let capital: number | null = 0;
  for (const year of years) {
    let growth = 1;
    let held = false;
    let known = capital != null;
    const inYear = kept.filter((t) => yearOf(t.date) === year);
    for (const [, trades] of [...Map.groupBy(inYear, (t) => t.date.getTime())].sort(([a], [b]) => a - b)) {
      for (const t of orderOfDay(trades, quantity)) {
        if (t.type === "REWARD" || !(t.unitPrice > 0)) {
          quantity += t.type === "SELL" ? -Math.min(t.quantity, quantity) : t.quantity;
          continue;
        }
        const before = quantity * t.unitPrice;
        if (capital == null) known = false;
        else if (capital > 0) {
          growth *= before / capital;
          held = true;
        }
        quantity = t.type === "SELL" ? Math.max(0, quantity - t.quantity) : quantity + t.quantity;
        const after = quantity * t.unitPrice;
        const crumb = t.type === "SELL" ? Math.min(CRUMB_PART * before, CRUMB_MAX) : 0;
        capital = after < Math.max(DUST, crumb) ? 0 : after;
      }
    }
    if (quantity < EPSILON) {
      quantity = 0;
      if (capital == null) capital = 0; // nothing left: the next buy starts a new chain
    }
    const price = yearEndPrice(year);
    if (capital == null || capital > 0) {
      if (price == null) {
        known = false;
        capital = null;
      } else if (capital == null) {
        // This year could not be measured, but from this price on the next year can.
        known = false;
        capital = quantity * price >= DUST ? quantity * price : 0;
      } else {
        growth *= (quantity * price) / capital;
        held = true;
        capital = quantity * price >= DUST ? quantity * price : 0;
      }
    }
    returns.set(year, known && held && Number.isFinite(growth) ? growth - 1 : null);
  }
  return returns;
}

/** The years before this one whose last price is needed: the ones that ended with units held. */
export function yearsNeedingClose(trades: TradeInput[], today: Date): number[] {
  const kept = countedTrades(trades);
  if (kept.length === 0) return [];
  const first = Math.min(...kept.map((t) => yearOf(t.date)));
  const years: number[] = [];
  for (let y = first; y < yearOf(today); y++) if (quantityAt(kept, startOfYear(y + 1)) > 0) years.push(y);
  return years;
}

/**
 * The result per year, newest first, from the year of the first transaction that still counts up to today.
 * Prices, fees and amounts are in the currency of the investment. A value is null when its price is not known.
 */
export function yearlyReturns(
  trades: TradeInput[],
  closes: Map<number, number>,
  currentPrice: number | null,
  today: Date,
): YearReturn[] {
  const thisYear = yearOf(today);
  // Transactions after today (not possible in the form) are left out.
  const kept = countedTrades(trades).filter((t) => t.date.getTime() < today.getTime() + DAY_MS);
  if (kept.length === 0) return [];
  const first = Math.min(...kept.map((t) => yearOf(t.date)));
  const years = Array.from({ length: thisYear - first + 1 }, (_, i) => first + i);
  const yearEndPrice = (year: number) => (year === thisYear ? currentPrice : (closes.get(year) ?? null));
  const returns = timeWeightedReturns(kept, years, yearEndPrice);
  const rows: YearReturn[] = [];

  for (const year of years) {
    const current = year === thisYear;
    const from = startOfYear(year);
    const to = current ? today.getTime() + DAY_MS : startOfYear(year + 1);
    const inYear = kept.filter((t) => t.date.getTime() >= from && t.date.getTime() < to);
    const startQuantity = quantityAt(kept, from);
    const endQuantity = quantityAt(kept, to);
    if (startQuantity === 0 && endQuantity === 0 && inYear.length === 0) continue;

    const value = (quantity: number, price: number | null | undefined) =>
      quantity === 0 ? 0 : price != null ? quantity * price : null;
    const startValue = value(startQuantity, closes.get(year - 1));
    const endValue = value(endQuantity, yearEndPrice(year));
    const netFlow = inYear.reduce((sum, t) => sum + flowOf(t), 0);
    const result = startValue != null && endValue != null ? endValue - startValue - netFlow : null;
    rows.push({ year, current, startValue, endValue, netFlow, result, returnPct: returns.get(year) ?? null });
  }
  return rows.reverse();
}

import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import YahooFinance from "yahoo-finance2";
import type { AssetType } from "./asset-types";
import { getDailyClose, getPrice, getTickers, lookupCoin, searchCoins } from "./bitvavo";
import { db } from "./db";
import { assetTable, fxRateTable, quoteTable, yearCloseTable } from "./schema";

// ETFs: Yahoo Finance, the same free source Ghostfolio uses by default.
// Coins: only Bitvavo. Exchange rates between normal currencies: Yahoo.
// Prices are cached in the database so pages stay fast and the sources are not hit on every visit.

const TIMEOUT_MS = 8000;

const yf = new YahooFinance({
  suppressNotices: ["yahooSurvey"],
  // Without a limit, a page keeps loading for as long as Yahoo does not answer.
  fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) }),
});

const QUOTE_TTL_MS = 15 * 60 * 1000;
const FX_TTL_MS = 60 * 60 * 1000;
/** After a failed attempt, wait this long. Otherwise every page is slow while a source is down. */
const RETRY_MS = 60 * 1000;

/** When a price (by asset id) or rate (by pair) last could not be fetched */
const failedAt = new Map<string, number>();
const failedRecently = (key: string) => Date.now() - (failedAt.get(key) ?? 0) < RETRY_MS;

export const BASE_CURRENCY = (process.env.BASE_CURRENCY ?? "EUR").toUpperCase();

/** London prices are often quoted in pence (GBp / GBX). Convert to pounds. */
function normalizePrice(price: number, currency: string) {
  if (currency === "GBp" || currency === "GBX") return { price: price / 100, currency: "GBP" };
  return { price, currency: currency.toUpperCase() };
}

export type SearchResult = {
  symbol: string;
  name: string;
  /** ETFs only */
  exchange?: string | null;
  /** Coins only */
  price?: { eur: number; usd: number | null };
};

/** Search ETFs by ticker, name or ISIN, or coins by ticker or name. */
export async function searchAssets(query: string, type: AssetType): Promise<SearchResult[]> {
  if (type === "CRYPTO") {
    // Bitvavo only has euro prices, so convert them to dollars.
    const [coins, usdRate] = await Promise.all([searchCoins(query), getFxRate("EUR", "USD")]);
    return coins.map(({ symbol, name, price }) => ({ symbol, name, price: { eur: price, usd: usdRate && price * usdRate } }));
  }

  const result = await yf.search(query, { quotesCount: 15, newsCount: 0 });
  const found = result.quotes
    .filter((q) => "symbol" in q && "quoteType" in q && q.quoteType === "ETF")
    .map((q) => q as { symbol: string; longname?: string; shortname?: string; exchDisp?: string; exchange?: string });
  return found.map((q) => ({
    symbol: q.symbol,
    name: q.longname ?? q.shortname ?? q.symbol,
    exchange: q.exchDisp ?? q.exchange ?? null,
  }));
}

/** Fetch details needed to store a new asset. Throws if the symbol is not of this type. */
export async function lookupAsset(symbol: string, type: AssetType) {
  if (type === "CRYPTO") {
    const coin = await lookupCoin(symbol);
    if (!coin) throw new Error(`${symbol} is not a coin on Bitvavo`);
    return { ...coin, exchange: null };
  }
  const q = await yf.quote(symbol);
  if (!q || q.quoteType !== "ETF") throw new Error(`${symbol} is not of type ${type}`);
  return describeQuote(q);
}

type YahooQuote = Awaited<ReturnType<typeof yf.quote>>;

function describeQuote(q: YahooQuote) {
  const { price, currency } = normalizePrice(q.regularMarketPrice ?? 0, q.currency ?? "EUR");
  return {
    symbol: q.symbol,
    name: q.longName ?? q.shortName ?? q.symbol,
    currency,
    exchange: q.fullExchangeName ?? q.exchange ?? null,
    price,
    marketTime: q.regularMarketTime ?? null,
  };
}

/** The one with the most words in common, or else undefined. Brokers shorten words: "VANG" is Vanguard. */
function bestName(options: YahooQuote[], description: string) {
  const wordsOf = (text: string) => text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  const scored = options.map((option) => {
    const names = wordsOf(option.longName ?? option.shortName ?? "");
    const score = wordsOf(description).filter((w) => names.some((n) => n.startsWith(w) || w.startsWith(n))).length;
    return { option, score };
  });
  const best = Math.max(0, ...scored.map((s) => s.score));
  return best > 0 ? scored.find((s) => s.score === best)!.option : undefined;
}

export type EtfToFind = { key: string; symbols: string[]; isin: string | null; currency: string; description?: string };

/**
 * Finds ETFs by their possible Yahoo symbols, or else by ISIN. The currency must be the same, because one ETF can be
 * listed in several. With a description, the symbols are guesses and the name that fits best wins. What is not found, or is not an ETF, is left out. Throws if Yahoo cannot be reached.
 */
export async function findEtfs(wanted: EtfToFind[]) {
  const found = new Map<string, ReturnType<typeof describeQuote>>();
  const quote = async (symbols: string[]) => (symbols.length > 0 ? await yf.quote([...new Set(symbols)]) : []);

  const bySymbol = await quote(wanted.flatMap((w) => w.symbols));
  for (const { key, symbols, isin, currency, description } of wanted) {
    const matches = (quotes: typeof bySymbol, own: string[]) =>
      own
        .map((symbol) => quotes.find((q) => q.symbol === symbol))
        .filter((q) => q != null)
        .filter((q) => describeQuote(q).currency === currency);
    let options = matches(bySymbol, symbols);
    if (options.length === 0 && isin) {
      const { quotes } = await yf.search(isin, { quotesCount: 15, newsCount: 0 });
      const listed = quotes.flatMap((q) => ("symbol" in q && typeof q.symbol === "string" ? [q.symbol] : []));
      options = matches(await quote(listed), listed);
    }
    // Look at the best name first: a share must not turn into an ETF with the same ticker elsewhere.
    const best = description == null ? options : [bestName(options, description)];
    const etf = best.find((q) => q?.quoteType === "ETF");
    if (etf) found.set(key, describeQuote(etf));
  }
  return found;
}

/** Make sure every asset has a fresh price. Failures keep the last known price. */
export async function refreshQuotes(assetIds: string[]) {
  if (assetIds.length === 0) return;
  const assets = await db
    .select({
      id: assetTable.id,
      symbol: assetTable.symbol,
      currency: assetTable.currency,
      type: assetTable.type,
      fetchedAt: quoteTable.fetchedAt,
    })
    .from(assetTable)
    .leftJoin(quoteTable, eq(quoteTable.assetId, assetTable.id))
    .where(inArray(assetTable.id, assetIds));
  const isStale = (fetchedAt: Date | null) => !fetchedAt || Date.now() - fetchedAt.getTime() > QUOTE_TTL_MS;
  const stale = assets.filter((a) => isStale(a.fetchedAt) && !failedRecently(a.id));
  if (stale.length === 0) return;

  const saved = await Promise.all([
    refreshCoins(stale.filter((a) => a.type === "CRYPTO")),
    refreshFromYahoo(stale.filter((a) => a.type !== "CRYPTO")),
  ]);
  for (const a of stale) if (!saved.flat().includes(a.id)) failedAt.set(a.id, Date.now());
}

// Both return the ids of the assets that got a new price.
type StaleAsset = { id: string; symbol: string; currency: string };

async function refreshCoins(coins: StaleAsset[]) {
  const saved: string[] = [];
  if (coins.length === 0) return saved;
  try {
    const tickers = await getTickers();
    for (const coin of coins) {
      const ticker = tickers.get(coin.symbol);
      if (!ticker) continue;
      const { price, marketTime } = ticker;
      await saveQuote(coin.id, { price, currency: coin.currency, marketTime, fetchedAt: new Date() });
      saved.push(coin.id);
    }
  } catch (error) {
    console.error("Could not refresh coin prices", error);
  }
  return saved;
}

async function refreshFromYahoo(assets: StaleAsset[]) {
  const saved: string[] = [];
  if (assets.length === 0) return saved;
  try {
    const quotes = await yf.quote(assets.map((a) => a.symbol));
    for (const q of quotes) {
      const asset = assets.find((a) => a.symbol === q.symbol);
      if (!asset || q.regularMarketPrice == null) continue;
      const { price, currency } = normalizePrice(q.regularMarketPrice, q.currency ?? asset.currency);
      await saveQuote(asset.id, { price, currency, marketTime: q.regularMarketTime ?? null, fetchedAt: new Date() });
      saved.push(asset.id);
    }
  } catch (error) {
    console.error("Could not refresh quotes", error);
  }
  return saved;
}

async function saveQuote(assetId: string, data: { price: number; currency: string; marketTime: Date | null; fetchedAt: Date }) {
  await db
    .insert(quoteTable)
    .values({ assetId, ...data })
    .onConflictDoUpdate({ target: quoteTable.assetId, set: data });
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** How long after the end of a year (UTC) its last price is final */
const YEAR_SETTLED_MS = 3 * 60 * 60 * 1000;

/** The rate at the end of a day, or of the last day before it that had one. Null if it cannot be found. */
export async function getDailyRate(from: string, to: string, date: Date): Promise<number | null> {
  if (from === to) return 1;
  if (from === "USDC") return getDailyClose(`${from}-${to}`, date);
  // Bitvavo does not trade these. They follow the dollar, so use the dollar rate.
  const symbol = `${["USDT", "USDG"].includes(from) ? "USD" : from}${to}=X`;
  return (await yahooDailyClose(symbol, date))?.close ?? null;
}

/** The close of a day on Yahoo, or of the last day in the week before it that had one. Null if there is none. */
async function yahooDailyClose(symbol: string, date: Date): Promise<{ close: number; currency: string | null } | null> {
  const day = date.getTime();
  try {
    const { meta, quotes } = await yf.chart(symbol, {
      period1: new Date(day - 7 * DAY_MS), // currencies and exchanges are closed at the weekend
      period2: new Date(day + DAY_MS),
      interval: "1d",
    });
    // Yahoo dates currency days from midnight in London, which can be 23:00 UTC the day before.
    const known = quotes.filter((q) => q.close && q.date.getTime() + 2 * 60 * 60 * 1000 < day + DAY_MS);
    const close = known.at(-1)?.close;
    return close ? { close, currency: meta.currency ?? null } : null;
  } catch (error) {
    console.error(`Could not fetch the ${symbol} close`, error);
    return null;
  }
}

/**
 * The last price of each of these years, in the currency of the asset. Years that are over do not change,
 * so a price is fetched once and then read from the database. A year whose price cannot be found is left out.
 * To correct a wrong price: delete its row from "YearClose", it is then fetched again.
 */
export async function getYearCloses(
  asset: { id: string; type: AssetType; symbol: string; currency: string },
  years: number[],
): Promise<Map<number, number>> {
  if (years.length === 0) return new Map();
  const saved = await db
    .select()
    .from(yearCloseTable)
    .where(and(eq(yearCloseTable.assetId, asset.id), inArray(yearCloseTable.year, years)));
  const closes = new Map(saved.filter((r) => r.currency === asset.currency).map((r) => [r.year, r.close]));
  const key = (year: number) => `year-close:${asset.id}:${year}`;
  // Only years that are over in UTC too, with some margin: before that the last day's candle is still running.
  // A year that could not be found is tried again a day later (a coin that was not on Bitvavo yet stays missing).
  const missing = years.filter(
    (y) => !closes.has(y) && Date.now() >= Date.UTC(y + 1, 0, 1) + YEAR_SETTLED_MS && Date.now() - (failedAt.get(key(y)) ?? 0) >= DAY_MS,
  );
  if (missing.length === 0) return closes;

  const found = await Promise.all(
    missing.map(async (year) => {
      const lastDay = new Date(Date.UTC(year, 11, 31));
      if (asset.type === "CRYPTO") return { year, close: await getDailyClose(asset.symbol, lastDay), currency: asset.currency };
      const quote = await yahooDailyClose(asset.symbol, lastDay);
      if (!quote) return { year, close: null, currency: asset.currency };
      const { price, currency } = normalizePrice(quote.close, quote.currency ?? asset.currency);
      return { year, close: price, currency };
    }),
  );
  const usable = found.filter((f): f is { year: number; close: number; currency: string } => f.close != null && f.currency === asset.currency);
  for (const f of found) if (!usable.some((u) => u.year === f.year)) failedAt.set(key(f.year), Date.now());
  if (usable.length > 0) {
    await db
      .insert(yearCloseTable)
      .values(usable.map((f) => ({ assetId: asset.id, ...f })))
      // Replaces a row in another currency, which is not used.
      .onConflictDoUpdate({
        target: [yearCloseTable.assetId, yearCloseTable.year],
        set: { close: sql`excluded.close`, currency: sql`excluded.currency` },
      });
  }
  for (const f of usable) closes.set(f.year, f.close);
  return closes;
}

/**
 * The current price of an investment in each currency it can be paid with, as a suggestion in the form.
 * Uses the cached current rates; a currency without a rate is left out.
 */
export async function pricesIn(price: number | null, currency: string, currencies: string[]): Promise<Record<string, number>> {
  if (!price) return {};
  const rates = await Promise.all(currencies.map(async (c) => [c, await getFxRate(c, currency).catch(() => null)] as const));
  return Object.fromEntries(rates.flatMap(([c, rate]) => (rate ? [[c, price / rate]] : [])));
}

/** Rates being fetched right now, so that two requests for the same pair share one fetch. */
const fetching = new Map<string, Promise<number | null>>();

/** How many units of `to` you get for 1 unit of `from`. */
export async function getFxRate(from: string, to: string = BASE_CURRENCY): Promise<number | null> {
  // Bitvavo trades USDC only against the euro. The other stablecoins follow the dollar, so use the dollar rate.
  const source = from === "USDC" && to === "EUR" ? from : ["USDC", "USDT", "USDG"].includes(from) ? "USD" : from;
  if (source === to) return 1;
  const pair = `${source}${to}`;
  const running = fetching.get(pair);
  if (running) return running;
  const rate = fetchFxRate(pair, () => (source === "USDC" ? getPrice(`${source}-${to}`) : yahooRate(pair)));
  fetching.set(pair, rate);
  try {
    return await rate;
  } finally {
    fetching.delete(pair);
  }
}

async function yahooRate(pair: string) {
  const q = await yf.quote(`${pair}=X`);
  const rate = q?.regularMarketPrice;
  if (rate == null) throw new Error("No rate in the answer");
  return rate;
}

/** The cached rate if it is recent, otherwise a new one that is then cached. */
async function fetchFxRate(pair: string, fetchRate: () => Promise<number>): Promise<number | null> {
  const [cached] = await db.select().from(fxRateTable).where(eq(fxRateTable.pair, pair));
  if (cached && Date.now() - cached.fetchedAt.getTime() < FX_TTL_MS) return cached.rate;
  if (failedRecently(pair)) return cached?.rate ?? null;

  try {
    const rate = await fetchRate();
    const data = { rate, fetchedAt: new Date() };
    await db.insert(fxRateTable).values({ pair, ...data }).onConflictDoUpdate({ target: fxRateTable.pair, set: data });
    return rate;
  } catch (error) {
    failedAt.set(pair, Date.now());
    console.error(`Could not fetch exchange rate ${pair}`, error);
    return cached?.rate ?? null;
  }
}

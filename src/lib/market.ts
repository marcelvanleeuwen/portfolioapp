import "server-only";
import { eq, inArray } from "drizzle-orm";
import YahooFinance from "yahoo-finance2";
import type { AssetType } from "./asset-types";
import { db } from "./db";
import { assetTable, fxRateTable, quoteTable } from "./schema";

// Market data from Yahoo Finance, the same free source Ghostfolio uses by default.
// Prices are cached in the database so pages stay fast and Yahoo is not hit on every visit.

const yf = new YahooFinance({ suppressNotices: ["yahooSurvey"] });

const QUOTE_TTL_MS = 15 * 60 * 1000;
const FX_TTL_MS = 60 * 60 * 1000;

export const BASE_CURRENCY = (process.env.BASE_CURRENCY ?? "EUR").toUpperCase();

/** London prices are often quoted in pence (GBp / GBX). Convert to pounds. */
export function normalizePrice(price: number, currency: string) {
  if (currency === "GBp" || currency === "GBX") return { price: price / 100, currency: "GBP" };
  return { price, currency: currency.toUpperCase() };
}

export type SearchResult = { symbol: string; name: string; exchange: string | null; currency?: string };

const YAHOO_TYPES: Record<AssetType, string> = { ETF: "ETF", CRYPTO: "CRYPTOCURRENCY" };

/** Search ETFs by ticker, name or ISIN, or coins by ticker or name. */
export async function searchAssets(query: string, type: AssetType): Promise<SearchResult[]> {
  const result = await yf.search(query, { quotesCount: 15, newsCount: 0 });
  const found = result.quotes
    .filter((q) => "symbol" in q && "quoteType" in q && q.quoteType === YAHOO_TYPES[type])
    .map((q) => q as { symbol: string; longname?: string; shortname?: string; exchDisp?: string; exchange?: string });
  if (type === "CRYPTO") return findCoins(found.map((q) => q.symbol));

  return found.map((q) => ({
    symbol: q.symbol,
    name: q.longname ?? q.shortname ?? q.symbol,
    exchange: q.exchDisp ?? q.exchange ?? null,
  }));
}

/** Yahoo lists a coin once per currency, e.g. BTC-USD. Offer each coin once: in our own currency, or else in USD. */
async function findCoins(symbols: string[]): Promise<SearchResult[]> {
  const coins = [...new Set(symbols.map((s) => s.slice(0, s.lastIndexOf("-"))))];
  if (coins.length === 0) return [];
  const currencies = [...new Set([BASE_CURRENCY, "USD"])];
  const quotes = await yf.quote(coins.flatMap((coin) => currencies.map((c) => `${coin}-${c}`)));
  return coins.flatMap((coin) => {
    const available = currencies.map((c) => quotes.find((q) => q.symbol === `${coin}-${c}` && q.regularMarketPrice));
    const q = available.find((x) => x !== undefined);
    if (!q) return [];
    const currency = q.currency ?? "USD";
    return [{ symbol: q.symbol, name: coinName(q.longName ?? q.shortName ?? coin, currency), exchange: null, currency }];
  });
}

/** Yahoo calls it "Bitcoin EUR" */
function coinName(name: string, currency: string) {
  return name.endsWith(` ${currency}`) ? name.slice(0, -currency.length - 1) : name;
}

/** Fetch details needed to store a new asset. Throws if the symbol is not of this type. */
export async function lookupAsset(symbol: string, type: AssetType) {
  const q = await yf.quote(symbol);
  if (!q || q.quoteType !== YAHOO_TYPES[type]) throw new Error(`${symbol} is not of type ${type}`);
  const { price, currency } = normalizePrice(q.regularMarketPrice ?? 0, q.currency ?? "EUR");
  const name = q.longName ?? q.shortName ?? q.symbol;
  return {
    symbol: q.symbol,
    name: type === "CRYPTO" ? coinName(name, currency) : name,
    currency,
    exchange: type === "CRYPTO" ? null : (q.fullExchangeName ?? q.exchange ?? null),
    price,
    marketTime: q.regularMarketTime ?? null,
  };
}

/** Make sure every asset has a fresh price. Failures keep the last known price. */
export async function refreshQuotes(assetIds: string[]) {
  if (assetIds.length === 0) return;
  const assets = await db
    .select({ id: assetTable.id, symbol: assetTable.symbol, currency: assetTable.currency, fetchedAt: quoteTable.fetchedAt })
    .from(assetTable)
    .leftJoin(quoteTable, eq(quoteTable.assetId, assetTable.id))
    .where(inArray(assetTable.id, assetIds));
  const stale = assets.filter((a) => !a.fetchedAt || Date.now() - a.fetchedAt.getTime() > QUOTE_TTL_MS);
  if (stale.length === 0) return;

  try {
    const quotes = await yf.quote(stale.map((a) => a.symbol));
    const now = new Date();
    for (const q of quotes) {
      const asset = stale.find((a) => a.symbol === q.symbol);
      if (!asset || q.regularMarketPrice == null) continue;
      const { price, currency } = normalizePrice(q.regularMarketPrice, q.currency ?? asset.currency);
      const data = { price, currency, marketTime: q.regularMarketTime ?? null, fetchedAt: now };
      await db
        .insert(quoteTable)
        .values({ assetId: asset.id, ...data })
        .onConflictDoUpdate({ target: quoteTable.assetId, set: data });
    }
  } catch (error) {
    console.error("Could not refresh quotes", error);
  }
}

/** How many units of `to` you get for 1 unit of `from`. */
export async function getFxRate(from: string, to: string = BASE_CURRENCY): Promise<number | null> {
  if (from === to) return 1;
  const pair = `${from}${to}`;
  const [cached] = await db.select().from(fxRateTable).where(eq(fxRateTable.pair, pair));
  if (cached && Date.now() - cached.fetchedAt.getTime() < FX_TTL_MS) return cached.rate;

  try {
    const q = await yf.quote(`${pair}=X`);
    const rate = q?.regularMarketPrice;
    if (rate == null) return cached?.rate ?? null;
    const data = { rate, fetchedAt: new Date() };
    await db.insert(fxRateTable).values({ pair, ...data }).onConflictDoUpdate({ target: fxRateTable.pair, set: data });
    return rate;
  } catch (error) {
    console.error(`Could not fetch exchange rate ${pair}`, error);
    return cached?.rate ?? null;
  }
}

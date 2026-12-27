import "server-only";
import YahooFinance from "yahoo-finance2";
import { db } from "./db";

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

export type SearchResult = {
  symbol: string;
  name: string;
  exchange: string;
  type: string;
};

/** Search ETFs by ticker, name or ISIN. */
export async function searchEtfs(query: string): Promise<SearchResult[]> {
  const result = await yf.search(query, { quotesCount: 15, newsCount: 0 });
  return result.quotes
    .filter((q) => "symbol" in q && "quoteType" in q && q.quoteType === "ETF")
    .map((q) => {
      const item = q as { symbol: string; longname?: string; shortname?: string; exchDisp?: string; exchange?: string };
      return {
        symbol: item.symbol,
        name: item.longname ?? item.shortname ?? item.symbol,
        exchange: item.exchDisp ?? item.exchange ?? "",
        type: "ETF",
      };
    });
}

/** Fetch details needed to store a new asset. Throws if the symbol is not an ETF. */
export async function lookupEtf(symbol: string) {
  const q = await yf.quote(symbol);
  if (!q || q.quoteType !== "ETF") throw new Error(`${symbol} is geen ETF`);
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

/** Make sure every asset has a fresh price. Failures keep the last known price. */
export async function refreshQuotes(assetIds: string[]) {
  if (assetIds.length === 0) return;
  const assets = await db.asset.findMany({ where: { id: { in: assetIds } }, include: { quote: true } });
  const stale = assets.filter((a) => !a.quote || Date.now() - a.quote.fetchedAt.getTime() > QUOTE_TTL_MS);
  if (stale.length === 0) return;

  try {
    const quotes = await yf.quote(stale.map((a) => a.symbol));
    const now = new Date();
    for (const q of quotes) {
      const asset = stale.find((a) => a.symbol === q.symbol);
      if (!asset || q.regularMarketPrice == null) continue;
      const { price, currency } = normalizePrice(q.regularMarketPrice, q.currency ?? asset.currency);
      const data = { price, currency, marketTime: q.regularMarketTime ?? null, fetchedAt: now };
      await db.quote.upsert({ where: { assetId: asset.id }, create: { assetId: asset.id, ...data }, update: data });
    }
  } catch (error) {
    console.error("Could not refresh quotes", error);
  }
}

/** How many units of `to` you get for 1 unit of `from`. */
export async function getFxRate(from: string, to: string = BASE_CURRENCY): Promise<number | null> {
  if (from === to) return 1;
  const pair = `${from}${to}`;
  const cached = await db.fxRate.findUnique({ where: { pair } });
  if (cached && Date.now() - cached.fetchedAt.getTime() < FX_TTL_MS) return cached.rate;

  try {
    const q = await yf.quote(`${pair}=X`);
    const rate = q?.regularMarketPrice;
    if (rate == null) return cached?.rate ?? null;
    const data = { rate, fetchedAt: new Date() };
    await db.fxRate.upsert({ where: { pair }, create: { pair, ...data }, update: data });
    return rate;
  } catch (error) {
    console.error(`Could not fetch exchange rate ${pair}`, error);
    return cached?.rate ?? null;
  }
}

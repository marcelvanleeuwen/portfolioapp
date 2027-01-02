import "server-only";

// Coins and their euro prices from the Bitvavo exchange. Public data, no account or key needed.

const API = "https://api.bitvavo.com/v2";
const CURRENCY = "EUR";
const DAY_MS = 24 * 60 * 60 * 1000;

export type Coin = { symbol: string; name: string; currency: string; price: number; marketTime: Date | null };

async function get<T>(path: string): Promise<T> {
  const response = await fetch(API + path, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Bitvavo answered HTTP ${response.status}`);
  return response.json();
}

/** Latest price and euros traded in the past 24 hours, per market such as "BTC-EUR". */
export async function getTickers() {
  const tickers = await get<
    { market: string; last: string | null; volumeQuote: string | null; closeTimestamp: number | null }[]
  >("/ticker/24h");
  return new Map(
    tickers
      .filter((t) => Number(t.last) > 0)
      .map((t) => [
        t.market,
        { price: Number(t.last), marketTime: t.closeTimestamp ? new Date(t.closeTimestamp) : null, volume: Number(t.volumeQuote) },
      ]),
  );
}

/** The latest price of one market, such as "USDC-EUR". */
export async function getPrice(market: string): Promise<number> {
  const { price } = await get<{ price: string }>(`/ticker/price?market=${encodeURIComponent(market)}`);
  if (!(Number(price) > 0)) throw new Error(`No ${market} price in the answer`);
  return Number(price);
}

/** All coins that have a euro price, the most traded first. */
export async function getCoins(): Promise<Coin[]> {
  const [assets, tickers] = await Promise.all([get<{ symbol: string; name: string }[]>("/assets"), getTickers()]);
  return assets
    .flatMap(({ symbol: ticker, name }) => {
      const symbol = `${ticker}-${CURRENCY}`;
      const found = tickers.get(symbol);
      return found ? [{ symbol, name, currency: CURRENCY, ...found }] : [];
    })
    .sort((a, b) => b.volume - a.volume)
    .map(({ symbol, name, currency, price, marketTime }) => ({ symbol, name, currency, price, marketTime }));
}

/** Coins with a ticker or name that starts with the query. An exact match comes first. */
export async function searchCoins(query: string): Promise<Coin[]> {
  const text = query.trim().toLowerCase();
  const isExact = (c: Coin) => [c.symbol, c.symbol.slice(0, -CURRENCY.length - 1), c.name].some((s) => s.toLowerCase() === text);
  const found = (await getCoins()).filter((c) => c.symbol.toLowerCase().startsWith(text) || c.name.toLowerCase().startsWith(text));
  return [...found.filter(isExact), ...found.filter((c) => !isExact(c))].slice(0, 15);
}

export async function lookupCoin(symbol: string): Promise<Coin | null> {
  return (await getCoins()).find((c) => c.symbol === symbol) ?? null;
}

/** The last price of a day, or of the last day in the week before it that had one. Null if there is none. */
export async function getDailyClose(market: string, date: Date): Promise<number | null> {
  const day = date.getTime();
  try {
    // Newest day first: [time, open, high, low, close, volume]. Bitvavo only returns candles that end
    // before `end`, so `end` is the end of the day itself: one millisecond less would give the day before.
    const candles = await get<[number, string, string, string, string, string][]>(
      `/${market}/candles?interval=1d&start=${day - 7 * DAY_MS}&end=${day + DAY_MS}`,
    );
    return candles.length > 0 ? Number(candles[0][4]) : null;
  } catch (error) {
    console.error(`Could not fetch the ${market} rate`, error);
    return null;
  }
}

import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { AssetType } from "./asset-types";
import { db } from "./db";
import { calculatePosition, type Position } from "./holdings";
import { BASE_CURRENCY, getFxRate, refreshQuotes } from "./market";
import { summarize, type Summary } from "./summary";
import { accountTable, assetTable, quoteTable, transactionTable } from "./schema";

export type Holding = Position & {
  id: string;
  type: AssetType;
  symbol: string;
  name: string;
  isin: string | null;
  exchange: string | null;
  currency: string;
  price: number | null;
  priceTime: Date | null;
  /** Value in the asset's own currency */
  value: number | null;
  unrealizedGain: number | null;
  unrealizedGainPct: number | null;
  /** Rate to BASE_CURRENCY, null if unknown */
  fxRate: number | null;
  valueBase: number | null;
  costBasisBase: number | null;
  transactionCount: number;
};


type Asset = typeof assetTable.$inferSelect;
type Quote = typeof quoteTable.$inferSelect;
type Transaction = typeof transactionTable.$inferSelect;

function buildHolding(asset: Asset, quote: Quote | null, transactions: Transaction[], fxRate: number | null): Holding {
  const position = calculatePosition(
    transactions.map((t) => ({ ...t, unitPrice: t.unitPrice * t.fxRate, fee: t.fee * t.fxRate })),
  );
  const price = quote?.price ?? null;
  const value = price != null ? position.quantity * price : null;
  const cost = position.costBasis;
  const unrealizedGain = value != null && cost != null ? value - cost : null;

  return {
    ...position,
    id: asset.id,
    type: asset.type,
    symbol: asset.symbol,
    name: asset.name,
    isin: asset.isin,
    exchange: asset.exchange,
    currency: asset.currency,
    price,
    priceTime: quote?.marketTime ?? quote?.fetchedAt ?? null,
    value,
    unrealizedGain,
    unrealizedGainPct:
      unrealizedGain != null && cost != null && cost > 0 ? unrealizedGain / cost : null,
    fxRate,
    valueBase: value != null && fxRate != null ? value * fxRate : null,
    costBasisBase: fxRate != null && cost != null ? cost * fxRate : null,
    transactionCount: transactions.length,
  };
}

/** Loads investments with fresh prices, exchange rates and transactions. */
async function load(assetIds?: string[]) {
  const ids = assetIds ?? (await db.select({ id: assetTable.id }).from(assetTable)).map((a) => a.id);
  await refreshQuotes(ids);
  const [rows, transactions] = await Promise.all([
    db
      .select({ asset: assetTable, quote: quoteTable })
      .from(assetTable)
      .leftJoin(quoteTable, eq(quoteTable.assetId, assetTable.id))
      .where(inArray(assetTable.id, ids))
      .orderBy(asc(assetTable.name)),
    db.select().from(transactionTable).where(inArray(transactionTable.assetId, ids)),
  ]);
  const currencies = [...new Set(rows.map((r) => r.asset.currency))];
  const rates = new Map(await Promise.all(currencies.map(async (c) => [c, await getFxRate(c)] as const)));
  return { rows, transactions, rates };
}

/** With an account id: only that account, and only what was traded in it. */
function buildHoldings({ rows, transactions, rates }: Awaited<ReturnType<typeof load>>, accountId?: string) {
  return rows
    .map(({ asset, quote }) => {
      const own = transactions.filter((t) => t.assetId === asset.id && (!accountId || t.accountId === accountId));
      return buildHolding(asset, quote, own, rates.get(asset.currency) ?? null);
    })
    .filter((h) => !accountId || h.transactionCount > 0);
}

export async function getHolding(assetId: string): Promise<Holding | null> {
  return buildHoldings(await load([assetId]))[0] ?? null;
}

export type PortfolioSummary = Summary<Holding>;

export async function getPortfolio(): Promise<PortfolioSummary> {
  return summarize(buildHoldings(await load()), BASE_CURRENCY);
}

export type AccountSummary = PortfolioSummary & { id: string; name: string; platform: string; transactionCount: number };

/** All accounts with their own holdings and totals. */
export async function getAccounts(): Promise<AccountSummary[]> {
  const [accounts, data] = await Promise.all([
    db.select().from(accountTable).orderBy(asc(accountTable.name)),
    load(),
  ]);
  return accounts.map((a) => ({
    id: a.id,
    name: a.name,
    platform: a.platform,
    transactionCount: data.transactions.filter((t) => t.accountId === a.id).length,
    ...summarize(buildHoldings(data, a.id), BASE_CURRENCY),
  }));
}

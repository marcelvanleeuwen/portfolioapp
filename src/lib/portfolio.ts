import "server-only";
import { asc, eq, inArray } from "drizzle-orm";
import type { AssetType } from "./asset-types";
import { db } from "./db";
import { calculatePosition, type Position } from "./holdings";
import { BASE_CURRENCY, getFxRate, refreshQuotes } from "./market";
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

export type PortfolioSummary = {
  baseCurrency: string;
  holdings: Holding[];
  totalValue: number;
  totalCost: number;
  totalGain: number;
  totalGainPct: number | null;
  realizedGain: number;
  /** Some prices or exchange rates were missing, totals are incomplete */
  incomplete: boolean;
};

type Asset = typeof assetTable.$inferSelect;
type Quote = typeof quoteTable.$inferSelect;
type Transaction = typeof transactionTable.$inferSelect;

function buildHolding(asset: Asset, quote: Quote | null, transactions: Transaction[], fxRate: number | null): Holding {
  const position = calculatePosition(transactions);
  const price = quote?.price ?? null;
  const value = price != null ? position.quantity * price : null;
  const unrealizedGain = value != null ? value - position.costBasis : null;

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
      unrealizedGain != null && position.costBasis > 0 ? unrealizedGain / position.costBasis : null,
    fxRate,
    valueBase: value != null && fxRate != null ? value * fxRate : null,
    costBasisBase: fxRate != null ? position.costBasis * fxRate : null,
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

/** Everything, or only one type of investment. */
export async function getPortfolio(type?: AssetType): Promise<PortfolioSummary> {
  if (!type) return summarize(buildHoldings(await load()));
  const assets = await db.select({ id: assetTable.id }).from(assetTable).where(eq(assetTable.type, type));
  return summarize(buildHoldings(await load(assets.map((a) => a.id))));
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
    ...summarize(buildHoldings(data, a.id)),
  }));
}

function summarize(holdings: Holding[]): PortfolioSummary {
  let totalValue = 0;
  let totalCost = 0;
  let realizedGain = 0;
  let incomplete = false;
  for (const h of holdings) {
    if (h.quantity === 0 && h.fxRate != null) {
      realizedGain += h.realizedGain * h.fxRate;
      continue;
    }
    if (h.valueBase == null || h.costBasisBase == null || h.fxRate == null) {
      incomplete = true;
      continue;
    }
    totalValue += h.valueBase;
    totalCost += h.costBasisBase;
    realizedGain += h.realizedGain * h.fxRate;
  }
  const totalGain = totalValue - totalCost;

  return {
    baseCurrency: BASE_CURRENCY,
    holdings,
    totalValue,
    totalCost,
    totalGain,
    totalGainPct: totalCost > 0 ? totalGain / totalCost : null,
    realizedGain,
    incomplete,
  };
}

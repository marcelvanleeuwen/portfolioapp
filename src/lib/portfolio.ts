import "server-only";
import { db } from "./db";
import { calculatePosition, type Position } from "./holdings";
import { BASE_CURRENCY, getFxRate, refreshQuotes } from "./market";

export type Holding = Position & {
  id: string;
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

async function buildHolding(assetId: string): Promise<Holding | null> {
  const asset = await db.asset.findUnique({
    where: { id: assetId },
    include: { quote: true, transactions: true },
  });
  if (!asset) return null;

  const position = calculatePosition(asset.transactions);
  const price = asset.quote?.price ?? null;
  const value = price != null ? position.quantity * price : null;
  const unrealizedGain = value != null ? value - position.costBasis : null;
  const fxRate = await getFxRate(asset.currency);

  return {
    ...position,
    id: asset.id,
    symbol: asset.symbol,
    name: asset.name,
    isin: asset.isin,
    exchange: asset.exchange,
    currency: asset.currency,
    price,
    priceTime: asset.quote?.marketTime ?? asset.quote?.fetchedAt ?? null,
    value,
    unrealizedGain,
    unrealizedGainPct:
      unrealizedGain != null && position.costBasis > 0 ? unrealizedGain / position.costBasis : null,
    fxRate,
    valueBase: value != null && fxRate != null ? value * fxRate : null,
    costBasisBase: fxRate != null ? position.costBasis * fxRate : null,
    transactionCount: asset.transactions.length,
  };
}

export async function getHolding(assetId: string) {
  await refreshQuotes([assetId]);
  return buildHolding(assetId);
}

export async function getPortfolio(): Promise<PortfolioSummary> {
  const assets = await db.asset.findMany({ select: { id: true }, orderBy: { name: "asc" } });
  const ids = assets.map((a) => a.id);
  await refreshQuotes(ids);

  const holdings = (await Promise.all(ids.map(buildHolding))).filter((h): h is Holding => h !== null);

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

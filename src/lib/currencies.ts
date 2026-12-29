import { displaySymbol, type AssetType } from "./asset-types";

/** Coins that follow the dollar and are used to pay for other coins. */
const STABLECOINS = ["USDC", "USDT", "USDG"];

/** Currencies a transaction can be paid in. The first one is the currency of the investment itself. */
export function paymentCurrencies(asset: { type: AssetType; symbol: string; currency: string }, baseCurrency: string) {
  if (asset.type !== "CRYPTO") return [asset.currency];
  const coin = displaySymbol(asset);
  return [...new Set([asset.currency, baseCurrency, ...STABLECOINS])].filter((c) => c !== coin);
}

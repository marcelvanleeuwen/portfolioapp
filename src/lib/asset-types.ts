import type { PlatformType } from "./platforms";

export type AssetType = "ETF" | "CRYPTO";

type AssetTypeInfo = {
  /** Pages of this type live under this path */
  path: string;
  /** Used in buttons and questions, e.g. "Delete this ETF" */
  label: string;
  /** Where you normally hold it */
  platformType: PlatformType;
};

export const ASSET_TYPES: Record<AssetType, AssetTypeInfo> = {
  ETF: { path: "/etfs", label: "ETF", platformType: "broker" },
  CRYPTO: { path: "/crypto", label: "coin", platformType: "exchange" },
};

export function assetPath(asset: { id: string; type: AssetType }) {
  return `${ASSET_TYPES[asset.type].path}/${asset.id}`;
}

/** The symbol to show. Coins are stored as a Bitvavo market (BTC-EUR), but only the ticker (BTC) matters to the user. */
export function displaySymbol(asset: { type: AssetType; symbol: string }) {
  return asset.type === "CRYPTO" ? asset.symbol.slice(0, asset.symbol.lastIndexOf("-")) : asset.symbol;
}

export const TRANSACTION_TYPES = { BUY: "Buy", SELL: "Sell", REWARD: "Reward", START: "Starting amount" };

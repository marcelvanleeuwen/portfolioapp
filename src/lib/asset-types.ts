import type { PlatformType } from "./platforms";

export type AssetType = "ETF" | "CRYPTO";

type AssetTypeInfo = {
  /** Pages of this type live under this path */
  path: string;
  /** Page with the list of holdings */
  listPath: string;
  listName: string;
  /** Used in buttons and questions, e.g. "Delete this ETF" */
  label: string;
  /** Where you normally hold it */
  platformType: PlatformType;
};

export const ASSET_TYPES: Record<AssetType, AssetTypeInfo> = {
  ETF: { path: "/etfs", listPath: "/", listName: "Overview", label: "ETF", platformType: "broker" },
  CRYPTO: { path: "/crypto", listPath: "/crypto", listName: "Crypto", label: "coin", platformType: "exchange" },
};

export function assetPath(asset: { id: string; type: AssetType }) {
  return `${ASSET_TYPES[asset.type].path}/${asset.id}`;
}

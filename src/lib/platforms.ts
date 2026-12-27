export type PlatformType = "broker" | "exchange";
export type Platform = { id: string; name: string; type: PlatformType };

/**
 * Where you can have an account: a broker (stocks, ETFs) or an exchange (crypto).
 * The id is stored in the database, so do not change it.
 */
export const PLATFORMS: Platform[] = [
  { id: "mexem", name: "Mexem", type: "broker" },
  { id: "okx", name: "OKX", type: "exchange" },
];

export const PLATFORM_TYPES: { type: PlatformType; label: string; plural: string }[] = [
  { type: "broker", label: "Broker", plural: "Brokers" },
  { type: "exchange", label: "Exchange", plural: "Exchanges" },
];

/** E.g. "Broker", or "Mexem · Broker" if the account has a name of its own. */
export function describePlatform(id: string, accountName: string) {
  const platform = PLATFORMS.find((p) => p.id === id);
  if (!platform) return id;
  const label = PLATFORM_TYPES.find((t) => t.type === platform.type)!.label;
  return platform.name === accountName ? label : `${platform.name} · ${label}`;
}

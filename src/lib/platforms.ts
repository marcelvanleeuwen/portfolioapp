export type PlatformType = "broker" | "exchange";
export type Platform = { id: string; name: string; type: PlatformType };

/**
 * Where you can have an account: a broker (stocks, ETFs) or an exchange (crypto).
 * The id is stored in the database, so do not change it.
 */
export const PLATFORMS: Platform[] = [
  { id: "mexem", name: "Mexem", type: "broker" },
  { id: "okx", name: "OKX", type: "exchange" },
  { id: "bitvavo", name: "Bitvavo", type: "exchange" },
];

export const PLATFORM_TYPES: { type: PlatformType; label: string; plural: string }[] = [
  { type: "broker", label: "Broker", plural: "Brokers" },
  { type: "exchange", label: "Exchange", plural: "Exchanges" },
];

/** True for an account at an exchange, the only kind that holds coins. */
export function isExchange(account: { platform: string }) {
  return PLATFORMS.find((p) => p.id === account.platform)?.type === "exchange";
}

/** E.g. "Broker", or "Mexem · Broker" if the account has a name of its own. */
export function describePlatform(id: string, accountName: string) {
  const platform = PLATFORMS.find((p) => p.id === id);
  if (!platform) return id;
  const label = PLATFORM_TYPES.find((t) => t.type === platform.type)!.label;
  return platform.name === accountName ? label : `${platform.name} · ${label}`;
}

const NEW_ACCOUNT = "new:";

/**
 * Accounts to choose from for one type of platform: your own, and platforms where you have none yet.
 * If one of those is chosen, the account is created when the transaction is saved.
 * Suggests the last used account, or else your first one.
 */
export function accountOptions(
  accounts: { id: string; name: string; platform: string }[],
  type: PlatformType,
  lastUsedId?: string,
) {
  const platforms = PLATFORMS.filter((p) => p.type === type);
  const own = accounts.filter((a) => platforms.some((p) => p.id === a.platform)).map(({ id, name }) => ({ id, name }));
  const others = platforms
    .filter((p) => !accounts.some((a) => a.platform === p.id))
    .map((p) => ({ id: NEW_ACCOUNT + p.id, name: `${p.name} (new account)` }));
  const suggested = lastUsedId ? own.find((a) => a.id === lastUsedId) : own[0];
  return { options: [...own, ...others], defaultAccountId: suggested?.id };
}

/** The platform if a "new account" option was chosen. */
export function newAccountPlatform(optionId: string) {
  return PLATFORMS.find((p) => NEW_ACCOUNT + p.id === optionId);
}

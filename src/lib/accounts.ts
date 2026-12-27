import "server-only";
import { randomUUID } from "node:crypto";
import { ASSET_TYPES, type AssetType } from "./asset-types";
import { db } from "./db";
import { newAccountPlatform, PLATFORMS } from "./platforms";
import { accountTable } from "./schema";

/** Returns what is wrong with an account name, if anything. `id` is the account that is being renamed. */
export async function checkAccountName(name: string, id?: string): Promise<string | null> {
  if (!name) return "Enter a name.";
  if (name.length > 100) return "The name can have at most 100 characters.";
  const accounts = await db.select().from(accountTable);
  if (accounts.some((a) => a.id !== id && a.name.toLowerCase() === name.toLowerCase())) {
    return `You already have an account called ${name}. Enter another name.`;
  }
  return null;
}

/** The chosen account, which must fit the investment. If it is new, the caller still has to store it. */
export async function readAccount(optionId: string, assetType: AssetType = "ETF") {
  const { platformType } = ASSET_TYPES[assetType];
  const accounts = await db.select().from(accountTable);
  const platform = newAccountPlatform(optionId);
  const account = accounts.find((a) => (platform ? a.platform === platform.id : a.id === optionId));
  const chosen = platform ?? PLATFORMS.find((p) => p.id === account?.platform);
  if (chosen?.type !== platformType) {
    return { error: platformType === "exchange" ? "Choose an exchange." : "Choose a broker." };
  }
  if (account || !platform) return { account };
  const error = await checkAccountName(platform.name);
  if (error) return { error: `${error.split(". ")[0]}. Add an account for ${platform.name} on the Accounts page.` };
  return { account: { id: randomUUID(), name: platform.name, platform: platform.id }, isNew: true };
}

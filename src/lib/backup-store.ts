import "server-only";
import { asc, inArray } from "drizzle-orm";
import { BackupError, type Backup } from "./backup";
import { db } from "./db";
import { sellsMoreThanHeld } from "./holdings";
import { accountTable, assetTable, transactionTable } from "./schema";

/** Everything you entered or imported, as it was at one moment. */
export async function readBackup(): Promise<Backup> {
  return db.transaction(
    async (tx) => ({
      accounts: await tx.select().from(accountTable).orderBy(asc(accountTable.name)),
      assets: await tx.select().from(assetTable).orderBy(asc(assetTable.symbol)),
      transactions: await tx.select().from(transactionTable).orderBy(asc(transactionTable.date), asc(transactionTable.id)),
    }),
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export type RestoreResult = { accounts: number; assets: number; transactions: number; known: number };

/**
 * Adds what is missing, all or nothing. Nothing is deleted or changed: what is already there stays as it is.
 * The ids can differ if the app was set up again, so accounts are also recognised by name and investments by symbol.
 */
export async function restoreBackup(backup: Backup): Promise<RestoreResult> {
  return db.transaction(async (tx) => {
    const ownAccounts = await tx.select().from(accountTable);
    const accountIds = new Map<string, string>();
    const newAccounts = backup.accounts.filter((account) => {
      const own =
        ownAccounts.find((a) => a.id === account.id) ??
        ownAccounts.find((a) => a.name.toLowerCase() === account.name.toLowerCase());
      if (own && own.platform !== account.platform) {
        throw new BackupError(`Your account ${own.name} is at another broker or exchange than in the backup. Rename it and try again.`);
      }
      accountIds.set(account.id, own?.id ?? account.id);
      return !own;
    });
    if (newAccounts.length > 0) await tx.insert(accountTable).values(newAccounts);

    const ownAssets = await tx.select().from(assetTable);
    const assetIds = new Map<string, string>();
    const newAssets = backup.assets.filter((asset) => {
      const own = ownAssets.find((a) => a.symbol === asset.symbol);
      if (own && (own.type !== asset.type || own.currency !== asset.currency)) {
        throw new BackupError(`${asset.symbol} in the backup is not the same investment as the one you have.`);
      }
      assetIds.set(asset.id, own?.id ?? asset.id);
      return !own;
    });
    if (newAssets.length > 0) await tx.insert(assetTable).values(newAssets);

    const transactions = backup.transactions.map((t) => ({
      ...t,
      accountId: accountIds.get(t.accountId)!,
      assetId: assetIds.get(t.assetId)!,
    }));
    const added: { assetId: string }[] = [];
    // In parts, because a query can have a limited number of values.
    for (let i = 0; i < transactions.length; i += 1000) {
      const rows = await tx
        .insert(transactionTable)
        .values(transactions.slice(i, i + 1000))
        .onConflictDoNothing() // same id, or the same import id in this account
        .returning({ assetId: transactionTable.assetId });
      added.push(...rows);
    }

    // A backup fits together, but with later changes here it may not.
    const changed = [...new Set(added.map((t) => t.assetId))];
    if (changed.length > 0) {
      const all = await tx.select().from(transactionTable).where(inArray(transactionTable.assetId, changed));
      for (const [assetId, own] of Map.groupBy(all, (t) => t.assetId)) {
        if (!sellsMoreThanHeld(own)) continue;
        const symbol = [...ownAssets, ...newAssets].find((a) => a.id === assetId)?.symbol;
        throw new BackupError(
          `Together with what is here now, you would have sold more ${symbol} than you had. Nothing was imported. Check your ${symbol} transactions first.`,
        );
      }
    }
    return {
      accounts: newAccounts.length,
      assets: newAssets.length,
      transactions: added.length,
      known: transactions.length - added.length,
    };
  });
}

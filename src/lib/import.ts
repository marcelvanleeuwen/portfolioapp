import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { readAccount } from "./accounts";
import { getCoins } from "./bitvavo";
import { parseBitvavoCsv, type BitvavoExport, type ImportedTrade } from "./bitvavo-csv";
import { db } from "./db";
import { sellsMoreThanHeld } from "./holdings";
import { getDailyRate } from "./market";
import { accountTable, assetTable, quoteTable, transactionTable } from "./schema";

/**
 * new: can be imported. imported: was imported before. similar: you may have entered it by hand.
 * unavailable: Bitvavo has no price for this coin any more.
 */
export type ImportStatus = "new" | "imported" | "similar" | "unavailable";

export type ImportPreview = Omit<BitvavoExport, "trades"> & { trades: (ImportedTrade & { status: ImportStatus })[] };

const symbolOf = (coin: string) => `${coin}-EUR`;
const toDate = (date: string) => new Date(`${date}T00:00:00Z`);

/** Compares a Bitvavo export with what is in the account. Stores nothing. */
async function prepare(csv: string, accountOption: string) {
  let parsed: BitvavoExport;
  try {
    parsed = parseBitvavoCsv(csv);
  } catch (error) {
    throw new ImportError((error as Error).message);
  }
  const { account, isNew, error } = await readAccount(accountOption, "CRYPTO");
  if (!account || account.platform !== "bitvavo") throw new ImportError(error ?? "Choose a Bitvavo account.");

  const symbols = [...new Set(parsed.trades.map((t) => symbolOf(t.coin)))];
  const [assets, transactions, coins] = await Promise.all([
    db.select().from(assetTable).where(and(eq(assetTable.type, "CRYPTO"), inArray(assetTable.symbol, symbols))),
    db
      .select({ transaction: transactionTable, symbol: assetTable.symbol })
      .from(transactionTable)
      .innerJoin(assetTable, eq(assetTable.id, transactionTable.assetId))
      .where(eq(transactionTable.accountId, account.id)),
    getCoins().catch(() => {
      throw new ImportError("Bitvavo cannot be reached. Please try again in a moment.");
    }),
  ]);

  const importedIds = new Set(transactions.map((t) => t.transaction.externalId));
  const statusOf = (t: ImportedTrade): ImportStatus => {
    const symbol = symbolOf(t.coin);
    if (importedIds.has(t.externalId)) return "imported";
    if (![...assets, ...coins].some((a) => a.symbol === symbol)) return "unavailable";
    const isSimilar = transactions.some(
      ({ transaction: own, symbol: ownSymbol }) =>
        !own.externalId &&
        ownSymbol === symbol &&
        own.type === t.type &&
        own.date.getTime() === toDate(t.date).getTime() &&
        Math.abs(own.quantity - t.quantity) <= t.quantity * 1e-6,
    );
    return isSimilar ? "similar" : "new";
  };
  const trades = parsed.trades.map((t) => ({ ...t, status: statusOf(t) }));
  return { preview: { ...parsed, trades } satisfies ImportPreview, account, isNew, assets, transactions, coins };
}

/** Something the user can fix, as opposed to a bug. */
export class ImportError extends Error {}

export async function previewImport(csv: string, accountOption: string): Promise<ImportPreview> {
  return (await prepare(csv, accountOption)).preview;
}

/** Stores the chosen lines, all or nothing. Returns how many were added. */
export async function runImport(csv: string, accountOption: string, chosenIds: Set<string>): Promise<number> {
  const { preview, account, isNew, assets, transactions, coins } = await prepare(csv, accountOption);
  const chosen = preview.trades.filter((t) => chosenIds.has(t.externalId) && (t.status === "new" || t.status === "similar"));
  if (chosen.length === 0) throw new ImportError("Choose at least one transaction to import.");

  const byCoin = Map.groupBy(chosen, (t) => t.coin);
  for (const [coin, trades] of byCoin) {
    const own = transactions.filter((t) => t.symbol === symbolOf(coin)).map((t) => t.transaction);
    const added = trades.map((t) => ({ ...t, accountId: account.id, date: toDate(t.date) }));
    if (sellsMoreThanHeld([...own, ...added])) {
      throw new ImportError(
        `You would sell more ${coin} than you had on Bitvavo at that time. Import earlier years first, or leave out those sales.`,
      );
    }
  }

  // Rates are only needed for trades that were not paid in euros.
  const rates = new Map<string, number>();
  for (const { currency, date } of chosen) {
    const key = `${currency} ${date}`;
    if (!currency || currency === "EUR" || rates.has(key)) continue;
    const rate = await getDailyRate(currency, "EUR", toDate(date));
    if (!rate) throw new ImportError(`There is no ${currency} rate for ${date}. Leave out that transaction, or try again later.`);
    rates.set(key, rate);
  }

  return db.transaction(async (tx) => {
    if (isNew) await tx.insert(accountTable).values(account);
    let count = 0;
    for (const [coin, trades] of byCoin) {
      let assetId = assets.find((a) => a.symbol === symbolOf(coin))?.id;
      if (!assetId) {
        const { symbol, name, currency, price, marketTime } = coins.find((c) => c.symbol === symbolOf(coin))!;
        const [created] = await tx.insert(assetTable).values({ symbol, name, currency, type: "CRYPTO" }).returning();
        assetId = created.id;
        await tx.insert(quoteTable).values({ assetId, price, currency, marketTime, fetchedAt: new Date() });
      }
      const values = trades.map((t) => ({
        assetId,
        accountId: account.id,
        type: t.type,
        date: toDate(t.date),
        quantity: t.quantity,
        unitPrice: t.unitPrice,
        fee: t.fee,
        currency: t.currency ?? "EUR",
        fxRate: rates.get(`${t.currency} ${t.date}`) ?? 1,
        externalId: t.externalId,
      }));
      // In parts, because a query can have a limited number of values.
      for (let i = 0; i < values.length; i += 1000) {
        const added = await tx
          .insert(transactionTable)
          .values(values.slice(i, i + 1000))
          .onConflictDoNothing({ target: [transactionTable.accountId, transactionTable.externalId] })
          .returning({ id: transactionTable.id });
        count += added.length;
      }
    }
    return count;
  });
}

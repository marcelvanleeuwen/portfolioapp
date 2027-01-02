import { and, asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { addAsset } from "@/app/actions";
import { ASSET_TYPES, displaySymbol, type AssetType } from "@/lib/asset-types";
import { paymentCurrencies } from "@/lib/currencies";
import { db } from "@/lib/db";
import { price } from "@/lib/format";
import { BASE_CURRENCY, lookupAsset, pricesIn } from "@/lib/market";
import { accountOptions } from "@/lib/platforms";
import { accountTable, assetTable, transactionTable } from "@/lib/schema";
import { TransactionForm } from "./transaction-form";

/** Form for the first transaction of an ETF or coin. Nothing is stored until it is saved. */
export async function NewAsset({ type, symbol, backPath }: { type: AssetType; symbol: string; backPath: string }) {
  const [info, accounts, [lastUsed]] = await Promise.all([
    lookupAsset(symbol, type).catch(() => null),
    db.select().from(accountTable).orderBy(asc(accountTable.name)),
    db
      .select({ accountId: transactionTable.accountId })
      .from(transactionTable)
      .innerJoin(assetTable, eq(assetTable.id, transactionTable.assetId))
      .where(and(eq(assetTable.symbol, symbol), eq(assetTable.type, type)))
      .orderBy(desc(transactionTable.date), desc(transactionTable.createdAt))
      .limit(1),
  ]);
  const { platformType, label } = ASSET_TYPES[type];

  if (!info) {
    return (
      <p className="text-sm text-rose-600">
        The details of this {label} could not be fetched. Please try again in a moment.{" "}
        <Link href={backPath} className="underline">Back to the results</Link>
      </p>
    );
  }

  const { options, defaultAccountId } = accountOptions(accounts, platformType, lastUsed?.accountId);
  const currencies = paymentCurrencies({ ...info, type }, BASE_CURRENCY);
  const suggestedPrices = await pricesIn(info.price || null, info.currency, currencies);
  return (
    <section id="transaction" className="card max-w-md">
      <h2 className="font-semibold">{info.name}</h2>
      <p className="mb-4 text-sm text-zinc-500">
        {displaySymbol({ type, symbol: info.symbol })}
        {info.exchange ? ` · ${info.exchange}` : ""}
        {info.price ? ` · now ${price(info.price, info.currency)}` : ""}
      </p>
      <TransactionForm
        save={addAsset.bind(null, type, info.symbol)}
        accounts={options}
        accountLabel={platformType}
        defaultAccountId={defaultAccountId}
        currencies={currencies}
        canBeReward={type === "CRYPTO"}
        suggestedPrices={suggestedPrices}
      />
      <Link href={backPath} className="btn-ghost mt-2 w-full">Cancel</Link>
    </section>
  );
}

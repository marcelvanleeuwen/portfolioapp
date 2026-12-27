import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ASSET_TYPES, assetPath, type AssetType } from "@/lib/asset-types";
import { db } from "@/lib/db";
import { date, dateTime, gainColor, money, number, percent, plainNumber, price } from "@/lib/format";
import { PLATFORMS } from "@/lib/platforms";
import { getHolding } from "@/lib/portfolio";
import { accountTable, transactionTable } from "@/lib/schema";
import { DeleteAssetButton, DeleteTransactionButton } from "./delete-buttons";
import { IsinForm } from "./isin-form";
import { TransactionForm } from "./transaction-form";

/** One investment with its transactions. The page that shows this must check the login first. */
export async function AssetDetails({ id, type, edit }: { id: string; type: AssetType; edit?: string | string[] }) {
  const h = await getHolding(id);
  if (!h || h.type !== type) notFound();
  const info = ASSET_TYPES[type];
  const path = assetPath(h);

  const transactions = await db
    .select()
    .from(transactionTable)
    .where(eq(transactionTable.assetId, id))
    .orderBy(desc(transactionTable.date), desc(transactionTable.createdAt));

  const accounts = await db.select().from(accountTable).orderBy(asc(accountTable.name));
  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));

  // Suggest the last used account, or else one that fits: a broker for ETFs, an exchange for crypto.
  const fitting = accounts.find((a) => PLATFORMS.find((p) => p.id === a.platform)?.type === info.platformType);
  const defaultAccountId = transactions[0]?.accountId ?? fitting?.id;

  // ?edit=<transaction id> turns the form into an edit form for that transaction.
  const editing = transactions.find((t) => t.id === edit);

  return (
    <main className="space-y-6">
      <div>
        <Link href={info.listPath} className="text-sm text-zinc-500 hover:underline">← {info.listName}</Link>
        <h1 className="mt-2 text-xl font-semibold">{h.name}</h1>
        <p className="text-sm text-zinc-500">
          {h.symbol}
          {h.exchange ? ` · ${h.exchange}` : ""} · {h.currency}
          {h.isin ? ` · ${h.isin}` : ""}
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Price" value={price(h.price, h.currency)} sub={dateTime(h.priceTime)} />
        <Stat label="Quantity" value={number(h.quantity)} sub={`avg. ${price(h.averagePrice, h.currency)}`} />
        <Stat label="Value" value={money(h.value, h.currency)} sub={`invested ${money(h.costBasis, h.currency)}`} />
        <Stat
          label="Result"
          value={money(h.unrealizedGain, h.currency)}
          sub={`${percent(h.unrealizedGainPct)} · realised ${money(h.realizedGain, h.currency)}`}
          className={gainColor(h.unrealizedGain)}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section id="transaction" className="card scroll-mt-4 lg:col-span-1">
          <h2 className="mb-4 font-semibold">{editing ? "Edit transaction" : "Add transaction"}</h2>
          {accounts.length > 0 && !defaultAccountId && (
            <p className="mb-3 text-sm text-zinc-500">
              You have no {info.platformType} account yet. <Link href="/accounts" className="underline">Add one</Link>
            </p>
          )}
          {accounts.length === 0 ? (
            <p className="text-sm text-zinc-500">
              <Link href="/accounts" className="underline">Add an account</Link> first, for example at your {info.platformType}.
            </p>
          ) : (
            <TransactionForm
              key={editing?.id ?? "new"}
              assetId={h.id}
              accounts={accounts}
              defaultAccountId={editing?.accountId ?? defaultAccountId}
              currency={h.currency}
              lastPrice={h.price}
              transaction={
                editing && {
                  id: editing.id,
                  values: {
                    accountId: editing.accountId,
                    type: editing.type,
                    date: editing.date.toISOString().slice(0, 10),
                    quantity: plainNumber(editing.quantity),
                    unitPrice: plainNumber(editing.unitPrice),
                    fee: plainNumber(editing.fee),
                    note: editing.note ?? "",
                  },
                }
              }
            />
          )}
          {editing && (
            <Link href={path} scroll={false} className="btn-ghost mt-2 w-full">Cancel</Link>
          )}
        </section>

        <section className="card overflow-x-auto p-0 lg:col-span-2">
          <h2 className="px-5 pt-5 pb-3 font-semibold">Transactions</h2>
          {transactions.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-zinc-500">No transactions yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Account</th>
                  <th>Type</th>
                  <th className="num">Quantity</th>
                  <th className="num">Price</th>
                  <th className="num">Fee</th>
                  <th className="num">Total</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => {
                  const total = t.type === "BUY" ? t.quantity * t.unitPrice + t.fee : t.quantity * t.unitPrice - t.fee;
                  return (
                    <tr key={t.id} className={t.id === editing?.id ? "bg-zinc-100 dark:bg-zinc-800" : undefined}>
                      <td>
                        {date(t.date)}
                        {t.note && <div className="text-xs text-zinc-500">{t.note}</div>}
                      </td>
                      <td>{accountNames.get(t.accountId)}</td>
                      <td>
                        <span className={t.type === "BUY" ? "text-emerald-600" : "text-rose-600"}>
                          {t.type === "BUY" ? "Buy" : "Sell"}
                        </span>
                      </td>
                      <td className="num">{number(t.quantity)}</td>
                      <td className="num">{price(t.unitPrice, h.currency)}</td>
                      <td className="num">{money(t.fee, h.currency)}</td>
                      <td className="num">{money(total, h.currency)}</td>
                      <td className="text-right whitespace-nowrap">
                        <Link href={`${path}?edit=${t.id}#transaction`} className="btn-ghost px-2 py-1 text-xs">
                          Edit
                        </Link>
                        <DeleteTransactionButton transactionId={t.id} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
      </div>

      <section className={`card flex flex-wrap items-end gap-4 ${type === "ETF" ? "justify-between" : "justify-end"}`}>
        {type === "ETF" && <IsinForm assetId={h.id} isin={h.isin} />}
        <DeleteAssetButton assetId={h.id} label={info.label} />
      </section>
    </main>
  );
}

function Stat({ label, value, sub, className = "" }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className="card">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${className}`}>{value}</div>
      {sub && <div className="text-xs text-zinc-500 tabular-nums">{sub}</div>}
    </div>
  );
}

import { asc, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addTransaction, matchBalance, moveUnits, updateTransaction } from "@/app/actions";
import { ASSET_TYPES, assetPath, displaySymbol, TRANSACTION_TYPES, type AssetType } from "@/lib/asset-types";
import { paymentCurrencies } from "@/lib/currencies";
import { db } from "@/lib/db";
import { date, dateTime, gainColor, money, number, percent, plainNumber, price, today } from "@/lib/format";
import { BASE_CURRENCY, getYearCloses, pricesIn } from "@/lib/market";
import { accountPositionOn, replacedByStart } from "@/lib/holdings";
import { accountOptions, isExchange } from "@/lib/platforms";
import { yearlyReturns, yearsNeedingClose } from "@/lib/returns";
import { getHolding } from "@/lib/portfolio";
import { accountTable, transactionTable } from "@/lib/schema";
import { BalanceTools } from "./balance-tools";
import { DeleteAssetButton, DeleteTransactionButton } from "./delete-buttons";
import { IsinForm } from "./isin-form";
import { TransactionForm } from "./transaction-form";
import { YearlyReturns } from "./yearly-returns";

/** One investment with its transactions. The page that shows this must check the login first. */
export async function AssetDetails({ id, type, edit }: { id: string; type: AssetType; edit?: string | string[] }) {
  // At the same time: getHolding can wait for a price source.
  const [h, transactions, accounts] = await Promise.all([
    getHolding(id),
    db
      .select()
      .from(transactionTable)
      .where(eq(transactionTable.assetId, id))
      .orderBy(desc(transactionTable.date), desc(transactionTable.createdAt)),
    db.select().from(accountTable).orderBy(asc(accountTable.name)),
  ]);
  if (!h || h.type !== type) notFound();
  const info = ASSET_TYPES[type];
  const path = assetPath(h);
  const currencies = paymentCurrencies(h, BASE_CURRENCY);
  // Prices and fees in the currency of the asset, for the result per year.
  const trades = transactions.map((t) => ({ ...t, unitPrice: t.unitPrice * t.fxRate, fee: t.fee * t.fxRate }));
  const now = new Date(`${today()}T00:00:00Z`);
  const [suggestedPrices, closes] = await Promise.all([
    pricesIn(h.price, h.currency, currencies),
    getYearCloses(h, yearsNeedingClose(trades, now)),
  ]);
  const returns = yearlyReturns(trades, closes, h.price, now);

  const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
  // Transactions before a starting amount in the same account: shown, but no longer counted.
  const replaced = replacedByStart(transactions);

  // ?edit=<transaction id> turns the form into an edit form for that transaction.
  const editing = transactions.find((t) => t.id === edit);

  const { options, defaultAccountId } = accountOptions(
    accounts,
    info.platformType,
    editing?.accountId ?? transactions[0]?.accountId,
  );

  return (
    <main className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">← Overview</Link>
        <h1 className="mt-2 text-xl font-semibold">{h.name}</h1>
        <p className="text-sm text-zinc-500">
          {displaySymbol(h)}
          {h.exchange ? ` · ${h.exchange}` : ""}
          {type === "ETF" ? ` · ${h.currency}` : ""}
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

      {returns.length > 0 && <YearlyReturns rows={returns} currency={h.currency} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <section id="transaction" className="card scroll-mt-4 lg:col-span-1">
          <h2 className="mb-4 font-semibold">{editing ? "Edit transaction" : "Add transaction"}</h2>
          <TransactionForm
            key={editing?.id ?? "new"}
            save={editing ? updateTransaction.bind(null, editing.id) : addTransaction.bind(null, h.id)}
            accounts={options}
            accountLabel={info.platformType}
            defaultAccountId={defaultAccountId}
            currencies={currencies}
            canBeReward={type === "CRYPTO"}
            suggestedPrices={suggestedPrices}
            initialValues={
              editing && {
                accountId: editing.accountId,
                type: editing.type,
                date: editing.date.toISOString().slice(0, 10),
                quantity: plainNumber(editing.quantity),
                unitPrice: plainNumber(editing.unitPrice),
                fee: plainNumber(editing.fee),
                currency: editing.currency,
                note: editing.note ?? "",
              }
            }
          />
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
                  const total = t.type === "SELL" ? t.quantity * t.unitPrice - t.fee : t.quantity * t.unitPrice + t.fee;
                  const notCounted = replaced.has(t);
                  const rowClass = [t.id === editing?.id && "bg-zinc-100 dark:bg-zinc-800", notCounted && "text-zinc-400 dark:text-zinc-500"]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <tr key={t.id} className={rowClass || undefined}>
                      <td>
                        {date(t.date)}
                        {t.note && <div className="text-xs text-zinc-500">{t.note}</div>}
                        {notCounted && <div className="text-xs">Not counted: before a starting amount</div>}
                      </td>
                      <td>{accountNames.get(t.accountId)}</td>
                      <td>
                        <span className={notCounted ? undefined : t.type === "SELL" ? "text-rose-600" : t.type === "START" ? "text-indigo-600" : "text-emerald-600"}>
                          {TRANSACTION_TYPES[t.type]}
                        </span>
                      </td>
                      <td className="num">{number(t.quantity)}</td>
                      <td className="num">{t.type === "REWARD" ? "–" : price(t.unitPrice, t.currency)}</td>
                      <td className="num">{t.type === "REWARD" || t.type === "START" ? "–" : money(t.fee, t.currency)}</td>
                      <td className="num">
                        {t.type === "REWARD" ? "free" : money(total, t.currency)}
                        {t.currency !== h.currency && (
                          <div className="text-xs text-zinc-500">{money(total * t.fxRate, h.currency)}</div>
                        )}
                      </td>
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

      {type === "CRYPTO" && accounts.filter(isExchange).length >= 2 && transactions.length > 0 && (
        <BalanceTools
          symbol={displaySymbol(h)}
          accounts={accounts.filter(isExchange).map((a) => ({ id: a.id, name: a.name, quantity: accountPositionOn(trades, a.id, now).quantity }))}
          move={moveUnits.bind(null, h.id)}
          match={matchBalance.bind(null, h.id)}
        />
      )}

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

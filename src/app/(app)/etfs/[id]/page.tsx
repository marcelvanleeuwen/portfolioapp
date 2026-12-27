import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { date, dateTime, gainColor, money, number, percent } from "@/lib/format";
import { getHolding } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";
import { DeleteEtfButton, DeleteTransactionButton } from "./delete-buttons";
import { IsinForm } from "./isin-form";
import { TransactionForm } from "./transaction-form";

export default async function EtfPage({ params }: PageProps<"/etfs/[id]">) {
  await requireLogin();
  const { id } = await params;
  const h = await getHolding(id);
  if (!h) notFound();

  const transactions = await db.transaction.findMany({
    where: { assetId: id },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  });

  return (
    <main className="space-y-6">
      <div>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">← Overzicht</Link>
        <h1 className="mt-2 text-xl font-semibold">{h.name}</h1>
        <p className="text-sm text-zinc-500">
          {h.symbol}
          {h.exchange ? ` · ${h.exchange}` : ""} · {h.currency}
          {h.isin ? ` · ${h.isin}` : ""}
        </p>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Koers" value={money(h.price, h.currency)} sub={dateTime(h.priceTime)} />
        <Stat label="Aantal" value={number(h.quantity)} sub={`gem. ${money(h.averagePrice, h.currency)}`} />
        <Stat label="Waarde" value={money(h.value, h.currency)} sub={`ingelegd ${money(h.costBasis, h.currency)}`} />
        <Stat
          label="Resultaat"
          value={money(h.unrealizedGain, h.currency)}
          sub={`${percent(h.unrealizedGainPct)} · gerealiseerd ${money(h.realizedGain, h.currency)}`}
          className={gainColor(h.unrealizedGain)}
        />
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card lg:col-span-1">
          <h2 className="mb-4 font-semibold">Transactie toevoegen</h2>
          <TransactionForm assetId={h.id} currency={h.currency} lastPrice={h.price} />
        </section>

        <section className="card overflow-x-auto p-0 lg:col-span-2">
          <h2 className="px-5 pt-5 pb-3 font-semibold">Transacties</h2>
          {transactions.length === 0 ? (
            <p className="px-5 pb-6 text-sm text-zinc-500">Nog geen transacties.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th>Soort</th>
                  <th className="num">Aantal</th>
                  <th className="num">Prijs</th>
                  <th className="num">Kosten</th>
                  <th className="num">Totaal</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => {
                  const total = t.type === "BUY" ? t.quantity * t.unitPrice + t.fee : t.quantity * t.unitPrice - t.fee;
                  return (
                    <tr key={t.id}>
                      <td>
                        {date(t.date)}
                        {t.note && <div className="text-xs text-zinc-500">{t.note}</div>}
                      </td>
                      <td>
                        <span className={t.type === "BUY" ? "text-emerald-600" : "text-rose-600"}>
                          {t.type === "BUY" ? "Koop" : "Verkoop"}
                        </span>
                      </td>
                      <td className="num">{number(t.quantity)}</td>
                      <td className="num">{money(t.unitPrice, h.currency)}</td>
                      <td className="num">{money(t.fee, h.currency)}</td>
                      <td className="num">{money(total, h.currency)}</td>
                      <td className="text-right">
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

      <section className="card flex flex-wrap items-end justify-between gap-4">
        <IsinForm assetId={h.id} isin={h.isin} />
        <DeleteEtfButton assetId={h.id} />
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

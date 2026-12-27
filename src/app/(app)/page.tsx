import Link from "next/link";
import { dateTime, gainColor, money, number, percent } from "@/lib/format";
import { getPortfolio } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";

export default async function OverviewPage() {
  await requireLogin();
  const p = await getPortfolio();
  const base = p.baseCurrency;
  const open = p.holdings.filter((h) => h.quantity > 0);
  const closed = p.holdings.filter((h) => h.quantity === 0);

  return (
    <main className="space-y-8">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Waarde" value={money(p.totalValue, base)} />
        <Stat label="Ingelegd" value={money(p.totalCost, base)} />
        <Stat
          label="Ongerealiseerd resultaat"
          value={money(p.totalGain, base)}
          sub={percent(p.totalGainPct)}
          className={gainColor(p.totalGain)}
        />
        <Stat label="Gerealiseerd resultaat" value={money(p.realizedGain, base)} className={gainColor(p.realizedGain)} />
      </section>

      {p.incomplete && (
        <p className="text-sm text-amber-600">
          Voor een of meer ETF&apos;s ontbreekt een koers of wisselkoers. Die tellen niet mee in de totalen.
        </p>
      )}

      <section className="card overflow-x-auto p-0">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="font-semibold">ETF&apos;s</h2>
          <Link href="/etfs/new" className="btn">ETF toevoegen</Link>
        </div>
        {open.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-zinc-500">
            Nog geen posities. Voeg een ETF toe en leg je eerste aankoop vast.
          </p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Naam</th>
                <th className="num">Aantal</th>
                <th className="num">Gem. prijs</th>
                <th className="num">Koers</th>
                <th className="num">Waarde ({base})</th>
                <th className="num">Resultaat</th>
                <th className="num">Aandeel</th>
              </tr>
            </thead>
            <tbody>
              {open.map((h) => (
                <tr key={h.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td>
                    <Link href={`/etfs/${h.id}`} className="font-medium hover:underline">{h.name}</Link>
                    <div className="text-xs text-zinc-500">
                      {h.symbol}
                      {h.exchange ? ` · ${h.exchange}` : ""}
                    </div>
                  </td>
                  <td className="num">{number(h.quantity)}</td>
                  <td className="num">{money(h.averagePrice, h.currency)}</td>
                  <td className="num">
                    {money(h.price, h.currency)}
                    <div className="text-xs text-zinc-500">{dateTime(h.priceTime)}</div>
                  </td>
                  <td className="num">{money(h.valueBase, base)}</td>
                  <td className={`num ${gainColor(h.unrealizedGain)}`}>
                    {money(h.unrealizedGain, h.currency)}
                    <div className="text-xs">{percent(h.unrealizedGainPct)}</div>
                  </td>
                  <td className="num">
                    {h.valueBase != null && p.totalValue > 0 ? percent(h.valueBase / p.totalValue).replace("+", "") : "–"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {closed.length > 0 && (
        <section className="card">
          <h2 className="mb-3 font-semibold">Zonder positie</h2>
          <ul className="space-y-1 text-sm">
            {closed.map((h) => (
              <li key={h.id}>
                <Link href={`/etfs/${h.id}`} className="hover:underline">{h.name}</Link>{" "}
                <span className="text-zinc-500">({h.symbol})</span>
                {h.transactionCount > 0 && (
                  <span className={`ml-2 ${gainColor(h.realizedGain)}`}>
                    gerealiseerd {money(h.realizedGain, h.currency)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function Stat({ label, value, sub, className = "" }: { label: string; value: string; sub?: string; className?: string }) {
  return (
    <div className="card">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${className}`}>{value}</div>
      {sub && <div className={`text-sm tabular-nums ${className}`}>{sub}</div>}
    </div>
  );
}

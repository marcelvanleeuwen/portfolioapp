import Link from "next/link";
import { assetPath, displaySymbol } from "@/lib/asset-types";
import { dateTime, gainColor, money, moneyOrUnknown, number, percent, price } from "@/lib/format";
import type { Holding, PortfolioSummary } from "@/lib/portfolio";

/** Value, invested and results of a portfolio or one account. */
export function PortfolioStats({ summary: p }: { summary: PortfolioSummary }) {
  const base = p.baseCurrency;
  return (
    <>
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Value" value={money(p.totalValue, base)} />
        <Stat label="Invested" value={moneyOrUnknown(p.totalCost, base)} />
        <Stat
          label="Unrealised result"
          value={moneyOrUnknown(p.totalGain, base)}
          sub={percent(p.totalGainPct)}
          className={gainColor(p.totalGain)}
        />
        <Stat label="Realised result" value={moneyOrUnknown(p.realizedGain, base)} className={gainColor(p.realizedGain)} />
      </section>

      {p.unknownCost.length > 0 && <UnknownCost names={p.unknownCost} />}

      {p.incomplete && (
        <p className="text-sm text-amber-600">
          A price or exchange rate is missing for one or more investments. They are not included in the totals.
        </p>
      )}
    </>
  );
}

/** Which investments are left out of invested and results because their purchase price is unknown. */
export function UnknownCost({ names }: { names: string[] }) {
  return (
    <p className="text-sm text-zinc-500">
      Purchase price unknown for {names.join(", ")}: a starting amount without a price. Its value counts, but it is left
      out of invested and the results.
    </p>
  );
}

export function HoldingsTable({ holdings, summary: p }: { holdings: Holding[]; summary: PortfolioSummary }) {
  const base = p.baseCurrency;
  return (
    <table className="table">
      <thead>
        <tr>
          <th>Name</th>
          <th className="num">Quantity</th>
          <th className="num">Avg. price</th>
          <th className="num">Price</th>
          <th className="num">Value ({base})</th>
          <th className="num">Result</th>
          <th className="num">Share</th>
        </tr>
      </thead>
      <tbody>
        {holdings.map((h) => (
          <tr key={h.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
            <td>
              <Link href={assetPath(h)} className="font-medium hover:underline">{h.name}</Link>
              <div className="text-xs text-zinc-500">
                {displaySymbol(h)}
                {h.exchange ? ` · ${h.exchange}` : ""}
              </div>
            </td>
            <td className="num">{number(h.quantity)}</td>
            <td className="num">{h.averagePrice == null ? "unknown" : price(h.averagePrice, h.currency)}</td>
            <td className="num">
              {price(h.price, h.currency)}
              <div className="text-xs text-zinc-500">{dateTime(h.priceTime)}</div>
            </td>
            <td className="num">{money(h.valueBase, base)}</td>
            <td className={`num ${gainColor(h.unrealizedGain)}`}>
              {h.costBasis == null ? "unknown" : money(h.unrealizedGain, h.currency)}
              <div className="text-xs">{percent(h.unrealizedGainPct)}</div>
            </td>
            <td className="num">
              {h.valueBase != null && p.totalValue > 0 ? percent(h.valueBase / p.totalValue).replace("+", "") : "–"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ClosedHoldings({ holdings }: { holdings: Holding[] }) {
  if (holdings.length === 0) return null;
  return (
    <section className="card">
      <h2 className="mb-3 font-semibold">No longer held</h2>
      <ul className="space-y-1 text-sm">
        {holdings.map((h) => (
          <li key={h.id}>
            <Link href={assetPath(h)} className="hover:underline">{h.name}</Link>{" "}
            <span className="text-zinc-500">({displaySymbol(h)})</span>
            {h.transactionCount > 0 && (
              <span className={`ml-2 ${gainColor(h.realizedGain)}`}>
                realised {moneyOrUnknown(h.realizedGain, h.currency)}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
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

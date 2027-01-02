import { gainColor, money, percent } from "@/lib/format";
import type { YearReturn } from "@/lib/returns";

/** The result of your own position per calendar year, with a bar per year. */
export function YearlyReturns({ rows, currency }: { rows: YearReturn[]; currency: string }) {
  const largest = Math.max(0, ...rows.map((r) => Math.abs(r.returnPct ?? 0)));
  return (
    <section className="card overflow-x-auto p-0">
      <h2 className="px-5 pt-5 pb-3 font-semibold">Returns per year ({currency})</h2>
      <table className="table">
        <thead>
          <tr>
            <th>Year</th>
            <th className="num">Start value</th>
            <th className="num">End value</th>
            <th className="num">Result</th>
            <th className="num">Return</th>
            <th className="w-1/4" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.year}>
              <td>
                {r.year}
                {r.current && <span className="text-xs text-zinc-500"> (so far)</span>}
              </td>
              <td className="num">{money(r.startValue, currency)}</td>
              <td className="num">{money(r.endValue, currency)}</td>
              <td className={`num ${gainColor(r.result)}`}>{money(r.result, currency)}</td>
              <td className={`num ${gainColor(r.returnPct)}`}>{percent(r.returnPct)}</td>
              <td>
                {r.returnPct != null && largest > 0 && (
                  <div
                    className={`h-2 rounded-full ${r.returnPct >= 0 ? "bg-emerald-500" : "bg-rose-500"}`}
                    style={{ width: `${Math.max(2, (Math.abs(r.returnPct) / largest) * 100)}%` }}
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="px-5 py-3 text-xs text-zinc-500">
        Result: what your own position made in the year, fees included: value at the end minus value at the start,
        minus what you bought, plus what you sold. Return: how the investment did while you held it (time-weighted,
        without fees), so buying or selling more does not change it. Dividends are not included. Before a starting
        amount nothing is counted for that account.
      </p>
    </section>
  );
}

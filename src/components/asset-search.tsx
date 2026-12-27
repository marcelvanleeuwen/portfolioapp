import { addAsset } from "@/app/actions";
import { SubmitButton } from "@/components/submit-button";
import type { AssetType } from "@/lib/asset-types";
import { searchAssets, type SearchResult } from "@/lib/market";

/** Search box with results that can be added. The page that shows this must check the login first. */
export async function AssetSearch({ type, query }: { type: AssetType; query: string }) {
  let results: SearchResult[] = [];
  let error: string | null = null;
  if (query) {
    try {
      results = await searchAssets(query, type);
    } catch {
      error = "The Yahoo Finance search failed. Please try again in a moment.";
    }
  }

  return (
    <>
      <form className="flex gap-2">
        <input name="q" defaultValue={query} placeholder={type === "ETF" ? "Ticker, name or ISIN" : "Ticker or name"} className="input max-w-md" autoFocus />
        <button type="submit" className="btn">Search</button>
      </form>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {query && !error && (
        <section className="card p-0">
          {results.length === 0 ? (
            <p className="p-5 text-sm text-zinc-500">No {type === "ETF" ? "ETFs" : "coins"} found for &quot;{query}&quot;.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Symbol</th>
                  <th>{type === "ETF" ? "Exchange" : "Currency"}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.symbol}>
                    <td className="font-medium">{r.name}</td>
                    <td className="font-mono text-xs">{r.symbol}</td>
                    <td>{r.exchange ?? r.currency}</td>
                    <td className="text-right">
                      <form action={addAsset.bind(null, type, r.symbol)}>
                        <SubmitButton className="btn-ghost" pendingText="Adding…">Add</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </>
  );
}

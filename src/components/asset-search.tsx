import Link from "next/link";
import { ASSET_TYPES, displaySymbol, type AssetType } from "@/lib/asset-types";
import { price } from "@/lib/format";
import { NewAsset } from "./new-asset";
import { searchAssets, type SearchResult } from "@/lib/market";

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Search box with results. ?add=<symbol> shows the form to add that one, on the same page.
 * The page that shows this must check the login first.
 */
export async function AssetSearch({ type, searchParams }: { type: AssetType; searchParams: SearchParams }) {
  const query = typeof searchParams.q === "string" ? searchParams.q.trim() : "";
  const symbol = typeof searchParams.add === "string" ? searchParams.add : "";
  const resultsPath = `${ASSET_TYPES[type].path}/new?${new URLSearchParams({ q: query })}`;
  if (symbol) return <NewAsset type={type} symbol={symbol} backPath={resultsPath} />;

  let results: SearchResult[] = [];
  let error: string | null = null;
  if (query) {
    try {
      results = await searchAssets(query, type);
    } catch {
      error = "The search failed. Please try again in a moment.";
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
                  {type === "ETF" ? (
                    <th>Exchange</th>
                  ) : (
                    <>
                      <th className="num">Price (EUR)</th>
                      <th className="num">Price (USD)</th>
                    </>
                  )}
                  <th />
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.symbol}>
                    <td className="font-medium">{r.name}</td>
                    <td className="font-mono text-xs">{displaySymbol({ type, symbol: r.symbol })}</td>
                    {r.price ? (
                      <>
                        <td className="num">{price(r.price.eur, "EUR")}</td>
                        <td className="num">{price(r.price.usd, "USD")}</td>
                      </>
                    ) : (
                      <td>{r.exchange}</td>
                    )}
                    <td className="text-right">
                      <Link href={`${resultsPath}&${new URLSearchParams({ add: r.symbol })}`} prefetch={false} className="btn-ghost">
                        Add
                      </Link>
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

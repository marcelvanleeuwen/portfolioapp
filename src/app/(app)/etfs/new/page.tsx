import { addEtf } from "@/app/actions";
import { searchEtfs, type SearchResult } from "@/lib/market";
import { requireLogin } from "@/lib/session";
import { SubmitButton } from "@/components/submit-button";

export default async function NewEtfPage({ searchParams }: PageProps<"/etfs/new">) {
  await requireLogin();
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.trim() : "";

  let results: SearchResult[] = [];
  let error: string | null = null;
  if (query) {
    try {
      results = await searchEtfs(query);
    } catch {
      error = "Zoeken bij Yahoo Finance is mislukt. Probeer het zo opnieuw.";
    }
  }

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">ETF toevoegen</h1>
        <p className="text-sm text-zinc-500">
          Zoek op ticker, naam of ISIN, bijvoorbeeld VWCE, &quot;S&amp;P 500&quot; of IE00B3RBWM25. Kies daarna de beurs
          waarop je de ETF hebt gekocht.
        </p>
      </div>

      <form className="flex gap-2">
        <input name="q" defaultValue={query} placeholder="Ticker, naam of ISIN" className="input max-w-md" autoFocus />
        <button type="submit" className="btn">Zoeken</button>
      </form>

      {error && <p className="text-sm text-rose-600">{error}</p>}

      {query && !error && (
        <section className="card p-0">
          {results.length === 0 ? (
            <p className="p-5 text-sm text-zinc-500">Geen ETF&apos;s gevonden voor &quot;{query}&quot;.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Naam</th>
                  <th>Symbool</th>
                  <th>Beurs</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.symbol}>
                    <td className="font-medium">{r.name}</td>
                    <td className="font-mono text-xs">{r.symbol}</td>
                    <td>{r.exchange}</td>
                    <td className="text-right">
                      <form action={addEtf.bind(null, r.symbol)}>
                        <SubmitButton className="btn-ghost" pendingText="Toevoegen…">Toevoegen</SubmitButton>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}
    </main>
  );
}

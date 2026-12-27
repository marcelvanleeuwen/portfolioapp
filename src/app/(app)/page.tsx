import Link from "next/link";
import { ClosedHoldings, HoldingsTable, PortfolioStats } from "@/components/portfolio";
import { getPortfolio } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";

export default async function OverviewPage() {
  await requireLogin();
  const p = await getPortfolio();
  const etfs = p.holdings.filter((h) => h.type === "ETF" && h.quantity > 0);
  const crypto = p.holdings.filter((h) => h.type === "CRYPTO" && h.quantity > 0);

  return (
    <main className="space-y-8">
      <PortfolioStats summary={p} />

      <section className="card overflow-x-auto p-0">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="font-semibold">ETFs</h2>
          <Link href="/etfs/new" className="btn">Add ETF</Link>
        </div>
        {etfs.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-zinc-500">No ETFs yet. Add one and enter your first buy.</p>
        ) : (
          <HoldingsTable holdings={etfs} summary={p} />
        )}
      </section>

      {crypto.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <h2 className="font-semibold">Crypto</h2>
            <Link href="/crypto/new" className="btn">Add crypto</Link>
          </div>
          <HoldingsTable holdings={crypto} summary={p} />
        </section>
      )}

      <ClosedHoldings holdings={p.holdings.filter((h) => h.quantity === 0)} />
    </main>
  );
}

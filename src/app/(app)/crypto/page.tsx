import Link from "next/link";
import { ClosedHoldings, HoldingsTable, PortfolioStats } from "@/components/portfolio";
import { getPortfolio } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";

export default async function CryptoPage() {
  await requireLogin();
  const p = await getPortfolio("CRYPTO");
  const open = p.holdings.filter((h) => h.quantity > 0);

  return (
    <main className="space-y-8">
      <PortfolioStats summary={p} />

      <section className="card overflow-x-auto p-0">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="font-semibold">Crypto</h2>
          <Link href="/crypto/new" className="btn">Add crypto</Link>
        </div>
        {open.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-zinc-500">No crypto yet. Add a coin and enter your first buy.</p>
        ) : (
          <HoldingsTable holdings={open} summary={p} />
        )}
      </section>

      <ClosedHoldings holdings={p.holdings.filter((h) => h.quantity === 0)} />
    </main>
  );
}

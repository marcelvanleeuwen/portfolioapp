import Link from "next/link";
import { ClosedHoldings, HoldingsTable, PortfolioStats } from "@/components/portfolio";
import type { AssetType } from "@/lib/asset-types";
import { getPortfolio, type PortfolioSummary } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";

export default async function OverviewPage() {
  await requireLogin();
  const p = await getPortfolio();

  return (
    <main className="space-y-8">
      <PortfolioStats summary={p} />
      <Holdings summary={p} type="ETF" title="ETFs" addPath="/etfs/new" addText="Add ETF" />
      <Holdings summary={p} type="CRYPTO" title="Crypto" addPath="/crypto/new" addText="Add crypto" />
      <ClosedHoldings holdings={p.holdings.filter((h) => h.quantity === 0)} />
    </main>
  );
}

function Holdings({
  summary,
  type,
  title,
  addPath,
  addText,
}: {
  summary: PortfolioSummary;
  type: AssetType;
  title: string;
  addPath: string;
  addText: string;
}) {
  const holdings = summary.holdings.filter((h) => h.type === type && h.quantity > 0);
  return (
    <section className="card overflow-x-auto p-0">
      <div className="flex items-center justify-between px-5 pt-5 pb-3">
        <h2 className="font-semibold">{title}</h2>
        <Link href={addPath} className="btn">{addText}</Link>
      </div>
      {holdings.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-zinc-500">Nothing here yet. Click {addText} and enter your first buy.</p>
      ) : (
        <HoldingsTable holdings={holdings} summary={summary} />
      )}
    </section>
  );
}

import { AssetSearch } from "@/components/asset-search";
import { requireLogin } from "@/lib/session";

export default async function NewEtfPage({ searchParams }: PageProps<"/etfs/new">) {
  await requireLogin();
  const { q } = await searchParams;

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Add ETF</h1>
        <p className="text-sm text-zinc-500">
          Search by ticker, name or ISIN, for example VWCE, &quot;S&amp;P 500&quot; or IE00B3RBWM25. Then choose the
          exchange where you bought the ETF.
        </p>
      </div>
      <AssetSearch type="ETF" query={typeof q === "string" ? q.trim() : ""} />
    </main>
  );
}

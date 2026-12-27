import { AssetSearch } from "@/components/asset-search";
import { requireLogin } from "@/lib/session";

export default async function NewCoinPage({ searchParams }: PageProps<"/crypto/new">) {
  await requireLogin();
  const { q } = await searchParams;

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Add crypto</h1>
        <p className="text-sm text-zinc-500">
          Search by ticker or name, for example BTC or Ethereum. Prices are in euros if available, otherwise in dollars.
        </p>
      </div>
      <AssetSearch type="CRYPTO" query={typeof q === "string" ? q.trim() : ""} />
    </main>
  );
}

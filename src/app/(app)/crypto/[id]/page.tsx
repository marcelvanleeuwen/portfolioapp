import { AssetDetails } from "@/components/asset-details";
import { requireLogin } from "@/lib/session";

export default async function CoinPage({ params, searchParams }: PageProps<"/crypto/[id]">) {
  await requireLogin();
  const { id } = await params;
  const { edit } = await searchParams;
  return <AssetDetails id={id} type="CRYPTO" edit={edit} />;
}

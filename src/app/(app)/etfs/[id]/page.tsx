import { AssetDetails } from "@/components/asset-details";
import { requireLogin } from "@/lib/session";

export default async function EtfPage({ params, searchParams }: PageProps<"/etfs/[id]">) {
  await requireLogin();
  const { id } = await params;
  const { edit } = await searchParams;
  return <AssetDetails id={id} type="ETF" edit={edit} />;
}

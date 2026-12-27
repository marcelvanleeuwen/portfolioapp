import Link from "next/link";
import { notFound } from "next/navigation";
import { ClosedHoldings, HoldingsTable, PortfolioStats } from "@/components/portfolio";
import { describePlatform } from "@/lib/platforms";
import { getAccounts } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";
import { DeleteAccountButton, RenameAccountForm } from "../account-forms";

export default async function AccountPage({ params }: PageProps<"/accounts/[id]">) {
  await requireLogin();
  const { id } = await params;
  const account = (await getAccounts()).find((a) => a.id === id);
  if (!account) notFound();
  const open = account.holdings.filter((h) => h.quantity > 0);

  return (
    <main className="space-y-6">
      <div>
        <Link href="/accounts" className="text-sm text-zinc-500 hover:underline">← Accounts</Link>
        <h1 className="mt-2 text-xl font-semibold">{account.name}</h1>
        <p className="text-sm text-zinc-500">{describePlatform(account.platform, account.name)}</p>
      </div>

      <PortfolioStats summary={account} />

      <section className="card overflow-x-auto p-0">
        <h2 className="px-5 pt-5 pb-3 font-semibold">Holdings in this account</h2>
        {open.length === 0 ? (
          <p className="px-5 pb-6 text-sm text-zinc-500">
            No holdings. Open an ETF or coin and add a transaction for this account.
          </p>
        ) : (
          <HoldingsTable holdings={open} summary={account} />
        )}
      </section>

      <ClosedHoldings holdings={account.holdings.filter((h) => h.quantity === 0)} />

      <section className="card flex flex-wrap items-end justify-between gap-4">
        <RenameAccountForm accountId={account.id} name={account.name} />
        <DeleteAccountButton accountId={account.id} name={account.name} transactionCount={account.transactionCount} />
      </section>
    </main>
  );
}

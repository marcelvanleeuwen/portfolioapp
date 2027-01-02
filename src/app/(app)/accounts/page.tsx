import Link from "next/link";
import { gainColor, money, moneyOrUnknown, percent } from "@/lib/format";
import { describePlatform } from "@/lib/platforms";
import { getAccounts } from "@/lib/portfolio";
import { requireLogin } from "@/lib/session";
import { AddAccountForm, DeleteAccountButton } from "./account-forms";

export default async function AccountsPage() {
  await requireLogin();
  const accounts = await getAccounts();

  return (
    <main className="space-y-6">
      <h1 className="text-xl font-semibold">Accounts</h1>

      <section className="card overflow-x-auto p-0">
        {accounts.length === 0 ? (
          <p className="p-5 text-sm text-zinc-500">No accounts yet. Add your broker or exchange below.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th className="num">Holdings</th>
                <th className="num">Invested</th>
                <th className="num">Value</th>
                <th className="num">Unrealised result</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {accounts.map((a) => (
                <tr key={a.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                  <td>
                    <Link href={`/accounts/${a.id}`} className="font-medium hover:underline">{a.name}</Link>
                    <div className="text-xs text-zinc-500">{describePlatform(a.platform, a.name)}</div>
                    {a.incomplete && <div className="text-xs text-amber-600">Some prices are missing</div>}
                    {a.unknownCost.length > 0 && (
                      <div className="text-xs text-zinc-500">Purchase price unknown: {a.unknownCost.join(", ")}</div>
                    )}
                  </td>
                  <td className="num">{a.holdings.filter((h) => h.quantity > 0).length}</td>
                  <td className="num">{moneyOrUnknown(a.totalCost, a.baseCurrency)}</td>
                  <td className="num">{money(a.totalValue, a.baseCurrency)}</td>
                  <td className={`num ${gainColor(a.totalGain)}`}>
                    {moneyOrUnknown(a.totalGain, a.baseCurrency)}
                    <div className="text-xs">{percent(a.totalGainPct)}</div>
                  </td>
                  <td className="text-right">
                    <DeleteAccountButton accountId={a.id} name={a.name} transactionCount={a.transactionCount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="card max-w-md">
        <h2 className="mb-4 font-semibold">Add account</h2>
        <AddAccountForm />
      </section>
    </main>
  );
}

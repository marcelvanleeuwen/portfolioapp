import { asc } from "drizzle-orm";
import { db } from "@/lib/db";
import { accountOptions, newAccountPlatform } from "@/lib/platforms";
import { accountTable } from "@/lib/schema";
import { requireLogin } from "@/lib/session";
import { ImportForm } from "./import-form";

export default async function ImportPage() {
  await requireLogin();
  const accounts = await db.select().from(accountTable).orderBy(asc(accountTable.name));
  const bitvavo = accounts.filter((a) => a.platform === "bitvavo");
  const { options } = accountOptions(bitvavo, "exchange");
  // Your own Bitvavo accounts, or else the option to create one. Leave out other exchanges.
  const choices = options.filter((o) => bitvavo.some((a) => a.id === o.id) || newAccountPlatform(o.id)?.id === "bitvavo");

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Import</h1>
        <p className="text-sm text-zinc-500">
          Add your Bitvavo transactions from a CSV file. In Bitvavo, open your transaction history and export the full
          history as CSV. You see a preview first. Nothing is saved until you confirm.
        </p>
      </div>
      <ImportForm accounts={choices} />
    </main>
  );
}

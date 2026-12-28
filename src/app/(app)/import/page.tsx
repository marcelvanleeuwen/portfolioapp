import { asc } from "drizzle-orm";
import { db } from "@/lib/db";
import { accountOptions, newAccountPlatform, PLATFORMS } from "@/lib/platforms";
import { accountTable } from "@/lib/schema";
import { requireLogin } from "@/lib/session";
import { ImportForm } from "./import-form";

export default async function ImportPage() {
  await requireLogin();
  const accounts = await db.select().from(accountTable).orderBy(asc(accountTable.name));
  // Your own accounts at these platforms, or else the option to create one. Leave out other platforms.
  const choices = (["mexem", "bitvavo", "okx"] as const).flatMap((platform) => {
    const own = accounts.filter((a) => a.platform === platform);
    const { options } = accountOptions(own, PLATFORMS.find((p) => p.id === platform)!.type);
    return options
      .filter((o) => own.some((a) => a.id === o.id) || newAccountPlatform(o.id)?.id === platform)
      .map((o) => ({ ...o, platform }));
  });

  return (
    <main className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Import</h1>
        <p className="text-sm text-zinc-500">
          Add your Mexem, Bitvavo or OKX transactions from a CSV file. You see a preview first. Nothing is saved until
          you confirm.
        </p>
      </div>
      <ImportForm accounts={choices} />
    </main>
  );
}

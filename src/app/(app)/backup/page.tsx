import { requireLogin } from "@/lib/session";
import { BackupForm } from "./backup-form";

export default async function BackupPage() {
  await requireLogin();
  return (
    <main className="space-y-6">
      <h1 className="text-xl font-semibold">Backup</h1>
      <section className="card max-w-2xl space-y-3">
        <h2 className="font-semibold">Download a backup</h2>
        <p className="text-sm text-zinc-500">
          One file with all your accounts, investments and transactions. Prices are not in it, the app fetches those
          again. Keep the file outside the server, for example on your computer. It is not encrypted, so keep it private.
        </p>
        {/* A plain link: the file is a download, not a page. */}
        <a href="/api/backup" download className="btn inline-block">Download backup</a>
      </section>

      <section className="card max-w-2xl space-y-3">
        <h2 className="font-semibold">Restore a backup</h2>
        <p className="text-sm text-zinc-500">
          Adds everything from the file that is missing here. Nothing is deleted or added twice, and transactions that
          are already here stay as they are. Transactions that you deleted after the backup do come back.
        </p>
        <BackupForm />
      </section>
    </main>
  );
}

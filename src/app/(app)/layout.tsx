import Link from "next/link";
import { logout } from "@/app/actions";
import { Logo } from "@/components/logo";
import { requireLogin } from "@/lib/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireLogin();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between">
        <nav className="flex flex-wrap items-center gap-1">
          <Link href="/" className="mr-4 flex items-center gap-2 font-semibold">
            <Logo />
            <span>Portfolio</span>
          </Link>
          <Link href="/" className="btn-ghost">Overview</Link>
          <Link href="/accounts" className="btn-ghost">Accounts</Link>
          <Link href="/etfs/new" className="btn-ghost">Add ETF</Link>
          <Link href="/crypto/new" className="btn-ghost">Add crypto</Link>
          <Link href="/import" className="btn-ghost">Import</Link>
          <Link href="/backup" className="btn-ghost">Backup</Link>
        </nav>
        <form action={logout}>
          <button type="submit" className="btn-ghost">Log out</button>
        </form>
      </header>
      {children}
    </div>
  );
}

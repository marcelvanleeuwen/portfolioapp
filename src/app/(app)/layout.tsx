import Link from "next/link";
import { logout } from "@/app/actions";
import { requireLogin } from "@/lib/session";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  await requireLogin();
  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-8 flex items-center justify-between">
        <nav className="flex items-center gap-1">
          <Link href="/" className="mr-4 font-semibold">Portfolio</Link>
          <Link href="/" className="btn-ghost">Overzicht</Link>
          <Link href="/etfs/new" className="btn-ghost">ETF toevoegen</Link>
        </nav>
        <form action={logout}>
          <button type="submit" className="btn-ghost">Uitloggen</button>
        </form>
      </header>
      {children}
    </div>
  );
}

"use client";

/** Shown instead of a page that fails, for example while the database is not available. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="card max-w-md space-y-3">
      <h1 className="font-semibold">This page cannot be shown right now</h1>
      <p className="text-sm text-zinc-500">
        The database may be starting or temporarily unavailable. Your data is not affected. Please try again in a moment.
      </p>
      <button type="button" onClick={() => retry()} className="btn">Try again</button>
    </main>
  );
}

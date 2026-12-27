"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { TRANSACTION_TYPES } from "@/lib/asset-types";
import { money, number, price } from "@/lib/format";
import type { ImportPreview, ImportStatus } from "@/lib/import";
import { importCsv, previewCsv } from "./actions";

const MAX_BYTES = 3 * 1024 * 1024;

const STATUS: Record<ImportStatus, string> = {
  new: "New",
  imported: "Already imported",
  similar: "Looks like one you entered yourself",
  unavailable: "Not possible: Bitvavo no longer has a price for this coin",
};

export function ImportForm({ accounts }: { accounts: { id: string; name: string }[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [accountId, setAccountId] = useState(accounts[0].id);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ error?: string; count?: number }>({});
  const [pending, startTransition] = useTransition();

  function formData(selected: File, account: string) {
    const data = new FormData();
    data.set("file", selected);
    data.set("accountId", account);
    return data;
  }

  function showPreview(selected: File | null, account: string) {
    setFile(selected);
    setAccountId(account);
    setPreview(null);
    setMessage({});
    if (!selected) return;
    if (selected.size > MAX_BYTES) return setMessage({ error: "This file is too large. Export one year at a time." });
    startTransition(async () => {
      const result = await previewCsv(formData(selected, account));
      setPreview(result.preview ?? null);
      setChosen(new Set(result.preview?.trades.filter((t) => t.status === "new").map((t) => t.externalId)));
      setMessage({ error: result.error });
    });
  }

  function save() {
    if (!file) return;
    startTransition(async () => {
      const data = formData(file, accountId);
      chosen.forEach((id) => data.append("id", id));
      const result = await importCsv(data);
      setMessage(result);
      if (result.count != null) {
        setPreview(null);
        setFile(null);
      }
    });
  }

  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  }

  if (message.count != null) {
    return (
      <section className="card max-w-md space-y-4">
        <p className="text-sm text-emerald-600">
          {message.count} {message.count === 1 ? "transaction" : "transactions"} imported.
        </p>
        <div className="flex gap-2">
          <Link href="/" className="btn">To the overview</Link>
          <button type="button" onClick={() => setMessage({})} className="btn-ghost">Import another file</button>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="card max-w-md space-y-3">
        <div>
          <label htmlFor="accountId" className="label">Account</label>
          <select
            id="accountId"
            value={accountId}
            disabled={pending}
            onChange={(e) => showPreview(file, e.target.value)}
            className="input"
          >
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="file" className="label">Bitvavo CSV file</label>
          <input
            id="file"
            type="file"
            accept=".csv,text/csv"
            disabled={pending}
            onChange={(e) => showPreview(e.target.files?.[0] ?? null, accountId)}
            className="input"
          />
        </div>
        {pending && <p className="text-sm text-zinc-500">{preview ? "Importing…" : "Reading the file…"}</p>}
        {message.error && <p className="text-sm text-rose-600">{message.error}</p>}
      </section>

      {preview && <Preview preview={preview} chosen={chosen} toggle={toggle} />}
      {preview && preview.trades.length > 0 && (
        <button type="button" onClick={save} disabled={pending || chosen.size === 0} className="btn">
          {pending ? "Importing…" : `Import ${chosen.size} ${chosen.size === 1 ? "transaction" : "transactions"}`}
        </button>
      )}
    </>
  );
}

function Preview({ preview, chosen, toggle }: { preview: ImportPreview; chosen: Set<string>; toggle: (id: string) => void }) {
  const { trades, transfers, skipped, problems } = preview;
  const totals = [...Map.groupBy(trades.filter((t) => chosen.has(t.externalId)), (t) => t.coin)].map(([coin, own]) => ({
    coin,
    quantity: own.reduce((sum, t) => sum + (t.type === "SELL" ? -t.quantity : t.quantity), 0),
  }));

  return (
    <>
      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">Preview</h2>
        <p>
          {chosen.size} of {trades.length} transactions chosen
          {totals.length > 0 && <>: {totals.map((t) => `${t.quantity > 0 ? "+" : ""}${number(t.quantity)} ${t.coin}`).join(", ")}</>}.
        </p>
        {skipped > 0 && (
          <p className="text-zinc-500">{skipped} lines skipped: deposits, withdrawals and rebates in euros, and cancelled withdrawals.</p>
        )}
        {transfers.length > 0 && (
          <div>
            <p>
              Coins you moved to or from another wallet are not imported. The app keeps counting coins you sent away as if
              they are still on Bitvavo:
            </p>
            <ul className="list-inside list-disc text-zinc-500">
              {transfers.map((t, i) => (
                <li key={i}>{t.date}: {number(Math.abs(t.quantity))} {t.coin} {t.quantity > 0 ? "received" : "sent away"}</li>
              ))}
            </ul>
          </div>
        )}
        {problems.length > 0 && (
          <div className="text-rose-600">
            <p>These lines are not understood and will not be imported:</p>
            <ul className="list-inside list-disc">
              {problems.map((p, i) => <li key={i}>{p}</li>)}
            </ul>
          </div>
        )}
      </section>

      {trades.length > 0 && (
        <section className="card overflow-x-auto p-0">
          <table className="table">
            <thead>
              <tr>
                <th />
                <th>Date</th>
                <th>Type</th>
                <th>Coin</th>
                <th className="num">Quantity</th>
                <th className="num">Price</th>
                <th className="num">Fee</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => {
                const canImport = t.status === "new" || t.status === "similar";
                return (
                  <tr key={t.externalId} className={canImport ? undefined : "text-zinc-400"}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Import ${t.date} ${t.type} ${t.coin}`}
                        checked={chosen.has(t.externalId)}
                        disabled={!canImport}
                        onChange={() => toggle(t.externalId)}
                      />
                    </td>
                    <td className="whitespace-nowrap">{t.date.split("-").reverse().join("/")}</td>
                    <td>{TRANSACTION_TYPES[t.type]}</td>
                    <td className="font-mono text-xs">{t.coin}</td>
                    <td className="num">{number(t.quantity)}</td>
                    <td className="num">{t.currency ? price(t.unitPrice, t.currency) : "free"}</td>
                    <td className="num">{t.currency ? money(t.fee, t.currency) : "–"}</td>
                    <td>{STATUS[t.status]}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

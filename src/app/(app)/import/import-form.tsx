"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { TRANSACTION_TYPES } from "@/lib/asset-types";
import { money, number, price } from "@/lib/format";
import type { ImportPreview, ImportStatus } from "@/lib/import";
import { importCsv, previewCsv } from "./actions";

const MAX_BYTES = 3 * 1024 * 1024;

const STATUS: Record<Exclude<ImportStatus, "unavailable">, string> = {
  new: "New",
  imported: "Already imported",
  similar: "Looks like one you already have",
};

type ImportPlatform = "bitvavo" | "mexem" | "okx";

const PLATFORM_TEXT: Record<ImportPlatform, { file: string; help: string; unavailable: string }> = {
  bitvavo: {
    file: "Bitvavo CSV file",
    help: "In Bitvavo, open your transaction history and export the full history as CSV.",
    unavailable: "Not possible: Bitvavo no longer has a price for this coin",
  },
  okx: {
    file: "OKX CSV file",
    help:
      "On the OKX website, go to Assets, Order center. Download your Trading History (buys and sales) and your Funding " +
      "History (rewards) as CSV, in English. Import them one at a time, the oldest first.",
    unavailable: "Not possible: the app gets its prices from Bitvavo, and this coin is not there",
  },
  mexem: {
    file: "Mexem CSV file",
    help:
      "In the Mexem client portal, export your Transaction History as CSV, in English and from your first purchase until now. " +
      "An Activity Statement also works.",
    unavailable: "Not possible: not an ETF, or not found on Yahoo Finance in this currency",
  },
};

export function ImportForm({ accounts }: { accounts: { id: string; name: string; platform: ImportPlatform }[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [accountId, setAccountId] = useState(accounts[0].id);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ error?: string; count?: number }>({});
  const [pending, startTransition] = useTransition();
  const text = PLATFORM_TEXT[(accounts.find((a) => a.id === accountId) ?? accounts[0]).platform];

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
          <label htmlFor="file" className="label">{text.file}</label>
          <input
            id="file"
            type="file"
            accept=".csv,text/csv"
            disabled={pending}
            onChange={(e) => showPreview(e.target.files?.[0] ?? null, accountId)}
            className="input"
          />
          <p className="mt-1 text-sm text-zinc-500">{text.help}</p>
        </div>
        {pending && <p className="text-sm text-zinc-500">{preview ? "Importing…" : "Reading the file…"}</p>}
        {message.error && <p className="text-sm text-rose-600">{message.error}</p>}
      </section>

      {preview && <Preview preview={preview} chosen={chosen} toggle={toggle} unavailable={text.unavailable} />}
      {preview && preview.trades.length > 0 && (
        <button type="button" onClick={save} disabled={pending || chosen.size === 0} className="btn">
          {pending ? "Importing…" : `Import ${chosen.size} ${chosen.size === 1 ? "transaction" : "transactions"}`}
        </button>
      )}
    </>
  );
}

function Preview({ preview, chosen, toggle, unavailable }: {
  preview: ImportPreview;
  chosen: Set<string>;
  toggle: (id: string) => void;
  unavailable: string;
}) {
  const { trades, notes, problems } = preview;
  const totals = [...Map.groupBy(trades.filter((t) => chosen.has(t.externalId)), (t) => t.ticker)].map(([ticker, own]) => ({
    ticker,
    quantity: own.reduce((sum, t) => sum + (t.type === "SELL" ? -t.quantity : t.quantity), 0),
  }));

  return (
    <>
      <section className="card space-y-2 text-sm">
        <h2 className="font-semibold">Preview</h2>
        <p>
          {chosen.size} of {trades.length} transactions chosen
          {totals.length > 0 && <>: {totals.map((t) => `${t.quantity > 0 ? "+" : ""}${number(t.quantity)} ${t.ticker}`).join(", ")}</>}.
        </p>
        {notes.map((note) => (
          <div key={note.text}>
            <p className={note.items ? undefined : "text-zinc-500"}>{note.text}</p>
            {note.items && (
              <ul className="list-inside list-disc text-zinc-500">
                {note.items.map((item, i) => <li key={i}>{item}</li>)}
              </ul>
            )}
          </div>
        ))}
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
                <th>Investment</th>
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
                        aria-label={`Import ${t.date} ${t.type} ${t.ticker}`}
                        checked={chosen.has(t.externalId)}
                        disabled={!canImport}
                        onChange={() => toggle(t.externalId)}
                      />
                    </td>
                    <td className="whitespace-nowrap">{t.date.split("-").reverse().join("/")}</td>
                    <td>{TRANSACTION_TYPES[t.type]}</td>
                    <td>
                      <span className="font-mono text-xs">{t.ticker}</span>
                      {t.name && <span className="block text-xs text-zinc-500">{t.name}</span>}
                    </td>
                    <td className="num">{number(t.quantity)}</td>
                    <td className="num">{t.currency ? price(t.unitPrice, t.currency) : "free"}</td>
                    <td className="num">{t.currency ? money(t.fee, t.currency) : "–"}</td>
                    <td>{t.status === "unavailable" ? unavailable : STATUS[t.status]}</td>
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

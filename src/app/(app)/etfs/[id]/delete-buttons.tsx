"use client";

import { useActionState, useState } from "react";
import { deleteEtf, deleteTransaction, type FormState } from "@/app/actions";

export function DeleteTransactionButton({ transactionId }: { transactionId: string }) {
  const [state, action, pending] = useActionState<FormState>(deleteTransaction.bind(null, transactionId), {});
  return (
    <form action={action} className="inline">
      <button type="submit" disabled={pending} className="btn-ghost px-2 py-1 text-xs" title="Verwijderen">
        Verwijderen
      </button>
      {state.error && <div className="mt-1 max-w-48 text-left text-xs text-rose-600">{state.error}</div>}
    </form>
  );
}

export function DeleteEtfButton({ assetId }: { assetId: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="btn-ghost text-rose-600">
        ETF verwijderen
      </button>
    );
  }
  return (
    <form action={deleteEtf.bind(null, assetId)} className="flex items-center gap-2">
      <span className="text-sm">ETF en alle transacties verwijderen?</span>
      <button type="submit" className="btn bg-rose-600 hover:bg-rose-500 dark:bg-rose-600 dark:text-white">Ja, verwijderen</button>
      <button type="button" onClick={() => setConfirming(false)} className="btn-ghost">Annuleren</button>
    </form>
  );
}

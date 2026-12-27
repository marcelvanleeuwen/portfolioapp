"use client";

import { useActionState, useState } from "react";
import { deleteAsset, deleteTransaction, type FormState } from "@/app/actions";

export function DeleteTransactionButton({ transactionId }: { transactionId: string }) {
  const [state, action, pending] = useActionState<FormState>(deleteTransaction.bind(null, transactionId), {});
  return (
    <form action={action} className="inline">
      <button type="submit" disabled={pending} className="btn-ghost px-2 py-1 text-xs" title="Delete">
        Delete
      </button>
      {state.error && <div className="mt-1 max-w-48 text-left text-xs text-rose-600">{state.error}</div>}
    </form>
  );
}

export function DeleteAssetButton({ assetId, label }: { assetId: string; label: string }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="btn-ghost text-rose-600">
        Delete {label}
      </button>
    );
  }
  return (
    <form action={deleteAsset.bind(null, assetId)} className="flex items-center gap-2">
      <span className="text-sm">Delete this {label} and all its transactions?</span>
      <button type="submit" className="btn bg-rose-600 hover:bg-rose-500 dark:bg-rose-600 dark:text-white">Yes, delete</button>
      <button type="button" onClick={() => setConfirming(false)} className="btn-ghost">Cancel</button>
    </form>
  );
}

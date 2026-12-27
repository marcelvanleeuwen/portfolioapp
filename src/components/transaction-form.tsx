"use client";

import { useActionState, useEffect, useRef } from "react";
import { addTransaction, updateTransaction, type FormState } from "@/app/actions";
import { plainNumber } from "@/lib/format";

export function TransactionForm({
  assetId,
  accounts,
  defaultAccountId,
  currency,
  lastPrice,
  transaction,
}: {
  assetId: string;
  accounts: { id: string; name: string }[];
  /** Without this, the user has to choose */
  defaultAccountId?: string;
  currency: string;
  lastPrice: number | null;
  /** Set to edit this transaction instead of adding a new one */
  transaction?: { id: string; values: Record<string, string> };
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(
    transaction ? updateTransaction.bind(null, transaction.id) : addTransaction.bind(null, assetId),
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const today = new Date().toISOString().slice(0, 10);
  const v = state.values ?? transaction?.values ?? {};

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} key={state.at ?? 0} action={action} className="space-y-3">
      <div>
        <label htmlFor="accountId" className="label">Account</label>
        <select id="accountId" name="accountId" required className="input" defaultValue={v.accountId ?? defaultAccountId ?? ""}>
          {!defaultAccountId && <option value="" disabled>Choose an account</option>}
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="type" className="label">Type</label>
          <select id="type" name="type" className="input" defaultValue={v.type ?? "BUY"}>
            <option value="BUY">Buy</option>
            <option value="SELL">Sell</option>
          </select>
        </div>
        <div>
          <label htmlFor="date" className="label">Date</label>
          <input id="date" name="date" type="date" max={today} defaultValue={v.date ?? today} required className="input" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="quantity" className="label">Quantity</label>
          <input id="quantity" name="quantity" inputMode="decimal" required placeholder="10" defaultValue={v.quantity} className="input" />
        </div>
        <div>
          <label htmlFor="unitPrice" className="label">Price per unit ({currency})</label>
          <input
            id="unitPrice"
            name="unitPrice"
            inputMode="decimal"
            required
            defaultValue={v.unitPrice}
            placeholder={lastPrice ? plainNumber(lastPrice) : ""}
            className="input"
          />
        </div>
      </div>
      <div>
        <label htmlFor="fee" className="label">Transaction fee ({currency})</label>
        <input id="fee" name="fee" inputMode="decimal" placeholder="0" defaultValue={v.fee} className="input" />
      </div>
      <div>
        <label htmlFor="note" className="label">Note (optional)</label>
        <input id="note" name="note" maxLength={200} defaultValue={v.note} className="input" />
      </div>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn w-full">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

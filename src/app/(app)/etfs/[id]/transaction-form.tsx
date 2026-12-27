"use client";

import { useActionState, useEffect, useRef } from "react";
import { addTransaction, type FormState } from "@/app/actions";

export function TransactionForm({
  assetId,
  currency,
  lastPrice,
}: {
  assetId: string;
  currency: string;
  lastPrice: number | null;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(addTransaction.bind(null, assetId), {});
  const formRef = useRef<HTMLFormElement>(null);
  const today = new Date().toISOString().slice(0, 10);
  const v = state.values ?? {};

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} key={state.at ?? 0} action={action} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="type" className="label">Soort</label>
          <select id="type" name="type" className="input" defaultValue={v.type ?? "BUY"}>
            <option value="BUY">Koop</option>
            <option value="SELL">Verkoop</option>
          </select>
        </div>
        <div>
          <label htmlFor="date" className="label">Datum</label>
          <input id="date" name="date" type="date" max={today} defaultValue={v.date ?? today} required className="input" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="quantity" className="label">Aantal</label>
          <input id="quantity" name="quantity" inputMode="decimal" required placeholder="10" defaultValue={v.quantity} className="input" />
        </div>
        <div>
          <label htmlFor="unitPrice" className="label">Prijs per stuk ({currency})</label>
          <input
            id="unitPrice"
            name="unitPrice"
            inputMode="decimal"
            required
            defaultValue={v.unitPrice}
            placeholder={lastPrice ? String(lastPrice).replace(".", ",") : ""}
            className="input"
          />
        </div>
      </div>
      <div>
        <label htmlFor="fee" className="label">Transactiekosten ({currency})</label>
        <input id="fee" name="fee" inputMode="decimal" placeholder="0" defaultValue={v.fee} className="input" />
      </div>
      <div>
        <label htmlFor="note" className="label">Notitie (optioneel)</label>
        <input id="note" name="note" maxLength={200} defaultValue={v.note} className="input" />
      </div>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn w-full">
        {pending ? "Opslaan…" : "Opslaan"}
      </button>
    </form>
  );
}

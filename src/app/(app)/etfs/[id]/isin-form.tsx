"use client";

import { useActionState } from "react";
import { updateIsin, type FormState } from "@/app/actions";

export function IsinForm({ assetId, isin }: { assetId: string; isin: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(updateIsin.bind(null, assetId), {});
  return (
    <form action={action} className="flex items-end gap-2">
      <div>
        <label htmlFor="isin" className="label">ISIN</label>
        <input id="isin" name="isin" defaultValue={isin ?? ""} placeholder="IE00B3RBWM25" className="input w-48 font-mono" />
      </div>
      <button type="submit" disabled={pending} className="btn-ghost">Opslaan</button>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
      {state.ok && !pending && <p className="text-sm text-emerald-600">Opgeslagen</p>}
    </form>
  );
}

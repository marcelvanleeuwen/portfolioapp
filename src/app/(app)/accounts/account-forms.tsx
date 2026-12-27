"use client";

import { useActionState, useState } from "react";
import { addAccount, deleteAccount, renameAccount, type FormState } from "@/app/actions";
import { PLATFORMS, PLATFORM_TYPES } from "@/lib/platforms";

export function AddAccountForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addAccount, {});
  const [platformId, setPlatformId] = useState(PLATFORMS[0].id);
  return (
    <form key={state.at} action={action} className="space-y-3">
      <div>
        <label htmlFor="platform" className="label">Broker or exchange</label>
        <select
          id="platform"
          name="platform"
          value={platformId}
          onChange={(e) => setPlatformId(e.target.value)}
          className="input"
        >
          {PLATFORM_TYPES.map(({ type, plural }) => (
            <optgroup key={type} label={plural}>
              {PLATFORMS.filter((p) => p.type === type).map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </optgroup>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="name" className="label">Name (optional)</label>
        <input
          id="name"
          name="name"
          maxLength={100}
          autoComplete="off"
          defaultValue={state.values?.name}
          placeholder={PLATFORMS.find((p) => p.id === platformId)?.name}
          className="input"
        />
      </div>
      <button type="submit" disabled={pending} className="btn w-full">{pending ? "Adding…" : "Add"}</button>
      <FormMessage state={state} pending={pending} />
    </form>
  );
}

export function RenameAccountForm({ accountId, name }: { accountId: string; name: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(renameAccount.bind(null, accountId), {});
  return (
    <form key={state.at} action={action}>
      <label htmlFor="name" className="label">Name</label>
      <div className="flex gap-2">
        <input
          id="name"
          name="name"
          required
          maxLength={100}
          autoComplete="off"
          defaultValue={state.values?.name ?? name}
          className="input"
        />
        <button type="submit" disabled={pending} className="btn">Save</button>
      </div>
      <FormMessage state={state} pending={pending} />
    </form>
  );
}

function FormMessage({ state, pending }: { state: FormState; pending: boolean }) {
  if (state.error) return <p className="mt-2 text-sm text-rose-600">{state.error}</p>;
  if (state.ok && !pending) return <p className="mt-2 text-sm text-emerald-600">Saved</p>;
  return null;
}

export function DeleteAccountButton({
  accountId,
  name,
  transactionCount,
}: {
  accountId: string;
  name: string;
  transactionCount: number;
}) {
  const [state, action, pending] = useActionState<FormState>(deleteAccount.bind(null, accountId, transactionCount), {});
  const [confirming, setConfirming] = useState(false);
  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className="btn-ghost text-rose-600">Delete</button>
    );
  }
  const transactions = transactionCount === 1 ? "1 transaction" : `${transactionCount} transactions`;
  return (
    <form action={action} className="space-y-2">
      <p className="text-sm">
        Delete {name}
        {transactionCount > 0 && <> and its <strong>{transactions}</strong></>}? You cannot undo this.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setConfirming(false)} className="btn-ghost">Cancel</button>
        <button type="submit" disabled={pending} className="btn bg-rose-600 hover:bg-rose-500 dark:bg-rose-600 dark:text-white">
          Yes, delete
        </button>
      </div>
      {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
    </form>
  );
}

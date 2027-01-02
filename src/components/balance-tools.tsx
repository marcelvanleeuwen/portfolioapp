"use client";

import { useActionState } from "react";
import type { FormState } from "@/app/actions";
import { number, today } from "@/lib/format";

type Account = { id: string; name: string; quantity: number };
type Save = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Move units to another account, and match an account with the balance the exchange shows. */
export function BalanceTools({ accounts, symbol, move, match }: { accounts: Account[]; symbol: string; move: Save; match: Save }) {
  const holding = accounts.filter((a) => a.quantity > 0);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Tool save={move} title="Move to another account" button="Move">
        {(v) => (
          <>
            <p className="text-sm text-zinc-500">
              A sale in the one account and a buy in the other at the average price: the cost moves along, nothing is
              gained or lost.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <Select name="from" label="From" value={v.from} options={holding.map((a) => [a.id, `${a.name} (${number(a.quantity)} ${symbol})`])} />
              <Select name="to" label="To" value={v.to} options={accounts.map((a) => [a.id, a.name])} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <DateField value={v.date} />
              <div>
                <label htmlFor="move-quantity" className="label">Quantity</label>
                <input id="move-quantity" name="quantity" inputMode="decimal" placeholder="Everything" defaultValue={v.quantity} className="input" />
              </div>
            </div>
          </>
        )}
      </Tool>
      <Tool save={match} title="Match with the exchange" button="Match">
        {(v) => (
          <>
            <p className="text-sm text-zinc-500">
              Enter what the exchange shows. If that is less, the difference counts as sold at the close of that day,
              because the real price is not known.
            </p>
            <Select name="accountId" label="Account" value={v.accountId} options={accounts.map((a) => [a.id, `${a.name} (${number(a.quantity)} ${symbol})`])} />
            <div className="grid grid-cols-2 gap-3">
              <DateField value={v.date} />
              <div>
                <label htmlFor="balance" className="label">Balance ({symbol})</label>
                <input id="balance" name="balance" inputMode="decimal" required defaultValue={v.balance} className="input" />
              </div>
            </div>
          </>
        )}
      </Tool>
    </div>
  );
}

function Tool({ save, title, button, children }: { save: Save; title: string; button: string; children: (values: Record<string, string>) => React.ReactNode }) {
  const [state, action, pending] = useActionState<FormState, FormData>(save, {});
  // A new form after every answer: empty after saving, or with what was typed after an error.
  return (
    <section className="card">
      <h2 className="mb-4 font-semibold">{title}</h2>
      <form key={state.at ?? 0} action={action} className="space-y-3">
        {children(state.values ?? {})}
        {state.error && <p className="text-sm text-rose-600">{state.error}</p>}
        {state.ok && <p className="text-sm text-emerald-600">Saved.</p>}
        <button type="submit" disabled={pending} className="btn w-full">{pending ? "Saving…" : button}</button>
      </form>
    </section>
  );
}

function Select({ name, label, value, options }: { name: string; label: string; value?: string; options: [string, string][] }) {
  return (
    <div>
      <label htmlFor={`balance-${name}`} className="label">{label}</label>
      <select id={`balance-${name}`} name={name} required defaultValue={value ?? ""} className="input">
        <option value="" disabled>Choose…</option>
        {options.map(([id, text]) => (
          <option key={id} value={id}>{text}</option>
        ))}
      </select>
    </div>
  );
}

function DateField({ value }: { value?: string }) {
  const max = today();
  return (
    <div>
      <label className="label">
        Date
        <input name="date" type="date" max={max} defaultValue={value ?? max} required className="input" />
      </label>
    </div>
  );
}

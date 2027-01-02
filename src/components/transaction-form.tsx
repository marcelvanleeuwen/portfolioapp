"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/app/actions";
import { plainNumber, today } from "@/lib/format";

type FieldProps = {
  accounts: { id: string; name: string }[];
  /** "broker" or "exchange" */
  accountLabel: string;
  /** Without this, the user has to choose */
  defaultAccountId?: string;
  /** What you can pay with. The first one is the currency of the investment. */
  currencies: string[];
  /** Coins can also be received for free, e.g. from staking, and can get a starting amount */
  canBeReward?: boolean;
  /** The current price in each currency it can be paid with, shown as a suggestion */
  suggestedPrices: Record<string, number>;
};

export function TransactionForm({
  save,
  initialValues,
  ...fields
}: FieldProps & {
  /** Server action that stores the transaction */
  save: (prev: FormState, formData: FormData) => Promise<FormState>;
  /** The current values if this edits a transaction */
  initialValues?: Record<string, string>;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(save, {});
  // The key makes a new form after every answer: empty if it was saved, or with what was typed. It has to be the whole
  // form: React resets a form after its action, and would put the lists in a form that stays back to their first option.
  return (
    <Form
      key={state.at ?? 0}
      {...fields}
      values={state.values ?? initialValues ?? {}}
      action={action}
      pending={pending}
      error={state.error}
    />
  );
}

function Form({
  accounts,
  accountLabel,
  defaultAccountId,
  currencies,
  canBeReward = false,
  suggestedPrices,
  values: v,
  action,
  pending,
  error,
}: FieldProps & {
  values: Record<string, string>;
  action: (formData: FormData) => void;
  pending: boolean;
  error?: string;
}) {
  const maxDate = today();
  const [currency, setCurrency] = useState(v.currency || currencies[0]);
  const [type, setType] = useState(v.type || "BUY");
  const isReward = type === "REWARD";
  const isStart = type === "START";
  // A reward is free: no price and no fee. A starting amount has an optional price and no fee.
  const noPrice = isReward;
  const noFee = isReward || isStart;

  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="accountId" className="label capitalize">{accountLabel}</label>
        <select id="accountId" name="accountId" required className="input" defaultValue={v.accountId ?? defaultAccountId ?? ""}>
          {!defaultAccountId && <option value="" disabled>Choose {accountLabel === "exchange" ? "an exchange" : "a broker"}</option>}
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="type" className="label">Type</label>
          <select id="type" name="type" className="input" value={type} onChange={(e) => setType(e.target.value)}>
            <option value="BUY">Buy</option>
            <option value="SELL">Sell</option>
            {canBeReward && <option value="REWARD">Reward (free)</option>}
            {canBeReward && <option value="START">Starting amount</option>}
          </select>
        </div>
        <div>
          <label htmlFor="date" className="label">Date</label>
          <input id="date" name="date" type="date" max={maxDate} defaultValue={v.date ?? maxDate} required className="input" />
        </div>
      </div>
      {isStart && (
        <p className="text-sm text-zinc-500">
          How many coins this {accountLabel} had on that date, and what you paid per coin on average. If you do not know
          the price, leave it empty: the value still counts, but the result of these coins stays unknown. Earlier
          transactions of this coin in this {accountLabel}, and those on that date, no longer count.
        </p>
      )}
      {currencies.length > 1 && !noPrice && (
        <div>
          <label htmlFor="currency" className="label">Paid with</label>
          <select
            id="currency"
            name="currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="input"
          >
            {currencies.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      )}
      <div className={noPrice ? undefined : "grid grid-cols-2 gap-3"}>
        <div>
          <label htmlFor="quantity" className="label">Quantity</label>
          <input id="quantity" name="quantity" inputMode="decimal" required placeholder="10" defaultValue={v.quantity} className="input" />
        </div>
        {!noPrice && (
          <div>
            <label htmlFor="unitPrice" className="label">{isStart ? "Average price" : "Price per unit"} ({currency})</label>
            <input
              id="unitPrice"
              name="unitPrice"
              inputMode="decimal"
              required={!isStart}
              defaultValue={v.unitPrice}
              placeholder={
                isStart
                  ? "unknown"
                  : suggestedPrices[currency]
                    ? plainNumber(Number(suggestedPrices[currency].toPrecision(6)))
                    : ""
              }
              className="input"
            />
          </div>
        )}
      </div>
      {!noFee && (
        <div>
          <label htmlFor="fee" className="label">Transaction fee ({currency})</label>
          <input id="fee" name="fee" inputMode="decimal" placeholder="0" defaultValue={v.fee} className="input" />
        </div>
      )}
      <div>
        <label htmlFor="note" className="label">Note (optional)</label>
        <input id="note" name="note" maxLength={200} defaultValue={v.note} className="input" />
      </div>
      {error && <p className="text-sm text-rose-600">{error}</p>}
      <button type="submit" disabled={pending} className="btn w-full">
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

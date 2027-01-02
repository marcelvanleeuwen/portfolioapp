// Pure position math, no database. Uses the average cost method, like Ghostfolio.
// Every account is calculated on its own: a sale only uses units and costs from the same account.
// A starting amount (START) says how many units an account had on a date: everything before it, and on that date,
// no longer counts for that account. Its price is what you paid per unit, if you know it. Without a price (stored as 0)
// the cost of those units is unknown, and so are the average price, the result and the result of sales, until the
// account has sold all its units of that coin.

export type TradeInput = {
  accountId: string;
  /** A reward is like a buy that cost nothing. A starting amount replaces everything in the account up to its date. */
  type: "BUY" | "SELL" | "REWARD" | "START";
  date: Date;
  quantity: number;
  unitPrice: number;
  fee: number;
  /** Only used to choose between two starting amounts on the same date: the one entered last counts. */
  createdAt?: Date;
  id?: string;
};

export type Position = {
  quantity: number;
  /** Total cost of the units still held, fees included. Null if a starting amount without a price is part of it. */
  costBasis: number | null;
  averagePrice: number | null;
  /** Profit or loss already locked in by sales. Null if a sale came from units with an unknown cost. */
  realizedGain: number | null;
  totalFees: number;
};

/** A starting amount without a price: what those units cost is unknown. */
export function hasUnknownCost(t: Pick<TradeInput, "type" | "unitPrice">) {
  return t.type === "START" && !(t.unitPrice > 0);
}

const EPSILON = 1e-9;

/** Rounding errors grow with the amount: some coins are held in billions of units. */
const tolerance = (bought: number) => Math.max(EPSILON, bought * 1e-12);

function byAccount<T extends TradeInput>(trades: T[]): T[][] {
  return [...Map.groupBy(trades, (t) => t.accountId).values()];
}

/** Sort key of a starting amount: date, then when it was entered. One that is not saved yet counts as the newest. */
function startOrder(t: TradeInput): [number, number, string] {
  return [t.date.getTime(), t.createdAt?.getTime() ?? Infinity, t.id ?? ""];
}

function isLater(a: TradeInput, b: TradeInput) {
  const [x, y] = [startOrder(a), startOrder(b)];
  return x[0] !== y[0] ? x[0] > y[0] : x[1] !== y[1] ? x[1] > y[1] : x[2] > y[2];
}

/** The newest starting amount of one account, or undefined. On the same date, the one entered last. */
function latestStart<T extends TradeInput>(trades: T[]): T | undefined {
  let latest: T | undefined;
  for (const t of trades) if (t.type === "START" && (!latest || isLater(t, latest))) latest = t;
  return latest;
}

/** The date of the newest starting amount in this account. Transactions on or before it no longer count. */
export function startDate(trades: TradeInput[], accountId: string): Date | undefined {
  return latestStart(trades.filter((t) => t.accountId === accountId))?.date;
}

/** What still counts in one account: the newest starting amount and everything after its date. */
function counted<T extends TradeInput>(trades: T[]): T[] {
  const start = latestStart(trades);
  return start ? trades.filter((t) => t === start || t.date.getTime() > start.date.getTime()) : [...trades];
}

/** The trades that no longer count because a later starting amount replaced them, in every account. */
export function replacedByStart<T extends TradeInput>(trades: T[]): Set<T> {
  const replaced = new Set<T>();
  for (const account of byAccount(trades)) {
    const kept = new Set(counted(account));
    for (const t of account) if (!kept.has(t)) replaced.add(t);
  }
  return replaced;
}

export function calculatePosition(trades: TradeInput[]): Position {
  const total: Position = { quantity: 0, costBasis: 0, averagePrice: 0, realizedGain: 0, totalFees: 0 };
  for (const p of byAccount(trades).map(calculateAccountPosition)) {
    total.quantity += p.quantity;
    // One account with an unknown cost makes the total unknown too.
    total.costBasis = total.costBasis == null || p.costBasis == null ? null : total.costBasis + p.costBasis;
    total.realizedGain = total.realizedGain == null || p.realizedGain == null ? null : total.realizedGain + p.realizedGain;
    total.totalFees += p.totalFees;
  }
  total.averagePrice = total.costBasis == null ? null : total.quantity > EPSILON ? total.costBasis / total.quantity : 0;
  return total;
}

function calculateAccountPosition(trades: TradeInput[]): Position {
  const sorted = counted(trades).sort(
    (a, b) => a.date.getTime() - b.date.getTime() || (a.type === "SELL" ? 1 : -1) - (b.type === "SELL" ? 1 : -1),
  );
  let quantity = 0;
  let bought = 0;
  let costBasis = 0;
  let realizedGain = 0;
  let totalFees = 0;
  // The units held include some with an unknown cost. With the average cost method they mix with the others.
  let costUnknown = false;
  let realizedUnknown = false;

  for (const t of sorted) {
    totalFees += t.fee;
    if (hasUnknownCost(t)) costUnknown = true;
    if (t.type !== "SELL") {
      quantity += t.quantity;
      bought += t.quantity;
      costBasis += t.quantity * t.unitPrice + t.fee;
    } else {
      const average = quantity > EPSILON ? costBasis / quantity : 0;
      const sold = Math.min(t.quantity, quantity);
      if (costUnknown && sold > 0) realizedUnknown = true;
      realizedGain += sold * t.unitPrice - t.fee - sold * average;
      costBasis -= sold * average;
      quantity -= sold;
      if (quantity < tolerance(bought)) {
        // Everything is sold: what is bought after this has a known cost again.
        quantity = 0;
        costBasis = 0;
        costUnknown = false;
      }
    }
  }

  return {
    quantity,
    costBasis: costUnknown ? null : costBasis,
    averagePrice: costUnknown ? null : quantity > EPSILON ? costBasis / quantity : 0,
    realizedGain: realizedUnknown ? null : realizedGain,
    totalFees,
  };
}

/** True if at some date you would have sold more units from an account than you had in it. */
export function sellsMoreThanHeld(trades: TradeInput[]): boolean {
  return byAccount(trades).some(accountSellsMoreThanHeld);
}

function accountSellsMoreThanHeld(trades: TradeInput[]): boolean {
  // On the same date, count what came in before sells.
  const sorted = counted(trades).sort(
    (a, b) => a.date.getTime() - b.date.getTime() || (a.type === "SELL" ? 1 : -1) - (b.type === "SELL" ? 1 : -1),
  );
  let quantity = 0;
  let bought = 0;
  for (const t of sorted) {
    if (t.type !== "SELL") bought += t.quantity;
    quantity += t.type === "SELL" ? -t.quantity : t.quantity;
    if (quantity < -tolerance(bought)) return true;
  }
  return false;
}

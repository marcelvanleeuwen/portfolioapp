// Pure position math, no database. Uses the average cost method, like Ghostfolio.
// Every account is calculated on its own: a sale only uses units and costs from the same account.

export type TradeInput = {
  accountId: string;
  /** A reward is like a buy that cost nothing */
  type: "BUY" | "SELL" | "REWARD";
  date: Date;
  quantity: number;
  unitPrice: number;
  fee: number;
};

export type Position = {
  quantity: number;
  /** Total cost of the units still held, fees included */
  costBasis: number;
  averagePrice: number;
  /** Profit or loss already locked in by sales */
  realizedGain: number;
  totalFees: number;
};

const EPSILON = 1e-9;

/** Rounding errors grow with the amount: some coins are held in billions of units. */
const tolerance = (bought: number) => Math.max(EPSILON, bought * 1e-12);

function byAccount(trades: TradeInput[]): TradeInput[][] {
  return [...Map.groupBy(trades, (t) => t.accountId).values()];
}

export function calculatePosition(trades: TradeInput[]): Position {
  const total: Position = { quantity: 0, costBasis: 0, averagePrice: 0, realizedGain: 0, totalFees: 0 };
  for (const p of byAccount(trades).map(calculateAccountPosition)) {
    total.quantity += p.quantity;
    total.costBasis += p.costBasis;
    total.realizedGain += p.realizedGain;
    total.totalFees += p.totalFees;
  }
  total.averagePrice = total.quantity > EPSILON ? total.costBasis / total.quantity : 0;
  return total;
}

function calculateAccountPosition(trades: TradeInput[]): Position {
  const sorted = [...trades].sort(
    (a, b) => a.date.getTime() - b.date.getTime() || (a.type === "SELL" ? 1 : -1) - (b.type === "SELL" ? 1 : -1),
  );
  let quantity = 0;
  let bought = 0;
  let costBasis = 0;
  let realizedGain = 0;
  let totalFees = 0;

  for (const t of sorted) {
    totalFees += t.fee;
    if (t.type !== "SELL") {
      quantity += t.quantity;
      bought += t.quantity;
      costBasis += t.quantity * t.unitPrice + t.fee;
    } else {
      const average = quantity > EPSILON ? costBasis / quantity : 0;
      const sold = Math.min(t.quantity, quantity);
      realizedGain += sold * t.unitPrice - t.fee - sold * average;
      costBasis -= sold * average;
      quantity -= sold;
      if (quantity < tolerance(bought)) {
        quantity = 0;
        costBasis = 0;
      }
    }
  }

  return {
    quantity,
    costBasis,
    averagePrice: quantity > EPSILON ? costBasis / quantity : 0,
    realizedGain,
    totalFees,
  };
}

/** True if at some date you would have sold more units from an account than you had in it. */
export function sellsMoreThanHeld(trades: TradeInput[]): boolean {
  return byAccount(trades).some(accountSellsMoreThanHeld);
}

function accountSellsMoreThanHeld(trades: TradeInput[]): boolean {
  // On the same date, count what came in before sells.
  const sorted = [...trades].sort(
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

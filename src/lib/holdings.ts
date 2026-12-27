// Pure position math, no database. Uses the average cost method, like Ghostfolio.

export type TradeInput = {
  type: "BUY" | "SELL";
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

export function calculatePosition(trades: TradeInput[]): Position {
  const sorted = [...trades].sort(
    (a, b) => a.date.getTime() - b.date.getTime() || (a.type === "BUY" ? -1 : 1) - (b.type === "BUY" ? -1 : 1),
  );
  let quantity = 0;
  let costBasis = 0;
  let realizedGain = 0;
  let totalFees = 0;

  for (const t of sorted) {
    totalFees += t.fee;
    if (t.type === "BUY") {
      quantity += t.quantity;
      costBasis += t.quantity * t.unitPrice + t.fee;
    } else {
      const average = quantity > EPSILON ? costBasis / quantity : 0;
      const sold = Math.min(t.quantity, quantity);
      realizedGain += sold * t.unitPrice - t.fee - sold * average;
      costBasis -= sold * average;
      quantity -= sold;
      if (quantity < EPSILON) {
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

/** True if at some date you would have sold more units than you owned. */
export function sellsMoreThanHeld(trades: TradeInput[]): boolean {
  // On the same date, count buys before sells.
  const sorted = [...trades].sort(
    (a, b) => a.date.getTime() - b.date.getTime() || (a.type === "BUY" ? -1 : 1) - (b.type === "BUY" ? -1 : 1),
  );
  let quantity = 0;
  for (const t of sorted) {
    quantity += t.type === "BUY" ? t.quantity : -t.quantity;
    if (quantity < -EPSILON) return true;
  }
  return false;
}

// Totals of a portfolio or one account. No database, so it can be tested.

/** What the totals need of each investment */
export type SummaryInput = {
  name: string;
  quantity: number;
  realizedGain: number | null;
  /** Rate to the base currency, null if unknown */
  fxRate: number | null;
  valueBase: number | null;
  /** Null if the rate or the purchase price is unknown */
  costBasisBase: number | null;
};

export type Summary<H> = {
  baseCurrency: string;
  holdings: H[];
  /** Everything with a price, also what has an unknown purchase price */
  totalValue: number;
  /** Invested and result only count investments with a known purchase price. Null if none has one. */
  totalCost: number | null;
  totalGain: number | null;
  totalGainPct: number | null;
  realizedGain: number | null;
  /** Names of investments with an unknown purchase price: left out of invested and results */
  unknownCost: string[];
  /** Some prices or exchange rates were missing, totals are incomplete */
  incomplete: boolean;
};

export function summarize<H extends SummaryInput>(holdings: H[], baseCurrency: string): Summary<H> {
  let totalValue = 0;
  // Value and cost of what has a known purchase price: the result only uses those.
  let knownValue = 0;
  let totalCost = 0;
  let known = 0;
  let unknownHeld = 0;
  let realizedGain = 0;
  let realizedKnown = false;
  let incomplete = false;
  const unknownCost = new Set<string>();
  for (const h of holdings) {
    // What was already earned or lost does not depend on the price of today.
    if (h.realizedGain == null) unknownCost.add(h.name);
    else if (h.fxRate != null) {
      realizedGain += h.realizedGain * h.fxRate;
      realizedKnown = true;
    } else if (h.realizedGain !== 0) incomplete = true;
    if (h.quantity === 0) continue;

    if (h.valueBase == null) {
      incomplete = true;
      continue;
    }
    totalValue += h.valueBase;
    // With a value, the exchange rate is known, so no cost means an unknown purchase price.
    if (h.costBasisBase == null) {
      unknownCost.add(h.name);
      unknownHeld++;
      continue;
    }
    knownValue += h.valueBase;
    totalCost += h.costBasisBase;
    known++;
  }
  // Only when everything held has an unknown purchase price. A coin that is sold out costs nothing now.
  const noneKnown = known === 0 && unknownHeld > 0;
  const totalGain = noneKnown ? null : knownValue - totalCost;

  return {
    baseCurrency,
    holdings,
    totalValue,
    totalCost: noneKnown ? null : totalCost,
    totalGain,
    totalGainPct: totalGain != null && totalCost > 0 ? totalGain / totalCost : null,
    // Unknown only if no investment has a known realised result; otherwise the known part, with the names below it.
    realizedGain: realizedKnown || holdings.every((h) => h.realizedGain != null) ? realizedGain : null,
    unknownCost: [...unknownCost].sort(),
    incomplete,
  };
}

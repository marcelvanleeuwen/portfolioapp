import "server-only";
import { eq } from "drizzle-orm";
import { readAccount } from "./accounts";
import type { AssetType } from "./asset-types";
import { getCoins } from "./bitvavo";
import { parseBitvavoCsv } from "./bitvavo-csv";
import { db } from "./db";
import { date as formatDate, number } from "./format";
import { sellsMoreThanHeld, startDate } from "./holdings";
import { findEtfs, getDailyRate, type EtfToFind } from "./market";
import { parseMexemCsv } from "./mexem-csv";
import { parseOkxCsv } from "./okx-csv";
import { newAccountPlatform } from "./platforms";
import { accountTable, assetTable, quoteTable, transactionTable } from "./schema";

/**
 * new: can be imported. imported: was imported before. similar: you may already have it.
 * unavailable: there is no price for this investment.
 */
export type ImportStatus = "new" | "imported" | "similar" | "unavailable";

type Trade = {
  /** Recognises a transaction that was imported before */
  externalId: string;
  type: "BUY" | "SELL" | "REWARD";
  /** yyyy-mm-dd */
  date: string;
  ticker: string;
  quantity: number;
  unitPrice: number;
  fee: number;
  /** What was paid with. Null for rewards. */
  currency: string | null;
};

/** Something in the file that is not imported, and why */
type Note = { text: string; items?: string[] };

export type ImportPreview = {
  trades: (Trade & { status: ImportStatus; name: string | null })[];
  notes: Note[];
  /** Lines that are not understood, in words */
  problems: string[];
};

type Asset = typeof assetTable.$inferSelect;
type AssetInfo = {
  symbol: string;
  name: string;
  currency: string;
  isin?: string | null;
  exchange?: string | null;
  price: number;
  marketTime: Date | null;
};
/** An investment you already have, or the details to add it */
type Target = { existing: Asset; info?: undefined } | { existing?: undefined; info: AssetInfo };

type ParsedFile = {
  trades: Trade[];
  notes: Note[];
  problems: string[];
  /** Finds the investment of each trade. Left out if there is none. */
  findTargets: (ownAssets: Asset[]) => Promise<Map<Trade, Target>>;
};

/** Something the user can fix, as opposed to a bug. */
export class ImportError extends Error {}

const toDate = (date: string) => new Date(`${date}T00:00:00Z`);

// ---------- Files, by platform ----------

const SOURCES: Record<string, { assetType: AssetType; parse: (csv: string) => ParsedFile }> = {
  bitvavo: { assetType: "CRYPTO", parse: readBitvavo },
  okx: { assetType: "CRYPTO", parse: readOkx },
  mexem: { assetType: "ETF", parse: readMexem },
};

function readBitvavo(csv: string): ParsedFile {
  const { trades, transfers, skipped, problems } = parseBitvavoCsv(csv);
  const notes: Note[] = [];
  if (skipped > 0) {
    notes.push({ text: `${skipped} lines skipped: deposits, withdrawals and rebates in euros, and cancelled withdrawals.` });
  }
  if (transfers.length > 0) {
    notes.push({
      text: "Coins you moved to or from another wallet are not imported. The app keeps counting coins you sent away as if they are still on Bitvavo:",
      items: describeTransfers(transfers),
    });
  }
  const own = trades.map(({ coin, ...t }) => ({ ...t, ticker: coin }));
  return {
    trades: own,
    notes,
    problems,
    findTargets: (ownAssets) => findCoins(own, ownAssets),
  };
}

function readOkx(csv: string): ParsedFile {
  const { trades, transfers, skipped, problems } = parseOkxCsv(csv);
  const notes: Note[] = [];
  if (skipped > 0) {
    notes.push({
      text: `${skipped} lines skipped: moves within OKX, such as staking, and everything between euros, dollars, USDC, USDT and USDG. The app sees those as money.`,
    });
  }
  if (transfers.length > 0) {
    notes.push({
      text: "Coins you moved to or from another wallet are not imported. The app keeps counting them in the account where you bought them:",
      items: describeTransfers(transfers),
    });
  }
  const own = trades.map(({ coin, ...t }) => ({ ...t, ticker: coin }));
  return { trades: own, notes, problems, findTargets: (ownAssets) => findCoins(own, ownAssets) };
}

function describeTransfers(transfers: { date: string; coin: string; quantity: number }[]) {
  return transfers.map((t) => `${t.date}: ${number(Math.abs(t.quantity))} ${t.coin} ${t.quantity > 0 ? "received" : "sent away"}`);
}

/** Coins and their prices always come from Bitvavo, also if they were bought elsewhere. */
async function findCoins(trades: Trade[], ownAssets: Asset[]) {
  const coins = await getCoins().catch(() => {
    throw new ImportError("Bitvavo cannot be reached. The app needs it for the prices. Please try again in a moment.");
  });
  return mapTargets(trades, (t) => {
    const symbol = `${t.ticker}-EUR`;
    const existing = ownAssets.find((a) => a.symbol === symbol);
    const info = coins.find((c) => c.symbol === symbol);
    return existing ? { existing } : info && { info };
  });
}

function readMexem(csv: string): ParsedFile {
  const { trades, listings, skipped, otherChanges, extraFees, problems } = parseMexemCsv(csv);
  const notes: Note[] = [{ text: "Only buys and sales are imported." }];
  if (skipped > 0) notes.push({ text: `${skipped} lines skipped: deposits, dividends, currency exchanges and other payments.` });
  if ([...listings.values()].some((l) => l.description != null)) {
    notes.push({ text: "This file does not say on which exchange you bought. Check below that the right ETF was found." });
  }
  if (otherChanges.length > 0) {
    notes.push({
      text: "These changes in what you own are not imported, so your quantities can be wrong. Correct them yourself:",
      items: otherChanges,
    });
  }
  if (extraFees.length > 0) {
    notes.push({ text: "These taxes and extra costs are not included in the fees below:", items: extraFees });
  }
  return {
    trades,
    notes,
    problems,
    async findTargets(ownAssets) {
      const keyOf = (t: Trade) => `${t.ticker} ${t.currency}`;
      const existing = new Map<string, Asset>();
      const wanted = new Map<string, EtfToFind>();
      for (const t of trades) {
        const { symbols, isin, description } = listings.get(t.ticker) ?? { symbols: [], isin: null };
        const sameCurrency = ownAssets.filter((a) => a.currency === t.currency);
        const own =
          sameCurrency.find((a) => symbols.includes(a.symbol)) ?? sameCurrency.find((a) => isin != null && a.isin === isin);
        if (own) existing.set(keyOf(t), own);
        else wanted.set(keyOf(t), { key: keyOf(t), symbols, isin, currency: t.currency, description });
      }
      const found = await findEtfs([...wanted.values()]).catch((error) => {
        console.error("Could not look up ETFs", error);
        throw new ImportError("Yahoo Finance cannot be reached. Please try again in a moment.");
      });
      return mapTargets(trades, (t) => {
        const own = existing.get(keyOf(t));
        if (own) return { existing: own };
        const info = found.get(keyOf(t));
        // The ISIN search can lead to an ETF you already have.
        const same = info && ownAssets.find((a) => a.symbol === info.symbol);
        return same ? { existing: same } : info && { info: { ...info, isin: wanted.get(keyOf(t))!.isin } };
      });
    },
  };
}

function mapTargets(trades: Trade[], find: (t: Trade) => Target | undefined) {
  const targets = new Map<Trade, Target>();
  for (const t of trades) {
    const target = find(t);
    if (target) targets.set(t, target);
  }
  return targets;
}

// ---------- Import ----------

/** On the same day, or for the same price a few days apart: a date that you typed yourself can be a little off. */
function isSameTime(own: { date: Date; unitPrice: number }, t: Trade) {
  const days = Math.abs(own.date.getTime() - toDate(t.date).getTime()) / (24 * 60 * 60 * 1000);
  return days === 0 || (days <= 3 && t.unitPrice > 0 && Math.abs(own.unitPrice - t.unitPrice) <= t.unitPrice * 0.0005);
}

/** Compares a file with what is in the account. Stores nothing. */
async function prepare(csv: string, accountOption: string) {
  const [chosen] = await db.select().from(accountTable).where(eq(accountTable.id, accountOption));
  const source = SOURCES[newAccountPlatform(accountOption)?.id ?? chosen?.platform ?? ""];
  if (!source) throw new ImportError("Choose a Mexem, Bitvavo or OKX account.");
  const { account, isNew, error } = await readAccount(accountOption, source.assetType);
  if (!account) throw new ImportError(error ?? "Choose an account.");

  let parsed: ParsedFile;
  try {
    parsed = source.parse(csv);
  } catch (error) {
    throw new ImportError((error as Error).message);
  }

  const [assets, transactions] = await Promise.all([
    db.select().from(assetTable).where(eq(assetTable.type, source.assetType)),
    db.select().from(transactionTable).where(eq(transactionTable.accountId, account.id)),
  ]);
  const targets = await parsed.findTargets(assets);

  const idsInFile = new Set(parsed.trades.map((t) => t.externalId));
  const importedIds = new Set(transactions.map((t) => t.externalId));
  const statusOf = (t: Trade): ImportStatus => {
    if (importedIds.has(t.externalId)) return "imported";
    const target = targets.get(t);
    if (!target) return "unavailable";
    const isSimilar = transactions.some(
      (own) =>
        // Entered by hand, or imported from another kind of file
        !(own.externalId && idsInFile.has(own.externalId)) &&
        own.assetId === target.existing?.id &&
        own.type === t.type &&
        isSameTime(own, t) &&
        Math.abs(own.quantity - t.quantity) <= t.quantity * 1e-6,
    );
    return isSimilar ? "similar" : "new";
  };
  const trades = parsed.trades.map((trade) => ({ trade, target: targets.get(trade), status: statusOf(trade) }));
  return { trades, notes: parsed.notes, problems: parsed.problems, account, isNew, assetType: source.assetType, transactions };
}

export async function previewImport(csv: string, accountOption: string): Promise<ImportPreview> {
  const { trades, notes, problems, assetType } = await prepare(csv, accountOption);
  return {
    trades: trades.map(({ trade, target, status }) => {
      const asset = target?.existing ?? target?.info;
      // Show which listing of an ETF was found, so that you can check it.
      return { ...trade, ticker: (assetType === "ETF" && asset?.symbol) || trade.ticker, name: asset?.name ?? null, status };
    }),
    notes,
    problems,
  };
}

/** Stores the chosen lines, all or nothing. Returns how many were added. */
export async function runImport(csv: string, accountOption: string, chosenIds: Set<string>): Promise<number> {
  const { trades, account, isNew, assetType, transactions } = await prepare(csv, accountOption);
  const chosen = trades.flatMap(({ trade, target, status }) =>
    chosenIds.has(trade.externalId) && target && (status === "new" || status === "similar") ? [{ trade, target }] : [],
  );
  if (chosen.length === 0) throw new ImportError("Choose at least one transaction to import.");

  const symbolOf = (target: Target) => (target.existing ?? target.info).symbol;
  const currencyOf = (target: Target) => (target.existing ?? target.info).currency;
  const byAsset = Map.groupBy(chosen, (c) => symbolOf(c.target));
  for (const own of byAsset.values()) {
    const [{ trade, target }] = own;
    const earlier = transactions.filter((t) => t.assetId === target.existing?.id);
    const added = own.map(({ trade: t }) => ({ ...t, accountId: account.id, date: toDate(t.date) }));
    // Lines on or before a starting amount in this account would be added but not counted.
    const start = startDate(earlier, account.id);
    if (start && added.some((t) => t.date.getTime() <= start.getTime())) {
      throw new ImportError(
        `This account has a starting amount for ${trade.ticker} on ${formatDate(start)}. Leave out the ${trade.ticker} lines on or before that date.`,
      );
    }
    if (sellsMoreThanHeld([...earlier, ...added])) {
      throw new ImportError(
        `You would sell more ${trade.ticker} than you had in this account at that time. Import earlier years first, or leave out those sales.`,
      );
    }
  }

  // Rates are only needed for trades that were paid in another currency than that of the investment.
  const rates = new Map<string, number>();
  // With the currency of the investment: the same payment currency on the same day has another rate to each one.
  const rateKey = (t: Trade, target: Target) => `${t.currency} ${currencyOf(target)} ${t.date}`;
  const paidInOther = chosen.filter(({ trade, target }) => trade.currency && trade.currency !== currencyOf(target));
  const needed = [...new Map(paidInOther.map((c) => [rateKey(c.trade, c.target), c])).entries()];
  // A few at the same time: one by one is slow for a large file, all at once is too much for the price source.
  for (let i = 0; i < needed.length; i += 10) {
    await Promise.all(
      needed.slice(i, i + 10).map(async ([key, { trade, target }]) => {
        const rate = await getDailyRate(trade.currency!, currencyOf(target), toDate(trade.date));
        if (!rate) {
          throw new ImportError(`There is no ${trade.currency} rate for ${trade.date}. Leave out that transaction, or try again later.`);
        }
        rates.set(key, rate);
      }),
    );
  }

  return db.transaction(async (tx) => {
    if (isNew) await tx.insert(accountTable).values(account);
    let count = 0;
    for (const own of byAsset.values()) {
      const { target } = own[0];
      let assetId = target.existing?.id;
      if (target.info) {
        const { symbol, name, currency, isin, exchange, price, marketTime } = target.info;
        const [created] = await tx.insert(assetTable).values({ symbol, name, currency, isin, exchange, type: assetType }).returning();
        assetId = created.id;
        if (price) await tx.insert(quoteTable).values({ assetId, price, currency, marketTime, fetchedAt: new Date() });
      }
      const values = own.map(({ trade: t }) => ({
        assetId: assetId!,
        accountId: account.id,
        type: t.type,
        date: toDate(t.date),
        quantity: t.quantity,
        unitPrice: t.unitPrice,
        fee: t.fee,
        currency: t.currency ?? currencyOf(target),
        fxRate: rates.get(rateKey(t, target)) ?? 1,
        externalId: t.externalId,
      }));
      // In parts, because a query can have a limited number of values.
      for (let i = 0; i < values.length; i += 1000) {
        const added = await tx
          .insert(transactionTable)
          .values(values.slice(i, i + 1000))
          .onConflictDoNothing({ target: [transactionTable.accountId, transactionTable.externalId] })
          .returning({ id: transactionTable.id });
        count += added.length;
      }
    }
    return count;
  });
}

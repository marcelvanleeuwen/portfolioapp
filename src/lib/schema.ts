// Data model for the portfolio app, inspired by Ghostfolio, written from scratch.
// After a change here: `npm run db:generate` writes a migration to drizzle/, `npm run db:migrate` applies it.
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { date, doublePrecision, foreignKey, index, integer, pgEnum, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

export const assetType = pgEnum("AssetType", ["ETF", "CRYPTO"]);
export const transactionType = pgEnum("TransactionType", ["BUY", "SELL", "REWARD", "START"]);

const id = () => text().primaryKey().$defaultFn(() => randomUUID());
const time = () => timestamp({ precision: 3, mode: "date" });
// Set by the app, in UTC. The database default is only a fallback for manual inserts.
const createdAt = () => time().notNull().default(sql`CURRENT_TIMESTAMP`).$defaultFn(() => new Date());

/** An investment you hold, e.g. an ETF listed on one exchange, or a coin. */
export const assetTable = pgTable(
  "Asset",
  {
    id: id(),
    /** Yahoo Finance symbol of an ETF, e.g. VWCE.DE, or Bitvavo market of a coin, e.g. BTC-EUR */
    symbol: text().notNull(),
    name: text().notNull(),
    isin: text(),
    /** Trading currency (ISO code, GBp is stored as GBP) */
    currency: text().notNull(),
    exchange: text(),
    type: assetType().notNull().default("ETF"),
    createdAt: createdAt(),
    updatedAt: time().notNull().$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("Asset_symbol_key").on(t.symbol)],
);

/** A place where you hold investments, e.g. at a broker or crypto exchange. */
export const accountTable = pgTable(
  "Account",
  {
    id: id(),
    name: text().notNull(),
    /** Id from src/lib/platforms.ts */
    platform: text().notNull(),
    createdAt: createdAt(),
    updatedAt: time().notNull().$onUpdate(() => new Date()),
  },
  (t) => [uniqueIndex("Account_name_key").on(t.name)],
);

/** A buy, sell, reward (free coins, e.g. from staking) or starting amount (how many coins the account had on a date) in one account. Price and fee are in the currency that was paid with. */
export const transactionTable = pgTable(
  "Transaction",
  {
    id: id(),
    assetId: text().notNull(),
    accountId: text().notNull(),
    type: transactionType().notNull(),
    date: date({ mode: "date" }).notNull(),
    quantity: doublePrecision().notNull(),
    unitPrice: doublePrecision().notNull(),
    fee: doublePrecision().notNull().default(0),
    /** What was paid with: the asset's own currency, or e.g. USDC for a coin */
    currency: text().notNull(),
    /** How many units of the asset's currency 1 unit of `currency` was worth on that date */
    fxRate: doublePrecision().notNull().default(1),
    note: text(),
    /** Id at the exchange if this was imported, so that it is not imported twice */
    externalId: text(),
    createdAt: createdAt(),
  },
  (t) => [
    index("Transaction_assetId_date_idx").on(t.assetId, t.date),
    index("Transaction_accountId_idx").on(t.accountId),
    uniqueIndex("Transaction_accountId_externalId_key").on(t.accountId, t.externalId),
    // An account that still has transactions cannot be deleted.
    foreignKey({ name: "Transaction_accountId_fkey", columns: [t.accountId], foreignColumns: [accountTable.id] })
      .onDelete("restrict")
      .onUpdate("cascade"),
    foreignKey({ name: "Transaction_assetId_fkey", columns: [t.assetId], foreignColumns: [assetTable.id] })
      .onDelete("cascade")
      .onUpdate("cascade"),
  ],
);

/** Latest known market price per asset (cache of Yahoo Finance). */
export const quoteTable = pgTable(
  "Quote",
  {
    assetId: text().primaryKey(),
    price: doublePrecision().notNull(),
    currency: text().notNull(),
    marketTime: time(),
    fetchedAt: time().notNull(),
  },
  (t) => [
    foreignKey({ name: "Quote_assetId_fkey", columns: [t.assetId], foreignColumns: [assetTable.id] })
      .onDelete("cascade")
      .onUpdate("cascade"),
  ],
);

/** Latest known exchange rate, e.g. pair "USDEUR" = how many EUR for 1 USD. */
export const fxRateTable = pgTable("FxRate", {
  pair: text().primaryKey(),
  rate: doublePrecision().notNull(),
  fetchedAt: time().notNull(),
});

/** The last price of a year per asset, in the asset's currency. A year that is over does not change, so it is fetched once. */
export const yearCloseTable = pgTable(
  "YearClose",
  {
    assetId: text().notNull(),
    year: integer().notNull(),
    close: doublePrecision().notNull(),
    currency: text().notNull(),
  },
  (t) => [
    primaryKey({ name: "YearClose_pkey", columns: [t.assetId, t.year] }),
    foreignKey({ name: "YearClose_assetId_fkey", columns: [t.assetId], foreignColumns: [assetTable.id] })
      .onDelete("cascade")
      .onUpdate("cascade"),
  ],
);

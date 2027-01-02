// Backup file: your accounts, investments and transactions. Prices and exchange rates are left out, because the app
// fetches those again. No database, so it can be tested.

import { isDate } from "./format.ts";
import { PLATFORMS } from "./platforms.ts";

export const BACKUP_FORMAT = "portfolioapp-backup";
export const BACKUP_VERSION = 1;
/** Largest file the import accepts. Must stay below bodySizeLimit in next.config.ts. */
export const MAX_BACKUP_BYTES = 8 * 1024 * 1024;

export type BackupAccount = { id: string; name: string; platform: string; createdAt: Date };

export type BackupAsset = {
  id: string;
  symbol: string;
  name: string;
  isin: string | null;
  currency: string;
  exchange: string | null;
  type: "ETF" | "CRYPTO";
  createdAt: Date;
};

export type BackupTransaction = {
  id: string;
  assetId: string;
  accountId: string;
  type: "BUY" | "SELL" | "REWARD" | "START";
  /** Midnight UTC. In the file: yyyy-mm-dd */
  date: Date;
  quantity: number;
  unitPrice: number;
  fee: number;
  currency: string;
  fxRate: number;
  note: string | null;
  externalId: string | null;
  createdAt: Date;
};

export type Backup = { accounts: BackupAccount[]; assets: BackupAsset[]; transactions: BackupTransaction[] };

/** Something is wrong with the file, in words for the user. */
export class BackupError extends Error {}

/** The text of a backup file, with one item per line. */
export function toBackupText(backup: Backup, exportedAt = new Date()): string {
  const list = (items: object[]) => (items.length > 0 ? `[\n${items.map((i) => JSON.stringify(i)).join(",\n")}\n]` : "[]");
  const accounts = backup.accounts.map(({ id, name, platform, createdAt }) => ({ id, name, platform, createdAt }));
  const assets = backup.assets.map(({ id, symbol, name, isin, currency, exchange, type, createdAt }) => ({
    id, symbol, name, isin, currency, exchange, type, createdAt,
  }));
  const transactions = backup.transactions.map((t) => ({
    id: t.id, assetId: t.assetId, accountId: t.accountId, type: t.type, date: t.date.toISOString().slice(0, 10),
    quantity: t.quantity, unitPrice: t.unitPrice, fee: t.fee, currency: t.currency, fxRate: t.fxRate, note: t.note,
    externalId: t.externalId, createdAt: t.createdAt,
  }));
  return `{
"format": ${JSON.stringify(BACKUP_FORMAT)},
"version": ${BACKUP_VERSION},
"exportedAt": ${JSON.stringify(exportedAt)},
"accounts": ${list(accounts)},
"assets": ${list(assets)},
"transactions": ${list(transactions)}
}
`;
}

/** Reads and checks a whole backup file. Throws a BackupError if anything is wrong. */
export function parseBackup(text: string): Backup {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError("This is not a backup file of this app.");
  }
  if (!isObject(data) || data.format !== BACKUP_FORMAT) throw new BackupError("This is not a backup file of this app.");
  if (data.version !== BACKUP_VERSION) {
    throw new BackupError(`This backup has version ${String(data.version)}, but this app reads version ${BACKUP_VERSION}.`);
  }

  const accounts = readList(data.accounts, "account", (r) => ({
    id: r.text("id"),
    name: r.text("name"),
    platform: r.oneOf("platform", PLATFORMS.map((p) => p.id)),
    createdAt: r.time("createdAt"),
  }));
  const assets = readList(data.assets, "investment", (r) => ({
    id: r.text("id"),
    symbol: r.text("symbol"),
    name: r.text("name"),
    isin: r.optionalText("isin"),
    currency: r.text("currency"),
    exchange: r.optionalText("exchange"),
    type: r.oneOf("type", ["ETF", "CRYPTO"] as const),
    createdAt: r.time("createdAt"),
  }));
  const transactions = readList(data.transactions, "transaction", (r) => ({
    id: r.text("id"),
    assetId: r.oneOf("assetId", assets.map((a) => a.id)),
    accountId: r.oneOf("accountId", accounts.map((a) => a.id)),
    type: r.oneOf("type", ["BUY", "SELL", "REWARD", "START"] as const),
    date: r.day("date"),
    quantity: r.number("quantity", (n) => n > 0),
    unitPrice: r.number("unitPrice", (n) => n >= 0),
    fee: r.number("fee"),
    currency: r.text("currency"),
    fxRate: r.number("fxRate", (n) => n > 0),
    note: r.optionalText("note", 20_000),
    externalId: r.optionalText("externalId"),
    createdAt: r.time("createdAt"),
  }));

  checkUnique(accounts.map((a) => a.id), "account");
  checkUnique(accounts.map((a) => a.name.toLowerCase()), "account");
  checkUnique(assets.map((a) => a.id), "investment");
  checkUnique(assets.map((a) => a.symbol), "investment");
  checkUnique(transactions.map((t) => t.id), "transaction");
  checkUnique(transactions.filter((t) => t.externalId).map((t) => `${t.accountId} ${t.externalId}`), "transaction");
  // Only coins can have a starting amount.
  const coins = new Set(assets.filter((a) => a.type === "CRYPTO").map((a) => a.id));
  if (transactions.some((t) => t.type === "START" && !coins.has(t.assetId))) {
    throw new BackupError("The backup is damaged: it has a starting amount for an investment that is not a coin.");
  }
  return { accounts, assets, transactions };
}

function checkUnique(keys: string[], what: string) {
  if (new Set(keys).size !== keys.length) throw new BackupError(`The backup has the same ${what} twice.`);
}

function readList<T>(value: unknown, what: string, read: (r: ReturnType<typeof reader>) => T): T[] {
  if (!Array.isArray(value)) throw new BackupError(`The backup has no list of ${what}s.`);
  return value.map((item, i) => {
    if (!isObject(item)) throw new BackupError(`Item ${i + 1} is not a valid ${what}.`);
    return read(reader(item, `${what} ${i + 1}`));
  });
}

function reader(item: Record<string, unknown>, where: string) {
  const fail = (key: string): never => {
    throw new BackupError(`The backup is damaged: ${key} of ${where} is missing or wrong.`);
  };
  const text = (key: string, max = 500) => {
    const v = item[key];
    return typeof v === "string" && v !== "" && v.length <= max ? v : fail(key);
  };
  return {
    text,
    optionalText: (key: string, max?: number) => (item[key] == null ? null : text(key, max)),
    oneOf: <T extends string>(key: string, options: readonly T[]): T => options.find((o) => o === item[key]) ?? fail(key),
    number: (key: string, isValid: (n: number) => boolean = () => true) => {
      const v = item[key];
      return typeof v === "number" && Number.isFinite(v) && isValid(v) ? v : fail(key);
    },
    day: (key: string) => {
      const v = text(key);
      return /^\d{4}-\d\d-\d\d$/.test(v) && isDate(v) ? new Date(`${v}T00:00:00Z`) : fail(key);
    },
    time: (key: string) => {
      const v = new Date(text(key));
      return Number.isNaN(v.getTime()) ? fail(key) : v;
    },
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

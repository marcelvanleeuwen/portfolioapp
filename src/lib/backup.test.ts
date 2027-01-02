import assert from "node:assert/strict";
import { test } from "node:test";
import { BackupError, parseBackup, toBackupText, type Backup } from "./backup.ts";

const createdAt = new Date("2026-10-01T12:00:00.123Z");
const backup: Backup = {
  accounts: [{ id: "a1", name: "Bitvavo", platform: "bitvavo", createdAt }],
  assets: [{ id: "i1", symbol: "BTC-EUR", name: "Bitcoin", isin: null, currency: "EUR", exchange: null, type: "CRYPTO", createdAt }],
  transactions: [
    {
      id: "t1", assetId: "i1", accountId: "a1", type: "BUY", date: new Date("2026-01-31T00:00:00Z"), quantity: 0.01234567,
      unitPrice: 50000.5, fee: 1.23456789, currency: "USDC", fxRate: 0.8671, note: 'A "note"\nwith two lines', externalId: "x1", createdAt,
    },
    {
      id: "t2", assetId: "i1", accountId: "a1", type: "REWARD", date: new Date("2026-02-01T00:00:00Z"), quantity: 2.95e-9,
      unitPrice: 0, fee: 0, currency: "EUR", fxRate: 1, note: null, externalId: null, createdAt,
    },
  ],
};

test("a backup file gives back exactly the same data", () => {
  assert.deepEqual(parseBackup(toBackupText(backup)), backup);
  const empty = { accounts: [], assets: [], transactions: [] };
  assert.deepEqual(parseBackup(toBackupText(empty)), empty);
});

test("other files are refused", () => {
  assert.throws(() => parseBackup("not json"), BackupError);
  assert.throws(() => parseBackup('{"format":"okx-journal-backup","version":1}'), /not a backup file/);
  assert.throws(() => parseBackup(toBackupText(backup).replace('"version": 1', '"version": 2')), /version 2/);
});

test("a damaged file is refused as a whole", () => {
  type Item = Record<string, unknown>;
  const broken = (change: (d: { accounts: Item[]; assets: Item[]; transactions: Item[] }) => void) => () => {
    const data = JSON.parse(toBackupText(backup));
    change(data);
    return parseBackup(JSON.stringify(data));
  };
  assert.throws(broken((d) => (d.transactions[0].quantity = "1")), /quantity of transaction 1/);
  assert.throws(broken((d) => (d.transactions[1].date = "2026-02-31")), /date of transaction 2/);
  assert.throws(broken((d) => (d.transactions[1].accountId = "other")), /accountId of transaction 2/);
  assert.throws(broken((d) => (d.accounts[0].platform = "other")), /platform of account 1/);
  assert.throws(broken((d) => d.transactions.push(d.transactions[0])), /same transaction twice/);
});

test("a starting amount is kept for a coin and refused for an ETF", () => {
  const start = { ...backup.transactions[0], id: "t3", type: "START" as const, currency: "EUR", fxRate: 1, fee: 0, externalId: null };
  const withStart = { ...backup, transactions: [...backup.transactions, start] };
  assert.deepEqual(parseBackup(toBackupText(withStart)), withStart);
  const etf = { ...withStart, assets: [{ ...backup.assets[0], type: "ETF" as const }] };
  assert.throws(() => parseBackup(toBackupText(etf)), /starting amount for an investment that is not a coin/);
});

"use server";

import { and, eq, ne } from "drizzle-orm";
import { createHash, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { checkAccountName, readAccount } from "@/lib/accounts";
import { assetPath, type AssetType } from "@/lib/asset-types";
import { paymentCurrencies } from "@/lib/currencies";
import { db } from "@/lib/db";
import { date as formatDate, isDate, today } from "@/lib/format";
import { planMatch, planMove, sellsMoreThanHeld, startDate, type TradeInput } from "@/lib/holdings";
import { withoutValues } from "@/lib/log";
import { getDailyClose } from "@/lib/bitvavo";
import { BASE_CURRENCY, getDailyRate, lookupAsset } from "@/lib/market";
import { parseNumber } from "@/lib/parse-number";
import { verifyPassword } from "@/lib/password";
import { isExchange, PLATFORMS } from "@/lib/platforms";
import { accountTable, assetTable, quoteTable, transactionTable } from "@/lib/schema";
import { getSession, requireLogin, secureCookie } from "@/lib/session";
import { verifyCode } from "../../scripts/totp.mjs";

export type FormState = { error?: string; ok?: boolean; values?: Record<string, string>; at?: number };

// ---------- Login ----------

const failedLogins = { count: 0, last: 0 };
// The step of the last 2FA code that was used, so the same code cannot log in twice (per server instance).
let lastCodeStep = 0;

/** Compares without leaking through timing how much of the text was right. */
function sameText(a: string, b: string) {
  const digest = (text: string) => createHash("sha256").update(text.normalize("NFC")).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const username = String(formData.get("username") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const code = String(formData.get("code") ?? "");
  const { APP_USERNAME: expectedUser, APP_PASSWORD_HASH: hash, APP_TOTP_SECRET: secret } = process.env;
  if (!expectedUser || !hash || !secret) {
    return { error: "The login is not set up on the server. Run npm run setup-login (in the cluster: the login script in the gitops repository)." };
  }

  // A browser does not keep a secure cookie from a page opened over plain http (except on localhost).
  // Without this check the login seems to work, but every next click goes back to the login page.
  const origin = (await headers()).get("origin");
  const host = origin ? new URL(origin).hostname : "";
  if (secureCookie() && origin?.startsWith("http://") && host !== "localhost" && host !== "127.0.0.1") {
    return { error: "Open the app over HTTPS (through your reverse proxy). Over http the login cookie is not kept. To test without HTTPS, set COOKIE_SECURE=false on the server." };
  }

  // Slow down repeated wrong guesses (per server instance).
  if (Date.now() - failedLogins.last > 15 * 60 * 1000) failedLogins.count = 0;
  // Count this attempt before checking it, so that many guesses at the same time do not all skip the wait.
  const earlier = failedLogins.count++;
  failedLogins.last = Date.now();
  if (earlier > 0) await new Promise((r) => setTimeout(r, Math.min(earlier, 10) * 1000));

  // Check all three before answering, and do not say which one was wrong.
  const userOk = sameText(username, expectedUser);
  const passwordOk = await verifyPassword(password, hash);
  const step = verifyCode(secret, code);
  const codeOk = step !== null && step > lastCodeStep;
  if (!(userOk && passwordOk && codeOk)) {
    const used = userOk && passwordOk && step !== null;
    return { error: used ? "This code was already used. Wait for the next code." : "Wrong username, password or code." };
  }

  lastCodeStep = step;
  failedLogins.count = 0;
  const session = await getSession();
  session.loggedIn = true;
  await session.save();
  redirect("/");
}

export async function logout() {
  const session = await getSession();
  session.destroy();
  redirect("/login");
}

// ---------- Investments ----------

export async function updateIsin(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const isin = String(formData.get("isin") ?? "").trim().toUpperCase();
  if (isin && !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return { error: "This is not a valid ISIN." };
  await withoutValues(() => db.update(assetTable).set({ isin: isin || null }).where(eq(assetTable.id, assetId)));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteAsset(assetId: string) {
  await requireLogin();
  await db.delete(assetTable).where(eq(assetTable.id, assetId));
  revalidatePath("/", "layout");
  redirect("/");
}

// ---------- Accounts ----------

export async function addAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const values = { platform: String(formData.get("platform") ?? ""), name: String(formData.get("name") ?? "").trim() };
  const platform = PLATFORMS.find((p) => p.id === values.platform);
  const name = values.name || platform?.name || "";
  const error = platform ? await checkAccountName(name) : "Choose a broker or exchange.";
  if (!platform || error) return { error: error ?? undefined, values, at: Date.now() };
  await withoutValues(() => db.insert(accountTable).values({ name, platform: platform.id }));
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function renameAccount(accountId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const name = String(formData.get("name") ?? "").trim();
  const error = await checkAccountName(name, accountId);
  if (error) return { error, values: { name }, at: Date.now() };
  await withoutValues(() => db.update(accountTable).set({ name }).where(eq(accountTable.id, accountId)));
  revalidatePath("/", "layout");
  return { ok: true, values: { name }, at: Date.now() };
}

/** Deletes an account and its transactions. `confirmedCount` is the number of transactions the user was warned about. */
export async function deleteAccount(accountId: string, confirmedCount: number): Promise<FormState> {
  await requireLogin();
  const deleted = await db.transaction(async (tx) => {
    // Locking the account blocks new transactions for it until we are done.
    await tx.select().from(accountTable).where(eq(accountTable.id, accountId)).for("update");
    const count = await tx.$count(transactionTable, eq(transactionTable.accountId, accountId));
    if (count !== confirmedCount) return false;
    await tx.delete(transactionTable).where(eq(transactionTable.accountId, accountId));
    await tx.delete(accountTable).where(eq(accountTable.id, accountId));
    return true;
  });
  revalidatePath("/", "layout");
  if (!deleted) return { error: "The transactions in this account have changed. Check them and try again." };
  redirect("/accounts");
}

// ---------- Transactions ----------

/** Reads and checks the transaction form. `fail` sends the input back so the form keeps what was typed. */
async function readTransactionForm(
  formData: FormData,
  asset: { type: AssetType; symbol: string; currency: string } | undefined,
  previous?: typeof transactionTable.$inferSelect,
) {
  const { account, isNew, error: accountError } = await readAccount(String(formData.get("accountId") ?? ""), asset?.type);
  const typeText = String(formData.get("type"));
  const isCrypto = asset?.type === "CRYPTO";
  const isReward = typeText === "REWARD" && isCrypto;
  // A starting amount: only the quantity is entered, the price of that day is looked up below.
  const isStart = typeText === "START" && isCrypto;
  const type = isStart ? "START" : isReward ? "REWARD" : typeText === "SELL" ? "SELL" : "BUY";
  const noPrice = isReward || isStart;
  const dateText = String(formData.get("date") ?? "");
  const date = new Date(`${dateText}T00:00:00Z`);
  const numbers = {
    quantity: parseNumber(String(formData.get("quantity") ?? "")),
    // A reward is free and a starting amount uses the price of its day, so the form has no price and fee for them.
    unitPrice: noPrice ? 0 : parseNumber(String(formData.get("unitPrice") ?? "")),
    fee: noPrice ? 0 : parseNumber(String(formData.get("fee") ?? "").trim() || "0"),
  };
  const unclear = (["quantity", "unitPrice", "fee"] as const).find((k) => numbers[k] === "ambiguous");
  const [quantity, fee] = [numbers.quantity, numbers.fee].map(Number);
  let unitPrice = Number(numbers.unitPrice);
  const currency = noPrice ? asset.currency : String(formData.get("currency") ?? asset?.currency);
  const note = String(formData.get("note") ?? "").trim() || null;

  const values = Object.fromEntries(
    ["accountId", "type", "date", "quantity", "unitPrice", "fee", "currency", "note"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const fail = (error: string): FormState => ({ error, values, at: Date.now() });

  let error: string | null = null;
  if (!asset) error = "This investment no longer exists.";
  else if (accountError) error = accountError;
  else if (!paymentCurrencies(asset, BASE_CURRENCY).includes(currency)) error = "Choose what you paid with.";
  else if (!isDate(dateText)) error = "Enter a valid date.";
  else if (dateText > today()) error = "The date is in the future.";
  else if (unclear) {
    const plain = values[unclear].trim().replace(".", "");
    const decimal = values[unclear].trim().replace(".", ",");
    error = `${values[unclear].trim()} can mean two things. Enter ${plain} or ${decimal}.`;
  } else if (!(quantity > 0)) error = "The quantity must be more than 0.";
  else if (!noPrice && !(unitPrice > 0)) error = "The price must be more than 0.";
  else if (!(fee >= 0)) error = "The fee must be 0 or more.";

  if (!error && isStart && asset) {
    // Coins are stored as a Bitvavo market in euros (BTC-EUR), so this is already in the asset's currency.
    // Always looked up again, also when editing, so that saving again corrects a wrong price.
    // If Bitvavo cannot be reached, an edit that keeps the date keeps the saved price.
    const sameDay = previous?.type === "START" && previous.date.getTime() === date.getTime();
    const close = (await getDailyClose(asset.symbol, date)) ?? (sameDay ? previous.unitPrice : null);
    if (close) unitPrice = close;
    else error = "There is no price for this coin on that date. Try again later, or choose another date.";
  }

  let fxRate = 1;
  if (!error && previous?.currency === currency && previous.date.getTime() === date.getTime()) {
    fxRate = previous.fxRate;
  } else if (!error && asset) {
    const rate = await getDailyRate(currency, asset.currency, date);
    if (rate) fxRate = rate;
    else error = `There is no ${currency} rate for this date. Try again later, or enter the price in ${asset.currency}.`;
  }

  const accountId = account?.id ?? "";
  return {
    data: { accountId, type, date, quantity, unitPrice, fee, currency, fxRate, note } as const,
    newAccount: isNew ? account : null,
    error,
    fail,
  };
}

const START_TOO_SMALL = "With this change to the starting amount, a later sale would sell more than the account had.";
const SECOND_START = "There is already a starting amount for this coin in this account on that date. Edit that one instead.";

function sameAccount<T extends { accountId: string }>(list: T[], data: { accountId: string }) {
  return list.filter((t) => t.accountId === data.accountId);
}

/**
 * A transaction on or before the newest starting amount of its account would be saved but not counted.
 * Returns the message for that, or null. Two starting amounts on the same date are checked by secondStart.
 */
function beforeStart(others: TradeInput[], data: TradeInput): string | null {
  const start = startDate(others, data.accountId);
  if (!start || data.date.getTime() > start.getTime() || (data.type === "START" && data.date.getTime() === start.getTime())) return null;
  return `This account has a starting amount on ${formatDate(start)}. Transactions on or before that date do not count. Use a later date, or change the starting amount.`;
}

/** True if `data` is a starting amount and the account already has one on the same date. */
function secondStart(others: { type: string; accountId: string; date: Date }[], data: { type: string; accountId: string; date: Date }) {
  return data.type === "START" && others.some((t) => t.type === "START" && t.accountId === data.accountId && t.date.getTime() === data.date.getTime());
}

/** All transactions of the same investment, except this one. */
function otherTransactions(tx: { id: string; assetId: string }) {
  return db
    .select()
    .from(transactionTable)
    .where(and(eq(transactionTable.assetId, tx.assetId), ne(transactionTable.id, tx.id)));
}

/** Adds an ETF or coin together with its first transaction. If you already have it, only the transaction is added. */
export async function addAsset(type: AssetType, symbol: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const [existing] = await db.select().from(assetTable).where(and(eq(assetTable.symbol, symbol), eq(assetTable.type, type)));
  const info = existing ? null : await lookupAsset(symbol, type).catch(() => null);
  const { data, newAccount, error, fail } = await readTransactionForm(formData, existing ?? (info ? { ...info, type } : undefined));
  if (!existing && !info) return fail("The details could not be fetched. Please try again in a moment.");
  if (error) return fail(error);

  const transactions = existing ? await db.select().from(transactionTable).where(eq(transactionTable.assetId, existing.id)) : [];
  if (secondStart(transactions, data)) return fail(SECOND_START);
  const notCounted = beforeStart(transactions, data);
  if (notCounted) return fail(notCounted);
  if (data.type === "SELL" && sellsMoreThanHeld([...transactions, data])) {
    return fail("You are selling more units than you had in this account on that date.");
  }
  if (data.type === "START" && sellsMoreThanHeld([...sameAccount(transactions, data), data])) return fail(START_TOO_SMALL);

  await withoutValues(() =>
    db.transaction(async (dbTx) => {
      let assetId = existing?.id;
      if (info) {
        const { name, currency, exchange, price, marketTime } = info;
        const [created] = await dbTx
          .insert(assetTable)
          .values({ symbol: info.symbol, name, currency, exchange, type })
          .returning();
        assetId = created.id;
        if (price) await dbTx.insert(quoteTable).values({ assetId, price, currency, marketTime, fetchedAt: new Date() });
      }
      if (newAccount) await dbTx.insert(accountTable).values(newAccount);
      await dbTx.insert(transactionTable).values({ assetId: assetId!, ...data });
    }),
  );
  revalidatePath("/", "layout");
  redirect("/");
}

export async function addTransaction(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const [asset] = await db.select().from(assetTable).where(eq(assetTable.id, assetId));
  const { data, newAccount, error, fail } = await readTransactionForm(formData, asset);
  if (error) return fail(error);

  const existing = await db.select().from(transactionTable).where(eq(transactionTable.assetId, assetId));
  if (secondStart(existing, data)) return fail(SECOND_START);
  const notCounted = beforeStart(existing, data);
  if (notCounted) return fail(notCounted);
  if (data.type === "SELL" && sellsMoreThanHeld([...existing, data])) {
    return fail("You are selling more units than you had in this account on that date.");
  }
  if (data.type === "START" && sellsMoreThanHeld([...sameAccount(existing, data), data])) return fail(START_TOO_SMALL);

  await withoutValues(() =>
    db.transaction(async (dbTx) => {
      if (newAccount) await dbTx.insert(accountTable).values(newAccount);
      await dbTx.insert(transactionTable).values({ assetId, ...data });
    }),
  );
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function updateTransaction(transactionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const [tx] = await db.select().from(transactionTable).where(eq(transactionTable.id, transactionId));
  if (!tx) return { error: "This transaction no longer exists.", at: Date.now() };
  const [asset] = await db.select().from(assetTable).where(eq(assetTable.id, tx.assetId));
  const { data, newAccount, error, fail } = await readTransactionForm(formData, asset, tx);
  if (error) return fail(error);

  // Also check changed buys: a smaller, later or moved buy can leave too few units for an existing sale.
  const others = await otherTransactions(tx);
  if (secondStart(others, data)) return fail(SECOND_START);
  const notCounted = beforeStart(others, data);
  if (notCounted) return fail(notCounted);
  // A starting amount is checked in its own account only: other accounts may still have an unclear history.
  // Moved to another account, the old account loses it, so that one is checked too.
  if (data.type === "START") {
    const accounts = new Set([data.accountId, tx.accountId]);
    if (sellsMoreThanHeld([...others.filter((t) => accounts.has(t.accountId)), data])) return fail(START_TOO_SMALL);
  }
  if (data.type !== "START" && sellsMoreThanHeld([...others, data])) {
    return fail("With this change you would sell more units than you had in the account at that time.");
  }

  await withoutValues(() =>
    db.transaction(async (dbTx) => {
      if (newAccount) await dbTx.insert(accountTable).values(newAccount);
      await dbTx.update(transactionTable).set(data).where(eq(transactionTable.id, transactionId));
    }),
  );
  revalidatePath("/", "layout");
  redirect(asset ? assetPath(asset) : "/");
}

// ---------- Moving units and matching a balance ----------

/** The form fields, the date and the coin with its transactions and accounts, or an error. */
async function readBalanceForm(assetId: string, formData: FormData, fields: string[]) {
  const values = Object.fromEntries(fields.map((k) => [k, String(formData.get(k) ?? "").trim()]));
  const fail = (error: string): FormState => ({ error, values, at: Date.now() });
  const [asset] = await db.select().from(assetTable).where(eq(assetTable.id, assetId));
  if (!asset || asset.type !== "CRYPTO") return { fail, error: "This coin no longer exists." } as const;
  if (!isDate(values.date)) return { fail, error: "Enter a valid date." } as const;
  if (values.date > today()) return { fail, error: "The date is in the future." } as const;
  const [transactions, accounts] = await Promise.all([
    db.select().from(transactionTable).where(eq(transactionTable.assetId, assetId)),
    db.select().from(accountTable),
  ]);
  // Coins are only in exchange accounts: a broker account cannot be chosen.
  const exchanges = accounts.filter(isExchange);
  // Prices and fees in the currency of the coin, as the position is calculated.
  const trades = transactions.map((t) => ({ ...t, unitPrice: t.unitPrice * t.fxRate, fee: t.fee * t.fxRate }));
  return { fail, values, asset, transactions, trades, accounts: exchanges, date: new Date(`${values.date}T00:00:00Z`) } as const;
}

/** A sale or buy added by moving or matching: no fee, in the currency of the coin. */
function balanceRow(assetId: string, currency: string, accountId: string, type: "BUY" | "SELL", date: Date, quantity: number, unitPrice: number, note: string) {
  return { assetId, accountId, type, date, quantity, unitPrice, fee: 0, currency, fxRate: 1, note };
}

/** Moves units of a coin to another account, with their cost: a sale and a buy at the average price. */
export async function moveUnits(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const form = await readBalanceForm(assetId, formData, ["from", "to", "date", "quantity"]);
  if (form.error) return form.fail(form.error);
  const { fail, values, asset, transactions, trades, accounts, date } = form;
  const from = accounts.find((a) => a.id === values.from);
  const to = accounts.find((a) => a.id === values.to);
  if (!from || !to) return fail("Choose both accounts.");
  if (from.id === to.id) return fail("Choose two different accounts.");
  const typed = values.quantity ? parseNumber(values.quantity) : undefined;
  if (typed === "ambiguous") return fail(`${values.quantity} can mean two things. Enter ${values.quantity.replace(".", "")} or ${values.quantity.replace(".", ",")}.`);
  if (typed !== undefined && !(typed > 0)) return fail("The quantity must be more than 0.");

  const plan = planMove(trades, from.id, date, typed);
  if ("error" in plan) return fail(plan.error);
  const rows = [
    balanceRow(assetId, asset.currency, from.id, "SELL", date, plan.quantity, plan.unitPrice, `Moved to ${to.name}`),
    balanceRow(assetId, asset.currency, to.id, "BUY", date, plan.quantity, plan.unitPrice, `Moved from ${from.name}`),
  ];
  for (const row of rows) {
    const notCounted = beforeStart(transactions, row);
    if (notCounted) return fail(notCounted);
  }
  if (sellsMoreThanHeld([...transactions, ...rows])) return fail("A later sale in this account needs these units. Move fewer, or use a later date.");

  await withoutValues(() => db.insert(transactionTable).values(rows));
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

/** Sells the difference so that an account holds what the exchange shows, at the close of that day. */
export async function matchBalance(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const form = await readBalanceForm(assetId, formData, ["accountId", "date", "balance"]);
  if (form.error) return form.fail(form.error);
  const { fail, values, asset, transactions, trades, accounts, date } = form;
  const account = accounts.find((a) => a.id === values.accountId);
  if (!account) return fail("Choose an account.");
  const balance = parseNumber(values.balance);
  if (balance === "ambiguous") return fail(`${values.balance} can mean two things. Enter ${values.balance.replace(".", "")} or ${values.balance.replace(".", ",")}.`);
  if (Number.isNaN(balance)) return fail("Enter the balance as a number.");

  const plan = planMatch(trades, account.id, date, balance);
  if ("error" in plan) return fail(plan.error);
  if (plan.quantity === 0) return { ok: true, at: Date.now() };
  const close = await getDailyClose(asset.symbol, date);
  if (!close) return fail("The price of that day could not be fetched. Please try again in a moment.");
  const row = balanceRow(assetId, asset.currency, account.id, "SELL", date, plan.quantity, close, `Matched with ${account.name} balance`);
  const notCounted = beforeStart(transactions, row);
  if (notCounted) return fail(notCounted);
  if (sellsMoreThanHeld([...transactions, row])) return fail("A later sale in this account needs these units. Use a later date.");

  await withoutValues(() => db.insert(transactionTable).values(row));
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function deleteTransaction(transactionId: string): Promise<FormState> {
  await requireLogin();
  const [tx] = await db.select().from(transactionTable).where(eq(transactionTable.id, transactionId));
  if (!tx) return { ok: true };

  const remaining = await otherTransactions(tx);
  if (sellsMoreThanHeld(remaining)) {
    return { error: "Delete the later sale first. Otherwise you would sell more than you had." };
  }
  await db.delete(transactionTable).where(eq(transactionTable.id, transactionId));
  revalidatePath("/", "layout");
  return { ok: true };
}

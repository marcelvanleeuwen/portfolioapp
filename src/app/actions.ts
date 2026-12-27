"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ASSET_TYPES, assetPath, type AssetType } from "@/lib/asset-types";
import { db } from "@/lib/db";
import { sellsMoreThanHeld } from "@/lib/holdings";
import { lookupAsset } from "@/lib/market";
import { parseNumber } from "@/lib/parse-number";
import { verifyPassword } from "@/lib/password";
import { PLATFORMS } from "@/lib/platforms";
import { accountTable, assetTable, quoteTable, transactionTable } from "@/lib/schema";
import { getSession, requireLogin } from "@/lib/session";

export type FormState = { error?: string; ok?: boolean; values?: Record<string, string>; at?: number };

// ---------- Login ----------

const failedLogins = { count: 0, last: 0 };

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  const hash = process.env.APP_PASSWORD_HASH;
  if (!hash) return { error: "APP_PASSWORD_HASH is not set on the server." };

  // Slow down repeated wrong guesses (per server instance).
  if (Date.now() - failedLogins.last > 15 * 60 * 1000) failedLogins.count = 0;
  if (failedLogins.count > 0) {
    await new Promise((r) => setTimeout(r, Math.min(failedLogins.count, 10) * 1000));
  }

  if (!(await verifyPassword(password, hash))) {
    failedLogins.count += 1;
    failedLogins.last = Date.now();
    return { error: "Wrong password." };
  }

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

export async function addAsset(type: AssetType, symbol: string) {
  await requireLogin();
  const [existing] = await db.select().from(assetTable).where(eq(assetTable.symbol, symbol));
  if (existing) redirect(assetPath(existing));

  const info = await lookupAsset(symbol, type);
  const asset = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(assetTable)
      .values({ symbol: info.symbol, name: info.name, currency: info.currency, exchange: info.exchange, type })
      .returning();
    if (info.price) {
      await tx.insert(quoteTable).values({
        assetId: created.id,
        price: info.price,
        currency: info.currency,
        marketTime: info.marketTime,
        fetchedAt: new Date(),
      });
    }
    return created;
  });
  revalidatePath("/", "layout");
  redirect(assetPath(asset));
}

export async function updateIsin(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const isin = String(formData.get("isin") ?? "").trim().toUpperCase();
  if (isin && !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return { error: "This is not a valid ISIN." };
  await db.update(assetTable).set({ isin: isin || null }).where(eq(assetTable.id, assetId));
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteAsset(assetId: string) {
  await requireLogin();
  const [deleted] = await db.delete(assetTable).where(eq(assetTable.id, assetId)).returning();
  revalidatePath("/", "layout");
  redirect(deleted ? ASSET_TYPES[deleted.type].listPath : "/");
}

// ---------- Accounts ----------

/** Returns what is wrong with an account name, if anything. `id` is the account that is being renamed. */
async function checkAccountName(name: string, id?: string): Promise<string | null> {
  if (!name) return "Enter a name.";
  if (name.length > 100) return "The name can have at most 100 characters.";
  const accounts = await db.select().from(accountTable);
  if (accounts.some((a) => a.id !== id && a.name.toLowerCase() === name.toLowerCase())) {
    return `You already have an account called ${name}. Enter another name.`;
  }
  return null;
}

export async function addAccount(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const values = { platform: String(formData.get("platform") ?? ""), name: String(formData.get("name") ?? "").trim() };
  const platform = PLATFORMS.find((p) => p.id === values.platform);
  const name = values.name || platform?.name || "";
  const error = platform ? await checkAccountName(name) : "Choose a broker or exchange.";
  if (!platform || error) return { error: error ?? undefined, values, at: Date.now() };
  await db.insert(accountTable).values({ name, platform: platform.id });
  revalidatePath("/", "layout");
  return { ok: true, at: Date.now() };
}

export async function renameAccount(accountId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const name = String(formData.get("name") ?? "").trim();
  const error = await checkAccountName(name, accountId);
  if (error) return { error, values: { name }, at: Date.now() };
  await db.update(accountTable).set({ name }).where(eq(accountTable.id, accountId));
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
async function readTransactionForm(formData: FormData) {
  const accountId = String(formData.get("accountId") ?? "");
  const [account] = await db.select().from(accountTable).where(eq(accountTable.id, accountId));
  const type = formData.get("type") === "SELL" ? "SELL" : "BUY";
  const dateText = String(formData.get("date") ?? "");
  const date = new Date(`${dateText}T00:00:00Z`);
  const numbers = {
    quantity: parseNumber(String(formData.get("quantity") ?? "")),
    unitPrice: parseNumber(String(formData.get("unitPrice") ?? "")),
    fee: parseNumber(String(formData.get("fee") ?? "").trim() || "0"),
  };
  const unclear = (["quantity", "unitPrice", "fee"] as const).find((k) => numbers[k] === "ambiguous");
  const [quantity, unitPrice, fee] = [numbers.quantity, numbers.unitPrice, numbers.fee].map(Number);
  const note = String(formData.get("note") ?? "").trim() || null;

  const values = Object.fromEntries(
    ["accountId", "type", "date", "quantity", "unitPrice", "fee", "note"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const fail = (error: string): FormState => ({ error, values, at: Date.now() });

  let error: string | null = null;
  if (!account) error = "Choose an account.";
  else if (Number.isNaN(date.getTime())) error = "Enter a valid date.";
  else if (date.getTime() > Date.now()) error = "The date is in the future.";
  else if (unclear) {
    const plain = values[unclear].trim().replace(",", "");
    const decimal = values[unclear].trim().replace(",", ".");
    error = `${values[unclear].trim()} can mean two things. Enter ${plain} or ${decimal}.`;
  } else if (!(quantity > 0)) error = "The quantity must be more than 0.";
  else if (!(unitPrice > 0)) error = "The price must be more than 0.";
  else if (!(fee >= 0)) error = "The fee must be 0 or more.";

  return { data: { accountId, type, date, quantity, unitPrice, fee, note } as const, error, fail };
}

/** All transactions of the same investment, except this one. */
function otherTransactions(tx: { id: string; assetId: string }) {
  return db
    .select()
    .from(transactionTable)
    .where(and(eq(transactionTable.assetId, tx.assetId), ne(transactionTable.id, tx.id)));
}

export async function addTransaction(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const { data, error, fail } = await readTransactionForm(formData);
  if (error) return fail(error);

  const existing = await db.select().from(transactionTable).where(eq(transactionTable.assetId, assetId));
  if (data.type === "SELL" && sellsMoreThanHeld([...existing, data])) {
    return fail("You are selling more units than you had in this account on that date.");
  }

  await db.insert(transactionTable).values({ assetId, ...data });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateTransaction(transactionId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const { data, error, fail } = await readTransactionForm(formData);
  if (error) return fail(error);

  const [tx] = await db.select().from(transactionTable).where(eq(transactionTable.id, transactionId));
  if (!tx) return fail("This transaction no longer exists.");

  // Also check changed buys: a smaller, later or moved buy can leave too few units for an existing sale.
  const others = await otherTransactions(tx);
  if (sellsMoreThanHeld([...others, data])) {
    return fail("With this change you would sell more units than you had in the account at that time.");
  }

  await db.update(transactionTable).set(data).where(eq(transactionTable.id, transactionId));
  revalidatePath("/", "layout");
  const [asset] = await db.select().from(assetTable).where(eq(assetTable.id, tx.assetId));
  redirect(asset ? assetPath(asset) : "/");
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

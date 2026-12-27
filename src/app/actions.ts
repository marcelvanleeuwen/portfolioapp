"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { sellsMoreThanHeld } from "@/lib/holdings";
import { lookupEtf } from "@/lib/market";
import { verifyPassword } from "@/lib/password";
import { getSession, requireLogin } from "@/lib/session";

export type FormState = { error?: string; ok?: boolean; values?: Record<string, string>; at?: number };

// ---------- Login ----------

const failedLogins = { count: 0, last: 0 };

export async function login(_prev: FormState, formData: FormData): Promise<FormState> {
  const password = String(formData.get("password") ?? "");
  const hash = process.env.APP_PASSWORD_HASH;
  if (!hash) return { error: "APP_PASSWORD_HASH is niet ingesteld op de server." };

  // Slow down repeated wrong guesses (per server instance).
  if (Date.now() - failedLogins.last > 15 * 60 * 1000) failedLogins.count = 0;
  if (failedLogins.count > 0) {
    await new Promise((r) => setTimeout(r, Math.min(failedLogins.count, 10) * 1000));
  }

  if (!(await verifyPassword(password, hash))) {
    failedLogins.count += 1;
    failedLogins.last = Date.now();
    return { error: "Onjuist wachtwoord." };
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

// ---------- ETFs ----------

export async function addEtf(symbol: string) {
  await requireLogin();
  const existing = await db.asset.findUnique({ where: { symbol } });
  if (existing) redirect(`/etfs/${existing.id}`);

  const info = await lookupEtf(symbol);
  const asset = await db.asset.create({
    data: {
      symbol: info.symbol,
      name: info.name,
      currency: info.currency,
      exchange: info.exchange,
      type: "ETF",
      quote: info.price
        ? {
            create: {
              price: info.price,
              currency: info.currency,
              marketTime: info.marketTime,
              fetchedAt: new Date(),
            },
          }
        : undefined,
    },
  });
  revalidatePath("/");
  redirect(`/etfs/${asset.id}`);
}

export async function updateIsin(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();
  const isin = String(formData.get("isin") ?? "").trim().toUpperCase();
  if (isin && !/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) return { error: "Dit is geen geldige ISIN." };
  await db.asset.update({ where: { id: assetId }, data: { isin: isin || null } });
  revalidatePath(`/etfs/${assetId}`);
  return { ok: true };
}

export async function deleteEtf(assetId: string) {
  await requireLogin();
  await db.asset.delete({ where: { id: assetId } });
  revalidatePath("/");
  redirect("/");
}

// ---------- Transactions ----------

function parseNumber(value: FormDataEntryValue | null): number {
  // Accept both 1.234,56 (Dutch) and 1234.56
  const text = String(value ?? "").trim();
  const normalized = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  return normalized === "" ? NaN : Number(normalized);
}

export async function addTransaction(assetId: string, _prev: FormState, formData: FormData): Promise<FormState> {
  await requireLogin();

  const type = formData.get("type") === "SELL" ? "SELL" : "BUY";
  const dateText = String(formData.get("date") ?? "");
  const date = new Date(`${dateText}T00:00:00Z`);
  const quantity = parseNumber(formData.get("quantity"));
  const unitPrice = parseNumber(formData.get("unitPrice"));
  const feeText = String(formData.get("fee") ?? "").trim();
  const fee = feeText === "" ? 0 : parseNumber(feeText);
  const note = String(formData.get("note") ?? "").trim() || null;

  // Send the input back on errors so the form keeps what was typed.
  const values = Object.fromEntries(
    ["type", "date", "quantity", "unitPrice", "fee", "note"].map((k) => [k, String(formData.get(k) ?? "")]),
  );
  const fail = (error: string): FormState => ({ error, values, at: Date.now() });

  if (Number.isNaN(date.getTime())) return fail("Vul een geldige datum in.");
  if (date.getTime() > Date.now()) return fail("De datum ligt in de toekomst.");
  if (!(quantity > 0)) return fail("Het aantal moet groter dan 0 zijn.");
  if (!(unitPrice > 0)) return fail("De prijs moet groter dan 0 zijn.");
  if (!(fee >= 0)) return fail("De kosten kunnen niet negatief zijn.");

  const existing = await db.transaction.findMany({ where: { assetId } });
  if (type === "SELL" && sellsMoreThanHeld([...existing, { type, date, quantity, unitPrice, fee }])) {
    return fail("Je verkoopt meer stuks dan je op die datum had.");
  }

  await db.transaction.create({ data: { assetId, type, date, quantity, unitPrice, fee, note } });
  revalidatePath(`/etfs/${assetId}`);
  revalidatePath("/");
  return { ok: true };
}

export async function deleteTransaction(transactionId: string): Promise<FormState> {
  await requireLogin();
  const tx = await db.transaction.findUnique({ where: { id: transactionId } });
  if (!tx) return { ok: true };

  const remaining = await db.transaction.findMany({ where: { assetId: tx.assetId, id: { not: tx.id } } });
  if (sellsMoreThanHeld(remaining)) {
    return { error: "Verwijder eerst de latere verkoop: anders verkoop je meer dan je had." };
  }
  await db.transaction.delete({ where: { id: transactionId } });
  revalidatePath(`/etfs/${tx.assetId}`);
  revalidatePath("/");
  return { ok: true };
}

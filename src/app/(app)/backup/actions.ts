"use server";

import { revalidatePath } from "next/cache";
import { BackupError, MAX_BACKUP_BYTES, parseBackup } from "@/lib/backup";
import { restoreBackup } from "@/lib/backup-store";
import { logError } from "@/lib/log";
import { requireLogin } from "@/lib/session";

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** Adds what is missing from a backup file. Nothing is removed, see restoreBackup. */
export async function importBackup(formData: FormData): Promise<{ message?: string; error?: string }> {
  await requireLogin();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a backup file." };
  if (file.size > MAX_BACKUP_BYTES) return { error: "This file is too large to be a backup of this app." };
  try {
    const added = await restoreBackup(parseBackup(await file.text()));
    revalidatePath("/", "layout");
    return {
      message:
        `Added: ${count(added.transactions, "transaction")}, ${count(added.assets, "investment")} and ` +
        `${count(added.accounts, "account")}. Already here: ${count(added.known, "transaction")}.`,
    };
  } catch (error) {
    if (error instanceof BackupError) return { error: error.message };
    logError("Restoring a backup failed", error);
    return { error: "Restoring failed. Nothing was saved. Please try again." };
  }
}

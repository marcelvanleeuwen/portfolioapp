"use server";

import { revalidatePath } from "next/cache";
import { ImportError, previewImport, runImport, type ImportPreview } from "@/lib/import";
import { logError } from "@/lib/log";
import { requireLogin } from "@/lib/session";

async function readForm(formData: FormData) {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) throw new ImportError("Choose a CSV file.");
  return { csv: await file.text(), account: String(formData.get("accountId") ?? "") };
}

function describe(error: unknown) {
  if (error instanceof ImportError) return error.message;
  logError("Import failed", error);
  return "The import failed. Nothing was saved. Please try again.";
}

export async function previewCsv(formData: FormData): Promise<{ preview?: ImportPreview; error?: string }> {
  await requireLogin();
  try {
    const { csv, account } = await readForm(formData);
    return { preview: await previewImport(csv, account) };
  } catch (error) {
    return { error: describe(error) };
  }
}

export async function importCsv(formData: FormData): Promise<{ count?: number; error?: string }> {
  await requireLogin();
  try {
    const { csv, account } = await readForm(formData);
    const count = await runImport(csv, account, new Set(formData.getAll("id").map(String)));
    revalidatePath("/", "layout");
    return { count };
  } catch (error) {
    return { error: describe(error) };
  }
}

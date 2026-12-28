"use client";

import { useState, useTransition } from "react";
import { MAX_BACKUP_BYTES } from "@/lib/backup";
import { importBackup } from "./actions";

export function BackupForm() {
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<{ message?: string; error?: string }>({});
  const [pending, startTransition] = useTransition();

  function restore() {
    if (!file) return;
    // The server refuses larger requests without a readable message.
    if (file.size > MAX_BACKUP_BYTES) return setResult({ error: "This file is too large to be a backup of this app." });
    startTransition(async () => {
      const data = new FormData();
      data.set("file", file);
      setResult(await importBackup(data));
    });
  }

  return (
    <div className="space-y-3">
      <input
        type="file"
        aria-label="Backup file"
        accept=".json,application/json"
        disabled={pending}
        onChange={(e) => {
          setFile(e.target.files?.[0] ?? null);
          setResult({});
        }}
        className="input"
      />
      <button type="button" onClick={restore} disabled={pending || !file} className="btn">
        {pending ? "Restoring…" : "Restore backup"}
      </button>
      {result.message && <p className="text-sm text-emerald-600">{result.message}</p>}
      {result.error && <p className="text-sm text-rose-600">{result.error}</p>}
    </div>
  );
}

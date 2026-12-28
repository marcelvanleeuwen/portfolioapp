import { toBackupText } from "@/lib/backup";
import { readBackup } from "@/lib/backup-store";
import { today } from "@/lib/format";
import { getSession } from "@/lib/session";

/** Download of the backup file. Only when logged in. */
export async function GET() {
  const session = await getSession();
  if (!session.loggedIn) return new Response("Log in first.", { status: 401 });

  return new Response(toBackupText(await readBackup()), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="portfolio-backup-${today()}.json"`,
      "Cache-Control": "no-store",
    },
  });
}

import "server-only";
import { DrizzleQueryError } from "drizzle-orm";

/**
 * A database error has the values of its query in its message, such as the transactions of an import. Logs the query
 * and what PostgreSQL reported, without those values. Other errors are logged as they are.
 */
export function logError(text: string, error: unknown) {
  console.error(text, error instanceof DrizzleQueryError ? describe(error) : error);
}

/** Next.js logs errors that are not caught. Use this to save data, so that the data does not end up in that log. */
export async function withoutValues<T>(save: () => Promise<T>): Promise<T> {
  try {
    return await save();
  } catch (error) {
    if (error instanceof DrizzleQueryError) throw new Error(`Saving failed: ${JSON.stringify(describe(error))}`);
    throw error;
  }
}

function describe(error: DrizzleQueryError) {
  // `detail` and the message of PostgreSQL can also contain values, so only these.
  const { code, table, column, constraint } = (error.cause ?? {}) as Record<string, unknown>;
  return { query: error.query, code, table, column, constraint };
}

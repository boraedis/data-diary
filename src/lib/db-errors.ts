/** Whether a query failed on a unique constraint. Drizzle wraps the driver's
 * error ("Failed query: insert into…") and keeps the original on `cause`, so
 * matching the message for "unique"/"duplicate" misses it and shows raw SQL
 * to the user instead. 23505 is Postgres's unique_violation code. */
export function isUniqueViolation(error: unknown): boolean {
  for (let e: unknown = error; e instanceof Error; e = e.cause) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

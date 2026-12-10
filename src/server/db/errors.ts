/**
 * Postgres error helpers. Drizzle wraps driver errors (DrizzleQueryError with
 * a `cause`), so walk the cause chain looking for a Postgres error code.
 */
type PgErrorLike = { code?: unknown; constraint?: unknown; cause?: unknown };

function findPgError(error: unknown, code: string): PgErrorLike | undefined {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    const candidate = current as PgErrorLike;
    if (candidate.code === code) return candidate;
    current = candidate.cause;
  }
  return undefined;
}

/** Name of the violated unique constraint/index, or undefined if not a unique violation. */
export function uniqueViolation(error: unknown): string | undefined {
  const pgError = findPgError(error, "23505");
  if (!pgError) return undefined;
  return typeof pgError.constraint === "string" ? pgError.constraint : "";
}

/** True when a foreign key prevented the change (e.g. deleting a customer with tenants). */
export function isForeignKeyViolation(error: unknown): boolean {
  return findPgError(error, "23503") !== undefined;
}

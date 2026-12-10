import "server-only";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { listEnvironments, type AdminEnvironment } from "@/server/bc-admin/environments";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { environments, tenants, type Environment } from "@/server/db/schema";
import { isUserSessionFailure, toSyncFailure, type SyncFailure } from "./errors";

const dbNow = sql`now()`;

export type SyncResult =
  | { ok: true; tenantName: string; count: number }
  | { ok: false; tenantName: string; failure: SyncFailure };

/** Environments of the given tenants (database IDs), grouped per tenant ID. */
export async function listEnvironmentsByTenant(
  tenantIds: string[],
): Promise<Map<string, Environment[]>> {
  const result = new Map<string, Environment[]>();
  if (tenantIds.length === 0) return result;
  const rows = await db()
    .select()
    .from(environments)
    .where(inArray(environments.tenantId, tenantIds))
    .orderBy(asc(environments.type), sql`lower(${environments.name})`);
  for (const row of rows) {
    const list = result.get(row.tenantId) ?? [];
    list.push(row);
    result.set(row.tenantId, list);
  }
  return result;
}

/** Column values for an environment row, from the API object. */
export function toEnvironmentValues(env: AdminEnvironment) {
  return {
    type: env.type,
    countryCode: env.countryCode,
    status: env.status,
    version: env.version,
    ringName: env.ringName,
    locationName: env.locationName,
    webClientLoginUrl: env.webClientLoginUrl,
    gracePeriodStartDate: env.gracePeriodStartDate,
    enforcedUpdatePeriodStartDate: env.enforcedUpdatePeriodStartDate,
    raw: env.raw,
  };
}

/**
 * Fetches the environments of one tenant from the Admin Center API (delegated, as the
 * signed-in user) and replaces the stored copy. On failure the stored environments are
 * kept and the error is recorded on the tenant.
 */
export async function syncTenantEnvironments(
  customerId: string,
  tenantId: string,
): Promise<SyncResult | null> {
  if (!isGuid(customerId) || !isGuid(tenantId)) return null;
  const [tenant] = await db()
    .select({ id: tenants.id, name: tenants.name, entraTenantId: tenants.entraTenantId })
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), eq(tenants.customerId, customerId)))
    .limit(1);
  if (!tenant) return null;

  let fetched: AdminEnvironment[];
  try {
    fetched = await listEnvironments(tenant.entraTenantId);
  } catch (error) {
    const failure = toSyncFailure(error);
    if (!isUserSessionFailure(failure.code)) {
      await db()
        .update(tenants)
        .set({
          lastSyncAt: dbNow,
          lastSyncStatus: "error",
          lastSyncErrorCode: failure.code,
          lastSyncErrorMessage: failure.message,
        })
        .where(eq(tenants.id, tenant.id));
    }
    return { ok: false, tenantName: tenant.name, failure };
  }

  const names = fetched.map((env) => env.name);
  // One transaction: upsert what the API returned, drop what it no longer returns.
  await db().batch([
    db()
      .update(tenants)
      .set({
        lastSyncAt: dbNow,
        lastSyncStatus: "ok",
        lastSyncErrorCode: null,
        lastSyncErrorMessage: null,
      })
      .where(eq(tenants.id, tenant.id)),
    db()
      .delete(environments)
      .where(
        names.length > 0
          ? and(eq(environments.tenantId, tenant.id), notInArray(environments.name, names))
          : eq(environments.tenantId, tenant.id),
      ),
    ...fetched.map((env) => {
      const values = toEnvironmentValues(env);
      return db()
        .insert(environments)
        .values({ tenantId: tenant.id, name: env.name, ...values, lastFetchedAt: dbNow })
        .onConflictDoUpdate({
          target: [environments.tenantId, environments.name],
          set: { ...values, lastFetchedAt: dbNow },
        });
    }),
  ]);
  return { ok: true, tenantName: tenant.name, count: fetched.length };
}

/**
 * Syncs all tenants of a customer, one after the other: the calls share the session's
 * token cache, which is written back after each token request.
 */
export async function syncCustomerEnvironments(customerId: string): Promise<SyncResult[]> {
  if (!isGuid(customerId)) return [];
  const customerTenants = await db()
    .select({ id: tenants.id })
    .from(tenants)
    .where(eq(tenants.customerId, customerId))
    .orderBy(sql`lower(${tenants.name})`);
  const results: SyncResult[] = [];
  for (const tenant of customerTenants) {
    const result = await syncTenantEnvironments(customerId, tenant.id);
    if (result) results.push(result);
  }
  return results;
}

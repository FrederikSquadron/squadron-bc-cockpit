import "server-only";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { withDelegatedTokens, type TokenAcquirer } from "@/server/auth/tokens";
import { listEnvironments, type AdminEnvironment } from "@/server/bc-admin/environments";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { environments, tenants, type Environment } from "@/server/db/schema";
import { isUserSessionFailure, toSyncFailure, type SyncFailure } from "./errors";

const dbNow = sql`now()`;

export type SyncResult =
  | { ok: true; tenantId: string; tenantName: string; count: number }
  | { ok: false; tenantId: string; tenantName: string; failure: SyncFailure };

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

type SyncTarget = { id: string; name: string; entraTenantId: string };

const syncTargetColumns = {
  id: tenants.id,
  name: tenants.name,
  entraTenantId: tenants.entraTenantId,
};

/**
 * Fetches the environments of one tenant from the Admin Center API (delegated, as the
 * signed-in user) and replaces the stored copy. On failure the stored environments are
 * kept and the error is recorded on the tenant. Never throws for API or token errors.
 */
async function syncTarget(tenant: SyncTarget, getToken: TokenAcquirer): Promise<SyncResult> {
  let fetched: AdminEnvironment[];
  try {
    fetched = await listEnvironments(tenant.entraTenantId, getToken);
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
    return { ok: false, tenantId: tenant.id, tenantName: tenant.name, failure };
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
  return { ok: true, tenantId: tenant.id, tenantName: tenant.name, count: fetched.length };
}

/**
 * Syncs the given tenants in parallel within one token session. If the session itself
 * is unusable (expired, sign-in needed), every tenant gets that failure.
 */
async function syncTargets(targets: SyncTarget[]): Promise<SyncResult[]> {
  if (targets.length === 0) return [];
  try {
    return await withDelegatedTokens((getToken) =>
      Promise.all(
        // Isolate each tenant: an unexpected error (e.g. while saving) fails only that one.
        targets.map((target) =>
          syncTarget(target, getToken).catch((error: unknown): SyncResult => ({
            ok: false,
            tenantId: target.id,
            tenantName: target.name,
            failure: toSyncFailure(error),
          })),
        ),
      ),
    );
  } catch (error) {
    // Only the token session itself (e.g. signed out) fails the whole batch.
    const failure = toSyncFailure(error);
    return targets.map((target) => ({
      ok: false,
      tenantId: target.id,
      tenantName: target.name,
      failure,
    }));
  }
}

/** Syncs one tenant of a customer; null if the tenant doesn't belong to that customer. */
export async function syncTenantEnvironments(
  customerId: string,
  tenantId: string,
): Promise<SyncResult | null> {
  if (!isGuid(customerId) || !isGuid(tenantId)) return null;
  const [tenant] = await db()
    .select(syncTargetColumns)
    .from(tenants)
    .where(and(eq(tenants.id, tenantId), eq(tenants.customerId, customerId)))
    .limit(1);
  if (!tenant) return null;
  const [result] = await syncTargets([tenant]);
  return result;
}

/** Syncs all tenants of a customer, in parallel. */
export async function syncCustomerEnvironments(customerId: string): Promise<SyncResult[]> {
  if (!isGuid(customerId)) return [];
  const customerTenants = await db()
    .select(syncTargetColumns)
    .from(tenants)
    .where(eq(tenants.customerId, customerId))
    .orderBy(sql`lower(${tenants.name})`);
  return syncTargets(customerTenants);
}

/** Most tenants synced in one call; the browser sends larger sets in batches. */
export const MAX_SYNC_BATCH = 3;

/** Syncs a small batch of tenants by ID, in parallel. Unknown IDs are skipped. */
export async function syncTenantsById(tenantIds: string[]): Promise<SyncResult[]> {
  const ids = [...new Set(tenantIds)].filter(isGuid).slice(0, MAX_SYNC_BATCH);
  if (ids.length === 0) return [];
  const targets = await db()
    .select(syncTargetColumns)
    .from(tenants)
    .where(inArray(tenants.id, ids));
  return syncTargets(targets);
}

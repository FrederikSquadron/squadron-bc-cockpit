import "server-only";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { withDelegatedTokens, type TokenAcquirer } from "@/server/auth/tokens";
import { listEnvironments, type AdminEnvironment } from "@/server/bc-admin/environments";
import {
  getQuotas,
  getUsedStorage,
  type EnvironmentStorage,
  type TenantQuotas,
} from "@/server/bc-admin/storage";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { environments, storageSnapshots, tenants, type Environment } from "@/server/db/schema";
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

/** Outcome of fetching storage and quotas next to the environments. */
type StorageFetch = {
  storage: EnvironmentStorage[] | null;
  quotas: TenantQuotas | null;
  failure: SyncFailure | null;
};

/** Fetches used storage and quotas; a failure here never fails the environment sync. */
async function fetchStorage(entraTenantId: string, getToken: TokenAcquirer): Promise<StorageFetch> {
  const [storage, quotas] = await Promise.allSettled([
    getUsedStorage(entraTenantId, getToken),
    getQuotas(entraTenantId, getToken),
  ]);
  const rejected = [storage, quotas].find((result) => result.status === "rejected");
  return {
    storage: storage.status === "fulfilled" ? storage.value : null,
    quotas: quotas.status === "fulfilled" ? quotas.value : null,
    failure: rejected ? toSyncFailure(rejected.reason) : null,
  };
}

/** Tenant columns for the storage part of a sync; values that weren't fetched are kept. */
function tenantStorageValues({ storage, quotas, failure }: StorageFetch) {
  return {
    storageLastSyncAt: dbNow,
    storageLastSyncStatus: failure ? ("error" as const) : ("ok" as const),
    storageLastSyncErrorCode: failure?.code ?? null,
    storageLastSyncErrorMessage: failure?.message ?? null,
    ...(storage && {
      storageUsedKb: storage.reduce((sum, item) => sum + (item.storageKb ?? 0), 0),
    }),
    ...(quotas && {
      storageQuotaKb: quotas.storageKb,
      productionQuota: quotas.production,
      sandboxQuota: quotas.sandbox,
      quotasRaw: quotas.raw,
    }),
  };
}

/**
 * Fetches the environments of one tenant from the Admin Center API (delegated, as the
 * signed-in user) and replaces the stored copy. Used storage and quotas are fetched at
 * the same time; each successful storage fetch also saves a snapshot per environment.
 * On failure the stored environments are kept and the error is recorded on the tenant.
 * Never throws for API or token errors.
 */
async function syncTarget(tenant: SyncTarget, getToken: TokenAcquirer): Promise<SyncResult> {
  let fetched: AdminEnvironment[];
  let storageFetch: StorageFetch;
  try {
    [fetched, storageFetch] = await Promise.all([
      listEnvironments(tenant.entraTenantId, getToken),
      fetchStorage(tenant.entraTenantId, getToken),
    ]);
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
  const { storage } = storageFetch;
  // Environment names are compared case-insensitively, as BC does.
  const storageByName = new Map(
    (storage ?? []).map((item) => [item.environmentName.toLowerCase(), item.storageKb]),
  );
  const storageValues = (name: string) =>
    storage
      ? { storageKb: storageByName.get(name.toLowerCase()) ?? null, storageFetchedAt: dbNow }
      : {};
  // One transaction: upsert what the API returned, drop what it no longer returns.
  await db().batch([
    db()
      .update(tenants)
      .set({
        lastSyncAt: dbNow,
        lastSyncStatus: "ok",
        lastSyncErrorCode: null,
        lastSyncErrorMessage: null,
        ...tenantStorageValues(storageFetch),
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
      const values = { ...toEnvironmentValues(env), ...storageValues(env.name) };
      return db()
        .insert(environments)
        .values({ tenantId: tenant.id, name: env.name, ...values, lastFetchedAt: dbNow })
        .onConflictDoUpdate({
          target: [environments.tenantId, environments.name],
          set: { ...values, lastFetchedAt: dbNow },
        });
    }),
    // A snapshot of every environment of the tenant, after the upserts above.
    ...(storage
      ? [
          db()
            .insert(storageSnapshots)
            // Column order of the table: id, environment_id, storage_kb, taken_at.
            .select(
              sql`select gen_random_uuid(), ${environments.id}, ${environments.storageKb}, now() from ${environments} where ${environments.tenantId} = ${tenant.id}`,
            ),
        ]
      : []),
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

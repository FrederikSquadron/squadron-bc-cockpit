import "server-only";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { withDelegatedTokens, type TokenAcquirer } from "@/server/auth/tokens";
import { listEnvironmentApps, type AdminApp } from "@/server/bc-admin/apps";
import { getEnvironmentUpdates, type EnvironmentUpdates } from "@/server/bc-admin/updates";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { environmentApps, environments, tenants } from "@/server/db/schema";
import { isUserSessionFailure, toSyncFailure, type SyncFailure } from "./errors";

const dbNow = sql`now()`;

/** Most environments whose details are fetched in one call (four API calls each). */
export const MAX_DETAILS_BATCH = 5;

export type DetailsSyncResult =
  | {
      status: "ok";
      environmentId: string;
      label: string;
      appCount: number;
      updateCount: number;
      nextUpdateVersion: string | null;
    }
  | { status: "skipped"; environmentId: string; label: string; reason: "not_active" }
  | { status: "error"; environmentId: string; label: string; failure: SyncFailure };

export type DetailsTarget = {
  id: string;
  name: string;
  status: string | null;
  entraTenantId: string;
  tenantName: string;
};

/** Only active environments are queried; others (e.g. deleted, preparing) are skipped. */
export function isDetailsSyncable(status: string | null): boolean {
  return status === "Active";
}

function labelOf(target: DetailsTarget): string {
  return `${target.tenantName} / ${target.name}`;
}

/** Column values for an app row. */
export function toAppValues(app: AdminApp) {
  return {
    name: app.name,
    publisher: app.publisher,
    version: app.version,
    appType: app.appType,
    state: app.state,
    lastUpdateAttemptResult: app.lastUpdateAttemptResult,
    availableVersion: app.availableVersion,
    updateRequirements: app.updateRequirements,
    raw: app.raw,
    updateRaw: app.updateRaw,
  };
}

/** Environment column values for the update information and update window. */
export function toEnvironmentUpdateValues(updates: EnvironmentUpdates) {
  const next = updates.info.next;
  const toDate = (value: string | null | undefined) => (value ? new Date(value) : null);
  return {
    nextUpdateVersion: next?.targetVersion ?? null,
    nextUpdateAvailable: next ? next.available : null,
    nextUpdateStatus: next?.updateStatus ?? null,
    nextUpdateAt: toDate(next?.selectedDateTime),
    nextUpdateLatestAt: toDate(next?.latestSelectableDateTime),
    nextUpdateIgnoreWindow: next?.ignoreUpdateWindow ?? null,
    nextUpdateRolloutStatus: next?.rolloutStatus ?? null,
    nextUpdateExpectedMonth: next?.expectedMonth ?? null,
    latestAvailableVersion: updates.info.latestAvailableVersion,
    updateTargets: updates.info.targets,
    updateWindowStart: updates.window?.start ?? null,
    updateWindowEnd: updates.window?.end ?? null,
    updateWindowTimeZone: updates.window?.timeZoneId ?? null,
    updatesRaw: updates.raw.updates,
    updateSettingsRaw: updates.raw.settings,
  };
}

/** Fetches and stores the details of one environment; used by bulk actions too. */
export async function syncTarget(
  target: DetailsTarget,
  getToken: TokenAcquirer,
): Promise<DetailsSyncResult> {
  const label = labelOf(target);
  if (!isDetailsSyncable(target.status)) {
    return { status: "skipped", environmentId: target.id, label, reason: "not_active" };
  }

  let apps: AdminApp[];
  let updates: EnvironmentUpdates;
  try {
    [apps, updates] = await Promise.all([
      listEnvironmentApps(target.entraTenantId, target.name, getToken),
      getEnvironmentUpdates(target.entraTenantId, target.name, getToken),
    ]);
  } catch (error) {
    const failure = toSyncFailure(error);
    if (!isUserSessionFailure(failure.code)) {
      await db()
        .update(environments)
        .set({
          detailsLastSyncAt: dbNow,
          detailsLastSyncStatus: "error",
          detailsLastSyncErrorCode: failure.code,
          detailsLastSyncErrorMessage: failure.message,
        })
        .where(eq(environments.id, target.id));
    }
    return { status: "error", environmentId: target.id, label, failure };
  }

  const appIds = apps.map((app) => app.appId);
  // One transaction: update info, upsert the returned apps, drop the ones no longer installed.
  await db().batch([
    db()
      .update(environments)
      .set({
        ...toEnvironmentUpdateValues(updates),
        detailsLastSyncAt: dbNow,
        detailsLastSyncStatus: "ok",
        detailsLastSyncErrorCode: null,
        detailsLastSyncErrorMessage: null,
      })
      .where(eq(environments.id, target.id)),
    db()
      .delete(environmentApps)
      .where(
        appIds.length > 0
          ? and(
              eq(environmentApps.environmentId, target.id),
              notInArray(environmentApps.appId, appIds),
            )
          : eq(environmentApps.environmentId, target.id),
      ),
    ...apps.map((app) => {
      const values = toAppValues(app);
      return db()
        .insert(environmentApps)
        .values({ environmentId: target.id, appId: app.appId, ...values, lastFetchedAt: dbNow })
        .onConflictDoUpdate({
          target: [environmentApps.environmentId, environmentApps.appId],
          set: { ...values, lastFetchedAt: dbNow },
        });
    }),
  ]);
  return {
    status: "ok",
    environmentId: target.id,
    label,
    appCount: apps.length,
    updateCount: apps.filter((app) => app.availableVersion !== null).length,
    nextUpdateVersion: updates.info.next?.targetVersion ?? null,
  };
}

/**
 * Fetches apps, available app updates, BC update information and the update window for a
 * small batch of environments (by database ID), in parallel within one token session.
 * Unknown IDs are ignored.
 */
export async function syncEnvironmentDetails(
  environmentIds: string[],
): Promise<DetailsSyncResult[]> {
  const ids = [...new Set(environmentIds)].filter(isGuid).slice(0, MAX_DETAILS_BATCH);
  if (ids.length === 0) return [];
  const targets = await db()
    .select({
      id: environments.id,
      name: environments.name,
      status: environments.status,
      entraTenantId: tenants.entraTenantId,
      tenantName: tenants.name,
    })
    .from(environments)
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .where(inArray(environments.id, ids));

  try {
    return await withDelegatedTokens((getToken) =>
      Promise.all(
        // Isolate each environment: an unexpected error (e.g. while saving) fails only that one.
        targets.map((target) =>
          syncTarget(target, getToken).catch((error: unknown): DetailsSyncResult => ({
            status: "error",
            environmentId: target.id,
            label: labelOf(target),
            failure: toSyncFailure(error),
          })),
        ),
      ),
    );
  } catch (error) {
    // Only the token session itself (e.g. signed out) fails the whole batch.
    const failure = toSyncFailure(error);
    return targets.map((target) => ({
      status: "error",
      environmentId: target.id,
      label: labelOf(target),
      failure,
    }));
  }
}

/** IDs of the environments of the given tenants, for "refresh everything". */
export async function listEnvironmentIdsOfTenants(tenantIds: string[]): Promise<string[]> {
  const ids = [...new Set(tenantIds)].filter(isGuid);
  if (ids.length === 0) return [];
  const rows = await db()
    .select({ id: environments.id })
    .from(environments)
    .where(inArray(environments.tenantId, ids));
  return rows.map((row) => row.id);
}

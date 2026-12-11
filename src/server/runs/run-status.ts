import "server-only";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { RUN_STATUS_BATCH, type EnvironmentStatusRefresh } from "@/lib/run-status";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { bulkRunItems, bulkRuns } from "@/server/db/schema";
import { syncEnvironmentDetails } from "@/server/environments/details";
import { toSyncFailure } from "@/server/environments/errors";
import { actionErrorMessage } from "./outcome";
import { refreshOpenOperations } from "./service";

/**
 * Environments with requested (open) app updates: of one run, or of every run when
 * `runId` is null (the history page).
 */
export async function openRunEnvironments(
  runId: string | null,
): Promise<{ environmentId: string; label: string }[]> {
  if (runId !== null && !isGuid(runId)) return [];
  const rows = await db()
    .select({
      environmentId: bulkRunItems.environmentId,
      customerName: bulkRunItems.customerName,
      environmentName: bulkRunItems.environmentName,
    })
    .from(bulkRunItems)
    .innerJoin(bulkRuns, eq(bulkRuns.id, bulkRunItems.runId))
    .where(
      and(
        runId ? eq(bulkRunItems.runId, runId) : undefined,
        eq(bulkRuns.action, "app_update"),
        eq(bulkRunItems.status, "requested"),
        isNotNull(bulkRunItems.environmentId),
        isNotNull(bulkRunItems.operationId),
      ),
    )
    .orderBy(asc(bulkRunItems.customerName), asc(bulkRunItems.environmentName));
  const seen = new Map<string, string>();
  for (const row of rows) {
    if (!seen.has(row.environmentId!)) {
      seen.set(row.environmentId!, `${row.customerName} / ${row.environmentName}`);
    }
  }
  return [...seen].map(([environmentId, label]) => ({ environmentId, label }));
}

/**
 * Asks BC for the status of the open app updates of a run (or of every run: null) in a
 * few environments.
 * Where an update finished, the environment's apps are fetched again, so the lists show
 * the new versions.
 */
export async function refreshRunStatuses(
  runId: string | null,
  environmentIds: string[],
): Promise<EnvironmentStatusRefresh[]> {
  if (runId !== null && !isGuid(runId)) return [];
  const wanted = new Set(environmentIds.filter(isGuid));
  const targets = (await openRunEnvironments(runId))
    .filter((env) => wanted.has(env.environmentId))
    .slice(0, RUN_STATUS_BATCH);
  if (targets.length === 0) return [];

  const results = await Promise.all(
    targets.map(async ({ environmentId, label }): Promise<EnvironmentStatusRefresh> => {
      try {
        const refresh = await refreshOpenOperations(environmentId, runId ?? undefined);
        return { environmentId, label, ...refresh, error: null };
      } catch (error) {
        return {
          environmentId,
          label,
          checked: 0,
          finished: 0,
          succeeded: 0,
          failed: 0,
          error: actionErrorMessage(toSyncFailure(error)),
        };
      }
    }),
  );

  // Best effort: the statuses are stored even when fetching the apps fails.
  const finished = results.filter((result) => result.finished > 0);
  if (finished.length > 0) {
    await syncEnvironmentDetails(finished.map((result) => result.environmentId)).catch(() => {});
  }
  return results;
}

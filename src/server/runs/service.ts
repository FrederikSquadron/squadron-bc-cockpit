import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { isUpdateInProgress } from "@/lib/environment-labels";
import { withDelegatedTokens, type TokenAcquirer } from "@/server/auth/tokens";
import type { CurrentUser } from "@/server/auth/session";
import {
  cancelAppUpdate,
  getAppOperation,
  isScheduled,
  listAppOperations,
  updateApp,
} from "@/server/bc-admin/app-operations";
import { scheduleEnvironmentUpdate } from "@/server/bc-admin/updates";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import {
  bulkRunItems,
  bulkRuns,
  customers,
  environmentApps,
  environments,
  tenants,
  type BulkRunItem,
  type RunAction,
  type RunItemStatus,
} from "@/server/db/schema";
import { isDetailsSyncable } from "@/server/environments/details";
import { toSyncFailure, type SyncFailure } from "@/server/environments/errors";
import { orderByDependencies, requiredAppIds } from "./order";
import { actionErrorMessage, itemStatusForOperation, requestedMessage } from "./outcome";
import { validateSchedule, type ScheduleInput } from "./schedule";

const dbNow = sql`now()`;

/** Most app updates requested in one call; they run one after the other (dependencies first). */
export const APP_UPDATE_BATCH = 5;

export type ItemResult = {
  id: string;
  label: string;
  status: RunItemStatus;
  message: string;
};

export type EnvironmentContext = {
  id: string;
  name: string;
  type: string;
  status: string | null;
  version: string | null;
  updateTargets: typeof environments.$inferSelect.updateTargets;
  updateWindowStart: string | null;
  updateWindowEnd: string | null;
  updateWindowTimeZone: string | null;
  entraTenantId: string;
  tenantName: string;
  customerName: string;
};

export async function loadEnvironments(ids: string[]): Promise<Map<string, EnvironmentContext>> {
  const valid = [...new Set(ids)].filter(isGuid);
  if (valid.length === 0) return new Map();
  const rows = await db()
    .select({
      id: environments.id,
      name: environments.name,
      type: environments.type,
      status: environments.status,
      version: environments.version,
      updateTargets: environments.updateTargets,
      updateWindowStart: environments.updateWindowStart,
      updateWindowEnd: environments.updateWindowEnd,
      updateWindowTimeZone: environments.updateWindowTimeZone,
      entraTenantId: tenants.entraTenantId,
      tenantName: tenants.name,
      customerName: customers.name,
    })
    .from(environments)
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(inArray(environments.id, valid));
  return new Map(rows.map((row) => [row.id, row]));
}

/** Refusals that apply to every action on an environment; null when it may proceed. */
export function refusal(
  env: EnvironmentContext | undefined,
  confirmProduction: boolean,
): string | null {
  if (!env) return "Omgeving niet gevonden.";
  if (!isDetailsSyncable(env.status)) return "De omgeving is niet actief.";
  if (env.type === "Production" && !confirmProduction) {
    return "Bevestig dat dit een productieomgeving is.";
  }
  return null;
}

export function snapshot(env: EnvironmentContext) {
  return {
    environmentId: env.id,
    customerName: env.customerName,
    tenantName: env.tenantName,
    environmentName: env.name,
    environmentType: env.type,
  };
}

export async function createRun(
  user: CurrentUser,
  action: RunAction,
  parameters: unknown,
  retryOfRunId: string | null = null,
) {
  const [run] = await db()
    .insert(bulkRuns)
    .values({
      action,
      parameters,
      startedByName: user.name,
      startedByEmail: user.email,
      retryOfRunId,
    })
    .returning({ id: bulkRuns.id });
  return run.id;
}

export async function saveItem(
  id: string,
  values: Partial<
    Pick<
      BulkRunItem,
      | "status"
      | "operationId"
      | "operationStatus"
      | "errorCode"
      | "errorMessage"
      | "fromVersion"
      | "targetVersion"
      | "fromDateTime"
      | "targetDateTime"
      | "fromWindow"
      | "targetWindow"
    >
  >,
) {
  await db()
    .update(bulkRunItems)
    .set({ ...values, updatedAt: dbNow })
    .where(eq(bulkRunItems.id, id));
}

export async function failItem(id: string, failure: SyncFailure) {
  await saveItem(id, {
    status: "failed",
    errorCode: failure.code,
    errorMessage: failure.message,
  });
}

// ---------------------------------------------------------------------------------------
// App updates

export type StartAppUpdates = {
  environmentId: string;
  /** Apps to update; empty means every app with an available update. */
  appIds: string[];
  useUpdateWindow: boolean;
  confirmProduction: boolean;
};

export type StartedRun =
  | { ok: true; runId: string; items: { id: string; label: string }[] }
  | { ok: false; message: string };

/**
 * Creates a run with one pending item per app, in dependency order. Versions come from the
 * stored available updates, never from the browser.
 */
export async function startAppUpdateRun(
  user: CurrentUser,
  input: StartAppUpdates,
): Promise<StartedRun> {
  const env = (await loadEnvironments([input.environmentId])).get(input.environmentId);
  const refused = refusal(env, input.confirmProduction);
  if (refused || !env) return { ok: false, message: refused ?? "Omgeving niet gevonden." };

  const wanted = new Set(input.appIds.map((id) => id.toLowerCase()));
  const apps = (
    await db()
      .select()
      .from(environmentApps)
      .where(
        and(eq(environmentApps.environmentId, env.id), isNotNull(environmentApps.availableVersion)),
      )
      .orderBy(sql`lower(${environmentApps.name})`)
  ).filter(
    (app) =>
      (wanted.size === 0 || wanted.has(app.appId.toLowerCase())) &&
      // An update that is already scheduled or running isn't requested again.
      !isUpdateInProgress(app.state),
  );
  if (apps.length === 0) {
    return { ok: false, message: "Er zijn geen updates (meer) beschikbaar. Vernieuw de details." };
  }

  const ordered = orderByDependencies(
    apps.map((app) => ({ ...app, requires: requiredAppIds(app.updateRequirements) })),
  );
  const runId = await createRun(user, "app_update", {
    useUpdateWindow: input.useUpdateWindow,
    installOrUpdateNeededDependencies: true,
    allowPreviewVersion: false,
  });
  const items = await db()
    .insert(bulkRunItems)
    .values(
      ordered.map((app, index) => ({
        runId,
        ...snapshot(env),
        appId: app.appId,
        appName: app.name,
        appPublisher: app.publisher,
        fromVersion: app.version,
        targetVersion: app.availableVersion,
        sequence: index,
      })),
    )
    .returning({
      id: bulkRunItems.id,
      appName: bulkRunItems.appName,
      sequence: bulkRunItems.sequence,
    });
  items.sort((a, b) => a.sequence - b.sequence);
  return {
    ok: true,
    runId,
    items: items.map((item) => ({ id: item.id, label: item.appName ?? "" })),
  };
}

/**
 * Requests the updates of a few pending items of an app-update run, one after the other.
 * Items are claimed first, so a repeated call never requests an update twice.
 */
export async function processAppUpdateItems(
  runId: string,
  itemIds: string[],
): Promise<ItemResult[]> {
  const ids = [...new Set(itemIds)].filter(isGuid).slice(0, APP_UPDATE_BATCH);
  if (!isGuid(runId) || ids.length === 0) return [];
  const [run] = await db().select().from(bulkRuns).where(eq(bulkRuns.id, runId)).limit(1);
  if (!run || run.action !== "app_update") return [];
  const useUpdateWindow =
    (run.parameters as { useUpdateWindow?: unknown }).useUpdateWindow !== false;

  const claimed = await db()
    .update(bulkRunItems)
    .set({ status: "processing", updatedAt: dbNow })
    .where(
      and(
        eq(bulkRunItems.runId, runId),
        inArray(bulkRunItems.id, ids),
        eq(bulkRunItems.status, "pending"),
      ),
    )
    .returning();
  if (claimed.length === 0) return [];
  claimed.sort((a, b) => a.sequence - b.sequence);
  const contexts = await loadEnvironments(
    claimed.map((item) => item.environmentId).filter((id): id is string => id !== null),
  );

  const processOne = async (item: BulkRunItem, getToken: TokenAcquirer): Promise<ItemResult> => {
    const label = item.appName ?? "";
    const env = item.environmentId ? contexts.get(item.environmentId) : undefined;
    if (!env || !item.appId || !item.targetVersion) {
      const failure = { code: "unknown", message: "Omgeving of app niet meer gevonden." };
      await failItem(item.id, failure);
      return { id: item.id, label, status: "failed", message: failure.message };
    }
    try {
      const operation = await updateApp(
        env.entraTenantId,
        env.name,
        item.appId,
        item.targetVersion,
        useUpdateWindow,
        getToken,
      );
      const status = itemStatusForOperation(operation.status);
      await saveItem(item.id, {
        status,
        operationId: operation.id,
        operationStatus: operation.status,
        errorMessage: operation.errorMessage,
      });
      return {
        id: item.id,
        label,
        status,
        message: requestedMessage(operation.status, useUpdateWindow),
      };
    } catch (error) {
      const failure = toSyncFailure(error);
      await failItem(item.id, failure);
      return { id: item.id, label, status: "failed", message: actionErrorMessage(failure) };
    }
  };

  try {
    return await withDelegatedTokens(async (getToken) => {
      const results: ItemResult[] = [];
      // Sequential: an app's dependencies are requested before the app itself.
      for (const item of claimed) {
        results.push(
          await processOne(item, getToken).catch(async (error: unknown) => {
            const failure = toSyncFailure(error);
            await failItem(item.id, failure).catch(() => {});
            return {
              id: item.id,
              label: item.appName ?? "",
              status: "failed" as const,
              message: actionErrorMessage(failure),
            };
          }),
        );
      }
      return results;
    });
  } catch (error) {
    // No token session: nothing was sent, so the items can be tried again.
    await db()
      .update(bulkRunItems)
      .set({ status: "pending", updatedAt: dbNow })
      .where(
        inArray(
          bulkRunItems.id,
          claimed.map((item) => item.id),
        ),
      );
    const message = actionErrorMessage(toSyncFailure(error));
    return claimed.map((item) => ({
      id: item.id,
      label: item.appName ?? "",
      status: "failed" as const,
      message,
    }));
  }
}

/** Marks a run as processed by the cockpit (BC may still be running the operations). */
export async function completeRun(runId: string): Promise<void> {
  if (!isGuid(runId)) return;
  await db().update(bulkRuns).set({ completedAt: dbNow }).where(eq(bulkRuns.id, runId));
}

// ---------------------------------------------------------------------------------------
// Cancel a scheduled app update

/** Cancels the scheduled update operation(s) of one app, as a run of one item. */
export async function cancelScheduledAppUpdate(
  user: CurrentUser,
  input: { environmentId: string; appId: string },
): Promise<ItemResult | { status: "refused"; message: string }> {
  const env = (await loadEnvironments([input.environmentId])).get(input.environmentId);
  const refused = refusal(env, true);
  if (refused || !env) return { status: "refused", message: refused ?? "Omgeving niet gevonden." };
  if (!isGuid(input.appId)) return { status: "refused", message: "Onbekende app." };
  const [app] = await db()
    .select()
    .from(environmentApps)
    .where(
      and(
        eq(environmentApps.environmentId, env.id),
        eq(environmentApps.appId, input.appId.toLowerCase()),
      ),
    )
    .limit(1);
  if (!app) return { status: "refused", message: "Deze app is niet geïnstalleerd." };

  const runId = await createRun(user, "app_update_cancel", {});
  const [item] = await db()
    .insert(bulkRunItems)
    .values({
      runId,
      ...snapshot(env),
      appId: app.appId,
      appName: app.name,
      appPublisher: app.publisher,
      fromVersion: app.version,
      targetVersion: app.availableVersion,
      status: "processing",
    })
    .returning({ id: bulkRunItems.id });

  let result: ItemResult;
  try {
    result = await withDelegatedTokens(async (getToken) => {
      const operations = await listAppOperations(env.entraTenantId, env.name, app.appId, getToken);
      const scheduled = operations.filter(isScheduled);
      if (scheduled.length === 0) {
        await saveItem(item.id, {
          status: "skipped",
          errorMessage: "Geen geplande update gevonden.",
        });
        return {
          id: item.id,
          label: app.name,
          status: "skipped" as const,
          message: "Er is geen geplande update voor deze app (meer).",
        };
      }
      let last = scheduled[0];
      for (const operation of scheduled) {
        last = await cancelAppUpdate(
          env.entraTenantId,
          env.name,
          app.appId,
          operation.id,
          getToken,
        );
      }
      // Close the cockpit's own items for the cancelled operations, so they no longer
      // show as scheduled.
      await db()
        .update(bulkRunItems)
        .set({ status: "skipped", operationStatus: "canceled", updatedAt: dbNow })
        .where(
          and(
            eq(bulkRunItems.environmentId, env.id),
            eq(bulkRunItems.appId, app.appId),
            eq(bulkRunItems.status, "requested"),
            inArray(
              sql`lower(${bulkRunItems.operationId})`,
              scheduled.map((operation) => operation.id.toLowerCase()),
            ),
          ),
        );
      await saveItem(item.id, {
        status: "succeeded",
        operationId: last.id,
        operationStatus: last.status,
      });
      return {
        id: item.id,
        label: app.name,
        status: "succeeded" as const,
        message: "Geannuleerd.",
      };
    });
  } catch (error) {
    const failure = toSyncFailure(error);
    await failItem(item.id, failure);
    result = {
      id: item.id,
      label: app.name,
      status: "failed",
      message: actionErrorMessage(failure),
    };
  }
  await completeRun(runId);
  return result;
}

// ---------------------------------------------------------------------------------------
// Schedule the next BC update

/** Selects the target version (and date) of the next BC update, as a run of one item. */
export async function scheduleBcUpdate(
  user: CurrentUser,
  input: ScheduleInput & { environmentId: string; confirmProduction: boolean },
  now: number,
): Promise<ItemResult | { status: "refused"; message: string }> {
  const env = (await loadEnvironments([input.environmentId])).get(input.environmentId);
  const refused = refusal(env, input.confirmProduction);
  if (refused || !env) return { status: "refused", message: refused ?? "Omgeving niet gevonden." };
  const validated = validateSchedule(env.updateTargets ?? [], input, now);
  if (!validated.ok) return { status: "refused", message: validated.message };

  const runId = await createRun(user, "bc_update_schedule", {
    selectedDateTime: validated.schedule?.selectedDateTime.toISOString() ?? null,
    ignoreUpdateWindow: validated.schedule?.ignoreUpdateWindow ?? null,
  });
  const current = env.updateTargets?.find((target) => target.selected) ?? null;
  const [item] = await db()
    .insert(bulkRunItems)
    .values({
      runId,
      ...snapshot(env),
      fromVersion: current?.targetVersion ?? null,
      fromDateTime: current?.selectedDateTime ? new Date(current.selectedDateTime) : null,
      targetVersion: validated.target.targetVersion,
      targetDateTime: validated.schedule?.selectedDateTime ?? null,
      status: "processing",
    })
    .returning({ id: bulkRunItems.id });

  let result: ItemResult;
  try {
    await withDelegatedTokens((getToken) =>
      scheduleEnvironmentUpdate(
        env.entraTenantId,
        env.name,
        validated.target.targetVersion,
        validated.schedule,
        getToken,
      ),
    );
    await saveItem(item.id, { status: "succeeded" });
    result = {
      id: item.id,
      label: env.name,
      status: "succeeded",
      message: `Update naar ${validated.target.targetVersion} gepland.`,
    };
  } catch (error) {
    const failure = toSyncFailure(error);
    await failItem(item.id, failure);
    result = {
      id: item.id,
      label: env.name,
      status: "failed",
      message: actionErrorMessage(failure),
    };
  }
  await completeRun(runId);
  return result;
}

// ---------------------------------------------------------------------------------------
// Following up app operations

/** Most open operations checked per environment in one go. */
const MAX_OPEN_OPERATIONS = 30;

/**
 * App-update items of an environment that BC accepted but that haven't finished yet;
 * only those of one run when `runId` is given.
 */
async function openOperationItems(environmentId: string, runId?: string) {
  return db()
    .select({
      id: bulkRunItems.id,
      appId: bulkRunItems.appId,
      operationId: bulkRunItems.operationId,
    })
    .from(bulkRunItems)
    .innerJoin(bulkRuns, eq(bulkRuns.id, bulkRunItems.runId))
    .where(
      and(
        eq(bulkRunItems.environmentId, environmentId),
        eq(bulkRuns.action, "app_update"),
        eq(bulkRunItems.status, "requested"),
        isNotNull(bulkRunItems.operationId),
        isNotNull(bulkRunItems.appId),
        runId ? eq(bulkRunItems.runId, runId) : undefined,
      ),
    )
    .orderBy(desc(bulkRunItems.createdAt))
    .limit(MAX_OPEN_OPERATIONS);
}

export type OperationRefresh = {
  /** Operations BC answered for. */
  checked: number;
  /** Of those, finished (succeeded or failed). */
  finished: number;
  succeeded: number;
  failed: number;
};

const NOTHING_CHECKED: OperationRefresh = { checked: 0, finished: 0, succeeded: 0, failed: 0 };

/**
 * Asks BC for the current status of the open app operations of an environment (of one
 * run, if given) and stores it (e.g. scheduled → running → succeeded). Failures to check
 * leave an item as it was.
 */
export async function refreshOpenOperations(
  environmentId: string,
  runId?: string,
): Promise<OperationRefresh> {
  if (!isGuid(environmentId) || (runId !== undefined && !isGuid(runId))) return NOTHING_CHECKED;
  const [items, contexts] = await Promise.all([
    openOperationItems(environmentId, runId),
    loadEnvironments([environmentId]),
  ]);
  const env = contexts.get(environmentId);
  if (!env || items.length === 0) return NOTHING_CHECKED;

  const statuses = await withDelegatedTokens((getToken) =>
    Promise.all(
      items.map(async (item) => {
        try {
          const operation = await getAppOperation(
            env.entraTenantId,
            env.name,
            item.appId!,
            item.operationId!,
            getToken,
          );
          const status = itemStatusForOperation(operation.status);
          await saveItem(item.id, {
            status,
            operationStatus: operation.status,
            ...(status === "failed" ? { errorMessage: operation.errorMessage } : {}),
          });
          return status;
        } catch {
          return null;
        }
      }),
    ),
  );
  return {
    checked: statuses.filter((status) => status !== null).length,
    finished: statuses.filter((status) => status !== null && status !== "requested").length,
    succeeded: statuses.filter((status) => status === "succeeded").length,
    failed: statuses.filter((status) => status === "failed").length,
  };
}

/** Last known BC status of the open app operations of an environment, per app ID. */
export async function openOperationStatusByApp(
  environmentId: string,
): Promise<Record<string, string>> {
  if (!isGuid(environmentId)) return {};
  const rows = await db()
    .select({ appId: bulkRunItems.appId, operationStatus: bulkRunItems.operationStatus })
    .from(bulkRunItems)
    .innerJoin(bulkRuns, eq(bulkRuns.id, bulkRunItems.runId))
    .where(
      and(
        eq(bulkRunItems.environmentId, environmentId),
        eq(bulkRuns.action, "app_update"),
        eq(bulkRunItems.status, "requested"),
        isNotNull(bulkRunItems.appId),
      ),
    )
    .orderBy(desc(bulkRunItems.createdAt));
  const byApp: Record<string, string> = {};
  for (const row of rows) {
    const appId = row.appId!.toLowerCase();
    // Newest first: keep the latest operation per app.
    if (!(appId in byApp)) byApp[appId] = row.operationStatus ?? "scheduled";
  }
  return byApp;
}

// ---------------------------------------------------------------------------------------
// History

export type RecentAction = {
  id: string;
  runId: string;
  action: RunAction;
  parameters: unknown;
  startedByName: string;
  startedAt: Date;
  appName: string | null;
  fromVersion: string | null;
  targetVersion: string | null;
  targetDateTime: Date | null;
  fromWindow: string | null;
  targetWindow: string | null;
  status: RunItemStatus;
  operationStatus: string | null;
  errorCode: string | null;
  errorMessage: string | null;
};

/** Rows shown by default in "Recente acties". */
export const RECENT_ACTIONS_LIMIT = 20;
/** Upper bound for "show all", so one environment can't load an unbounded history. */
export const ALL_ACTIONS_LIMIT = 1000;

/** Number of logged actions (items) on one environment. */
export async function countEnvironmentActions(environmentId: string): Promise<number> {
  if (!isGuid(environmentId)) return 0;
  const [row] = await db()
    .select({ value: count() })
    .from(bulkRunItems)
    .where(eq(bulkRunItems.environmentId, environmentId));
  return row?.value ?? 0;
}

/** The latest actions on one environment, newest first. */
export async function listRecentEnvironmentActions(
  environmentId: string,
  limit = RECENT_ACTIONS_LIMIT,
): Promise<RecentAction[]> {
  if (!isGuid(environmentId)) return [];
  return db()
    .select({
      id: bulkRunItems.id,
      runId: bulkRuns.id,
      action: bulkRuns.action,
      parameters: bulkRuns.parameters,
      startedByName: bulkRuns.startedByName,
      startedAt: bulkRuns.startedAt,
      appName: bulkRunItems.appName,
      fromVersion: bulkRunItems.fromVersion,
      targetVersion: bulkRunItems.targetVersion,
      targetDateTime: bulkRunItems.targetDateTime,
      fromWindow: bulkRunItems.fromWindow,
      targetWindow: bulkRunItems.targetWindow,
      status: bulkRunItems.status,
      operationStatus: bulkRunItems.operationStatus,
      errorCode: bulkRunItems.errorCode,
      errorMessage: bulkRunItems.errorMessage,
    })
    .from(bulkRunItems)
    .innerJoin(bulkRuns, eq(bulkRuns.id, bulkRunItems.runId))
    .where(eq(bulkRunItems.environmentId, environmentId))
    .orderBy(desc(bulkRuns.startedAt), asc(bulkRunItems.sequence))
    .limit(limit);
}

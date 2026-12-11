import "server-only";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { withDelegatedTokens, type TokenAcquirer } from "@/server/auth/tokens";
import type { CurrentUser } from "@/server/auth/session";
import { updateApp } from "@/server/bc-admin/app-operations";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import {
  addOnApps,
  addOns,
  bulkRunItems,
  bulkRuns,
  environmentApps,
  environments,
  type BulkRunItem,
} from "@/server/db/schema";
import { syncTarget } from "@/server/environments/details";
import { toSyncFailure } from "@/server/environments/errors";
import {
  BULK_APP_UPDATE_BATCH,
  bulkAppUpdateParametersSchema,
  planEnvironmentAppUpdates,
  type AppPlanChoice,
  type BulkAppUpdateParameters,
  type EnvironmentAppPlan,
  type InstalledApp,
} from "./bulk-app-update";
import type { StartedBulkRun } from "./bulk-kind";
import { MAX_BULK_ENVIRONMENTS } from "./bulk-schedule";
import { actionErrorMessage, itemStatusForOperation, requestedMessage } from "./outcome";
import {
  completeRun,
  createRun,
  failItem,
  loadEnvironments,
  saveItem,
  snapshot,
  type EnvironmentContext,
  type ItemResult,
} from "./service";

const dbNow = sql`now()`;

/** Sorted like the environment list: customer, production first, name. */
function sortEnvironments(envs: EnvironmentContext[]): EnvironmentContext[] {
  return [...envs].sort(
    (a, b) =>
      a.customerName.localeCompare(b.customerName, "nl") ||
      Number(b.type === "Production") - Number(a.type === "Production") ||
      a.name.localeCompare(b.name, "nl"),
  );
}

function environmentLabel(item: { customerName: string; environmentName: string }): string {
  return `${item.customerName} / ${item.environmentName}`;
}

function itemLabel(item: {
  customerName: string;
  environmentName: string;
  appName: string | null;
}): string {
  const env = environmentLabel(item);
  return item.appName ? `${env} · ${item.appName}` : env;
}

/** Bulk parameters of an app-update run, or null for a run on one environment. */
export function bulkAppUpdateParameters(run: {
  action: string;
  parameters: unknown;
}): BulkAppUpdateParameters | null {
  if (run.action !== "app_update") return null;
  const parsed = bulkAppUpdateParametersSchema.safeParse(run.parameters);
  return parsed.success ? parsed.data : null;
}

// ---------------------------------------------------------------------------------------
// Data for planning

type PlanData = {
  apps: Map<string, InstalledApp[]>;
  openAppIds: Map<string, Set<string>>;
  detailsLastSyncAt: Map<string, Date | null>;
};

/** Stored apps, open cockpit operations and fetch time of the given environments. */
async function loadPlanData(environmentIds: string[]): Promise<PlanData> {
  if (environmentIds.length === 0) {
    return { apps: new Map(), openAppIds: new Map(), detailsLastSyncAt: new Map() };
  }
  const [appRows, openRows, syncRows] = await Promise.all([
    db()
      .select({
        environmentId: environmentApps.environmentId,
        appId: environmentApps.appId,
        name: environmentApps.name,
        publisher: environmentApps.publisher,
        version: environmentApps.version,
        state: environmentApps.state,
        availableVersion: environmentApps.availableVersion,
        updateRequirements: environmentApps.updateRequirements,
      })
      .from(environmentApps)
      .where(inArray(environmentApps.environmentId, environmentIds)),
    db()
      .select({ environmentId: bulkRunItems.environmentId, appId: bulkRunItems.appId })
      .from(bulkRunItems)
      .innerJoin(bulkRuns, eq(bulkRuns.id, bulkRunItems.runId))
      .where(
        and(
          inArray(bulkRunItems.environmentId, environmentIds),
          eq(bulkRuns.action, "app_update"),
          eq(bulkRunItems.status, "requested"),
          isNotNull(bulkRunItems.appId),
        ),
      ),
    db()
      .select({ id: environments.id, detailsLastSyncAt: environments.detailsLastSyncAt })
      .from(environments)
      .where(inArray(environments.id, environmentIds)),
  ]);

  const apps = new Map<string, InstalledApp[]>();
  for (const { environmentId, ...app } of appRows) {
    apps.set(environmentId, [...(apps.get(environmentId) ?? []), app]);
  }
  const openAppIds = new Map<string, Set<string>>();
  for (const row of openRows) {
    const set = openAppIds.get(row.environmentId!) ?? new Set<string>();
    set.add(row.appId!.toLowerCase());
    openAppIds.set(row.environmentId!, set);
  }
  return {
    apps,
    openAppIds,
    detailsLastSyncAt: new Map(syncRows.map((row) => [row.id, row.detailsLastSyncAt])),
  };
}

/** The add-on's name and app IDs, or null when it no longer exists. */
async function loadAddOn(addOnId: string) {
  const [addOn] = await db()
    .select({ id: addOns.id, name: addOns.name })
    .from(addOns)
    .where(eq(addOns.id, addOnId))
    .limit(1);
  if (!addOn) return null;
  const apps = await db()
    .select({ appId: addOnApps.appId })
    .from(addOnApps)
    .where(eq(addOnApps.addOnId, addOnId));
  return { ...addOn, appIds: new Set(apps.map((app) => app.appId.toLowerCase())) };
}

type Choice = { choice: AppPlanChoice; addOnName: string | null } | { error: string };

async function resolveChoice(parameters: BulkAppUpdateParameters): Promise<Choice> {
  if (parameters.scope === "all") {
    return {
      choice: { scope: "all", addOnAppIds: null, excludeMicrosoft: parameters.excludeMicrosoft },
      addOnName: null,
    };
  }
  const addOn = parameters.addOnId ? await loadAddOn(parameters.addOnId) : null;
  if (!addOn) return { error: "Kies een add-on." };
  return {
    choice: {
      scope: "addOn",
      addOnAppIds: addOn.appIds,
      excludeMicrosoft: parameters.excludeMicrosoft,
    },
    addOnName: addOn.name,
  };
}

function planFor(
  env: EnvironmentContext,
  data: PlanData,
  choice: AppPlanChoice,
): EnvironmentAppPlan {
  return planEnvironmentAppUpdates(
    {
      status: env.status,
      // Update targets are stored on every successful details fetch.
      detailsFetched: env.updateTargets !== null,
      apps: data.apps.get(env.id) ?? [],
      openAppIds: data.openAppIds.get(env.id) ?? new Set(),
    },
    choice,
  );
}

// ---------------------------------------------------------------------------------------
// Preview

export type AppPreviewRow = {
  environmentId: string;
  customerName: string;
  tenantName: string;
  environmentName: string;
  type: string;
  /** ISO string. */
  detailsLastSyncAt: string | null;
  /** null while the choices are incomplete (no add-on chosen yet). */
  plan: EnvironmentAppPlan | null;
};

export type BulkAppUpdatePreview = {
  addOns: { id: string; name: string }[];
  rows: AppPreviewRow[];
};

/** What the bulk action would do per environment, from the stored details. */
export async function previewBulkAppUpdates(
  environmentIds: string[],
  parameters: BulkAppUpdateParameters | null,
): Promise<BulkAppUpdatePreview> {
  const ids = [...new Set(environmentIds)].filter(isGuid).slice(0, MAX_BULK_ENVIRONMENTS);
  const [contexts, data, addOnList, resolved] = await Promise.all([
    loadEnvironments(ids),
    loadPlanData(ids),
    db()
      .select({ id: addOns.id, name: addOns.name })
      .from(addOns)
      .orderBy(sql`lower(${addOns.name})`),
    parameters ? resolveChoice(parameters) : Promise.resolve(null),
  ]);
  const choice = resolved && "choice" in resolved ? resolved.choice : null;
  return {
    addOns: addOnList,
    rows: sortEnvironments([...contexts.values()]).map((env) => ({
      environmentId: env.id,
      customerName: env.customerName,
      tenantName: env.tenantName,
      environmentName: env.name,
      type: env.type,
      detailsLastSyncAt: data.detailsLastSyncAt.get(env.id)?.toISOString() ?? null,
      plan: choice ? planFor(env, data, choice) : null,
    })),
  };
}

// ---------------------------------------------------------------------------------------
// Start and retry

type StartedAppUpdateRun = StartedBulkRun;

async function createAppUpdateRun(
  user: CurrentUser,
  environmentIds: string[],
  parameters: BulkAppUpdateParameters,
  confirmProduction: boolean,
  retry: { runId: string; appIds: Map<string, Set<string> | null> } | null,
): Promise<StartedAppUpdateRun> {
  const ids = [...new Set(environmentIds)].filter(isGuid);
  if (ids.length === 0) return { ok: false, message: "Selecteer minstens één omgeving." };
  if (ids.length > MAX_BULK_ENVIRONMENTS) {
    return {
      ok: false,
      message: `Selecteer hoogstens ${MAX_BULK_ENVIRONMENTS} omgevingen per keer.`,
    };
  }
  const resolved = await resolveChoice(parameters);
  if ("error" in resolved) return { ok: false, message: resolved.error };

  const [contexts, data] = await Promise.all([loadEnvironments(ids), loadPlanData(ids)]);
  const planned = sortEnvironments([...contexts.values()]).map((env) => {
    const only = retry?.appIds.get(env.id);
    return {
      env,
      plan: planFor(env, data, only ? { ...resolved.choice, onlyAppIds: only } : resolved.choice),
    };
  });
  const withUpdates = planned.filter(
    ({ plan }) => plan.kind === "update" && plan.updates.length > 0,
  );
  if (withUpdates.length === 0) {
    return { ok: false, message: "Er is in geen enkele omgeving iets bij te werken." };
  }
  if (!confirmProduction && withUpdates.some(({ env }) => env.type === "Production")) {
    return { ok: false, message: "Bevestig de productieomgevingen." };
  }

  const runId = await createRun(
    user,
    "app_update",
    {
      ...parameters,
      addOnName: resolved.addOnName,
      installOrUpdateNeededDependencies: true,
      allowPreviewVersion: false,
    },
    retry?.runId ?? null,
  );

  let sequence = 0;
  const values = planned.flatMap(({ env, plan }): (typeof bulkRunItems.$inferInsert)[] => {
    if (plan.kind === "skip") {
      return [
        {
          runId,
          ...snapshot(env),
          sequence: sequence++,
          status: "skipped" as const,
          errorMessage: plan.reason,
        },
      ];
    }
    return [
      ...plan.updates.map((update) => ({
        runId,
        ...snapshot(env),
        appId: update.appId,
        appName: update.name,
        appPublisher: update.publisher,
        fromVersion: update.fromVersion,
        targetVersion: update.targetVersion,
        sequence: sequence++,
        status: "pending" as const,
        errorMessage: null,
      })),
      ...plan.skipped.map((skipped) => ({
        runId,
        ...snapshot(env),
        appId: skipped.appId,
        appName: skipped.name,
        appPublisher: skipped.publisher,
        fromVersion: skipped.fromVersion,
        targetVersion: skipped.targetVersion,
        sequence: sequence++,
        status: "skipped" as const,
        errorMessage: skipped.reason,
      })),
    ];
  });
  const inserted = await db().insert(bulkRunItems).values(values).returning();
  inserted.sort((a, b) => a.sequence - b.sequence);

  const items = inserted
    .filter((item) => item.status === "pending")
    .map((item) => ({ id: item.id, label: itemLabel(item), group: item.environmentId ?? item.id }));
  const skipped = inserted
    .filter((item) => item.status === "skipped")
    .map((item) => ({
      id: item.id,
      label: itemLabel(item),
      status: "skipped" as const,
      message: item.errorMessage ?? "",
    }));
  if (items.length === 0) await completeRun(runId);
  return { ok: true, runId, items, skipped, batchSize: BULK_APP_UPDATE_BATCH };
}

export type StartBulkAppUpdates = BulkAppUpdateParameters & {
  environmentIds: string[];
  confirmProduction: boolean;
};

export async function startBulkAppUpdateRun(
  user: CurrentUser,
  input: StartBulkAppUpdates,
): Promise<StartedAppUpdateRun> {
  const { environmentIds, confirmProduction, ...parameters } = input;
  return createAppUpdateRun(user, environmentIds, parameters, confirmProduction, null);
}

/** A new run with the same choices for the failed app updates of a bulk run. */
export async function retryBulkAppUpdateRun(
  user: CurrentUser,
  run: { id: string; parameters: BulkAppUpdateParameters },
  confirmProduction: boolean,
): Promise<StartedAppUpdateRun> {
  const failed = await db()
    .select({ environmentId: bulkRunItems.environmentId, appId: bulkRunItems.appId })
    .from(bulkRunItems)
    .where(
      and(
        eq(bulkRunItems.runId, run.id),
        eq(bulkRunItems.status, "failed"),
        isNotNull(bulkRunItems.environmentId),
      ),
    );
  if (failed.length === 0) return { ok: false, message: "Er zijn geen mislukte app-updates." };
  // Per environment the failed apps; null (an item without app): everything again.
  const appIds = new Map<string, Set<string> | null>();
  for (const item of failed) {
    const current = appIds.get(item.environmentId!);
    if (!item.appId || current === null) appIds.set(item.environmentId!, null);
    else appIds.set(item.environmentId!, new Set([...(current ?? []), item.appId.toLowerCase()]));
  }
  return createAppUpdateRun(user, [...appIds.keys()], run.parameters, confirmProduction, {
    runId: run.id,
    appIds,
  });
}

// ---------------------------------------------------------------------------------------
// Processing

/**
 * Requests the app updates of the pending items of a few environments. Per environment
 * the details are fetched again first and the apps are planned again on that fresh data:
 * an app that no longer has an update is skipped, a newer version is taken. The apps of
 * one environment go one after the other (dependencies first), environments in parallel.
 */
export async function processBulkAppUpdateItems(
  run: { id: string; parameters: BulkAppUpdateParameters },
  itemIds: string[],
  maxEnvironments: number,
): Promise<ItemResult[]> {
  const ids = [...new Set(itemIds)].filter(isGuid);
  if (ids.length === 0) return [];
  const claimed = await db()
    .update(bulkRunItems)
    .set({ status: "processing", updatedAt: dbNow })
    .where(
      and(
        eq(bulkRunItems.runId, run.id),
        inArray(bulkRunItems.id, ids),
        eq(bulkRunItems.status, "pending"),
      ),
    )
    .returning();
  if (claimed.length === 0) return [];

  // Group per environment; extra environments beyond the batch go back to pending.
  const groups = new Map<string, BulkRunItem[]>();
  for (const item of claimed.sort((a, b) => a.sequence - b.sequence)) {
    const key = item.environmentId ?? item.id;
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  const keys = [...groups.keys()];
  const extra = keys.slice(maxEnvironments).flatMap((key) => groups.get(key)!);
  if (extra.length > 0) {
    await db()
      .update(bulkRunItems)
      .set({ status: "pending", updatedAt: dbNow })
      .where(
        inArray(
          bulkRunItems.id,
          extra.map((item) => item.id),
        ),
      );
  }
  const batch = keys.slice(0, maxEnvironments).map((key) => groups.get(key)!);

  const resolved = await resolveChoice(run.parameters);
  const contexts = await loadEnvironments(
    batch.map((items) => items[0].environmentId).filter((id): id is string => id !== null),
  );

  const finish = async (
    item: BulkRunItem,
    status: "skipped" | "failed",
    message: string,
    code = "unknown",
  ): Promise<ItemResult> => {
    if (status === "failed") await failItem(item.id, { code, message }).catch(() => {});
    else await saveItem(item.id, { status, errorMessage: message }).catch(() => {});
    return { id: item.id, label: itemLabel(item), status, message };
  };

  const processEnvironment = async (
    items: BulkRunItem[],
    getToken: TokenAcquirer,
  ): Promise<ItemResult[]> => {
    const env = items[0].environmentId ? contexts.get(items[0].environmentId) : undefined;
    if (!env)
      return Promise.all(
        items.map((item) => finish(item, "failed", "Omgeving niet meer gevonden.")),
      );
    if ("error" in resolved)
      return Promise.all(
        items.map((item) => finish(item, "skipped", "De add-on bestaat niet meer.")),
      );

    // Fresh details first; when that fails nothing is sent for this environment.
    const synced = await syncTarget(env, getToken);
    if (synced.status === "error") {
      return Promise.all(
        items.map(async (item) => {
          await failItem(item.id, synced.failure).catch(() => {});
          return {
            id: item.id,
            label: itemLabel(item),
            status: "failed" as const,
            message: `De details konden niet opgehaald worden; er is niets aangevraagd. ${actionErrorMessage(synced.failure)}`,
          };
        }),
      );
    }
    const [fresh, freshContexts] = await Promise.all([
      loadPlanData([env.id]),
      loadEnvironments([env.id]),
    ]);
    const freshEnv = freshContexts.get(env.id) ?? env;
    const wanted = new Set(
      items.map((item) => item.appId?.toLowerCase()).filter((id): id is string => !!id),
    );
    const plan = planFor(freshEnv, fresh, { ...resolved.choice, onlyAppIds: wanted });
    if (plan.kind === "skip") {
      return Promise.all(items.map((item) => finish(item, "skipped", plan.reason)));
    }

    const byApp = new Map(items.map((item) => [item.appId?.toLowerCase() ?? "", item]));
    const results: ItemResult[] = [];
    for (const skipped of plan.skipped) {
      const item = byApp.get(skipped.appId);
      if (item) {
        byApp.delete(skipped.appId);
        results.push(await finish(item, "skipped", skipped.reason));
      }
    }
    // Sequential, in the fresh dependency order.
    for (const update of plan.updates) {
      const item = byApp.get(update.appId);
      if (!item) continue;
      byApp.delete(update.appId);
      const label = itemLabel(item);
      try {
        const operation = await updateApp(
          env.entraTenantId,
          env.name,
          update.appId,
          update.targetVersion,
          run.parameters.useUpdateWindow,
          getToken,
        );
        const status = itemStatusForOperation(operation.status);
        await saveItem(item.id, {
          status,
          fromVersion: update.fromVersion,
          targetVersion: update.targetVersion,
          operationId: operation.id,
          operationStatus: operation.status,
          errorMessage: operation.errorMessage,
        });
        const newer =
          item.targetVersion && item.targetVersion !== update.targetVersion
            ? ` Versie ${update.targetVersion} in plaats van ${item.targetVersion} uit de voorvertoning (nieuwere versie beschikbaar).`
            : "";
        results.push({
          id: item.id,
          label,
          status,
          message: `${requestedMessage(operation.status, run.parameters.useUpdateWindow)}${newer}`,
        });
      } catch (error) {
        const failure = toSyncFailure(error);
        await failItem(item.id, failure).catch(() => {});
        results.push({
          id: item.id,
          label,
          status: "failed",
          message: actionErrorMessage(failure),
        });
      }
    }
    // Apps left: no update anymore in the fresh data (e.g. updated in the meantime).
    for (const item of byApp.values()) {
      results.push(
        await finish(item, "skipped", "Geen update meer beschikbaar (intussen bijgewerkt?)."),
      );
    }
    return results;
  };

  try {
    const results = await withDelegatedTokens((getToken) =>
      Promise.all(
        batch.map((items) =>
          processEnvironment(items, getToken).catch(async (error: unknown) => {
            const failure = toSyncFailure(error);
            const message = actionErrorMessage(failure);
            // Items still processing failed unexpectedly; finished ones keep their result.
            return Promise.all(
              items.map(async (item) => {
                await db()
                  .update(bulkRunItems)
                  .set({
                    status: "failed",
                    errorCode: failure.code,
                    errorMessage: failure.message,
                    updatedAt: dbNow,
                  })
                  .where(and(eq(bulkRunItems.id, item.id), eq(bulkRunItems.status, "processing")))
                  .catch(() => {});
                return { id: item.id, label: itemLabel(item), status: "failed" as const, message };
              }),
            );
          }),
        ),
      ),
    );
    return results.flat();
  } catch (error) {
    // No token session: nothing was sent, so the items can be tried again.
    const all = batch.flat();
    await db()
      .update(bulkRunItems)
      .set({ status: "pending", updatedAt: dbNow })
      .where(
        and(
          inArray(
            bulkRunItems.id,
            all.map((item) => item.id),
          ),
          eq(bulkRunItems.status, "processing"),
        ),
      );
    const message = actionErrorMessage(toSyncFailure(error));
    return all.map((item) => ({
      id: item.id,
      label: itemLabel(item),
      status: "failed" as const,
      message,
    }));
  }
}

/** Label of an item in progress lists: environment, and the app if any. */
export { itemLabel as bulkItemLabel };

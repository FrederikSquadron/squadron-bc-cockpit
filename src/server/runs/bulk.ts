import "server-only";
import { and, asc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { formatDateTime } from "@/lib/format";
import { withDelegatedTokens, type TokenAcquirer } from "@/server/auth/tokens";
import type { CurrentUser } from "@/server/auth/session";
import {
  getEnvironmentUpdates,
  scheduleEnvironmentUpdate,
  type EnvironmentUpdates,
} from "@/server/bc-admin/updates";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { bulkRunItems, bulkRuns, environments, type BulkRunItem } from "@/server/db/schema";
import { toEnvironmentUpdateValues } from "@/server/environments/details";
import { toSyncFailure } from "@/server/environments/errors";
import {
  BULK_SCHEDULE_BATCH,
  bulkScheduleParametersSchema,
  bulkVersionOptions,
  MAX_BULK_ENVIRONMENTS,
  planBulkSchedule,
  type BulkScheduleParameters,
  type PlanContext,
  type PlannedSchedule,
  type VersionOption,
} from "./bulk-schedule";
import {
  bulkAppUpdateParameters,
  bulkItemLabel,
  processBulkAppUpdateItems,
  retryBulkAppUpdateRun,
} from "./bulk-app-updates";
import { BULK_APP_UPDATE_BATCH } from "./bulk-app-update";
import { bulkRunKind, type BulkItemRef, type StartedBulkRun } from "./bulk-kind";
import { actionErrorMessage } from "./outcome";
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

function planContext(env: EnvironmentContext): PlanContext {
  return {
    status: env.status,
    version: env.version,
    updateTargets: env.updateTargets,
    windowStart: env.updateWindowStart,
    windowTimeZone: env.updateWindowTimeZone,
  };
}

function labelOf(env: { customerName: string; name: string }): string {
  return `${env.customerName} / ${env.name}`;
}

/** Sorted like the environment list: customer, production first, name. */
function sortEnvironments(envs: EnvironmentContext[]): EnvironmentContext[] {
  return [...envs].sort(
    (a, b) =>
      a.customerName.localeCompare(b.customerName, "nl") ||
      Number(b.type === "Production") - Number(a.type === "Production") ||
      a.name.localeCompare(b.name, "nl"),
  );
}

// ---------------------------------------------------------------------------------------
// Preview

export type PreviewRow = {
  environmentId: string;
  customerName: string;
  /** Shown only when it differs from the customer name. */
  tenantName: string;
  environmentName: string;
  type: string;
  currentVersion: string | null;
  /** ISO string. */
  currentDateTime: string | null;
  /** null while the choices are incomplete. */
  outcome:
    | { kind: "schedule"; targetVersion: string; dateTime: string | null }
    | { kind: "skip"; reason: string }
    | null;
};

export type BulkSchedulePreview = { versions: VersionOption[]; rows: PreviewRow[] };

function previewRow(env: EnvironmentContext, plan: PlannedSchedule | null): PreviewRow {
  const selected = env.updateTargets?.find((target) => target.selected) ?? null;
  return {
    environmentId: env.id,
    customerName: env.customerName,
    tenantName: env.tenantName,
    environmentName: env.name,
    type: env.type,
    currentVersion: selected?.targetVersion ?? null,
    currentDateTime: selected?.selectedDateTime ?? null,
    outcome: !plan
      ? null
      : plan.kind === "skip"
        ? { kind: "skip", reason: plan.reason }
        : {
            kind: "schedule",
            targetVersion: plan.targetVersion,
            dateTime: plan.selectedDateTime?.toISOString() ?? null,
          },
  };
}

/**
 * What a bulk run would do per environment, from the stored update information. Without
 * (complete) parameters only the current state and the version options are returned.
 */
export async function previewBulkSchedule(
  environmentIds: string[],
  parameters: BulkScheduleParameters | null,
  now: number,
): Promise<BulkSchedulePreview> {
  const envs = sortEnvironments([
    ...(await loadEnvironments(environmentIds.slice(0, MAX_BULK_ENVIRONMENTS))).values(),
  ]);
  return {
    versions: bulkVersionOptions(envs),
    rows: envs.map((env) =>
      previewRow(env, parameters ? planBulkSchedule(planContext(env), parameters, now) : null),
    ),
  };
}

// ---------------------------------------------------------------------------------------
// Start, retry, continue

async function createBulkScheduleRun(
  user: CurrentUser,
  environmentIds: string[],
  parameters: BulkScheduleParameters,
  confirmProduction: boolean,
  now: number,
  retryOfRunId: string | null,
): Promise<StartedBulkRun> {
  const ids = [...new Set(environmentIds)].filter(isGuid);
  if (ids.length === 0) return { ok: false, message: "Selecteer minstens één omgeving." };
  if (ids.length > MAX_BULK_ENVIRONMENTS) {
    return {
      ok: false,
      message: `Selecteer hoogstens ${MAX_BULK_ENVIRONMENTS} omgevingen per keer.`,
    };
  }
  if (parameters.mode === "version" && !parameters.targetVersion) {
    return { ok: false, message: "Kies een doelversie." };
  }

  const envs = sortEnvironments([...(await loadEnvironments(ids)).values()]);
  const planned = envs.map((env) => ({
    env,
    plan: planBulkSchedule(planContext(env), parameters, now),
  }));
  const schedulable = planned.filter(({ plan }) => plan.kind === "schedule");
  if (schedulable.length === 0) {
    return { ok: false, message: "Geen enkele omgeving kan gepland worden met deze keuze." };
  }
  if (!confirmProduction && schedulable.some(({ env }) => env.type === "Production")) {
    return { ok: false, message: "Bevestig de productieomgevingen." };
  }

  const runId = await createRun(
    user,
    "bc_update_schedule",
    { ...parameters, ignoreUpdateWindow: false },
    retryOfRunId,
  );
  const inserted = await db()
    .insert(bulkRunItems)
    .values(
      planned.map(({ env, plan }, index) => ({
        runId,
        ...snapshot(env),
        fromVersion: plan.current.version,
        fromDateTime: plan.current.dateTime,
        targetVersion: plan.targetVersion,
        targetDateTime: plan.kind === "schedule" ? plan.selectedDateTime : null,
        sequence: index,
        status: plan.kind === "schedule" ? ("pending" as const) : ("skipped" as const),
        errorMessage: plan.kind === "skip" ? plan.reason : null,
      })),
    )
    .returning({
      id: bulkRunItems.id,
      sequence: bulkRunItems.sequence,
      status: bulkRunItems.status,
      errorMessage: bulkRunItems.errorMessage,
    });
  inserted.sort((a, b) => a.sequence - b.sequence);

  const labels = planned.map(({ env }) => labelOf(env));
  const items = inserted
    .filter((item) => item.status === "pending")
    .map((item) => ({ id: item.id, label: labels[item.sequence], group: item.id }));
  const skipped = inserted
    .filter((item) => item.status === "skipped")
    .map((item) => ({
      id: item.id,
      label: labels[item.sequence],
      status: "skipped" as const,
      message: item.errorMessage ?? "",
    }));
  if (items.length === 0) await completeRun(runId);
  return { ok: true, runId, items, skipped, batchSize: BULK_SCHEDULE_BATCH };
}

export type StartBulkSchedule = BulkScheduleParameters & {
  environmentIds: string[];
  confirmProduction: boolean;
};

/** Plans every selected environment and creates the run; skipped ones are final at once. */
export async function startBulkScheduleRun(
  user: CurrentUser,
  input: StartBulkSchedule,
  now: number,
): Promise<StartedBulkRun> {
  const { environmentIds, confirmProduction, ...parameters } = input;
  return createBulkScheduleRun(user, environmentIds, parameters, confirmProduction, now, null);
}

/** The parameters of a bulk "BC-update plannen" run, or null for any other run. */
function bulkParameters(run: { action: string; parameters: unknown }) {
  if (run.action !== "bc_update_schedule") return null;
  const parsed = bulkScheduleParametersSchema.safeParse(run.parameters);
  return parsed.success ? parsed.data : null;
}

async function loadRun(runId: string) {
  if (!isGuid(runId)) return null;
  const [run] = await db().select().from(bulkRuns).where(eq(bulkRuns.id, runId)).limit(1);
  return run ?? null;
}

/** A new run with the same choices, for the failed environments or apps of a bulk run. */
export async function retryBulkRun(
  user: CurrentUser,
  input: { runId: string; confirmProduction: boolean },
  now: number,
): Promise<StartedBulkRun> {
  const run = await loadRun(input.runId);
  if (!run) return { ok: false, message: "Run niet gevonden." };
  const appParameters = bulkAppUpdateParameters(run);
  if (appParameters) {
    return retryBulkAppUpdateRun(
      user,
      { id: run.id, parameters: appParameters },
      input.confirmProduction,
    );
  }
  const parameters = bulkParameters(run);
  if (!parameters) return { ok: false, message: "Alleen een bulkrun kan opnieuw." };
  const failed = await db()
    .select({ environmentId: bulkRunItems.environmentId })
    .from(bulkRunItems)
    .where(
      and(
        eq(bulkRunItems.runId, run.id),
        eq(bulkRunItems.status, "failed"),
        isNotNull(bulkRunItems.environmentId),
      ),
    );
  if (failed.length === 0) return { ok: false, message: "Er zijn geen mislukte omgevingen." };
  return createBulkScheduleRun(
    user,
    failed.map((item) => item.environmentId!),
    parameters,
    input.confirmProduction,
    now,
    run.id,
  );
}

/** Items of a bulk run that were never processed (e.g. the browser was closed halfway). */
export async function pendingBulkItems(
  runId: string,
): Promise<{ items: BulkItemRef[]; batchSize: number }> {
  const run = await loadRun(runId);
  const kind = run ? bulkRunKind(run) : null;
  if (!run || !kind) return { items: [], batchSize: 1 };
  const rows = await db()
    .select({
      id: bulkRunItems.id,
      environmentId: bulkRunItems.environmentId,
      customerName: bulkRunItems.customerName,
      environmentName: bulkRunItems.environmentName,
      appName: bulkRunItems.appName,
    })
    .from(bulkRunItems)
    .where(and(eq(bulkRunItems.runId, run.id), eq(bulkRunItems.status, "pending")))
    .orderBy(asc(bulkRunItems.sequence));
  return {
    items: rows.map((row) => ({
      id: row.id,
      label: bulkItemLabel(row),
      group: kind === "appUpdate" ? (row.environmentId ?? row.id) : row.id,
    })),
    batchSize: kind === "appUpdate" ? BULK_APP_UPDATE_BATCH : BULK_SCHEDULE_BATCH,
  };
}

/** Processes a few items of a bulk run, whichever bulk action it is. */
export async function processBulkItems(
  runId: string,
  itemIds: string[],
  now: number,
): Promise<ItemResult[]> {
  const run = await loadRun(runId);
  if (!run) return [];
  const appParameters = bulkAppUpdateParameters(run);
  if (appParameters) {
    return processBulkAppUpdateItems(
      { id: run.id, parameters: appParameters },
      itemIds,
      BULK_APP_UPDATE_BATCH,
    );
  }
  return processBulkScheduleItems(run.id, itemIds, now);
}

// ---------------------------------------------------------------------------------------
// Processing

async function storeUpdates(environmentId: string, updates: EnvironmentUpdates) {
  await db()
    .update(environments)
    .set(toEnvironmentUpdateValues(updates))
    .where(eq(environments.id, environmentId));
}

function successMessage(targetVersion: string, selectedDateTime: Date | null): string {
  return selectedDateTime
    ? `Update naar ${targetVersion} gepland op ${formatDateTime(selectedDateTime)}.`
    : `Versie ${targetVersion} gekozen; de datum volgt wanneer ze uitgebracht is.`;
}

/**
 * Schedules the BC update of a few pending items of a bulk run, in parallel. Each
 * environment's update information is fetched again first and the plan is checked on
 * that fresh data; afterwards the new state is stored, so the list shows the new date.
 */
async function processBulkScheduleItems(
  runId: string,
  itemIds: string[],
  now: number,
): Promise<ItemResult[]> {
  const ids = [...new Set(itemIds)].filter(isGuid).slice(0, BULK_SCHEDULE_BATCH);
  if (ids.length === 0) return [];
  const run = await loadRun(runId);
  const parameters = run ? bulkParameters(run) : null;
  if (!parameters) return [];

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
    const label = `${item.customerName} / ${item.environmentName}`;
    const env = item.environmentId ? contexts.get(item.environmentId) : undefined;
    if (!env) {
      const failure = { code: "unknown", message: "Omgeving niet meer gevonden." };
      await failItem(item.id, failure);
      return { id: item.id, label, status: "failed", message: failure.message };
    }
    try {
      const fresh = await getEnvironmentUpdates(env.entraTenantId, env.name, getToken);
      await storeUpdates(env.id, fresh);
      const plan = planBulkSchedule(
        {
          status: env.status,
          version: env.version,
          updateTargets: fresh.info.targets,
          windowStart: fresh.window?.start ?? null,
          windowTimeZone: fresh.window?.timeZoneId ?? null,
        },
        parameters,
        now,
      );
      const fromValues = {
        fromVersion: plan.current.version,
        fromDateTime: plan.current.dateTime,
        targetVersion: plan.targetVersion,
      };
      if (plan.kind === "skip") {
        await saveItem(item.id, {
          ...fromValues,
          targetDateTime: null,
          status: "skipped",
          errorMessage: plan.reason,
        });
        return { id: item.id, label, status: "skipped", message: plan.reason };
      }

      await scheduleEnvironmentUpdate(
        env.entraTenantId,
        env.name,
        plan.targetVersion,
        plan.selectedDateTime
          ? { selectedDateTime: plan.selectedDateTime, ignoreUpdateWindow: false }
          : null,
        getToken,
      );
      await saveItem(item.id, {
        ...fromValues,
        targetDateTime: plan.selectedDateTime,
        status: "succeeded",
      });
      // Best effort: the update is scheduled even when reading it back fails.
      await getEnvironmentUpdates(env.entraTenantId, env.name, getToken)
        .then((updates) => storeUpdates(env.id, updates))
        .catch(() => {});
      return {
        id: item.id,
        label,
        status: "succeeded",
        message: successMessage(plan.targetVersion, plan.selectedDateTime),
      };
    } catch (error) {
      const failure = toSyncFailure(error);
      await failItem(item.id, failure).catch(() => {});
      return { id: item.id, label, status: "failed", message: actionErrorMessage(failure) };
    }
  };

  try {
    return await withDelegatedTokens((getToken) =>
      // Different environments: in parallel. One failure never blocks the others.
      Promise.all(claimed.map((item) => processOne(item, getToken))),
    );
  } catch (error) {
    // No token session: nothing was sent, so the items can be tried again.
    await db()
      .update(bulkRunItems)
      .set({ status: "pending", updatedAt: dbNow })
      .where(
        and(
          inArray(
            bulkRunItems.id,
            claimed.map((item) => item.id),
          ),
          eq(bulkRunItems.status, "processing"),
        ),
      );
    const message = actionErrorMessage(toSyncFailure(error));
    return claimed.map((item) => ({
      id: item.id,
      label: `${item.customerName} / ${item.environmentName}`,
      status: "failed" as const,
      message,
    }));
  }
}

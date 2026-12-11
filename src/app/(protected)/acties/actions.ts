"use server";

import { z } from "zod";
import { RUN_STATUS_BATCH, type EnvironmentStatusRefresh } from "@/lib/run-status";
import { requireUser } from "@/server/auth/session";
import {
  pendingBulkItems,
  previewBulkSchedule,
  processBulkItems,
  retryBulkRun,
  startBulkScheduleRun,
  type BulkSchedulePreview,
} from "@/server/runs/bulk";
import { bulkAppUpdateParametersSchema } from "@/server/runs/bulk-app-update";
import {
  previewBulkAppUpdates,
  startBulkAppUpdateRun,
  type BulkAppUpdatePreview,
} from "@/server/runs/bulk-app-updates";
import type { BulkItemRef, StartedBulkRun } from "@/server/runs/bulk-kind";
import { bulkScheduleParametersSchema, MAX_BULK_ENVIRONMENTS } from "@/server/runs/bulk-schedule";
import { openRunEnvironments, refreshRunStatuses } from "@/server/runs/run-status";
import { completeRun, type ItemResult } from "@/server/runs/service";

// Every action verifies the session itself: proxy.ts is only an optimistic check.
// Time checks use Date.now() here, in the actions, never while rendering.

const guid = z.guid();
const environmentIds = z.array(guid).min(1).max(MAX_BULK_ENVIRONMENTS);

/** What a bulk "BC-update plannen" would do; parameters may still be incomplete (null). */
export async function previewBulkScheduleAction(
  ids: unknown,
  parameters: unknown,
): Promise<BulkSchedulePreview> {
  await requireUser();
  const parsedIds = environmentIds.safeParse(ids);
  if (!parsedIds.success) return { versions: [], rows: [] };
  const parsedParameters = bulkScheduleParametersSchema.safeParse(parameters);
  return previewBulkSchedule(
    parsedIds.data,
    parsedParameters.success ? parsedParameters.data : null,
    Date.now(),
  );
}

const startSchema = bulkScheduleParametersSchema.extend({
  environmentIds,
  confirmProduction: z.boolean(),
});

export async function startBulkScheduleAction(input: unknown): Promise<StartedBulkRun> {
  const user = await requireUser();
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ongeldige aanvraag." };
  return startBulkScheduleRun(user, parsed.data, Date.now());
}

/** What a bulk "App-updates uitvoeren" would do; parameters may still be incomplete (null). */
export async function previewBulkAppUpdatesAction(
  ids: unknown,
  parameters: unknown,
): Promise<BulkAppUpdatePreview> {
  await requireUser();
  const parsedIds = environmentIds.safeParse(ids);
  if (!parsedIds.success) return { addOns: [], rows: [] };
  const parsedParameters = bulkAppUpdateParametersSchema.safeParse(parameters);
  return previewBulkAppUpdates(
    parsedIds.data,
    parsedParameters.success ? parsedParameters.data : null,
  );
}

const startAppUpdatesSchema = bulkAppUpdateParametersSchema.extend({
  environmentIds,
  confirmProduction: z.boolean(),
});

export async function startBulkAppUpdatesAction(input: unknown): Promise<StartedBulkRun> {
  const user = await requireUser();
  const parsed = startAppUpdatesSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ongeldige aanvraag." };
  return startBulkAppUpdateRun(user, parsed.data);
}

/** Processes a few items of a bulk run (one batch of the runner); called repeatedly. */
export async function processBulkItemsAction(
  runId: unknown,
  itemIds: unknown,
): Promise<ItemResult[]> {
  await requireUser();
  const parsed = z.object({ runId: guid, itemIds: z.array(guid).max(300) }).safeParse({
    runId,
    itemIds,
  });
  if (!parsed.success) return [];
  return processBulkItems(parsed.data.runId, parsed.data.itemIds, Date.now());
}

export async function completeBulkRunAction(runId: unknown): Promise<void> {
  await requireUser();
  const parsed = guid.safeParse(runId);
  if (parsed.success) await completeRun(parsed.data);
}

/** Starts a new run for the failed environments or apps of a bulk run. */
export async function retryBulkRunAction(input: unknown): Promise<StartedBulkRun> {
  const user = await requireUser();
  const parsed = z.object({ runId: guid, confirmProduction: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ongeldige aanvraag." };
  return retryBulkRun(user, parsed.data, Date.now());
}

/** The never-processed items of an interrupted bulk run, to continue it. */
export async function pendingBulkItemsAction(
  runId: unknown,
): Promise<{ items: BulkItemRef[]; batchSize: number }> {
  await requireUser();
  const parsed = guid.safeParse(runId);
  return parsed.success ? pendingBulkItems(parsed.data) : { items: [], batchSize: 1 };
}

/** Environments with open (requested) app updates, of one run or of every run (null). */
export async function openRunEnvironmentsAction(
  runId: unknown,
): Promise<{ environmentId: string; label: string }[]> {
  await requireUser();
  const parsed = guid.nullable().safeParse(runId);
  return parsed.success ? openRunEnvironments(parsed.data) : [];
}

/** Checks the open app updates of a run (or all runs: null) in a few environments. */
export async function refreshRunStatusesAction(
  runId: unknown,
  environmentIds: unknown,
): Promise<EnvironmentStatusRefresh[]> {
  await requireUser();
  const parsed = z
    .object({ runId: guid.nullable(), environmentIds: z.array(guid).max(RUN_STATUS_BATCH) })
    .safeParse({ runId, environmentIds });
  if (!parsed.success) return [];
  return refreshRunStatuses(parsed.data.runId, parsed.data.environmentIds);
}

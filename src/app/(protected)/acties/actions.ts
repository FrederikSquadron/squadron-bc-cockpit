"use server";

import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import {
  pendingBulkItems,
  previewBulkSchedule,
  processBulkScheduleItems,
  retryBulkScheduleRun,
  startBulkScheduleRun,
  type BulkSchedulePreview,
  type StartedBulkRun,
} from "@/server/runs/bulk";
import { bulkScheduleParametersSchema, MAX_BULK_ENVIRONMENTS } from "@/server/runs/bulk-schedule";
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

/** Schedules a few items (see BULK_SCHEDULE_BATCH); called repeatedly. */
export async function processBulkScheduleItemsAction(
  runId: unknown,
  itemIds: unknown,
): Promise<ItemResult[]> {
  await requireUser();
  const parsed = z.object({ runId: guid, itemIds: z.array(guid).max(50) }).safeParse({
    runId,
    itemIds,
  });
  if (!parsed.success) return [];
  return processBulkScheduleItems(parsed.data.runId, parsed.data.itemIds, Date.now());
}

export async function completeBulkRunAction(runId: unknown): Promise<void> {
  await requireUser();
  const parsed = guid.safeParse(runId);
  if (parsed.success) await completeRun(parsed.data);
}

/** Starts a new run for the failed environments of a bulk run. */
export async function retryBulkRunAction(input: unknown): Promise<StartedBulkRun> {
  const user = await requireUser();
  const parsed = z.object({ runId: guid, confirmProduction: z.boolean() }).safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ongeldige aanvraag." };
  return retryBulkScheduleRun(user, parsed.data, Date.now());
}

/** The never-processed items of an interrupted bulk run, to continue it. */
export async function pendingBulkItemsAction(
  runId: unknown,
): Promise<{ id: string; label: string }[]> {
  await requireUser();
  const parsed = guid.safeParse(runId);
  return parsed.success ? pendingBulkItems(parsed.data) : [];
}

"use server";

import { z } from "zod";
import { requireUser } from "@/server/auth/session";
import {
  cancelScheduledAppUpdate,
  completeRun,
  processAppUpdateItems,
  refreshOpenOperations,
  scheduleBcUpdate,
  startAppUpdateRun,
  type ItemResult,
  type StartedRun,
} from "@/server/runs/service";
import { listTimeZones, setUpdateWindow, type TimeZoneList } from "@/server/runs/update-window";

// Every action verifies the session itself: proxy.ts is only an optimistic check.

const guid = z.guid();

const startSchema = z.object({
  environmentId: guid,
  appIds: z.array(guid).max(500),
  useUpdateWindow: z.boolean(),
  confirmProduction: z.boolean(),
});

/** Creates the run for one or all app updates of an environment; returns its items. */
export async function startAppUpdatesAction(input: unknown): Promise<StartedRun> {
  const user = await requireUser();
  const parsed = startSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Ongeldige aanvraag." };
  return startAppUpdateRun(user, parsed.data);
}

/** Requests the updates of a few items (see APP_UPDATE_BATCH); called repeatedly. */
export async function processAppUpdateItemsAction(
  runId: unknown,
  itemIds: unknown,
): Promise<ItemResult[]> {
  await requireUser();
  const parsed = z.object({ runId: guid, itemIds: z.array(guid).max(50) }).safeParse({
    runId,
    itemIds,
  });
  if (!parsed.success) return [];
  return processAppUpdateItems(parsed.data.runId, parsed.data.itemIds);
}

export async function completeRunAction(runId: unknown): Promise<void> {
  await requireUser();
  const parsed = guid.safeParse(runId);
  if (parsed.success) await completeRun(parsed.data);
}

export async function cancelAppUpdateAction(input: unknown) {
  const user = await requireUser();
  const parsed = z.object({ environmentId: guid, appId: guid }).safeParse(input);
  if (!parsed.success) return { status: "refused" as const, message: "Ongeldige aanvraag." };
  return cancelScheduledAppUpdate(user, parsed.data);
}

const scheduleSchema = z.object({
  environmentId: guid,
  targetVersion: z.string().min(1).max(30),
  date: z.string().max(10).optional(),
  time: z.string().max(5).optional(),
  ignoreUpdateWindow: z.boolean(),
  confirmProduction: z.boolean(),
});

export async function scheduleBcUpdateAction(input: unknown) {
  const user = await requireUser();
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { status: "refused" as const, message: "Ongeldige aanvraag." };
  // The time check runs here, in the action, not while rendering.
  return scheduleBcUpdate(user, parsed.data, Date.now());
}

/** Asks BC for the status of the open app operations the cockpit started on an environment. */
export async function refreshOperationStatusesAction(environmentId: unknown) {
  await requireUser();
  const parsed = guid.safeParse(environmentId);
  if (!parsed.success) return { checked: 0, finished: 0 };
  return refreshOpenOperations(parsed.data);
}

/** Time zones BC accepts for an update window (asked in the environment's tenant). */
export async function listTimeZonesAction(environmentId: unknown): Promise<TimeZoneList> {
  await requireUser();
  const parsed = guid.safeParse(environmentId);
  if (!parsed.success) return { ok: false, message: "Ongeldige aanvraag." };
  return listTimeZones(parsed.data, Date.now());
}

const windowSchema = z.object({
  environmentId: guid,
  start: z.string().max(5),
  end: z.string().max(5),
  timeZoneId: z.string().max(100),
  confirmProduction: z.boolean(),
});

export async function setUpdateWindowAction(input: unknown) {
  const user = await requireUser();
  const parsed = windowSchema.safeParse(input);
  if (!parsed.success) return { status: "refused" as const, message: "Ongeldige aanvraag." };
  return setUpdateWindow(user, parsed.data);
}

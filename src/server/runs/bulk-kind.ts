import type { ItemResult } from "./service";
import { bulkAppUpdateParametersSchema } from "./bulk-app-update";
import { bulkScheduleParametersSchema } from "./bulk-schedule";

/**
 * The bulk actions that run from the browser in batches. Pure, so pages and the runner
 * can tell them apart without loading server code.
 */
export type BulkRunKind = "schedule" | "appUpdate";

/** Which bulk action a run is, or null for a run on one environment. */
export function bulkRunKind(run: { action: string; parameters: unknown }): BulkRunKind | null {
  if (run.action === "bc_update_schedule") {
    return bulkScheduleParametersSchema.safeParse(run.parameters).success ? "schedule" : null;
  }
  if (run.action === "app_update") {
    return bulkAppUpdateParametersSchema.safeParse(run.parameters).success ? "appUpdate" : null;
  }
  return null;
}

/** An item to process; items with the same group (environment) go in the same batch. */
export type BulkItemRef = { id: string; label: string; group: string };

export type StartedBulkRun =
  | {
      ok: true;
      runId: string;
      items: BulkItemRef[];
      /** Items already final when the run was created (skipped). */
      skipped: ItemResult[];
      /** Groups (environments) per request. */
      batchSize: number;
    }
  | { ok: false; message: string };

/**
 * Splits items into batches of at most `groups` groups, keeping the items of a group
 * together and in order.
 */
export function batchByGroup<T extends { group: string }>(items: T[], groups: number): T[][] {
  const batches: T[][] = [];
  let current: T[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (!seen.has(item.group) && seen.size >= groups) {
      batches.push(current);
      current = [];
      seen.clear();
    }
    seen.add(item.group);
    current.push(item);
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

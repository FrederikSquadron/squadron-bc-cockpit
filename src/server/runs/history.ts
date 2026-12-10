import "server-only";
import { asc, desc, eq, sql } from "drizzle-orm";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import {
  bulkRunItems,
  bulkRuns,
  RUN_ITEM_STATUSES,
  type BulkRun,
  type BulkRunItem,
  type RunItemStatus,
} from "@/server/db/schema";

/** Runs shown on the history page. */
export const RUN_LIST_LIMIT = 200;

export type StatusCounts = Record<RunItemStatus, number>;

export type RunSummary = {
  id: string;
  action: BulkRun["action"];
  parameters: unknown;
  startedByName: string;
  startedAt: Date;
  completedAt: Date | null;
  retryOfRunId: string | null;
  itemCount: number;
  environmentCount: number;
  /** Customer and environment when the run touched only one environment. */
  customerName: string | null;
  environmentName: string | null;
  /** The app when the run touched only one app. */
  appName: string | null;
  counts: StatusCounts;
};

const countOf = (status: RunItemStatus) =>
  sql<number>`count(${bulkRunItems.id}) filter (where ${bulkRunItems.status} = ${status})::int`;

/** The latest runs with their result per status, newest first. */
export async function listRuns(limit = RUN_LIST_LIMIT): Promise<RunSummary[]> {
  const environmentKey = sql`coalesce(${bulkRunItems.environmentId}::text, ${bulkRunItems.tenantName} || '/' || ${bulkRunItems.environmentName})`;
  const rows = await db()
    .select({
      id: bulkRuns.id,
      action: bulkRuns.action,
      parameters: bulkRuns.parameters,
      startedByName: bulkRuns.startedByName,
      startedAt: bulkRuns.startedAt,
      completedAt: bulkRuns.completedAt,
      retryOfRunId: bulkRuns.retryOfRunId,
      itemCount: sql<number>`count(${bulkRunItems.id})::int`,
      environmentCount: sql<number>`count(distinct ${environmentKey})::int`,
      customerName: sql<string | null>`min(${bulkRunItems.customerName})`,
      environmentName: sql<string | null>`min(${bulkRunItems.environmentName})`,
      appCount: sql<number>`count(distinct ${bulkRunItems.appId})::int`,
      appName: sql<string | null>`min(${bulkRunItems.appName})`,
      ...Object.fromEntries(RUN_ITEM_STATUSES.map((status) => [status, countOf(status)])),
    })
    .from(bulkRuns)
    .leftJoin(bulkRunItems, eq(bulkRunItems.runId, bulkRuns.id))
    .groupBy(bulkRuns.id)
    .orderBy(desc(bulkRuns.startedAt))
    .limit(limit);

  return rows.map((row) => {
    const values = row as typeof row & Record<RunItemStatus, number>;
    const single = row.environmentCount === 1;
    return {
      id: row.id,
      action: row.action,
      parameters: row.parameters,
      startedByName: row.startedByName,
      startedAt: row.startedAt,
      completedAt: row.completedAt,
      retryOfRunId: row.retryOfRunId,
      itemCount: row.itemCount,
      environmentCount: row.environmentCount,
      customerName: single ? row.customerName : null,
      environmentName: single ? row.environmentName : null,
      appName: row.appCount === 1 ? row.appName : null,
      counts: Object.fromEntries(
        RUN_ITEM_STATUSES.map((status) => [status, values[status] ?? 0]),
      ) as StatusCounts,
    };
  });
}

export type RunDetail = {
  run: BulkRun;
  items: BulkRunItem[];
  counts: StatusCounts;
  /** Runs that retried this one, oldest first. */
  retries: { id: string; startedAt: Date; startedByName: string }[];
};

/** One run with all its items. */
export async function getRun(runId: string): Promise<RunDetail | null> {
  if (!isGuid(runId)) return null;
  const [runs, items, retries] = await Promise.all([
    db().select().from(bulkRuns).where(eq(bulkRuns.id, runId)).limit(1),
    db()
      .select()
      .from(bulkRunItems)
      .where(eq(bulkRunItems.runId, runId))
      .orderBy(asc(bulkRunItems.sequence), asc(bulkRunItems.createdAt)),
    db()
      .select({
        id: bulkRuns.id,
        startedAt: bulkRuns.startedAt,
        startedByName: bulkRuns.startedByName,
      })
      .from(bulkRuns)
      .where(eq(bulkRuns.retryOfRunId, runId))
      .orderBy(asc(bulkRuns.startedAt)),
  ]);
  const run = runs[0];
  if (!run) return null;
  const counts = Object.fromEntries(RUN_ITEM_STATUSES.map((status) => [status, 0])) as StatusCounts;
  for (const item of items) counts[item.status] += 1;
  return { run, items, counts, retries };
}

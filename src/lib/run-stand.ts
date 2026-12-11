import { RUN_ITEM_STATUSES, type RunItemStatus } from "@/server/db/schema";

export type EnvironmentStand = {
  key: string;
  environmentId: string | null;
  customerName: string;
  environmentName: string;
  type: string;
  counts: Record<RunItemStatus, number>;
};

/** Items of a run grouped per environment, in the order of the run, with their counts. */
export function standPerEnvironment(
  items: {
    environmentId: string | null;
    customerName: string;
    tenantName: string;
    environmentName: string;
    environmentType: string;
    status: RunItemStatus;
  }[],
): EnvironmentStand[] {
  const byKey = new Map<string, EnvironmentStand>();
  for (const item of items) {
    // Deleted environments keep their snapshot names.
    const key =
      item.environmentId ??
      `${item.customerName}\u0000${item.tenantName}\u0000${item.environmentName}`;
    let stand = byKey.get(key);
    if (!stand) {
      stand = {
        key,
        environmentId: item.environmentId,
        customerName: item.customerName,
        environmentName: item.environmentName,
        type: item.environmentType,
        counts: Object.fromEntries(RUN_ITEM_STATUSES.map((status) => [status, 0])) as Record<
          RunItemStatus,
          number
        >,
      };
      byKey.set(key, stand);
    }
    stand.counts[item.status] += 1;
  }
  return [...byKey.values()];
}

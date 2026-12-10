"use server";

import { requireUser } from "@/server/auth/session";
import { syncResultMessage } from "@/server/environments/errors";
import { syncTenantsById } from "@/server/environments/service";

export type TenantRefreshResult = { tenantId: string; ok: boolean; message: string };

/**
 * Refreshes a small batch of tenants (see MAX_SYNC_BATCH) in parallel. The browser calls
 * this repeatedly for larger sets, so no single request runs long. The page is refreshed
 * by the caller once all batches are done.
 */
export async function refreshTenantsAction(tenantIds: string[]): Promise<TenantRefreshResult[]> {
  // Verifies the session itself: proxy.ts is only an optimistic check.
  await requireUser();
  if (!Array.isArray(tenantIds)) return [];
  const results = await syncTenantsById(tenantIds.filter((id) => typeof id === "string"));
  return results.map((result) => ({
    tenantId: result.tenantId,
    ok: result.ok,
    message: syncResultMessage(result),
  }));
}

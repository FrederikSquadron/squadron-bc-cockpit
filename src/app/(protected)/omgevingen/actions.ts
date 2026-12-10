"use server";

import { requireUser } from "@/server/auth/session";
import { listEnvironmentIdsOfTenants, syncEnvironmentDetails } from "@/server/environments/details";
import { detailsResultMessage, syncResultMessage } from "@/server/environments/errors";
import { syncTenantsById } from "@/server/environments/service";

// Every action verifies the session itself: proxy.ts is only an optimistic check.

export type RefreshResult = {
  id: string;
  /** Tenant name, or "tenant / environment". */
  label: string;
  status: "ok" | "skipped" | "error";
  message: string;
};

function stringIds(ids: unknown): string[] {
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

/**
 * Refreshes the environment lists of a small batch of tenants (see MAX_SYNC_BATCH) in
 * parallel. The browser calls this repeatedly for larger sets, so no request runs long.
 */
export async function refreshTenantsAction(tenantIds: string[]): Promise<RefreshResult[]> {
  await requireUser();
  const results = await syncTenantsById(stringIds(tenantIds));
  return results.map((result) => ({
    id: result.tenantId,
    label: result.tenantName,
    status: result.ok ? "ok" : "error",
    message: syncResultMessage(result),
  }));
}

/** Refreshes apps and available updates of a small batch of environments (MAX_DETAILS_BATCH). */
export async function refreshEnvironmentDetailsAction(
  environmentIds: string[],
): Promise<RefreshResult[]> {
  await requireUser();
  const results = await syncEnvironmentDetails(stringIds(environmentIds));
  return results.map((result) => ({
    id: result.environmentId,
    label: result.label,
    status: result.status,
    message: detailsResultMessage(result),
  }));
}

/** Environments of the given tenants, after their lists were refreshed ("everything"). */
export async function environmentIdsOfTenantsAction(tenantIds: string[]): Promise<string[]> {
  await requireUser();
  return listEnvironmentIdsOfTenants(stringIds(tenantIds));
}

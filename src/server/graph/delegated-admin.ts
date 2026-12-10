import "server-only";
import { graphGetAll } from "./client";

/**
 * GDAP: customers that have at least one active delegated admin relationship
 * with Squadron. Docs: https://learn.microsoft.com/graph/api/tenantrelationship-list-delegatedadmincustomers
 * Requires the delegated Graph permission DelegatedAdminRelationship.Read.All.
 */
export const DELEGATED_ADMIN_READ_SCOPE =
  "https://graph.microsoft.com/DelegatedAdminRelationship.Read.All";

export type DelegatedAdminCustomer = {
  tenantId: string;
  displayName: string;
};

export async function listDelegatedAdminCustomers(): Promise<DelegatedAdminCustomer[]> {
  const rows = await graphGetAll<{ tenantId?: string; displayName?: string }>(
    "/tenantRelationships/delegatedAdminCustomers?$select=tenantId,displayName&$top=300",
    [DELEGATED_ADMIN_READ_SCOPE],
  );
  return rows
    .filter((row): row is DelegatedAdminCustomer => Boolean(row.tenantId))
    .map((row) => ({
      tenantId: row.tenantId.toLowerCase(),
      displayName: row.displayName?.trim() || row.tenantId,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "nl"));
}

import "server-only";
import { and, count, eq, ilike, inArray, sql } from "drizzle-orm";
import { db } from "@/server/db/client";
import { isForeignKeyViolation, uniqueViolation } from "@/server/db/errors";
import { customers, tenants } from "@/server/db/schema";
import {
  customerInputSchema,
  isGuid,
  tenantInputSchema,
  tenantRenameSchema,
  toFieldErrors,
  type FieldErrors,
} from "./validation";

/**
 * Customer and tenant data access. Callers (pages, Server Actions) must have
 * verified the session first; `actor` is the signed-in user's e-mail.
 */

export type MutationResult<T = undefined> =
  { ok: true; data: T } | { ok: false; message?: string; fieldErrors?: FieldErrors };

const NAME_TAKEN = "Er bestaat al een klant met deze naam.";
const JIRA_KEY_TAKEN = "Deze Jira-sleutel is al in gebruik bij een andere klant.";
const CUSTOMER_NOT_FOUND = "Deze klant bestaat niet (meer).";
const TENANT_NOT_FOUND = "Deze tenant bestaat niet (meer).";
const CUSTOMER_HAS_TENANTS = "Verwijder eerst de tenants van deze klant.";

const byLowerName = sql`lower(${customers.name})`;

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

// ---------- Queries ----------

export type CustomerListItem = {
  id: string;
  name: string;
  jiraKey: string | null;
  tenantCount: number;
  environmentCount: number;
  /** Tenants whose environments were never fetched. */
  neverSyncedCount: number;
  /** Tenants whose last fetch failed. */
  failedSyncCount: number;
};

// Correlated subqueries: one row per customer without multiplying joins. Written with
// explicit aliases because Drizzle leaves column names unqualified in single-table selects.
const tenantCount = sql<number>`(select count(*) from tenant t where t.customer_id = customer.id)`;
const environmentCount = sql<number>`(select count(*) from environment e inner join tenant t on t.id = e.tenant_id where t.customer_id = customer.id)`;
const neverSyncedCount = sql<number>`(select count(*) from tenant t where t.customer_id = customer.id and t.last_sync_at is null)`;
const failedSyncCount = sql<number>`(select count(*) from tenant t where t.customer_id = customer.id and t.last_sync_status = 'error')`;

export async function listCustomers(search?: string): Promise<CustomerListItem[]> {
  const term = search?.trim();
  return db()
    .select({
      id: customers.id,
      name: customers.name,
      jiraKey: customers.jiraKey,
      tenantCount: tenantCount.mapWith(Number),
      environmentCount: environmentCount.mapWith(Number),
      neverSyncedCount: neverSyncedCount.mapWith(Number),
      failedSyncCount: failedSyncCount.mapWith(Number),
    })
    .from(customers)
    .where(term ? ilike(customers.name, `%${escapeLike(term)}%`) : undefined)
    .orderBy(byLowerName);
}

export async function listCustomerOptions(): Promise<{ id: string; name: string }[]> {
  return db()
    .select({ id: customers.id, name: customers.name })
    .from(customers)
    .orderBy(byLowerName);
}

export async function getCustomerWithTenants(id: string) {
  if (!isGuid(id)) return null;
  const [customer] = await db().select().from(customers).where(eq(customers.id, id)).limit(1);
  if (!customer) return null;
  const customerTenants = await db()
    .select()
    .from(tenants)
    .where(eq(tenants.customerId, id))
    .orderBy(sql`lower(${tenants.name})`);
  return { ...customer, tenants: customerTenants };
}

/** Which customer each of the given Entra tenant IDs is linked to, if any. */
export async function findTenantOwners(
  entraTenantIds: string[],
): Promise<Map<string, { customerId: string; customerName: string }>> {
  const ids = entraTenantIds.map((id) => id.toLowerCase()).filter(isGuid);
  if (ids.length === 0) return new Map();
  const rows = await db()
    .select({
      entraTenantId: tenants.entraTenantId,
      customerId: customers.id,
      customerName: customers.name,
    })
    .from(tenants)
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(inArray(tenants.entraTenantId, ids));
  return new Map(rows.map((row) => [row.entraTenantId, row]));
}

// ---------- Customer mutations ----------

type CustomerRawInput = { name: unknown; jiraKey: unknown };

function customerConflict(error: unknown): MutationResult<never> | undefined {
  const constraint = uniqueViolation(error);
  if (constraint === "customer_name_lower_uq")
    return { ok: false, fieldErrors: { name: NAME_TAKEN } };
  if (constraint === "customer_jira_key_uq") {
    return { ok: false, fieldErrors: { jiraKey: JIRA_KEY_TAKEN } };
  }
  return undefined;
}

export async function createCustomer(
  raw: CustomerRawInput,
  actor: string,
): Promise<MutationResult<{ id: string }>> {
  const parsed = customerInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };

  try {
    const [row] = await db()
      .insert(customers)
      .values({ ...parsed.data, createdBy: actor, updatedBy: actor })
      .returning({ id: customers.id });
    return { ok: true, data: { id: row.id } };
  } catch (error) {
    const conflict = customerConflict(error);
    if (conflict) return conflict;
    throw error;
  }
}

export async function updateCustomer(
  id: string,
  raw: CustomerRawInput,
  actor: string,
): Promise<MutationResult> {
  if (!isGuid(id)) return { ok: false, message: CUSTOMER_NOT_FOUND };
  const parsed = customerInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };

  try {
    const updated = await db()
      .update(customers)
      .set({ ...parsed.data, updatedBy: actor, updatedAt: sql`now()` })
      .where(eq(customers.id, id))
      .returning({ id: customers.id });
    if (updated.length === 0) return { ok: false, message: CUSTOMER_NOT_FOUND };
    return { ok: true, data: undefined };
  } catch (error) {
    const conflict = customerConflict(error);
    if (conflict) return conflict;
    throw error;
  }
}

/** Deletes a customer, but only when it has no tenants left. */
export async function deleteCustomer(id: string): Promise<MutationResult> {
  if (!isGuid(id)) return { ok: false, message: CUSTOMER_NOT_FOUND };

  const [{ tenantCount }] = await db()
    .select({ tenantCount: count() })
    .from(tenants)
    .where(eq(tenants.customerId, id));
  if (tenantCount > 0) return { ok: false, message: CUSTOMER_HAS_TENANTS };

  try {
    const deleted = await db()
      .delete(customers)
      .where(eq(customers.id, id))
      .returning({ id: customers.id });
    if (deleted.length === 0) return { ok: false, message: CUSTOMER_NOT_FOUND };
    return { ok: true, data: undefined };
  } catch (error) {
    // A tenant was added between the check and the delete.
    if (isForeignKeyViolation(error)) return { ok: false, message: CUSTOMER_HAS_TENANTS };
    throw error;
  }
}

// ---------- Tenant mutations ----------

/** Dutch message for an Entra tenant ID that is already linked to a customer. */
export async function tenantTakenMessage(entraTenantId: string): Promise<string> {
  const owner = (await findTenantOwners([entraTenantId])).get(entraTenantId.toLowerCase());
  return owner
    ? `Deze tenant is al gekoppeld aan klant "${owner.customerName}".`
    : "Deze tenant is al gekoppeld aan een klant.";
}

export async function addTenant(
  customerId: string,
  raw: { name: unknown; entraTenantId: unknown },
  actor: string,
): Promise<MutationResult> {
  if (!isGuid(customerId)) return { ok: false, message: CUSTOMER_NOT_FOUND };
  const parsed = tenantInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };

  try {
    await db()
      .insert(tenants)
      .values({ ...parsed.data, customerId, createdBy: actor, updatedBy: actor });
    return { ok: true, data: undefined };
  } catch (error) {
    if (uniqueViolation(error) === "tenant_entra_tenant_id_uq") {
      return {
        ok: false,
        fieldErrors: { entraTenantId: await tenantTakenMessage(parsed.data.entraTenantId) },
      };
    }
    if (isForeignKeyViolation(error)) return { ok: false, message: CUSTOMER_NOT_FOUND };
    throw error;
  }
}

export async function renameTenant(
  customerId: string,
  tenantId: string,
  raw: { name: unknown },
  actor: string,
): Promise<MutationResult> {
  if (!isGuid(customerId) || !isGuid(tenantId)) return { ok: false, message: TENANT_NOT_FOUND };
  const parsed = tenantRenameSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };

  const updated = await db()
    .update(tenants)
    .set({ name: parsed.data.name, updatedBy: actor, updatedAt: sql`now()` })
    .where(and(eq(tenants.id, tenantId), eq(tenants.customerId, customerId)))
    .returning({ id: tenants.id });
  if (updated.length === 0) return { ok: false, message: TENANT_NOT_FOUND };
  return { ok: true, data: undefined };
}

export async function deleteTenant(customerId: string, tenantId: string): Promise<MutationResult> {
  if (!isGuid(customerId) || !isGuid(tenantId)) return { ok: false, message: TENANT_NOT_FOUND };
  const deleted = await db()
    .delete(tenants)
    .where(and(eq(tenants.id, tenantId), eq(tenants.customerId, customerId)))
    .returning({ id: tenants.id });
  if (deleted.length === 0) return { ok: false, message: TENANT_NOT_FOUND };
  return { ok: true, data: undefined };
}

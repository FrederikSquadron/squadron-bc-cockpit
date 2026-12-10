import "server-only";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db/client";
import { uniqueViolation } from "@/server/db/errors";
import { customers, tenants } from "@/server/db/schema";
import type { ImportItem } from "./import-input";
import { addTenant, tenantTakenMessage } from "./service";
import { customerInputSchema, tenantInputSchema, toFieldErrors } from "./validation";

export type ImportResult = {
  entraTenantId: string;
  tenantName: string;
  ok: boolean;
  /** Dutch outcome message, e.g. which customer it was linked to or why it failed. */
  message: string;
};

function firstError(fieldErrors: Record<string, string> | undefined, fallback?: string): string {
  return Object.values(fieldErrors ?? {})[0] ?? fallback ?? "Onbekende fout.";
}

/**
 * Imports GDAP tenants: each item either creates a new customer with the tenant
 * (in one transaction) or links the tenant to an existing customer. Items are
 * processed one by one so a failure only affects that item. Several items with
 * the same new customer name end up under that one new customer.
 */
export async function importTenants(items: ImportItem[], actor: string): Promise<ImportResult[]> {
  const createdInThisRun = new Map<string, { id: string; name: string }>();
  const results: ImportResult[] = [];

  for (const item of items) {
    const base = { entraTenantId: item.entraTenantId, tenantName: item.tenantName };

    const tenant = tenantInputSchema.safeParse({
      name: item.tenantName,
      entraTenantId: item.entraTenantId,
    });
    if (!tenant.success) {
      results.push({ ...base, ok: false, message: firstError(toFieldErrors(tenant.error)) });
      continue;
    }

    // Link to an existing customer, or to a new customer created earlier in this run.
    let linkTo: { customerId: string; successMessage: string } | undefined;
    if (item.target.kind === "existing") {
      linkTo = {
        customerId: item.target.customerId,
        successMessage: "Gekoppeld aan bestaande klant.",
      };
    } else {
      const reuse = createdInThisRun.get(item.target.customerName.trim().toLowerCase());
      if (reuse) {
        linkTo = {
          customerId: reuse.id,
          successMessage: `Gekoppeld aan nieuwe klant "${reuse.name}".`,
        };
      }
    }
    if (linkTo) {
      const result = await addTenant(linkTo.customerId, tenant.data, actor);
      results.push(
        result.ok
          ? { ...base, ok: true, message: linkTo.successMessage }
          : { ...base, ok: false, message: firstError(result.fieldErrors, result.message) },
      );
      continue;
    }
    if (item.target.kind !== "new") continue; // unreachable; narrows the type below

    // Create a new customer together with its tenant, atomically.
    const customer = customerInputSchema.safeParse({ name: item.target.customerName, jiraKey: "" });
    if (!customer.success) {
      results.push({ ...base, ok: false, message: firstError(toFieldErrors(customer.error)) });
      continue;
    }
    const customerId = randomUUID();
    try {
      await db().batch([
        db()
          .insert(customers)
          .values({ id: customerId, ...customer.data, createdBy: actor, updatedBy: actor }),
        db()
          .insert(tenants)
          .values({ ...tenant.data, customerId, createdBy: actor, updatedBy: actor }),
      ]);
      createdInThisRun.set(customer.data.name.toLowerCase(), {
        id: customerId,
        name: customer.data.name,
      });
      results.push({
        ...base,
        ok: true,
        message: `Nieuwe klant "${customer.data.name}" aangemaakt.`,
      });
    } catch (error) {
      const constraint = uniqueViolation(error);
      if (constraint === "customer_name_lower_uq") {
        results.push({
          ...base,
          ok: false,
          message: `Er bestaat al een klant "${customer.data.name}". Kies die klant in de lijst om de tenant eraan te koppelen.`,
        });
      } else if (constraint === "tenant_entra_tenant_id_uq") {
        results.push({
          ...base,
          ok: false,
          message: await tenantTakenMessage(tenant.data.entraTenantId),
        });
      } else {
        throw error;
      }
    }
  }

  return results;
}

"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import {
  addTenant,
  createCustomer,
  deleteCustomer,
  deleteTenant,
  renameTenant,
  updateCustomer,
  type MutationResult,
} from "@/server/customers/service";
import { importTenants } from "@/server/customers/import";
import { parseImportForm } from "@/server/customers/import-input";
import { describeSyncError } from "@/server/environments/errors";
import {
  syncCustomerEnvironments,
  syncTenantEnvironments,
  type SyncResult,
} from "@/server/environments/service";
import type { FormState, ImportState, SyncState } from "./form-state";

// Every action verifies the session itself: proxy.ts is only an optimistic check.

function readFields<K extends string>(formData: FormData, names: readonly K[]): Record<K, string> {
  return Object.fromEntries(
    names.map((name) => [name, String(formData.get(name) ?? "")]),
  ) as Record<K, string>;
}

function errorState(result: MutationResult<unknown>, values?: Record<string, string>): FormState {
  if (result.ok) return { status: "success" };
  return { status: "error", message: result.message, fieldErrors: result.fieldErrors, values };
}

export async function createCustomerAction(_prev: FormState, formData: FormData) {
  const user = await requireUser();
  const values = readFields(formData, ["name", "jiraKey"]);
  const result = await createCustomer(values, user.email);
  if (!result.ok) return errorState(result, values);
  redirect(`/klanten/${result.data.id}`);
}

export async function updateCustomerAction(
  customerId: string,
  _prev: FormState,
  formData: FormData,
) {
  const user = await requireUser();
  const values = readFields(formData, ["name", "jiraKey"]);
  const result = await updateCustomer(customerId, values, user.email);
  if (!result.ok) return errorState(result, values);
  redirect(`/klanten/${customerId}`);
}

export async function deleteCustomerAction(customerId: string, _prev: FormState) {
  await requireUser();
  const result = await deleteCustomer(customerId);
  if (!result.ok) return errorState(result);
  redirect("/klanten");
}

export async function addTenantAction(customerId: string, _prev: FormState, formData: FormData) {
  const user = await requireUser();
  const values = readFields(formData, ["name", "entraTenantId"]);
  const result = await addTenant(customerId, values, user.email);
  if (!result.ok) return errorState(result, values);
  refresh();
  return { status: "success", message: "Tenant toegevoegd." } satisfies FormState;
}

export async function renameTenantAction(
  customerId: string,
  tenantId: string,
  _prev: FormState,
  formData: FormData,
) {
  const user = await requireUser();
  const values = readFields(formData, ["name"]);
  const result = await renameTenant(customerId, tenantId, values, user.email);
  if (!result.ok) return errorState(result, values);
  refresh();
  return { status: "success" } satisfies FormState;
}

export async function importGdapAction(
  _prev: ImportState,
  formData: FormData,
): Promise<ImportState> {
  const user = await requireUser();
  const items = parseImportForm(formData);
  if (items.length === 0) {
    return {
      status: "error",
      message: "Selecteer minstens één tenant om te importeren.",
      results: [],
    };
  }
  const results = await importTenants(items, user.email);
  refresh();
  return { status: "done", results };
}

export async function deleteTenantAction(customerId: string, tenantId: string, _prev: FormState) {
  await requireUser();
  const result = await deleteTenant(customerId, tenantId);
  if (!result.ok) return errorState(result);
  refresh();
  return { status: "success" } satisfies FormState;
}

function toSyncState(results: SyncResult[]): SyncState {
  return {
    status: "done",
    results: results.map((result) =>
      result.ok
        ? {
            tenantName: result.tenantName,
            ok: true,
            message:
              result.count === 1
                ? "1 omgeving opgehaald."
                : `${result.count} omgevingen opgehaald.`,
          }
        : {
            tenantName: result.tenantName,
            ok: false,
            message: `${describeSyncError(result.failure.code).summary} (${result.failure.code})`,
          },
    ),
  };
}

export async function syncTenantAction(
  customerId: string,
  tenantId: string,
  _prev: SyncState,
): Promise<SyncState> {
  await requireUser();
  const result = await syncTenantEnvironments(customerId, tenantId);
  refresh();
  return toSyncState(result ? [result] : []);
}

export async function syncCustomerAction(customerId: string, _prev: SyncState): Promise<SyncState> {
  await requireUser();
  const results = await syncCustomerEnvironments(customerId);
  refresh();
  return toSyncState(results);
}

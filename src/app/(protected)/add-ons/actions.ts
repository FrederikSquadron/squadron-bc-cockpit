"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import {
  addAppsToAddOn,
  createAddOn,
  deleteAddOn,
  removeAppFromAddOn,
  updateAddOn,
} from "@/server/add-ons/service";
import { lookUpDependencies, type DependencyLookup } from "@/server/add-ons/dependencies";
import { requireUser } from "@/server/auth/session";
import type { FormState } from "../klanten/form-state";

// Every action verifies the session itself: proxy.ts is only an optimistic check.

function readAddOnFields(formData: FormData) {
  return {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
  };
}

export async function createAddOnAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const values = readAddOnFields(formData);
  const result = await createAddOn(values, user.email);
  if (!result.ok) {
    return { status: "error", message: result.message, fieldErrors: result.fieldErrors, values };
  }
  redirect(`/add-ons/${result.data.id}`);
}

export async function updateAddOnAction(
  addOnId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const values = readAddOnFields(formData);
  const result = await updateAddOn(addOnId, values, user.email);
  if (!result.ok) {
    return { status: "error", message: result.message, fieldErrors: result.fieldErrors, values };
  }
  redirect(`/add-ons/${addOnId}`);
}

export async function deleteAddOnAction(addOnId: string, _prev: FormState): Promise<FormState> {
  await requireUser();
  const result = await deleteAddOn(addOnId);
  if (!result.ok) return { status: "error", message: result.message };
  redirect("/add-ons");
}

export async function addAppsAction(
  addOnId: string,
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireUser();
  const result = await addAppsToAddOn(addOnId, formData.getAll("appId"), user.email);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  const { added } = result.data;
  return {
    status: "success",
    message: added === 1 ? "1 app toegevoegd." : `${added} apps toegevoegd.`,
  };
}

export async function removeAppAction(
  addOnId: string,
  appId: string,
  _prev: FormState,
): Promise<FormState> {
  const user = await requireUser();
  const result = await removeAppFromAddOn(addOnId, appId, user.email);
  if (!result.ok) return { status: "error", message: result.message };
  refresh();
  return { status: "success" };
}

/** Looks up the dependencies of the add-on's apps in one environment (read-only). */
export async function lookUpDependenciesAction(
  addOnId: unknown,
  environmentId: unknown,
): Promise<DependencyLookup> {
  await requireUser();
  return lookUpDependencies(String(addOnId), String(environmentId));
}

/** Adds apps chosen from the dependency lookup; returns the IDs that are now in the add-on. */
export async function addDependencyAppsAction(
  addOnId: unknown,
  appIds: unknown,
): Promise<{ ok: boolean; message: string; added: string[] }> {
  const user = await requireUser();
  const ids = Array.isArray(appIds) ? appIds : [];
  const result = await addAppsToAddOn(String(addOnId), ids, user.email);
  if (!result.ok)
    return { ok: false, message: result.message ?? "Toevoegen is mislukt.", added: [] };
  refresh();
  const { added } = result.data;
  return {
    ok: true,
    message: added === 1 ? "1 app toegevoegd." : `${added} apps toegevoegd.`,
    added: ids.map((id) => String(id).toLowerCase()),
  };
}

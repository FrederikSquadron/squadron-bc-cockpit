"use client";

import { useActionState, useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { initialFormState, type FormState } from "./form-state";

type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export function AddTenantForm({ action }: { action: FormAction }) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const values = state.status === "error" ? (state.values ?? {}) : {};
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "error" && state.message && <Alert>{state.message}</Alert>}
      {state.status === "success" && state.message && <Alert tone="success">{state.message}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Naam"
          htmlFor="tenant-name"
          error={errors.name}
          hint="Herkenbare naam, bv. Acme België"
        >
          <Input
            id="tenant-name"
            name="name"
            defaultValue={values.name}
            required
            maxLength={100}
            aria-invalid={Boolean(errors.name)}
          />
        </Field>
        <Field
          label="Tenant-ID"
          htmlFor="tenant-id"
          error={errors.entraTenantId}
          hint="Directory (tenant) ID uit Microsoft Entra, een GUID"
        >
          <Input
            id="tenant-id"
            name="entraTenantId"
            defaultValue={values.entraTenantId}
            required
            className="font-mono"
            placeholder="00000000-0000-0000-0000-000000000000"
            aria-invalid={Boolean(errors.entraTenantId)}
          />
        </Field>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Bezig…" : "Tenant toevoegen"}
      </Button>
    </form>
  );
}

export function TenantRow({
  tenant,
  renameAction,
  deleteAction,
}: {
  tenant: { name: string; entraTenantId: string; createdLabel: string };
  renameAction: FormAction;
  deleteAction: (prev: FormState) => Promise<FormState>;
}) {
  const [editing, setEditing] = useState(false);
  const [renameState, renameFormAction, renamePending] = useActionState(
    async (prev: FormState, formData: FormData) => {
      const result = await renameAction(prev, formData);
      if (result.status === "success") setEditing(false);
      return result;
    },
    initialFormState,
  );
  const [deleteState, deleteFormAction, deletePending] = useActionState(
    deleteAction,
    initialFormState,
  );
  const error = renameState.message ?? renameState.fieldErrors?.name ?? deleteState.message;

  return (
    <tr className="align-top">
      <td className="py-3 pr-4">
        {editing ? (
          <form action={renameFormAction} className="flex gap-2" noValidate>
            <Input
              name="name"
              defaultValue={renameState.values?.name ?? tenant.name}
              required
              maxLength={100}
              autoFocus
              aria-label="Naam van de tenant"
              aria-invalid={Boolean(renameState.fieldErrors?.name)}
            />
            <Button type="submit" disabled={renamePending}>
              Opslaan
            </Button>
            <Button type="button" variant="secondary" onClick={() => setEditing(false)}>
              Annuleren
            </Button>
          </form>
        ) : (
          <span className="font-medium">{tenant.name}</span>
        )}
        {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
      </td>
      <td className="py-3 pr-4 font-mono text-sm text-zinc-700">{tenant.entraTenantId}</td>
      <td className="py-3 pr-4 text-sm text-zinc-500">{tenant.createdLabel}</td>
      <td className="py-3 text-right">
        {!editing && (
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
              Wijzigen
            </Button>
            <form
              action={deleteFormAction}
              onSubmit={(event) => {
                if (!window.confirm(`Tenant "${tenant.name}" verwijderen bij deze klant?`)) {
                  event.preventDefault();
                }
              }}
            >
              <Button type="submit" variant="danger" disabled={deletePending}>
                Verwijderen
              </Button>
            </form>
          </div>
        )}
      </td>
    </tr>
  );
}

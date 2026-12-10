"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, LinkButton } from "@/components/ui";
import type { KnownApp } from "@/server/add-ons/service";
import { initialFormState, type FormState } from "../klanten/form-state";

type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export function AddOnForm({
  action,
  initialValues = { name: "", description: "" },
  submitLabel,
  cancelHref,
}: {
  action: FormAction;
  initialValues?: { name: string; description: string };
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const values = state.values ?? initialValues;
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.message && <Alert>{state.message}</Alert>}
      <Field
        label="Naam"
        htmlFor="name"
        error={errors.name}
        hint="Bv. Continia Document Capture of Tasklet Factory WMS."
      >
        <Input
          id="name"
          name="name"
          defaultValue={values.name}
          required
          maxLength={100}
          autoFocus
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? "name-error" : undefined}
        />
      </Field>
      <Field label="Omschrijving (optioneel)" htmlFor="description" error={errors.description}>
        <textarea
          id="description"
          name="description"
          defaultValue={values.description}
          maxLength={500}
          rows={3}
          className="block w-full rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm shadow-xs focus:border-zinc-500 focus:ring-1 focus:ring-zinc-500 focus:outline-none"
          aria-invalid={Boolean(errors.description)}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Bezig…" : submitLabel}
        </Button>
        <LinkButton href={cancelHref} variant="secondary">
          Annuleren
        </LinkButton>
      </div>
    </form>
  );
}

export function DeleteAddOnForm({
  action,
  addOnName,
}: {
  action: (prev: FormState) => Promise<FormState>;
  addOnName: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(`Add-on "${addOnName}" verwijderen?`)) event.preventDefault();
      }}
      className="space-y-3"
    >
      {state.message && <Alert>{state.message}</Alert>}
      <p className="text-sm text-zinc-600">
        Alleen de add-on en zijn lijst met apps verdwijnen uit de cockpit. In de omgevingen
        verandert er niets.
      </p>
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Bezig…" : "Add-on verwijderen"}
      </Button>
    </form>
  );
}

/** Search results with a checkbox per app; adds the checked apps to the add-on. */
export function AddAppsForm({ action, apps }: { action: FormAction; apps: KnownApp[] }) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  return (
    <form action={formAction} className="space-y-3">
      {state.message && (
        <Alert tone={state.status === "error" ? "error" : "success"}>{state.message}</Alert>
      )}
      <div className="overflow-x-auto rounded-md border border-zinc-200">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
            <tr>
              <th className="w-8 px-3 py-2">
                <span className="sr-only">Selecteren</span>
              </th>
              <th className="px-3 py-2 font-medium">App</th>
              <th className="px-3 py-2 font-medium">Uitgever</th>
              <th className="px-3 py-2 text-right font-medium">Omgevingen</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {apps.map((app) => (
              <tr key={app.appId} className="hover:bg-zinc-50">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    name="appId"
                    value={app.appId}
                    id={`app-${app.appId}`}
                    disabled={pending}
                  />
                </td>
                <td className="px-3 py-2">
                  <label htmlFor={`app-${app.appId}`} className="font-medium">
                    {app.name}
                  </label>
                  <span className="block font-mono text-xs text-zinc-500">{app.appId}</span>
                </td>
                <td className="px-3 py-2">{app.publisher}</td>
                <td className="px-3 py-2 text-right tabular-nums">{app.environmentCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button type="submit" disabled={pending}>
        {pending ? "Bezig…" : "Geselecteerde apps toevoegen"}
      </Button>
    </form>
  );
}

export function RemoveAppButton({
  action,
  appName,
}: {
  action: (prev: FormState) => Promise<FormState>;
  appName: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(`"${appName}" uit deze add-on halen?`)) event.preventDefault();
      }}
    >
      <button
        type="submit"
        disabled={pending}
        className="text-xs text-red-700 hover:underline disabled:text-red-300"
      >
        {pending ? "Bezig…" : "Verwijderen"}
      </button>
      {state.status === "error" && state.message && (
        <span className="block text-xs text-red-700">{state.message}</span>
      )}
    </form>
  );
}

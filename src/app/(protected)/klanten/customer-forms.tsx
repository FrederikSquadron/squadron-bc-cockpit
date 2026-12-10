"use client";

import { useActionState } from "react";
import { Alert, Button, Field, Input, LinkButton } from "@/components/ui";
import { initialFormState, type FormState } from "./form-state";

type FormAction = (prev: FormState, formData: FormData) => Promise<FormState>;

export function CustomerForm({
  action,
  initialValues = { name: "", jiraKey: "" },
  submitLabel,
  cancelHref,
}: {
  action: FormAction;
  initialValues?: { name: string; jiraKey: string };
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);
  const values = state.values ?? initialValues;
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.message && <Alert>{state.message}</Alert>}
      <Field label="Naam" htmlFor="name" error={errors.name}>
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
      <Field
        label="Jira-sleutel (optioneel)"
        htmlFor="jiraKey"
        error={errors.jiraKey}
        hint="Projectsleutel in Jira, bv. ACME. Wordt later gebruikt voor de Jira-koppeling."
      >
        <Input
          id="jiraKey"
          name="jiraKey"
          defaultValue={values.jiraKey}
          maxLength={10}
          className="uppercase"
          aria-invalid={Boolean(errors.jiraKey)}
          aria-describedby={errors.jiraKey ? "jiraKey-error" : undefined}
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

export function DeleteCustomerForm({
  action,
  customerName,
  tenantCount,
}: {
  action: (prev: FormState) => Promise<FormState>;
  customerName: string;
  tenantCount: number;
}) {
  const [state, formAction, pending] = useActionState(action, initialFormState);

  if (tenantCount > 0) {
    return (
      <Alert tone="info">
        Deze klant heeft nog {tenantCount} {tenantCount === 1 ? "tenant" : "tenants"}. Verwijder
        eerst de tenants op de klantpagina; daarna kan de klant verwijderd worden.
      </Alert>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={(event) => {
        if (!window.confirm(`Klant "${customerName}" definitief verwijderen?`)) {
          event.preventDefault();
        }
      }}
      className="space-y-3"
    >
      {state.message && <Alert>{state.message}</Alert>}
      <Button type="submit" variant="danger" disabled={pending}>
        {pending ? "Bezig…" : "Klant verwijderen"}
      </Button>
    </form>
  );
}

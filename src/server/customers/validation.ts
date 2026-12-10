import { z } from "zod";

// Validation messages are shown in the UI, so they are in Dutch.

const nameSchema = z
  .string()
  .trim()
  .min(1, "Naam is verplicht.")
  .max(100, "Naam mag maximaal 100 tekens lang zijn.");

const optionalJiraKeySchema = z
  .string()
  .trim()
  .transform((value) => value.toUpperCase())
  .refine(
    (value) => value === "" || /^[A-Z][A-Z0-9]{1,9}$/.test(value),
    "Jira-sleutel: 2 tot 10 hoofdletters of cijfers, beginnend met een letter (bv. ACME).",
  )
  .transform((value) => (value === "" ? null : value));

/** Entra tenant IDs and our own record IDs are GUIDs; stored lowercase. */
export const guidSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.guid("Geef een geldige GUID in, bv. 00000000-0000-0000-0000-000000000000."));

export const customerInputSchema = z.object({
  name: nameSchema,
  jiraKey: optionalJiraKeySchema,
});

export const tenantInputSchema = z.object({
  name: nameSchema,
  entraTenantId: guidSchema,
});

export const tenantRenameSchema = z.object({
  name: nameSchema,
});

export type CustomerInput = z.infer<typeof customerInputSchema>;
export type TenantInput = z.infer<typeof tenantInputSchema>;

export type FieldErrors = Record<string, string>;

/** First error message per field, keyed by field name. */
export function toFieldErrors(error: z.ZodError): FieldErrors {
  const result: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    result[key] ??= issue.message;
  }
  return result;
}

export function isGuid(value: string): boolean {
  return guidSchema.safeParse(value).success;
}

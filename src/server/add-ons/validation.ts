import { z } from "zod";

// Validation messages are shown in the UI, so they are in Dutch.

export const addOnInputSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Naam is verplicht.")
    .max(100, "Naam mag maximaal 100 tekens lang zijn."),
  description: z
    .string()
    .trim()
    .max(500, "Omschrijving mag maximaal 500 tekens lang zijn.")
    .transform((value) => (value === "" ? null : value)),
});

export type AddOnInput = z.infer<typeof addOnInputSchema>;

/** Most apps added in one go. */
export const MAX_APPS_PER_ADD = 50;

/** App IDs from a form: lowercase GUIDs, without duplicates; invalid values are dropped. */
export function parseAppIds(values: unknown[]): string[] {
  const ids = values
    .map((value) => z.guid().safeParse(String(value).trim().toLowerCase()))
    .filter((result) => result.success)
    .map((result) => result.data);
  return [...new Set(ids)].slice(0, MAX_APPS_PER_ADD);
}

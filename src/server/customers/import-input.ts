/**
 * Parsing of the GDAP import form. Field names per selected tenant ID:
 *   select                   (repeated) the selected Entra tenant IDs
 *   target:<tenantId>        "new" or the ID of an existing customer
 *   customerName:<tenantId>  name for a new customer
 *   tenantName:<tenantId>    name for the tenant
 */

export const MAX_IMPORT_ITEMS = 300;

export type ImportTarget =
  { kind: "new"; customerName: string } | { kind: "existing"; customerId: string };

export type ImportItem = {
  entraTenantId: string;
  tenantName: string;
  target: ImportTarget;
};

type FormLike = { get(name: string): unknown; getAll(name: string): unknown[] };

export function parseImportForm(formData: FormLike): ImportItem[] {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value.trim() : "";
  };

  const selected = [
    ...new Set(
      formData
        .getAll("select")
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim().toLowerCase())
        .filter(Boolean),
    ),
  ].slice(0, MAX_IMPORT_ITEMS);

  return selected.map((entraTenantId) => {
    const target = field(`target:${entraTenantId}`);
    return {
      entraTenantId,
      tenantName: field(`tenantName:${entraTenantId}`),
      target:
        target === "" || target === "new"
          ? { kind: "new", customerName: field(`customerName:${entraTenantId}`) }
          : { kind: "existing", customerId: target },
    };
  });
}

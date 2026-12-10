import { describe, expect, it } from "vitest";
import { MAX_IMPORT_ITEMS, parseImportForm } from "./import-input";

const A = "aaaaaaaa-0000-0000-0000-000000000001";
const B = "bbbbbbbb-0000-0000-0000-000000000002";
const CUSTOMER = "cccccccc-0000-0000-0000-000000000003";

function form(entries: [string, string][]): FormData {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

describe("parseImportForm", () => {
  it("reads only selected tenants with their target", () => {
    const items = parseImportForm(
      form([
        ["select", A],
        ["select", B],
        [`target:${A}`, "new"],
        [`customerName:${A}`, " Acme "],
        [`tenantName:${A}`, "Acme BE"],
        [`target:${B}`, CUSTOMER],
        [`tenantName:${B}`, "Acme NL"],
        ["tenantName:dddddddd-0000-0000-0000-000000000004", "not selected"],
      ]),
    );
    expect(items).toEqual([
      { entraTenantId: A, tenantName: "Acme BE", target: { kind: "new", customerName: "Acme" } },
      {
        entraTenantId: B,
        tenantName: "Acme NL",
        target: { kind: "existing", customerId: CUSTOMER },
      },
    ]);
  });

  it("defaults to a new customer and ignores duplicate selections", () => {
    const items = parseImportForm(
      form([
        ["select", A],
        ["select", A.toUpperCase()],
      ]),
    );
    expect(items).toHaveLength(1);
    expect(items[0].target).toEqual({ kind: "new", customerName: "" });
  });

  it("caps the number of items", () => {
    const entries: [string, string][] = Array.from({ length: MAX_IMPORT_ITEMS + 5 }, (_, i) => [
      "select",
      `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
    ]);
    expect(parseImportForm(form(entries))).toHaveLength(MAX_IMPORT_ITEMS);
  });
});

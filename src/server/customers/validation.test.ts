import { describe, expect, it } from "vitest";
import { customerInputSchema, isGuid, tenantInputSchema, toFieldErrors } from "./validation";

describe("customerInputSchema", () => {
  it("trims the name and normalizes the Jira key", () => {
    const result = customerInputSchema.parse({ name: "  Acme NV ", jiraKey: " acme1 " });
    expect(result).toEqual({ name: "Acme NV", jiraKey: "ACME1" });
  });

  it("turns an empty Jira key into null", () => {
    expect(customerInputSchema.parse({ name: "Acme", jiraKey: "  " }).jiraKey).toBeNull();
  });

  it.each(["1ACME", "A", "ACME-1", "TOOLONGKEY1"])("rejects Jira key %s", (jiraKey) => {
    const result = customerInputSchema.safeParse({ name: "Acme", jiraKey });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error).jiraKey).toMatch(/Jira-sleutel/);
  });

  it("requires a name", () => {
    const result = customerInputSchema.safeParse({ name: "   ", jiraKey: "" });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error).name).toBe("Naam is verplicht.");
  });

  it("limits the name length", () => {
    expect(customerInputSchema.safeParse({ name: "x".repeat(101), jiraKey: "" }).success).toBe(
      false,
    );
  });
});

describe("tenantInputSchema", () => {
  it("accepts and lowercases a GUID", () => {
    const result = tenantInputSchema.parse({
      name: "Acme België",
      entraTenantId: " 72F988BF-86F1-41AF-91AB-2D7CD011DB47 ",
    });
    expect(result.entraTenantId).toBe("72f988bf-86f1-41af-91ab-2d7cd011db47");
  });

  it.each(["acme.be", "72f988bf-86f1-41af-91ab", ""])("rejects tenant ID %s", (entraTenantId) => {
    const result = tenantInputSchema.safeParse({ name: "Acme", entraTenantId });
    expect(result.success).toBe(false);
    if (!result.success) expect(toFieldErrors(result.error).entraTenantId).toMatch(/GUID/);
  });
});

describe("isGuid", () => {
  it("recognizes GUIDs", () => {
    expect(isGuid("00000000-0000-0000-0000-000000000000")).toBe(true);
    expect(isGuid("not-a-guid")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { standPerEnvironment } from "./run-stand";

describe("standPerEnvironment", () => {
  it("groups items per environment in run order", () => {
    const item = (environmentId: string | null, environmentName: string, status: string) => ({
      environmentId,
      customerName: "Klant",
      tenantName: "Klant",
      environmentName,
      environmentType: "Sandbox",
      status: status as "succeeded",
    });
    const stand = standPerEnvironment([
      item("b", "B", "succeeded"),
      item("a", "A", "requested"),
      item("b", "B", "failed"),
      item(null, "Weg", "skipped"),
    ]);
    expect(stand.map((s) => s.environmentName)).toEqual(["B", "A", "Weg"]);
    expect(stand[0].counts).toMatchObject({ succeeded: 1, failed: 1, requested: 0 });
    expect(stand[2].counts.skipped).toBe(1);
  });
});

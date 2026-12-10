import { describe, expect, it } from "vitest";
import { addOnInputSchema, MAX_APPS_PER_ADD, parseAppIds } from "./validation";

const appId = "0b2b6a4f-2f2e-4a3c-9c8f-0a1b2c3d4e5f";

describe("addOnInputSchema", () => {
  it("trims the name and stores an empty description as null", () => {
    expect(addOnInputSchema.parse({ name: "  Continia DC ", description: " " })).toEqual({
      name: "Continia DC",
      description: null,
    });
  });

  it("requires a name", () => {
    expect(addOnInputSchema.safeParse({ name: " ", description: "" }).success).toBe(false);
  });

  it("limits the description", () => {
    const description = "x".repeat(501);
    expect(addOnInputSchema.safeParse({ name: "A", description }).success).toBe(false);
  });
});

describe("parseAppIds", () => {
  it("keeps valid GUIDs once, in lowercase", () => {
    expect(parseAppIds([appId.toUpperCase(), appId, "geen-guid", ""])).toEqual([appId]);
  });

  it("caps the number of apps", () => {
    const ids = Array.from(
      { length: MAX_APPS_PER_ADD + 5 },
      (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    );
    expect(parseAppIds(ids)).toHaveLength(MAX_APPS_PER_ADD);
  });
});

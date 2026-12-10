import { describe, expect, it } from "vitest";
import { hasFilters, parseEnvironmentFilters, versionOptions } from "./filters";

const CUSTOMER = "4803ec07-bbd7-4cc0-905a-b44e9b7daae2";

describe("parseEnvironmentFilters", () => {
  it("keeps valid values", () => {
    expect(
      parseEnvironmentFilters({
        klant: CUSTOMER.toUpperCase(),
        type: "Sandbox",
        versie: "28.5",
        land: "be",
        status: "Active",
        q: "  casier ",
      }),
    ).toEqual({
      klant: CUSTOMER,
      type: "Sandbox",
      versie: "28.5",
      land: "BE",
      status: "Active",
      q: "casier",
    });
  });

  it("ignores empty and invalid values", () => {
    expect(
      parseEnvironmentFilters({
        klant: "not-a-guid",
        type: "",
        versie: "28.x'; drop",
        land: "B",
        status: "Act ive",
        q: "   ",
      }),
    ).toEqual({});
  });

  it("uses the first value of a repeated parameter", () => {
    expect(parseEnvironmentFilters({ type: ["Production", "Sandbox"] })).toEqual({
      type: "Production",
    });
  });

  it("limits the search text", () => {
    expect(parseEnvironmentFilters({ q: "x".repeat(500) }).q).toHaveLength(100);
  });

  it("reports whether any filter is set", () => {
    expect(hasFilters({})).toBe(false);
    expect(hasFilters({ type: "Sandbox" })).toBe(true);
  });
});

describe("versionOptions", () => {
  it("groups per major version, newest first, with numeric ordering", () => {
    expect(versionOptions(["28.5", "29.1", "28.10", "28.5", "27.0"])).toEqual([
      { value: "29", label: "29.x (alle)" },
      { value: "29.1", label: "29.1" },
      { value: "28", label: "28.x (alle)" },
      { value: "28.10", label: "28.10" },
      { value: "28.5", label: "28.5" },
      { value: "27", label: "27.x (alle)" },
      { value: "27.0", label: "27.0" },
    ]);
  });

  it("skips values that aren't version numbers", () => {
    expect(versionOptions(["unknown", "26.3"]).map((o) => o.value)).toEqual(["26", "26.3"]);
  });
});

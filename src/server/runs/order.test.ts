import { describe, expect, it } from "vitest";
import { orderByDependencies, requiredAppIds } from "./order";

describe("orderByDependencies", () => {
  it("puts required apps first and keeps the rest in order", () => {
    const apps = [
      { appId: "A", requires: ["c"] },
      { appId: "B", requires: [] },
      { appId: "C", requires: ["D"] },
      { appId: "D", requires: [] },
    ];
    expect(orderByDependencies(apps).map((app) => app.appId)).toEqual(["D", "C", "A", "B"]);
  });

  it("ignores requirements outside the list and survives cycles", () => {
    const apps = [
      { appId: "A", requires: ["X", "B"] },
      { appId: "B", requires: ["A"] },
    ];
    expect(orderByDependencies(apps).map((app) => app.appId)).toEqual(["B", "A"]);
  });
});

describe("requiredAppIds", () => {
  it("reads app IDs from the documented requirements", () => {
    expect(
      requiredAppIds([
        { appId: "id-1", name: "Core", version: "1.0", type: "Update" },
        { name: "no id" },
        null,
      ]),
    ).toEqual(["id-1"]);
    expect(requiredAppIds(null)).toEqual([]);
  });
});

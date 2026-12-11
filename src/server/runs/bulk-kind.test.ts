import { describe, expect, it } from "vitest";
import { batchByGroup, bulkRunKind } from "./bulk-kind";

describe("batchByGroup", () => {
  it("keeps the items of a group together", () => {
    const items = ["a1", "a2", "b1", "c1", "c2", "c3", "d1"].map((id) => ({ id, group: id[0] }));
    expect(batchByGroup(items, 2).map((batch) => batch.map((item) => item.id))).toEqual([
      ["a1", "a2", "b1"],
      ["c1", "c2", "c3", "d1"],
    ]);
  });

  it("handles no items", () => {
    expect(batchByGroup([], 3)).toEqual([]);
  });
});

describe("bulkRunKind", () => {
  it("recognizes the bulk actions and ignores runs on one environment", () => {
    expect(
      bulkRunKind({
        action: "bc_update_schedule",
        parameters: { mode: "keep", targetVersion: null, date: "2027-01-15" },
      }),
    ).toBe("schedule");
    expect(
      bulkRunKind({
        action: "app_update",
        parameters: { scope: "all", addOnId: null, useUpdateWindow: true, excludeMicrosoft: false },
      }),
    ).toBe("appUpdate");
    expect(bulkRunKind({ action: "app_update", parameters: { useUpdateWindow: true } })).toBeNull();
    expect(bulkRunKind({ action: "update_window_set", parameters: {} })).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import { formatDate, formatMonth } from "./format";

describe("formatDate", () => {
  it("uses the Belgian date, also late in the UTC evening", () => {
    // 23:30 UTC on 15 December is already 16 December in Brussels.
    expect(formatDate(new Date("2026-12-15T23:30:00Z"))).toBe("16/12/2026");
  });
});

describe("formatMonth", () => {
  it("writes the month in Dutch", () => {
    expect(formatMonth("2027-01")).toBe("januari 2027");
    expect(formatMonth("soon")).toBe("soon");
  });
});

import { describe, expect, it } from "vitest";
import { VERSION_PATTERN, compareVersions } from "./versions";

describe("compareVersions", () => {
  it("compares numerically per part", () => {
    expect(compareVersions("28.10", "28.5")).toBeGreaterThan(0);
    expect(compareVersions("27.9", "28.0")).toBeLessThan(0);
    expect(compareVersions("28.5", "28.5")).toBe(0);
    expect(compareVersions("28.5", "28.5.1")).toBeLessThan(0);
  });
});

describe("VERSION_PATTERN", () => {
  it("accepts numeric versions only", () => {
    expect(VERSION_PATTERN.test("28.5.12345.0")).toBe(true);
    expect(VERSION_PATTERN.test("28")).toBe(true);
    expect(VERSION_PATTERN.test("28.x")).toBe(false);
    expect(VERSION_PATTERN.test("1.2.3.4.5")).toBe(false);
  });
});

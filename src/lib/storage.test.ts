import { describe, expect, it } from "vitest";
import { countAgainstLimit, formatStorage, storageUsage, tableInformationUrl } from "./storage";

describe("formatStorage", () => {
  it("shows GB with two decimals from 1 GB on", () => {
    expect(formatStorage(13_002_342)).toBe("12,40 GB");
    expect(formatStorage(1024 * 1024)).toBe("1,00 GB");
    expect(formatStorage(87_303_045)).toBe("83,26 GB");
  });

  it("shows MB below 1 GB", () => {
    expect(formatStorage(870_400)).toBe("850 MB");
    expect(formatStorage(0)).toBe("0 MB");
  });

  it("shows a dash when unknown", () => {
    expect(formatStorage(null)).toBe("—");
  });
});

describe("storageUsage", () => {
  it("is ok below 70%", () => {
    expect(storageUsage(699, 1000)).toEqual({ percent: 69, level: "ok" });
  });

  it("warns from 70% and below 85%", () => {
    expect(storageUsage(700, 1000)).toEqual({ percent: 70, level: "warning" });
    expect(storageUsage(849, 1000)).toEqual({ percent: 84, level: "warning" });
  });

  it("is critical from 85% up to and including 100%", () => {
    expect(storageUsage(850, 1000)).toEqual({ percent: 85, level: "critical" });
    expect(storageUsage(1000, 1000)).toEqual({ percent: 100, level: "critical" });
  });

  it("is over above the quota", () => {
    expect(storageUsage(1200, 1000)).toEqual({ percent: 120, level: "over" });
  });

  it("is null without a usable quota", () => {
    expect(storageUsage(100, null)).toBeNull();
    expect(storageUsage(100, 0)).toBeNull();
  });
});

describe("countAgainstLimit", () => {
  it("shows the limit when known", () => {
    expect(countAgainstLimit(2, 3)).toBe("2 van 3");
    expect(countAgainstLimit(2, null)).toBe("2");
  });
});

describe("tableInformationUrl", () => {
  it("opens page 8700 in the environment", () => {
    expect(tableInformationUrl("4803ec07-bbd7-4cc0-905a-b44e9b7daae2", "My Test")).toBe(
      "https://businesscentral.dynamics.com/4803ec07-bbd7-4cc0-905a-b44e9b7daae2/My%20Test?page=8700",
    );
  });
});

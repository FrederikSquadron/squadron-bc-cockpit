import { describe, expect, it } from "vitest";
import { brusselsToUtc, toBrusselsParts, zonedToUtc } from "./time";
import { windowsToIana } from "./time-zones";

describe("brusselsToUtc", () => {
  it("converts winter and summer time", () => {
    expect(brusselsToUtc("2027-02-28", "22:00")?.toISOString()).toBe("2027-02-28T21:00:00.000Z");
    expect(brusselsToUtc("2027-07-15", "22:00")?.toISOString()).toBe("2027-07-15T20:00:00.000Z");
  });

  it("handles the days the clock changes", () => {
    // 28 March 2027: 02:00 becomes 03:00; 31 October 2027: 03:00 becomes 02:00.
    expect(brusselsToUtc("2027-03-28", "01:30")?.toISOString()).toBe("2027-03-28T00:30:00.000Z");
    expect(brusselsToUtc("2027-03-28", "04:00")?.toISOString()).toBe("2027-03-28T02:00:00.000Z");
    expect(brusselsToUtc("2027-10-31", "04:00")?.toISOString()).toBe("2027-10-31T03:00:00.000Z");
  });

  it("rejects invalid input", () => {
    expect(brusselsToUtc("2027-02-30", "22:00")).toBeNull();
    expect(brusselsToUtc("2027-02-28", "24:00")).toBeNull();
    expect(brusselsToUtc("28/02/2027", "22:00")).toBeNull();
  });
});

describe("toBrusselsParts", () => {
  it("returns the Belgian date and time", () => {
    expect(toBrusselsParts(new Date("2026-12-15T23:30:00Z"))).toEqual({
      date: "2026-12-16",
      time: "00:30",
    });
  });

  it("round-trips with brusselsToUtc", () => {
    const instant = brusselsToUtc("2027-06-01", "06:15");
    expect(instant && toBrusselsParts(instant)).toEqual({ date: "2027-06-01", time: "06:15" });
  });
});

describe("zonedToUtc", () => {
  it("converts a wall-clock time in other time zones", () => {
    expect(zonedToUtc("2027-01-15", "22:00", "Europe/London")?.toISOString()).toBe(
      "2027-01-15T22:00:00.000Z",
    );
    expect(zonedToUtc("2027-07-15", "22:00", "Europe/London")?.toISOString()).toBe(
      "2027-07-15T21:00:00.000Z",
    );
    expect(zonedToUtc("2027-01-15", "22:00", "UTC")?.toISOString()).toBe(
      "2027-01-15T22:00:00.000Z",
    );
  });
});

describe("windowsToIana", () => {
  it("maps common Windows time zone IDs and rejects unknown ones", () => {
    expect(windowsToIana("Romance Standard Time")).toBe("Europe/Paris");
    expect(windowsToIana("W. Europe Standard Time")).toBe("Europe/Berlin");
    expect(windowsToIana("Mars Standard Time")).toBeNull();
    expect(windowsToIana(null)).toBeNull();
  });
});

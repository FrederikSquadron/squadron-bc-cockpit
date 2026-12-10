import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken: vi.fn() }));

const { parseTimeZones, parseUpdateSettings, parseUpdatesResponse } = await import("./updates");
const { BcAdminError } = await import("./client");

// Shape as documented for "Get environment update information" (v2.29).
const updates = {
  value: [
    {
      targetVersion: "26.2",
      available: true,
      selected: false,
      scheduleDetails: {
        latestSelectableDateTime: "2025-09-30T00:00:00Z",
        selectedDateTime: null,
        ignoreUpdateWindow: false,
        rolloutStatus: "Active",
      },
      targetVersionType: "GA",
    },
    {
      targetVersion: "26.10",
      available: false,
      selected: false,
      expectedAvailability: { month: 9, year: 2025 },
      targetVersionType: "GA",
    },
    {
      targetVersion: "26.1",
      available: true,
      selected: true,
      scheduleDetails: {
        updateStatus: "scheduled",
        latestSelectableDateTime: "2025-09-30T00:00:00Z",
        selectedDateTime: "2025-07-15T20:00:00Z",
        ignoreUpdateWindow: false,
        rolloutStatus: "Active",
      },
      targetVersionType: "GA",
    },
  ],
};

describe("parseUpdatesResponse", () => {
  it("finds the selected next update and the latest released version", () => {
    const info = parseUpdatesResponse(updates);
    expect(info.next).toEqual({
      targetVersion: "26.1",
      available: true,
      selected: true,
      type: "GA",
      updateStatus: "scheduled",
      selectedDateTime: "2025-07-15T20:00:00.000Z",
      latestSelectableDateTime: "2025-09-30T00:00:00.000Z",
      ignoreUpdateWindow: false,
      rolloutStatus: "Active",
      expectedMonth: null,
    });
    expect(info.latestAvailableVersion).toBe("26.2");
  });

  it("sorts target versions numerically and keeps the expected month of planned ones", () => {
    const info = parseUpdatesResponse(updates);
    expect(info.targets.map((t) => t.targetVersion)).toEqual(["26.1", "26.2", "26.10"]);
    expect(info.targets[2]).toMatchObject({ available: false, expectedMonth: "2025-09" });
  });

  it("handles environments without a selected update", () => {
    expect(parseUpdatesResponse({ value: [] })).toEqual({
      targets: [],
      next: null,
      latestAvailableVersion: null,
    });
  });

  it("ignores invalid dates and rejects unexpected shapes", () => {
    const info = parseUpdatesResponse({
      value: [{ targetVersion: "26.1", scheduleDetails: { selectedDateTime: "soon" } }],
    });
    expect(info.targets[0]).toMatchObject({ selectedDateTime: null, available: false });
    expect(() => parseUpdatesResponse({ updates: [] })).toThrow(BcAdminError);
    expect(() => parseUpdatesResponse({ value: [{ available: true }] })).toThrow(BcAdminError);
  });
});

describe("parseUpdateSettings", () => {
  it("reads the wall-time update window", () => {
    expect(
      parseUpdateSettings({
        preferredStartTime: "22:00",
        preferredEndTime: "06:00",
        timeZoneId: "Romance Standard Time",
        preferredStartTimeUtc: "2026-12-10T21:00:00Z",
        preferredEndTimeUtc: "2026-12-11T05:00:00Z",
      }),
    ).toEqual({ start: "22:00", end: "06:00", timeZoneId: "Romance Standard Time" });
  });

  it("returns null when no window is set", () => {
    expect(parseUpdateSettings(null)).toBeNull();
    expect(parseUpdateSettings({})).toBeNull();
  });

  it("rejects unexpected shapes", () => {
    expect(() => parseUpdateSettings("22:00")).toThrow(BcAdminError);
  });
});

describe("parseTimeZones", () => {
  it("reads the documented time zone list", () => {
    expect(
      parseTimeZones({
        value: [
          {
            id: "Romance Standard Time",
            displayName: "(UTC+01:00) Brussels, Copenhagen, Madrid, Paris",
            currentUtcOffset: "+01:00",
            supportsDaylightSavingTime: true,
            isCurrentlyDaylightSavingTime: false,
          },
          { id: "UTC", displayName: null },
        ],
      }),
    ).toEqual([
      { id: "Romance Standard Time", displayName: "(UTC+01:00) Brussels, Copenhagen, Madrid, Paris" },
      { id: "UTC", displayName: "UTC" },
    ]);
  });

  it("rejects unexpected shapes", () => {
    expect(() => parseTimeZones({ zones: [] })).toThrow(BcAdminError);
  });
});

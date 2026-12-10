import { describe, expect, it } from "vitest";
import { validateSchedule } from "./schedule";

const base = {
  selected: false,
  updateStatus: null,
  selectedDateTime: null,
  ignoreUpdateWindow: false,
  rolloutStatus: "active",
  expectedMonth: null,
};
const targets = [
  {
    ...base,
    targetVersion: "29.1",
    available: true,
    type: "ga",
    latestSelectableDateTime: "2027-03-01T00:00:00.000Z",
  },
  { ...base, targetVersion: "29.3", available: false, type: "ga", latestSelectableDateTime: null },
  {
    ...base,
    targetVersion: "30.0",
    available: true,
    type: "Preview",
    latestSelectableDateTime: null,
  },
];
const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("validateSchedule", () => {
  it("converts the Belgian date and time of a released version to UTC", () => {
    const result = validateSchedule(
      targets,
      { targetVersion: "29.1", date: "2027-02-27", time: "22:00", ignoreUpdateWindow: false },
      NOW,
    );
    expect(result).toMatchObject({
      ok: true,
      schedule: { selectedDateTime: new Date("2027-02-27T21:00:00Z"), ignoreUpdateWindow: false },
    });
  });

  it("only selects a planned version", () => {
    expect(
      validateSchedule(targets, { targetVersion: "29.3", ignoreUpdateWindow: true }, NOW),
    ).toMatchObject({ ok: true, schedule: null });
  });

  it("refuses unknown and preview versions", () => {
    for (const targetVersion of ["31.0", "30.0"]) {
      expect(validateSchedule(targets, { targetVersion, ignoreUpdateWindow: false }, NOW).ok).toBe(
        false,
      );
    }
  });

  it("refuses missing, past and too late dates", () => {
    const check = (date: string, time: string) =>
      validateSchedule(
        targets,
        { targetVersion: "29.1", date, time, ignoreUpdateWindow: false },
        NOW,
      );
    expect(check("", "")).toMatchObject({ ok: false, message: expect.stringContaining("geldige") });
    expect(check("2026-12-01", "22:00")).toMatchObject({
      ok: false,
      message: expect.stringContaining("toekomst"),
    });
    expect(check("2027-03-01", "22:00")).toMatchObject({
      ok: false,
      message: expect.stringContaining("ten laatste"),
    });
  });
});

import { describe, expect, it } from "vitest";
import {
  WINDOW_TIMES,
  formatDuration,
  formatUpdateWindow,
  validateUpdateWindow,
  windowDurationMinutes,
} from "./update-window";

const zone = "Romance Standard Time";

describe("WINDOW_TIMES", () => {
  it("offers every half hour of the day", () => {
    expect(WINDOW_TIMES).toHaveLength(48);
    expect(WINDOW_TIMES[0]).toBe("00:00");
    expect(WINDOW_TIMES[45]).toBe("22:30");
  });
});

describe("windowDurationMinutes", () => {
  it("counts a window past midnight into the next day", () => {
    expect(windowDurationMinutes("22:00", "04:00")).toBe(6 * 60);
    expect(windowDurationMinutes("20:00", "06:00")).toBe(10 * 60);
  });

  it("counts a window within one day", () => {
    expect(windowDurationMinutes("01:00", "07:30")).toBe(6.5 * 60);
  });
});

describe("validateUpdateWindow", () => {
  it("accepts a window of 6 hours or more", () => {
    expect(validateUpdateWindow({ start: "22:00", end: "04:00", timeZoneId: zone })).toBeNull();
    expect(validateUpdateWindow({ start: "08:00", end: "07:30", timeZoneId: zone })).toBeNull();
  });

  it("refuses a window shorter than 6 hours", () => {
    expect(validateUpdateWindow({ start: "22:00", end: "03:30", timeZoneId: zone })).toContain(
      "minstens 6 uur",
    );
  });

  it("refuses equal start and end", () => {
    expect(validateUpdateWindow({ start: "22:00", end: "22:00", timeZoneId: zone })).toContain(
      "niet gelijk",
    );
  });

  it("refuses other minutes and invalid times", () => {
    expect(validateUpdateWindow({ start: "22:15", end: "04:00", timeZoneId: zone })).not.toBeNull();
    expect(validateUpdateWindow({ start: "24:00", end: "04:00", timeZoneId: zone })).not.toBeNull();
  });

  it("requires a time zone", () => {
    expect(validateUpdateWindow({ start: "22:00", end: "04:00", timeZoneId: " " })).toContain(
      "tijdzone",
    );
  });
});

describe("formatDuration", () => {
  it("shows whole and half hours", () => {
    expect(formatDuration(360)).toBe("6 uur");
    expect(formatDuration(450)).toBe("7,5 uur");
  });
});

describe("formatUpdateWindow", () => {
  it("shows start, end and time zone", () => {
    expect(formatUpdateWindow("22:00", "04:00", zone)).toBe("22:00 – 04:00 (Romance Standard Time)");
  });

  it("returns null when no window is set", () => {
    expect(formatUpdateWindow(null, null, zone)).toBeNull();
  });
});

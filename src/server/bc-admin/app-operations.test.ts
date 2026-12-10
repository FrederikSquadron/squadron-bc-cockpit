import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken: vi.fn() }));

const { appUpdateBody, isScheduled, parseAppOperation, parseSingleOperation } =
  await import("./app-operations");
const { scheduleUpdateBody } = await import("./updates");
const { BcAdminError } = await import("./client");

describe("appUpdateBody", () => {
  it("updates dependencies along and never uses preview versions", () => {
    expect(appUpdateBody("28.1.0.0", true)).toEqual({
      targetVersion: "28.1.0.0",
      useEnvironmentUpdateWindow: true,
      installOrUpdateNeededDependencies: true,
      allowPreviewVersion: false,
    });
  });
});

describe("parseAppOperation", () => {
  it("reads the documented operation", () => {
    expect(
      parseAppOperation({
        id: "op-1",
        type: "update",
        sourceAppVersion: "1.0.0.0",
        targetAppVersion: "1.1.0.0",
        status: "scheduled",
        errorMessage: "",
      }),
    ).toEqual({ id: "op-1", status: "scheduled", errorMessage: null });
    expect(() => parseAppOperation({ status: "running" })).toThrow(BcAdminError);
  });

  it("recognizes scheduled operations regardless of case", () => {
    expect(isScheduled({ id: "1", status: "Scheduled", errorMessage: null })).toBe(true);
    expect(isScheduled({ id: "1", status: "running", errorMessage: null })).toBe(false);
  });
});

describe("parseSingleOperation", () => {
  it("accepts a single operation or a list containing it", () => {
    expect(parseSingleOperation({ id: "op-1", status: "Running" }, "op-1").status).toBe("Running");
    expect(
      parseSingleOperation(
        {
          value: [
            { id: "op-0", status: "Succeeded" },
            { id: "OP-1", status: "Failed" },
          ],
        },
        "op-1",
      ).status,
    ).toBe("Failed");
    expect(() => parseSingleOperation({ value: [] }, "op-1")).toThrow(BcAdminError);
  });
});

describe("scheduleUpdateBody", () => {
  it("sends the date in UTC with the update-window choice", () => {
    expect(
      scheduleUpdateBody({
        selectedDateTime: new Date("2027-02-28T21:00:00Z"),
        ignoreUpdateWindow: false,
      }),
    ).toEqual({
      selected: true,
      scheduleDetails: { selectedDateTime: "2027-02-28T21:00:00.000Z", ignoreUpdateWindow: false },
    });
  });

  it("only selects a planned version", () => {
    expect(scheduleUpdateBody(null)).toEqual({ selected: true });
  });
});

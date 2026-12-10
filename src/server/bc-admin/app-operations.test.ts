import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken: vi.fn() }));

const {
  appUpdateBody,
  isScheduled,
  parseAppOperation,
  parseSingleOperation,
  parseUninstallRequirements,
} = await import("./app-operations");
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

describe("parseUninstallRequirements", () => {
  it("reads the dependent apps, with appId or id", () => {
    expect(
      parseUninstallRequirements({
        value: [
          {
            appId: "6DA8DD2F-E698-461F-9147-8E404244DD85",
            name: "Continia Document Capture",
            publisher: "Continia Software",
            version: "27.1.0.0",
            type: "Global",
          },
          { id: "4b915d7e-c02a-435f-85ab-649086c1e002", name: "", type: "PTE" },
        ],
      }),
    ).toEqual([
      {
        appId: "6da8dd2f-e698-461f-9147-8e404244dd85",
        name: "Continia Document Capture",
        publisher: "Continia Software",
        type: "Global",
      },
      {
        appId: "4b915d7e-c02a-435f-85ab-649086c1e002",
        name: "4b915d7e-c02a-435f-85ab-649086c1e002",
        publisher: null,
        type: "PTE",
      },
    ]);
  });

  it("reads the live shape: requirements, with appType as the app type", () => {
    expect(
      parseUninstallRequirements({
        requirements: [
          {
            appId: "99DBD904-6717-4216-8B24-1DDA2F2988F7",
            name: "Casier BI",
            publisher: "Squadron BV",
            version: "1.0.0.33",
            appType: "tenant",
            type: "uninstall",
          },
        ],
      }),
    ).toEqual([
      {
        appId: "99dbd904-6717-4216-8b24-1dda2f2988f7",
        name: "Casier BI",
        publisher: "Squadron BV",
        type: "tenant",
      },
    ]);
  });

  it("accepts no dependents in several forms", () => {
    expect(parseUninstallRequirements(null)).toEqual([]);
    expect(parseUninstallRequirements([])).toEqual([]);
    expect(parseUninstallRequirements({ value: null })).toEqual([]);
    expect(parseUninstallRequirements({ value: [] })).toEqual([]);
    expect(parseUninstallRequirements({ requirements: [] })).toEqual([]);
  });

  it("rejects unexpected shapes and shows what came back", () => {
    expect(() => parseUninstallRequirements({ value: [{ name: "x" }] })).toThrow(BcAdminError);
    expect(() => parseUninstallRequirements({ apps: [] })).toThrow('{"apps":[]}');
  });
});

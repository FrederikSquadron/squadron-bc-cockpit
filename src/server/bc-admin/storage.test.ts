import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken: vi.fn() }));

const { parseQuotasResponse, parseUsedStorageResponse } = await import("./storage");
const { BcAdminError } = await import("./client");

describe("parseUsedStorageResponse", () => {
  it("reads the documented shape", () => {
    expect(
      parseUsedStorageResponse({
        value: [
          {
            environmentType: "Production",
            environmentName: "Production",
            applicationFamily: "BusinessCentral",
            databaseStorageInKilobytes: 13_002_342,
          },
          {
            environmentType: "Sandbox",
            environmentName: "Test",
            applicationFamily: "BusinessCentral",
            databaseStorageInKilobytes: 0,
          },
        ],
      }),
    ).toEqual([
      { environmentName: "Production", storageKb: 13_002_342 },
      { environmentName: "Test", storageKb: 0 },
    ]);
  });

  it("treats -1 (calculation failed) as unknown", () => {
    expect(
      parseUsedStorageResponse({
        value: [{ environmentName: "Production", databaseStorageInKilobytes: -1 }],
      }),
    ).toEqual([{ environmentName: "Production", storageKb: null }]);
  });

  it("skips other application families and malformed items", () => {
    expect(
      parseUsedStorageResponse({
        value: [
          { environmentName: "X", applicationFamily: "Other", databaseStorageInKilobytes: 5 },
          { databaseStorageInKilobytes: 5 },
          { environmentName: "Production", applicationFamily: "businesscentral" },
        ],
      }),
    ).toEqual([{ environmentName: "Production", storageKb: null }]);
  });

  it("throws on a response without a value array", () => {
    expect(() => parseUsedStorageResponse({})).toThrow(BcAdminError);
  });
});

describe("parseQuotasResponse", () => {
  it("reads environment counts and the total storage", () => {
    const body = {
      environmentsCount: { production: 2, sandbox: 6 },
      storageInKilobytes: {
        default: 83_886_080,
        userLicenses: 31_457_280,
        additionalCapacity: 4_194_304,
        total: 119_537_664,
      },
    };
    expect(parseQuotasResponse(body)).toEqual({
      storageKb: 119_537_664,
      production: 2,
      sandbox: 6,
      raw: body,
    });
  });

  it("adds up the parts when there is no total", () => {
    expect(
      parseQuotasResponse({ storageInKilobytes: { default: 100, userLicenses: 20 } }).storageKb,
    ).toBe(120);
  });

  it("gives nulls for an unknown shape and keeps it as raw", () => {
    const body = { something: { else: 1 } };
    expect(parseQuotasResponse(body)).toEqual({
      storageKb: null,
      production: null,
      sandbox: null,
      raw: body,
    });
  });

  it("ignores a part with an unexpected type", () => {
    expect(
      parseQuotasResponse({
        environmentsCount: "many",
        storageInKilobytes: { total: 500 },
      }),
    ).toMatchObject({ storageKb: 500, production: null, sandbox: null });
  });
});

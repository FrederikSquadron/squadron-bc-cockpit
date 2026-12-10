import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken: vi.fn() }));

const { parseEnvironmentsResponse } = await import("./environments");
const { BcAdminError } = await import("./client");

// Shape as documented for "Get environments" (Admin Center API v2.29).
const production = {
  friendlyName: "Production",
  type: "Production",
  name: "Production",
  countryCode: "BE",
  applicationFamily: "BusinessCentral",
  aadTenantId: "4803ec07-bbd7-4cc0-905a-b44e9b7daae2",
  status: "Active",
  webClientLoginUrl: "https://businesscentral.dynamics.com/4803ec07/Production",
  locationName: "West Europe",
  geoName: "Europe",
  ringName: "PROD",
  versionDetails: {
    version: "27.1.12345.0",
    gracePeriodStartDate: "2026-12-01T00:00:00Z",
    enforcedUpdatePeriodStartDate: null,
  },
};

describe("parseEnvironmentsResponse", () => {
  it("flattens the fields we store and keeps the raw object", () => {
    const [env] = parseEnvironmentsResponse({ value: [production] });
    expect(env).toMatchObject({
      name: "Production",
      type: "Production",
      countryCode: "BE",
      status: "Active",
      version: "27.1.12345.0",
      ringName: "PROD",
      locationName: "West Europe",
      enforcedUpdatePeriodStartDate: null,
    });
    expect(env.gracePeriodStartDate?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(env.raw).toBe(production);
  });

  it("accepts missing optional fields", () => {
    const [env] = parseEnvironmentsResponse({ value: [{ name: "Sandbox", type: "Sandbox" }] });
    expect(env).toMatchObject({ version: null, status: null, gracePeriodStartDate: null });
  });

  it("returns an empty list for no environments", () => {
    expect(parseEnvironmentsResponse({ value: [] })).toEqual([]);
  });

  it("rejects an unexpected shape", () => {
    expect(() => parseEnvironmentsResponse({ items: [] })).toThrow(BcAdminError);
    expect(() => parseEnvironmentsResponse({ value: [{ type: "Sandbox" }] })).toThrow(BcAdminError);
  });
});

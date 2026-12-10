import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken: vi.fn() }));

const { mergeAppsWithUpdates } = await import("./apps");
const { BcAdminError } = await import("./client");

const BASE_APP = "437DBF0E-84FF-417A-965D-ED2BB9650972";
const CONTINIA = "6da8dd2f-e698-461f-9147-8e404244dd85";
const CORE = "c7e1a7a8-0a13-4b4b-9d8c-111111111111";

// Shapes as documented for "Get Installed Apps" and "Get available global app updates" (v2.29).
const installed = {
  value: [
    {
      appId: BASE_APP,
      name: "Base Application",
      publisher: "Microsoft",
      version: "28.5.12345.0",
      state: "Installed",
      lastOperationId: "00000000-0000-0000-0000-000000000000",
      lastUpdateAttemptResult: "Succeeded",
      appType: "global",
      canBeUninstalled: false,
    },
    {
      appId: CONTINIA,
      name: "Continia Document Capture",
      publisher: "Continia Software",
      version: "27.0.0.1",
      state: "Installed",
      appType: "global",
    },
  ],
};

const updates = {
  value: [
    {
      appId: CONTINIA,
      name: "Continia Document Capture",
      publisher: "Continia Software",
      version: "28.1.0.0",
      requirements: [
        {
          appId: CORE,
          name: "Continia Core",
          publisher: "Continia Software",
          version: "28.1.0.0",
          type: "Update",
        },
      ],
    },
    { appId: CORE, name: "Not installed", publisher: "x", version: "1.0.0.0" },
  ],
};

describe("mergeAppsWithUpdates", () => {
  it("adds the available version and requirements to installed apps", () => {
    const apps = mergeAppsWithUpdates(installed, updates);
    expect(apps).toHaveLength(2);
    expect(apps[0]).toMatchObject({
      appId: BASE_APP.toLowerCase(),
      name: "Base Application",
      appType: "global",
      availableVersion: null,
      updateRequirements: null,
      updateRaw: null,
    });
    expect(apps[1]).toMatchObject({
      appId: CONTINIA,
      version: "27.0.0.1",
      availableVersion: "28.1.0.0",
    });
    expect(apps[1].updateRequirements).toHaveLength(1);
    expect(apps[1].raw).toBe(installed.value[1]);
  });

  it("matches app IDs case-insensitively and keeps one row per app", () => {
    const apps = mergeAppsWithUpdates(
      { value: [installed.value[1], { ...installed.value[1], appId: CONTINIA.toUpperCase() }] },
      { value: [{ appId: CONTINIA.toUpperCase(), version: "28.1.0.0" }] },
    );
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ availableVersion: "28.1.0.0", updateRequirements: [] });
  });

  it("handles environments without apps or updates", () => {
    expect(mergeAppsWithUpdates({ value: [] }, { value: [] })).toEqual([]);
  });

  it("accepts the app ID as 'id' instead of 'appId'", () => {
    const { appId, ...rest } = installed.value[1];
    const apps = mergeAppsWithUpdates({ value: [{ ...rest, id: appId }] }, updates);
    expect(apps).toHaveLength(1);
    expect(apps[0]).toMatchObject({ appId: CONTINIA, availableVersion: "28.1.0.0" });
  });

  it("names the fields (not the values) of an unexpected item", () => {
    const { appId: _appId, ...rest } = installed.value[1];
    expect(() => mergeAppsWithUpdates({ value: [rest] }, { value: [] })).toThrow(
      /fields: name, publisher, version, state, appType\)$/,
    );
  });

  it("rejects unexpected shapes", () => {
    expect(() => mergeAppsWithUpdates({ apps: [] }, { value: [] })).toThrow(BcAdminError);
    expect(() =>
      mergeAppsWithUpdates(
        { value: [{ ...installed.value[1], appId: "not-a-guid" }] },
        { value: [] },
      ),
    ).toThrow(BcAdminError);
  });
});

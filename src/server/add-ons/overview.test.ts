import { describe, expect, it } from "vitest";
import { summarizeAddOn, type InstalledAddOnApp } from "./overview";

const base = {
  environmentType: "Sandbox",
  environmentStatus: "Active",
  detailsLastSyncAt: null,
  tenantName: "T",
  availableVersion: null,
};

function row(
  environmentId: string,
  customerName: string,
  appId: string,
  version: string,
  extra: Partial<InstalledAddOnApp> = {},
): InstalledAddOnApp {
  return {
    ...base,
    environmentId,
    environmentName: environmentId,
    customerName,
    appId,
    version,
    ...extra,
  };
}

const apps = [
  { appId: "dc", name: "Document Capture" },
  { appId: "core", name: "Core" },
  { appId: "fr", name: "French e-Invoicing" },
];

describe("summarizeAddOn", () => {
  const overview = summarizeAddOn(apps, [
    row("b-sandbox", "Beta", "dc", "26.3.0.0"),
    row("b-prod", "Beta", "dc", "27.1.0.0", {
      environmentType: "Production",
      availableVersion: "27.2.0.0",
    }),
    row("b-prod", "Beta", "core", "27.1.0.0", { environmentType: "Production" }),
    row("a-prod", "alfa", "dc", "27.1.0.0", { environmentType: "Production" }),
  ]);

  it("counts environments, production and updates", () => {
    expect(overview).toMatchObject({
      environmentCount: 3,
      productionCount: 2,
      withUpdateCount: 1,
    });
  });

  it("counts versions per app, newest first", () => {
    expect(overview.apps[0]).toEqual({
      appId: "dc",
      name: "Document Capture",
      versions: [
        { version: "27.1.0.0", count: 2 },
        { version: "26.3.0.0", count: 1 },
      ],
      updates: [{ version: "27.2.0.0", count: 1 }],
    });
    expect(overview.apps[2]).toMatchObject({ appId: "fr", versions: [], updates: [] });
  });

  it("lists environments per customer, production first, with the version per app", () => {
    expect(overview.environments.map((env) => env.id)).toEqual(["a-prod", "b-prod", "b-sandbox"]);
    expect(overview.environments[1]).toMatchObject({
      hasUpdate: true,
      apps: {
        dc: { version: "27.1.0.0", availableVersion: "27.2.0.0" },
        core: { version: "27.1.0.0", availableVersion: null },
      },
    });
    expect(overview.environments[2].apps.core).toBeUndefined();
  });
});

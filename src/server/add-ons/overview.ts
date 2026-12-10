import { compareVersions, VERSION_PATTERN } from "@/lib/versions";

/**
 * Overview of an add-on across environments: per app the installed versions, per
 * environment the version of every app. Pure, so it can be tested without a database.
 */

/** One installed app of the add-on in one environment, as stored by the details fetch. */
export type InstalledAddOnApp = {
  environmentId: string;
  environmentName: string;
  environmentType: string;
  environmentStatus: string | null;
  detailsLastSyncAt: Date | null;
  customerName: string;
  tenantName: string;
  appId: string;
  version: string;
  availableVersion: string | null;
};

export type VersionCount = { version: string; count: number };

export type AddOnAppSummary = {
  appId: string;
  name: string;
  /** Installed versions, newest first. */
  versions: VersionCount[];
  /** Versions offered as update, newest first. */
  updates: VersionCount[];
};

export type AddOnEnvironment = {
  id: string;
  name: string;
  type: string;
  status: string | null;
  detailsLastSyncAt: Date | null;
  customerName: string;
  tenantName: string;
  /** Per app ID of the add-on; missing when the app isn't installed there. */
  apps: Record<string, { version: string; availableVersion: string | null }>;
  hasUpdate: boolean;
};

export type AddOnOverview = {
  environmentCount: number;
  productionCount: number;
  withUpdateCount: number;
  apps: AddOnAppSummary[];
  environments: AddOnEnvironment[];
};

function newestFirst(a: VersionCount, b: VersionCount): number {
  return VERSION_PATTERN.test(a.version) && VERSION_PATTERN.test(b.version)
    ? compareVersions(b.version, a.version)
    : b.version.localeCompare(a.version);
}

function countVersions(values: string[]): VersionCount[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].map(([version, count]) => ({ version, count })).sort(newestFirst);
}

export function summarizeAddOn(
  addOnApps: { appId: string; name: string }[],
  installed: InstalledAddOnApp[],
): AddOnOverview {
  const byEnvironment = new Map<string, AddOnEnvironment>();
  for (const row of installed) {
    let env = byEnvironment.get(row.environmentId);
    if (!env) {
      env = {
        id: row.environmentId,
        name: row.environmentName,
        type: row.environmentType,
        status: row.environmentStatus,
        detailsLastSyncAt: row.detailsLastSyncAt,
        customerName: row.customerName,
        tenantName: row.tenantName,
        apps: {},
        hasUpdate: false,
      };
      byEnvironment.set(row.environmentId, env);
    }
    env.apps[row.appId] = { version: row.version, availableVersion: row.availableVersion };
    if (row.availableVersion) env.hasUpdate = true;
  }

  const environments = [...byEnvironment.values()].sort(
    (a, b) =>
      a.customerName.localeCompare(b.customerName, "nl", { sensitivity: "base" }) ||
      // Production first within a customer, as in the environment list.
      Number(a.type !== "Production") - Number(b.type !== "Production") ||
      a.name.localeCompare(b.name, "nl", { sensitivity: "base" }),
  );

  const apps = addOnApps.map((app) => {
    const rows = installed.filter((row) => row.appId === app.appId);
    return {
      appId: app.appId,
      name: app.name,
      versions: countVersions(rows.map((row) => row.version)),
      updates: countVersions(
        rows.map((row) => row.availableVersion).filter((value): value is string => !!value),
      ),
    };
  });

  return {
    environmentCount: environments.length,
    productionCount: environments.filter((env) => env.type === "Production").length,
    withUpdateCount: environments.filter((env) => env.hasUpdate).length,
    apps,
    environments,
  };
}

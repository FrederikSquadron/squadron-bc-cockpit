import { z } from "zod";
import { isMicrosoftApp, isUpdateInProgress } from "@/lib/environment-labels";
import { orderByDependencies, requiredAppIds } from "./order";

/**
 * Planning of the bulk action "App-updates uitvoeren". Pure (no server-only), so the
 * dialog can use the types and the rules are testable.
 */

/** Environments processed per request; the apps of one environment go one after the other. */
export const BULK_APP_UPDATE_BATCH = 3;

export const BULK_APP_UPDATE_SCOPES = ["all", "addOn"] as const;

export const bulkAppUpdateParametersSchema = z.object({
  scope: z.enum(BULK_APP_UPDATE_SCOPES),
  addOnId: z.guid().nullable(),
  useUpdateWindow: z.boolean(),
  excludeMicrosoft: z.boolean(),
});

export type BulkAppUpdateParameters = z.infer<typeof bulkAppUpdateParametersSchema>;

/** An installed app as stored by the details fetch. */
export type InstalledApp = {
  appId: string;
  name: string;
  publisher: string;
  version: string;
  state: string | null;
  availableVersion: string | null;
  updateRequirements: unknown;
};

export type PlannedAppUpdate = {
  appId: string;
  name: string;
  publisher: string;
  fromVersion: string;
  targetVersion: string;
  /** Apps BC installs or updates first (installOrUpdateNeededDependencies). */
  requirementCount: number;
};

export type SkippedApp = {
  appId: string;
  name: string;
  publisher: string;
  fromVersion: string;
  targetVersion: string | null;
  reason: string;
};

export type EnvironmentAppPlan =
  | { kind: "skip"; reason: string }
  | { kind: "update"; updates: PlannedAppUpdate[]; skipped: SkippedApp[] };

export type AppPlanContext = {
  status: string | null;
  /** The details were fetched successfully at least once. */
  detailsFetched: boolean;
  apps: InstalledApp[];
  /** Apps with an update the cockpit requested that hasn't finished yet. */
  openAppIds: Set<string>;
};

export type AppPlanChoice = {
  scope: "all" | "addOn";
  /** App IDs of the add-on (lowercase), for scope "addOn". */
  addOnAppIds: Set<string> | null;
  excludeMicrosoft: boolean;
  /** Limits the plan to these apps, e.g. when retrying failed ones. */
  onlyAppIds?: Set<string>;
};

const NOT_ACTIVE = "De omgeving is niet actief.";
const NO_DETAILS = "De details (apps en updates) zijn nog nooit opgehaald.";

/** What to update in one environment, in dependency order, from its stored or fresh apps. */
export function planEnvironmentAppUpdates(
  context: AppPlanContext,
  choice: AppPlanChoice,
): EnvironmentAppPlan {
  // Same rule as isDetailsSyncable (server-only).
  if (context.status !== "Active") return { kind: "skip", reason: NOT_ACTIVE };
  if (!context.detailsFetched) return { kind: "skip", reason: NO_DETAILS };

  const inScope = context.apps.filter((app) => {
    const id = app.appId.toLowerCase();
    if (choice.scope === "addOn" && !choice.addOnAppIds?.has(id)) return false;
    if (choice.excludeMicrosoft && isMicrosoftApp(app.publisher)) return false;
    if (choice.onlyAppIds && !choice.onlyAppIds.has(id)) return false;
    return true;
  });
  if (choice.scope === "addOn" && inScope.length === 0 && !choice.onlyAppIds) {
    return { kind: "skip", reason: "Geen app van de add-on geïnstalleerd." };
  }

  const withUpdate = inScope.filter((app) => app.availableVersion !== null);
  const skipped: SkippedApp[] = [];
  const updates: (PlannedAppUpdate & { requires: string[] })[] = [];
  for (const app of withUpdate) {
    const base = {
      appId: app.appId.toLowerCase(),
      name: app.name,
      publisher: app.publisher,
      fromVersion: app.version,
    };
    if (isUpdateInProgress(app.state) || context.openAppIds.has(base.appId)) {
      skipped.push({
        ...base,
        targetVersion: app.availableVersion,
        reason: "De update van deze app is al gepland of bezig.",
      });
      continue;
    }
    const requires = requiredAppIds(app.updateRequirements);
    updates.push({
      ...base,
      targetVersion: app.availableVersion!,
      requirementCount: requires.length,
      requires,
    });
  }

  if (updates.length === 0 && skipped.length === 0) {
    return {
      kind: "skip",
      reason:
        choice.scope === "addOn"
          ? "Geen updates voor de apps van de add-on."
          : "Geen app-updates beschikbaar.",
    };
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return {
    kind: "update",
    updates: orderByDependencies(updates.sort(byName)).map(({ requires: _, ...update }) => update),
    skipped: skipped.sort(byName),
  };
}

import { describe, expect, it } from "vitest";
import {
  bulkAppUpdateParametersSchema,
  planEnvironmentAppUpdates,
  type AppPlanChoice,
  type AppPlanContext,
  type InstalledApp,
} from "./bulk-app-update";

function app(appId: string, name: string, extra: Partial<InstalledApp> = {}): InstalledApp {
  return {
    appId,
    name,
    publisher: "Continia Software",
    version: "28.0.0.0",
    state: "installed",
    availableVersion: "28.1.0.0",
    updateRequirements: null,
    ...extra,
  };
}

const core = app("core", "Continia Core");
const dc = app("dc", "Continia Document Capture", {
  updateRequirements: [{ appId: "core", type: "Update" }],
});
const other = app("tf", "Tasklet WMS", { publisher: "Tasklet Factory" });
const base = app("base", "Base Application", { publisher: "Microsoft" });
const noUpdate = app("do", "Continia Document Output", { availableVersion: null });

const context = (extra: Partial<AppPlanContext> = {}): AppPlanContext => ({
  status: "Active",
  detailsFetched: true,
  apps: [dc, core, other, base, noUpdate],
  openAppIds: new Set(),
  ...extra,
});

const all: AppPlanChoice = { scope: "all", addOnAppIds: null, excludeMicrosoft: false };
const addOn: AppPlanChoice = {
  scope: "addOn",
  addOnAppIds: new Set(["core", "dc", "do"]),
  excludeMicrosoft: false,
};

describe("planEnvironmentAppUpdates", () => {
  it("skips inactive environments and environments without details", () => {
    expect(planEnvironmentAppUpdates(context({ status: "Preparing" }), all)).toMatchObject({
      kind: "skip",
      reason: "De omgeving is niet actief.",
    });
    expect(planEnvironmentAppUpdates(context({ detailsFetched: false }), all)).toMatchObject({
      kind: "skip",
    });
  });

  it("updates every app with an update, dependencies first", () => {
    const plan = planEnvironmentAppUpdates(context(), all);
    expect(plan.kind).toBe("update");
    if (plan.kind !== "update") return;
    const order = plan.updates.map((update) => update.appId);
    expect(order).toEqual(["base", "core", "dc", "tf"]);
    expect(plan.updates.find((update) => update.appId === "dc")).toMatchObject({
      fromVersion: "28.0.0.0",
      targetVersion: "28.1.0.0",
      requirementCount: 1,
    });
  });

  it("leaves out Microsoft's apps on request", () => {
    const plan = planEnvironmentAppUpdates(context(), { ...all, excludeMicrosoft: true });
    expect(plan.kind === "update" && plan.updates.map((update) => update.appId)).toEqual([
      "core",
      "dc",
      "tf",
    ]);
  });

  it("limits to the apps of the add-on", () => {
    const plan = planEnvironmentAppUpdates(context(), addOn);
    expect(plan.kind === "update" && plan.updates.map((update) => update.appId)).toEqual([
      "core",
      "dc",
    ]);
  });

  it("explains why an environment has nothing to do", () => {
    expect(planEnvironmentAppUpdates(context({ apps: [other] }), addOn)).toEqual({
      kind: "skip",
      reason: "Geen app van de add-on geïnstalleerd.",
    });
    expect(planEnvironmentAppUpdates(context({ apps: [noUpdate] }), addOn)).toEqual({
      kind: "skip",
      reason: "Geen updates voor de apps van de add-on.",
    });
    expect(planEnvironmentAppUpdates(context({ apps: [noUpdate] }), all)).toEqual({
      kind: "skip",
      reason: "Geen app-updates beschikbaar.",
    });
  });

  it("skips apps whose update is already scheduled or requested", () => {
    const plan = planEnvironmentAppUpdates(
      context({
        apps: [core, { ...dc, state: "UpdatePending" }, other],
        openAppIds: new Set(["tf"]),
      }),
      all,
    );
    expect(plan.kind).toBe("update");
    if (plan.kind !== "update") return;
    expect(plan.updates.map((update) => update.appId)).toEqual(["core"]);
    expect(plan.skipped.map((skipped) => skipped.appId)).toEqual(["dc", "tf"]);
  });

  it("limits to given apps when retrying", () => {
    const plan = planEnvironmentAppUpdates(context(), { ...all, onlyAppIds: new Set(["dc"]) });
    expect(plan.kind === "update" && plan.updates.map((update) => update.appId)).toEqual(["dc"]);
  });
});

describe("bulkAppUpdateParametersSchema", () => {
  it("tells bulk parameters from those of a run on one environment", () => {
    expect(
      bulkAppUpdateParametersSchema.safeParse({
        scope: "all",
        addOnId: null,
        useUpdateWindow: true,
        excludeMicrosoft: false,
      }).success,
    ).toBe(true);
    expect(
      bulkAppUpdateParametersSchema.safeParse({
        useUpdateWindow: true,
        installOrUpdateNeededDependencies: true,
        allowPreviewVersion: false,
      }).success,
    ).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import type { UpdateTarget } from "@/server/bc-admin/updates";
import { bulkVersionOptions, planBulkSchedule, type PlanContext } from "./bulk-schedule";

function target(values: Partial<UpdateTarget> & { targetVersion: string }): UpdateTarget {
  return {
    available: true,
    selected: false,
    type: "ga",
    updateStatus: null,
    selectedDateTime: null,
    latestSelectableDateTime: "2027-03-31T21:59:00Z",
    ignoreUpdateWindow: false,
    rolloutStatus: "active",
    expectedMonth: null,
    ...values,
  };
}

const NOW = Date.parse("2026-12-10T12:00:00Z");

function env(values: Partial<PlanContext> = {}): PlanContext {
  return {
    status: "Active",
    version: "27.2.43925.0",
    updateTargets: [
      target({
        targetVersion: "28.0",
        selected: true,
        selectedDateTime: "2026-12-20T21:00:00Z",
      }),
      target({ targetVersion: "28.1", available: false, latestSelectableDateTime: null }),
    ],
    windowStart: "22:00",
    windowTimeZone: "Romance Standard Time",
    ...values,
  };
}

describe("planBulkSchedule: keep the selected version", () => {
  const keep = { mode: "keep" as const, targetVersion: null, date: "2027-01-15" };

  it("moves the date to the window start in the window's time zone", () => {
    const plan = planBulkSchedule(env(), keep, NOW);
    expect(plan.kind).toBe("schedule");
    if (plan.kind !== "schedule") return;
    expect(plan.targetVersion).toBe("28.0");
    // 22:00 Belgian winter time.
    expect(plan.selectedDateTime?.toISOString()).toBe("2027-01-15T21:00:00.000Z");
    expect(plan.current).toEqual({
      version: "28.0",
      dateTime: new Date("2026-12-20T21:00:00Z"),
    });
  });

  it("uses each environment's own time zone", () => {
    const plan = planBulkSchedule(env({ windowTimeZone: "GMT Standard Time" }), keep, NOW);
    expect(plan.kind === "schedule" && plan.selectedDateTime?.toISOString()).toBe(
      "2027-01-15T22:00:00.000Z",
    );
  });

  it("skips without a selected version, or a selected version that isn't released", () => {
    const none = env({ updateTargets: [target({ targetVersion: "28.0" })] });
    expect(planBulkSchedule(none, keep, NOW)).toMatchObject({ kind: "skip" });
    const planned = env({
      updateTargets: [target({ targetVersion: "28.1", available: false, selected: true })],
    });
    expect(planBulkSchedule(planned, keep, NOW)).toMatchObject({
      kind: "skip",
      targetVersion: "28.1",
    });
  });

  it("skips inactive environments and environments without details", () => {
    expect(planBulkSchedule(env({ status: "SoftDeleted" }), keep, NOW).kind).toBe("skip");
    expect(planBulkSchedule(env({ updateTargets: null }), keep, NOW).kind).toBe("skip");
  });

  it("skips without an update window or with an unknown time zone", () => {
    expect(planBulkSchedule(env({ windowStart: null }), keep, NOW)).toMatchObject({
      kind: "skip",
      reason: "Er is geen updatevenster ingesteld.",
    });
    const unknown = planBulkSchedule(env({ windowTimeZone: "Mars Standard Time" }), keep, NOW);
    expect(unknown.kind === "skip" && unknown.reason).toContain("Mars Standard Time");
  });

  it("skips a moment in the past and after the latest selectable date", () => {
    expect(planBulkSchedule(env(), { ...keep, date: "2026-12-09" }, NOW).kind).toBe("skip");
    const late = planBulkSchedule(env(), { ...keep, date: "2027-04-01" }, NOW);
    expect(late.kind === "skip" && late.reason).toContain("uiterste datum");
  });

  it("skips when the update is already planned at that moment", () => {
    const plan = planBulkSchedule(env(), { ...keep, date: "2026-12-20" }, NOW);
    expect(plan).toMatchObject({ kind: "skip", reason: "Al op dit moment gepland." });
  });

  it("accepts a window start with seconds", () => {
    const plan = planBulkSchedule(env({ windowStart: "22:00:00" }), keep, NOW);
    expect(plan.kind).toBe("schedule");
  });
});

describe("planBulkSchedule: one target version", () => {
  const version = (targetVersion: string) => ({
    mode: "version" as const,
    targetVersion,
    date: "2027-01-15",
  });

  it("schedules a released version that isn't selected yet", () => {
    const envWith = env({
      updateTargets: [
        target({ targetVersion: "27.5", selected: true, selectedDateTime: "2026-12-20T21:00:00Z" }),
        target({ targetVersion: "28.0" }),
      ],
    });
    const plan = planBulkSchedule(envWith, version("28.0"), NOW);
    expect(plan).toMatchObject({ kind: "schedule", targetVersion: "28.0" });
    expect(plan.current.version).toBe("27.5");
  });

  it("only selects a version that isn't released yet, without a date", () => {
    const plan = planBulkSchedule(env(), version("28.1"), NOW);
    expect(plan).toMatchObject({ kind: "schedule", targetVersion: "28.1", selectedDateTime: null });
  });

  it("skips a version the environment doesn't offer or already runs", () => {
    expect(planBulkSchedule(env(), version("29.0"), NOW).kind).toBe("skip");
    const current = planBulkSchedule(env({ version: "28.0.1.0" }), version("28.0"), NOW);
    expect(current.kind === "skip" && current.reason).toContain("staat al op");
  });

  it("skips a preview version", () => {
    const preview = env({ updateTargets: [target({ targetVersion: "28.0", type: "preview" })] });
    expect(planBulkSchedule(preview, version("28.0"), NOW).kind).toBe("skip");
  });
});

describe("bulkVersionOptions", () => {
  it("counts per GA version where it is released or planned", () => {
    const options = bulkVersionOptions([
      env(),
      env({
        updateTargets: [target({ targetVersion: "28.1" }), target({ targetVersion: "27.5" })],
      }),
      env({ updateTargets: null }),
    ]);
    expect(options).toEqual([
      { version: "27.5", available: 1, planned: 0 },
      { version: "28.0", available: 1, planned: 0 },
      { version: "28.1", available: 1, planned: 1 },
    ]);
  });
});

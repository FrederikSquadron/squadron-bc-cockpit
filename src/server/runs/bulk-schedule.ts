import { z } from "zod";
import type { UpdateTarget } from "@/server/bc-admin/updates";
import { formatDateTime } from "@/lib/format";
import { windowsToIana } from "@/lib/time-zones";
import { zonedToUtc } from "@/lib/time";
import { compareVersions, VERSION_PATTERN } from "@/lib/versions";
import { isGaTarget } from "./schedule";

/** Environments scheduled per call, in parallel (three API calls each). */
export const BULK_SCHEDULE_BATCH = 5;
/** Most environments in one bulk run. */
export const MAX_BULK_ENVIRONMENTS = 100;

/**
 * "keep": keep each environment's selected target version and only move the date.
 * "version": select one target version for every environment.
 */
export const BULK_SCHEDULE_MODES = ["keep", "version"] as const;
export type BulkScheduleMode = (typeof BULK_SCHEDULE_MODES)[number];

/** The choices of a bulk "BC-update plannen" run, stored as its parameters. */
export const bulkScheduleParametersSchema = z.object({
  mode: z.enum(BULK_SCHEDULE_MODES),
  /** Required for mode "version". */
  targetVersion: z.string().min(1).max(30).nullable(),
  /** Calendar date ("YYYY-MM-DD"); the hour is each environment's update window start. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type BulkScheduleParameters = z.infer<typeof bulkScheduleParametersSchema>;

/** What the planner needs to know about one environment. */
export type PlanContext = {
  status: string | null;
  /** Current BC version of the environment. */
  version: string | null;
  /** null: details never fetched. */
  updateTargets: UpdateTarget[] | null;
  /** "HH:mm" in the window's time zone. */
  windowStart: string | null;
  /** Windows time zone ID, e.g. "Romance Standard Time". */
  windowTimeZone: string | null;
};

export type CurrentUpdate = { version: string | null; dateTime: Date | null };

export type PlannedSchedule =
  | {
      kind: "schedule";
      targetVersion: string;
      /** null: a version that isn't released yet is only selected, without a date. */
      selectedDateTime: Date | null;
      current: CurrentUpdate;
    }
  | { kind: "skip"; reason: string; targetVersion: string | null; current: CurrentUpdate };

/** "22:00" or "22:00:00" → "22:00"; anything else → null. */
function windowStartTime(value: string | null): string | null {
  const match = value ? /^([01]\d|2[0-3]):([0-5]\d)(:\d{2})?$/.exec(value.trim()) : null;
  return match ? `${match[1]}:${match[2]}` : null;
}

/**
 * Decides, for one environment, what a bulk "BC-update plannen" run does: select which
 * version on which instant, or skip it with a reason. Used for the preview, when starting
 * the run, and again on fresh data just before scheduling.
 */
export function planBulkSchedule(
  env: PlanContext,
  parameters: BulkScheduleParameters,
  now: number,
): PlannedSchedule {
  const targets = env.updateTargets;
  const selected = targets?.find((target) => target.selected) ?? null;
  const current: CurrentUpdate = {
    version: selected?.targetVersion ?? null,
    dateTime: selected?.selectedDateTime ? new Date(selected.selectedDateTime) : null,
  };
  const skip = (reason: string, targetVersion: string | null = null): PlannedSchedule => ({
    kind: "skip",
    reason,
    targetVersion,
    current,
  });

  if (env.status !== "Active") return skip("De omgeving is niet actief.");
  if (!targets) return skip("De details (update-informatie) zijn nog niet opgehaald.");

  let target: UpdateTarget;
  if (parameters.mode === "keep") {
    if (!selected) return skip("Er is geen doelversie gekozen.");
    const version = selected.targetVersion;
    if (!isGaTarget(selected)) return skip(`Versie ${version} is geen GA-versie.`, version);
    if (!selected.available) {
      return skip(
        `Versie ${version} is nog niet uitgebracht: een datum kiezen kan pas daarna.`,
        version,
      );
    }
    target = selected;
  } else {
    const version = parameters.targetVersion;
    if (!version) return skip("Er is geen doelversie gekozen.");
    if (
      env.version &&
      VERSION_PATTERN.test(env.version) &&
      VERSION_PATTERN.test(version) &&
      compareVersions(env.version, version) >= 0
    ) {
      return skip(`De omgeving staat al op ${env.version}.`, version);
    }
    const offered = targets.find(
      (candidate) => candidate.targetVersion === version && isGaTarget(candidate),
    );
    if (!offered)
      return skip(`Versie ${version} wordt niet aangeboden voor deze omgeving.`, version);
    if (!offered.available) {
      if (offered.selected) {
        return skip(
          `Versie ${version} is al gekozen; een datum kiezen kan pas als ze uitgebracht is.`,
          version,
        );
      }
      return { kind: "schedule", targetVersion: version, selectedDateTime: null, current };
    }
    target = offered;
  }

  const version = target.targetVersion;
  const start = windowStartTime(env.windowStart);
  if (!start) return skip("Er is geen updatevenster ingesteld.", version);
  const timeZone = windowsToIana(env.windowTimeZone);
  if (!timeZone) {
    return skip(
      env.windowTimeZone
        ? `De tijdzone van het updatevenster (${env.windowTimeZone}) is niet gekend in de cockpit.`
        : "Het updatevenster heeft geen tijdzone.",
      version,
    );
  }
  const selectedDateTime = zonedToUtc(parameters.date, start, timeZone);
  if (!selectedDateTime) return skip("Ongeldige datum.", version);
  if (selectedDateTime.getTime() <= now) {
    return skip(
      `Het begin van het updatevenster op die dag (${formatDateTime(selectedDateTime)}) is al voorbij.`,
      version,
    );
  }
  const latest = target.latestSelectableDateTime
    ? Date.parse(target.latestSelectableDateTime)
    : NaN;
  if (!Number.isNaN(latest) && selectedDateTime.getTime() > latest) {
    return skip(
      `Valt na de uiterste datum voor versie ${version} (${formatDateTime(new Date(latest))}).`,
      version,
    );
  }
  if (
    target.selected &&
    target.selectedDateTime &&
    Date.parse(target.selectedDateTime) === selectedDateTime.getTime()
  ) {
    return skip("Al op dit moment gepland.", version);
  }
  return { kind: "schedule", targetVersion: version, selectedDateTime, current };
}

export type VersionOption = {
  version: string;
  /** Environments where the version is released (a date can be chosen). */
  available: number;
  /** Environments where it is planned (only the version can be selected). */
  planned: number;
};

/** GA target versions offered by at least one of the environments, lowest first. */
export function bulkVersionOptions(envs: Pick<PlanContext, "updateTargets">[]): VersionOption[] {
  const byVersion = new Map<string, VersionOption>();
  for (const env of envs) {
    for (const target of env.updateTargets ?? []) {
      if (!isGaTarget(target)) continue;
      const option = byVersion.get(target.targetVersion) ?? {
        version: target.targetVersion,
        available: 0,
        planned: 0,
      };
      if (target.available) option.available += 1;
      else option.planned += 1;
      byVersion.set(target.targetVersion, option);
    }
  }
  return [...byVersion.values()].sort((a, b) =>
    VERSION_PATTERN.test(a.version) && VERSION_PATTERN.test(b.version)
      ? compareVersions(a.version, b.version)
      : a.version.localeCompare(b.version),
  );
}

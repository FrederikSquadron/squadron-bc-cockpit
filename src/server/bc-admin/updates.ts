import "server-only";
import { z } from "zod";
import { compareVersions, VERSION_PATTERN } from "@/lib/versions";
import type { TokenAcquirer } from "@/server/auth/tokens";
import { BcAdminError, bcAdminGet, bcAdminSend, environmentPath } from "./client";

/**
 * "Get environment update information" (Admin Center API v2.29, manage updates).
 * Fields are parsed leniently: the live API turned out to differ from the docs for apps.
 */
const targetVersionSchema = z.object({
  targetVersion: z.string().min(1),
  available: z.boolean().nullish(),
  selected: z.boolean().nullish(),
  targetVersionType: z.string().nullish(),
  scheduleDetails: z
    .object({
      updateStatus: z.string().nullish(),
      latestSelectableDateTime: z.string().nullish(),
      selectedDateTime: z.string().nullish(),
      ignoreUpdateWindow: z.boolean().nullish(),
      rolloutStatus: z.string().nullish(),
    })
    .nullish(),
  expectedAvailability: z
    .object({ month: z.number().int().min(1).max(12), year: z.number().int() })
    .nullish(),
});

/** "Get update settings": the update window, or null when none is set. */
const updateSettingsSchema = z
  .object({
    preferredStartTime: z.string().nullish(),
    preferredEndTime: z.string().nullish(),
    timeZoneId: z.string().nullish(),
  })
  .nullable();

/** One target version of an environment update; dates as ISO strings (stored as JSON). */
export type UpdateTarget = {
  targetVersion: string;
  /** Released by Microsoft (false: planned version). */
  available: boolean;
  /** Selected as the environment's next update. */
  selected: boolean;
  /** "GA", "Preview" or "EarlyAccessPreview". */
  type: string | null;
  updateStatus: string | null;
  selectedDateTime: string | null;
  latestSelectableDateTime: string | null;
  ignoreUpdateWindow: boolean | null;
  rolloutStatus: string | null;
  /** Expected release month of a planned version, "YYYY-MM". */
  expectedMonth: string | null;
};

export type EnvironmentUpdateInfo = {
  targets: UpdateTarget[];
  /** The selected target version, if any. */
  next: UpdateTarget | null;
  /** Highest released target version. */
  latestAvailableVersion: string | null;
};

export type UpdateWindow = {
  /** "HH:mm" in the environment's time zone. */
  start: string | null;
  end: string | null;
  /** Windows time zone ID, e.g. "Romance Standard Time". */
  timeZoneId: string | null;
};

function unexpected(message: string): BcAdminError {
  return new BcAdminError(200, "UnexpectedResponse", message);
}

function isoOrNull(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

export function parseUpdatesResponse(body: unknown): EnvironmentUpdateInfo {
  const list = z.object({ value: z.array(z.unknown()) }).safeParse(body);
  if (!list.success) throw unexpected("Updates: response has no 'value' array");

  const targets = list.data.value.map((raw, index): UpdateTarget => {
    const parsed = targetVersionSchema.safeParse(raw);
    if (!parsed.success) {
      throw unexpected(
        `Update target ${index} has an unexpected shape: ${parsed.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; ")}`,
      );
    }
    const item = parsed.data;
    const schedule = item.scheduleDetails;
    const expected = item.expectedAvailability;
    return {
      targetVersion: item.targetVersion,
      available: item.available === true,
      selected: item.selected === true,
      type: item.targetVersionType ?? null,
      updateStatus: schedule?.updateStatus ?? null,
      selectedDateTime: isoOrNull(schedule?.selectedDateTime),
      latestSelectableDateTime: isoOrNull(schedule?.latestSelectableDateTime),
      ignoreUpdateWindow: schedule?.ignoreUpdateWindow ?? null,
      rolloutStatus: schedule?.rolloutStatus ?? null,
      expectedMonth: expected
        ? `${expected.year}-${String(expected.month).padStart(2, "0")}`
        : null,
    };
  });

  const byVersion = (a: UpdateTarget, b: UpdateTarget) =>
    VERSION_PATTERN.test(a.targetVersion) && VERSION_PATTERN.test(b.targetVersion)
      ? compareVersions(a.targetVersion, b.targetVersion)
      : a.targetVersion.localeCompare(b.targetVersion);
  targets.sort(byVersion);

  const released = targets.filter((target) => target.available);
  return {
    targets,
    next: targets.find((target) => target.selected) ?? null,
    latestAvailableVersion: released.at(-1)?.targetVersion ?? null,
  };
}

export function parseUpdateSettings(body: unknown): UpdateWindow | null {
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) throw unexpected("Update settings have an unexpected shape");
  if (!parsed.data) return null;
  const { preferredStartTime, preferredEndTime, timeZoneId } = parsed.data;
  if (!preferredStartTime && !preferredEndTime) return null;
  return {
    start: preferredStartTime ?? null,
    end: preferredEndTime ?? null,
    timeZoneId: timeZoneId ?? null,
  };
}

export type EnvironmentUpdates = {
  info: EnvironmentUpdateInfo;
  window: UpdateWindow | null;
  raw: { updates: unknown; settings: unknown };
};

/** Update information and update window of an environment. Two API calls. */
export async function getEnvironmentUpdates(
  entraTenantId: string,
  environmentName: string,
  getToken?: TokenAcquirer,
): Promise<EnvironmentUpdates> {
  const [updates, settings] = await Promise.all([
    bcAdminGet<unknown>(environmentPath(environmentName, "/updates"), entraTenantId, getToken),
    bcAdminGet<unknown>(
      environmentPath(environmentName, "/settings/upgrade"),
      entraTenantId,
      getToken,
    ),
  ]);
  return {
    info: parseUpdatesResponse(updates),
    window: parseUpdateSettings(settings),
    raw: { updates, settings },
  };
}

/**
 * Body of "Select target version for next environment update". A released version gets a
 * date (UTC) and the update-window choice; a planned version can only be selected.
 */
export function scheduleUpdateBody(
  schedule: { selectedDateTime: Date; ignoreUpdateWindow: boolean } | null,
) {
  if (!schedule) return { selected: true };
  return {
    selected: true,
    scheduleDetails: {
      selectedDateTime: schedule.selectedDateTime.toISOString(),
      ignoreUpdateWindow: schedule.ignoreUpdateWindow,
    },
  };
}

/**
 * "Put update settings" with the time zone variant (API v2.13+): start and end in the
 * given Windows time zone. Never sent together with preferredStartTimeUtc/EndTimeUtc:
 * that variant resets the time zone to the country's default.
 */
export async function setEnvironmentUpdateWindow(
  entraTenantId: string,
  environmentName: string,
  window: { start: string; end: string; timeZoneId: string },
  getToken?: TokenAcquirer,
): Promise<void> {
  await bcAdminSend<unknown>(
    "PUT",
    environmentPath(environmentName, "/settings/upgrade"),
    entraTenantId,
    {
      preferredStartTime: window.start,
      preferredEndTime: window.end,
      timeZoneId: window.timeZoneId,
    },
    getToken,
  );
}

export type TimeZoneOption = {
  /** Windows time zone ID, the value BC accepts as timeZoneId. */
  id: string;
  /** e.g. "(UTC+01:00) Brussels, Copenhagen, Madrid, Paris". */
  displayName: string;
};

const timeZonesSchema = z.object({
  value: z.array(z.object({ id: z.string().min(1), displayName: z.string().nullish() })),
});

export function parseTimeZones(body: unknown): TimeZoneOption[] {
  const parsed = timeZonesSchema.safeParse(body);
  if (!parsed.success) throw unexpected("Time zones: response has an unexpected shape");
  return parsed.data.value.map((zone) => ({
    id: zone.id,
    displayName: zone.displayName || zone.id,
  }));
}

/** "Get time zones": the time zones allowed for update windows (not per environment). */
export async function listUpdateTimeZones(
  entraTenantId: string,
  getToken?: TokenAcquirer,
): Promise<TimeZoneOption[]> {
  return parseTimeZones(
    await bcAdminGet<unknown>("/applications/settings/timezones", entraTenantId, getToken),
  );
}

/** Selects the target version (and date) of the environment's next BC update. */
export async function scheduleEnvironmentUpdate(
  entraTenantId: string,
  environmentName: string,
  targetVersion: string,
  schedule: { selectedDateTime: Date; ignoreUpdateWindow: boolean } | null,
  getToken?: TokenAcquirer,
): Promise<void> {
  await bcAdminSend<unknown>(
    "PATCH",
    environmentPath(environmentName, `/updates/${encodeURIComponent(targetVersion)}`),
    entraTenantId,
    scheduleUpdateBody(schedule),
    getToken,
  );
}

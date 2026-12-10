import type { UpdateTarget } from "@/server/bc-admin/updates";
import { brusselsToUtc } from "@/lib/time";
import { formatDateTime } from "@/lib/format";

export type ScheduleInput = {
  targetVersion: string;
  /** Belgian date and time, required for a released version. */
  date?: string;
  time?: string;
  ignoreUpdateWindow: boolean;
};

export type ValidatedSchedule =
  | {
      ok: true;
      target: UpdateTarget;
      /** null for a planned (not yet released) version: only the version is selected. */
      schedule: { selectedDateTime: Date; ignoreUpdateWindow: boolean } | null;
    }
  | { ok: false; message: string };

/** Only GA versions are offered: previews are out of scope (and sandbox-only in BC). */
export function isGaTarget(target: UpdateTarget): boolean {
  return target.type === null || target.type.toLowerCase() === "ga";
}

/**
 * Checks a requested BC update against the stored update information, so the server
 * never sends a version or date the environment doesn't offer.
 */
export function validateSchedule(
  targets: UpdateTarget[],
  input: ScheduleInput,
  now: number,
): ValidatedSchedule {
  const target = targets.find((t) => t.targetVersion === input.targetVersion);
  if (!target || !isGaTarget(target)) {
    return { ok: false, message: "Deze doelversie wordt niet aangeboden voor deze omgeving." };
  }
  if (!target.available) return { ok: true, target, schedule: null };

  const selectedDateTime = brusselsToUtc(input.date ?? "", input.time ?? "");
  if (!selectedDateTime) return { ok: false, message: "Kies een geldige datum en een uur." };
  if (selectedDateTime.getTime() <= now) {
    return { ok: false, message: "Kies een moment in de toekomst." };
  }
  const latest = target.latestSelectableDateTime
    ? Date.parse(target.latestSelectableDateTime)
    : NaN;
  if (!Number.isNaN(latest) && selectedDateTime.getTime() > latest) {
    return {
      ok: false,
      message: `Deze versie kan ten laatste gepland worden tegen ${formatDateTime(new Date(latest))}.`,
    };
  }
  return {
    ok: true,
    target,
    schedule: { selectedDateTime, ignoreUpdateWindow: input.ignoreUpdateWindow },
  };
}

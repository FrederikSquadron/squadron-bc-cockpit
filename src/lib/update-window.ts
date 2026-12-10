/**
 * Update window rules shared by the dialog and the server. The Business Central admin
 * center requires a window of at least 6 hours; it may run past midnight.
 */
export const MIN_WINDOW_HOURS = 6;

/** Window BC uses when none is set: 20:00 – 06:00 local time. */
export const DEFAULT_WINDOW = { start: "20:00", end: "06:00" } as const;

/** Time zone proposed when an environment has none: Belgian time. */
export const DEFAULT_TIME_ZONE = "Romance Standard Time";

/** Half-hour steps; other minutes aren't documented as allowed, so we don't offer them. */
const WINDOW_TIME_PATTERN = /^([01]\d|2[0-3]):(00|30)$/;

export const WINDOW_TIMES: string[] = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, "0");
  return `${hours}:${index % 2 === 0 ? "00" : "30"}`;
});

export function isWindowTime(value: string): boolean {
  return WINDOW_TIME_PATTERN.test(value);
}

function minutes(time: string): number {
  const [hours, mins] = time.split(":").map(Number);
  return hours * 60 + mins;
}

/** Length of the window in minutes; an end before the start means the next day. */
export function windowDurationMinutes(start: string, end: string): number {
  return (minutes(end) - minutes(start) + 24 * 60) % (24 * 60);
}

export type WindowInput = { start: string; end: string; timeZoneId: string };

/** Dutch message when the window can't be set, else null. */
export function validateUpdateWindow(input: WindowInput): string | null {
  if (!isWindowTime(input.start) || !isWindowTime(input.end)) {
    return "Kies een begin- en einduur op het hele of halve uur.";
  }
  if (input.timeZoneId.trim() === "") return "Kies een tijdzone.";
  if (input.start === input.end) return "Begin en einde mogen niet gelijk zijn.";
  if (windowDurationMinutes(input.start, input.end) < MIN_WINDOW_HOURS * 60) {
    return `Het venster moet minstens ${MIN_WINDOW_HOURS} uur zijn.`;
  }
  return null;
}

/** "6 uur" or "7,5 uur". */
export function formatDuration(totalMinutes: number): string {
  const hours = totalMinutes / 60;
  return `${Number.isInteger(hours) ? hours : hours.toFixed(1).replace(".", ",")} uur`;
}

/** "22:00 – 04:00 (Romance Standard Time)", or null when no window is set. */
export function formatUpdateWindow(
  start: string | null,
  end: string | null,
  timeZoneId: string | null,
): string | null {
  if (!start && !end) return null;
  const zone = timeZoneId ? ` (${timeZoneId})` : "";
  return `${start ?? "?"} – ${end ?? "?"}${zone}`;
}

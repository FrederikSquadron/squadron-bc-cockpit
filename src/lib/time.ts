export const APP_TIME_ZONE = "Europe/Brussels";

const partsFormats = new Map<string, Intl.DateTimeFormat>();

function partsFormat(timeZone: string): Intl.DateTimeFormat {
  let format = partsFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    partsFormats.set(timeZone, format);
  }
  return format;
}

/** Date ("YYYY-MM-DD") and time ("HH:mm") of an instant in an IANA time zone. */
export function toZonedParts(value: Date, timeZone: string): { date: string; time: string } {
  const parts = Object.fromEntries(
    partsFormat(timeZone)
      .formatToParts(value)
      .map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** Date ("YYYY-MM-DD") and time ("HH:mm") of an instant in Belgian time. */
export function toBrusselsParts(value: Date): { date: string; time: string } {
  return toZonedParts(value, APP_TIME_ZONE);
}

/** Minutes a time zone is ahead of UTC at an instant (Brussels: 60 in winter, 120 in summer). */
function offsetMinutes(instant: number, timeZone: string): number {
  const { date, time } = toZonedParts(new Date(instant), timeZone);
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  return Math.round((asUtc - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/**
 * The instant of a wall-clock date and time in an IANA time zone, or null for invalid
 * input. A time skipped by the switch to summer time resolves to the hour after.
 */
export function zonedToUtc(date: string, time: string, timeZone: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(wall) || !new Date(wall).toISOString().startsWith(date)) return null;
  // Apply the offset, then correct once in case the offset differs at the result.
  let instant = wall - offsetMinutes(wall, timeZone) * 60_000;
  instant = wall - offsetMinutes(instant, timeZone) * 60_000;
  return new Date(instant);
}

/** The instant of a Belgian wall-clock date and time, or null for invalid input. */
export function brusselsToUtc(date: string, time: string): Date | null {
  return zonedToUtc(date, time, APP_TIME_ZONE);
}

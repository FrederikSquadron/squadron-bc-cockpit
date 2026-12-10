export const APP_TIME_ZONE = "Europe/Brussels";

const partsFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Date ("YYYY-MM-DD") and time ("HH:mm") of an instant in Belgian time. */
export function toBrusselsParts(value: Date): { date: string; time: string } {
  const parts = Object.fromEntries(
    partsFormat.formatToParts(value).map((part) => [part.type, part.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    time: `${parts.hour}:${parts.minute}`,
  };
}

/** Minutes Belgian time is ahead of UTC at an instant (60 in winter, 120 in summer). */
function brusselsOffsetMinutes(instant: number): number {
  const { date, time } = toBrusselsParts(new Date(instant));
  const asUtc = Date.parse(`${date}T${time}:00Z`);
  return Math.round((asUtc - Math.floor(instant / 60_000) * 60_000) / 60_000);
}

/**
 * The instant of a Belgian wall-clock date and time, or null for invalid input.
 * A time skipped by the switch to summer time resolves to the hour after.
 */
export function brusselsToUtc(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (Number.isNaN(wall) || !new Date(wall).toISOString().startsWith(date)) return null;
  // Apply the offset, then correct once in case the offset differs at the result.
  let instant = wall - brusselsOffsetMinutes(wall) * 60_000;
  instant = wall - brusselsOffsetMinutes(instant) * 60_000;
  return new Date(instant);
}

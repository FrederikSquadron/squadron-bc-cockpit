const dateTimeFormat = new Intl.DateTimeFormat("nl-BE", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Brussels",
});

/** Formats a timestamp for display in Belgian time. */
export function formatDateTime(value: Date): string {
  return dateTimeFormat.format(value);
}

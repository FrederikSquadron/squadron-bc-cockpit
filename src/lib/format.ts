const dateTimeFormat = new Intl.DateTimeFormat("nl-BE", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Europe/Brussels",
});

/** Formats a timestamp for display in Belgian time. */
export function formatDateTime(value: Date): string {
  return dateTimeFormat.format(value);
}

const dateFormat = new Intl.DateTimeFormat("nl-BE", {
  dateStyle: "short",
  timeZone: "Europe/Brussels",
});

/** Formats a timestamp as a date in Belgian time. */
export function formatDate(value: Date): string {
  return dateFormat.format(value);
}

const monthFormat = new Intl.DateTimeFormat("nl-BE", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** Formats "YYYY-MM" as e.g. "januari 2027"; other values are returned as they are. */
export function formatMonth(value: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  return monthFormat.format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
}

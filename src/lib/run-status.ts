/** Environments whose app-update statuses are checked per request. */
export const RUN_STATUS_BATCH = 5;

/** Result of checking the open app updates of one environment of a run. */
export type EnvironmentStatusRefresh = {
  environmentId: string;
  label: string;
  checked: number;
  finished: number;
  succeeded: number;
  failed: number;
  /** Set when the environment could not be checked at all. */
  error: string | null;
};

/** "18 gecontroleerd, 12 afgerond (11 gelukt, 1 mislukt)." plus environments that failed. */
export function summarizeStatusRefresh(results: EnvironmentStatusRefresh[]): string {
  const sum = (key: "checked" | "finished" | "succeeded" | "failed") =>
    results.reduce((total, result) => total + result[key], 0);
  const checked = sum("checked");
  const finished = sum("finished");
  const succeeded = sum("succeeded");
  const failed = sum("failed");
  const cancelled = finished - succeeded - failed;
  const errors = results.filter((result) => result.error !== null).length;

  const parts: string[] = [];
  if (checked === 0) {
    parts.push("Geen status opgehaald.");
  } else {
    const details = [
      succeeded > 0 && `${succeeded} gelukt`,
      failed > 0 && `${failed} mislukt`,
      cancelled > 0 && `${cancelled} geannuleerd`,
    ].filter(Boolean);
    parts.push(
      `${checked} gecontroleerd, ${finished} afgerond${details.length > 0 ? ` (${details.join(", ")})` : ""}.`,
    );
  }
  if (errors > 0) {
    parts.push(
      errors === 1
        ? "1 omgeving kon niet gecontroleerd worden."
        : `${errors} omgevingen konden niet gecontroleerd worden.`,
    );
  }
  return parts.join(" ");
}

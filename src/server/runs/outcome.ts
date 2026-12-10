import { describeSyncError, type SyncFailure } from "@/server/environments/errors";
import type { RunItemStatus } from "@/server/db/schema";

/**
 * Item status for a BC app operation status. "scheduled" and "running" mean BC accepted
 * the request; the final result follows later (followed up in a later step).
 */
export function itemStatusForOperation(status: string | null): RunItemStatus {
  switch (status?.toLowerCase()) {
    case "succeeded":
      return "succeeded";
    case "failed":
      return "failed";
    // A cancelled update was a choice, not an error.
    case "canceled":
    case "cancelled":
    case "skipped":
      return "skipped";
    default:
      return "requested";
  }
}

const OPERATION_STATUS_LABELS: Record<string, string> = {
  scheduled: "gepland",
  running: "bezig",
  succeeded: "gelukt",
  failed: "mislukt",
  canceled: "geannuleerd",
  skipped: "overgeslagen",
};

export function operationStatusLabel(status: string | null): string {
  return status ? (OPERATION_STATUS_LABELS[status.toLowerCase()] ?? status) : "—";
}

/**
 * Line shown after BC accepted an app update. BC answers "scheduled" for both choices:
 * with "immediately" the update waits in BC's queue until it starts.
 */
export function requestedMessage(status: string | null, useUpdateWindow: boolean): string {
  switch (status?.toLowerCase()) {
    case "running":
      return "Gestart.";
    case "succeeded":
      return "Gelukt.";
    case "scheduled":
      return useUpdateWindow
        ? "Gepland in het updatevenster."
        : "Aangevraagd: BC start de update zo snel mogelijk (nu nog in de wachtrij).";
    default:
      return `Aangevraagd (${operationStatusLabel(status)}).`;
  }
}

/** Dutch explanation of a failed write action; BC's own message is shown next to it. */
export function describeActionError(code: string): string {
  // Update window errors ("Put update settings"); codes as "HTTP_<status>/<apiCode>".
  const apiCode = code.split("/")[1]?.toLowerCase();
  if (apiCode === "invalidrange") {
    return "Het updatevenster is te kort: Business Central vraagt minstens 6 uur.";
  }
  if (apiCode === "scheduledupgradeconstraintviolation") {
    return "Het nieuwe updatevenster botst met de geplande BC-update (bijvoorbeeld een update vandaag met een venster dat al voorbij is). Plan de update eerst op een andere datum.";
  }
  if (code.startsWith("HTTP_401") || code.startsWith("HTTP_403")) {
    return "Business Central weigert deze actie. Controleer je GDAP-rol voor deze klant (Dynamics 365 Business Central Administrator) en, voor apps, de permissieset EXTEND. MGT. - ADMIN in de omgeving.";
  }
  if (code.startsWith("HTTP_409")) {
    return "Er loopt al een bewerking die hiermee in conflict is (HTTP 409).";
  }
  if (code.startsWith("HTTP_400") || code.startsWith("HTTP_422")) {
    return "Business Central weigert de aanvraag.";
  }
  if (code === "network") {
    return "De Admin Center API was niet bereikbaar. Controleer in het beheercentrum of de actie toch gestart is voor je opnieuw probeert.";
  }
  if (code.startsWith("HTTP_5")) {
    return "De Admin Center API gaf een serverfout. Controleer in het beheercentrum of de actie toch gestart is voor je opnieuw probeert.";
  }
  const { kind, summary } = describeSyncError(code);
  return kind === "other" ? "Onbekende fout bij het uitvoeren van de actie." : summary;
}

/** One line for the user: explanation, BC's message and the code. */
export function actionErrorMessage(failure: SyncFailure): string {
  const detail = failure.message ? ` ${failure.message}` : "";
  return `${describeActionError(failure.code)}${detail} (${failure.code})`;
}

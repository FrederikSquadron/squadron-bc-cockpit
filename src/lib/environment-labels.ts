/** Dutch labels for the environment status values documented for the Admin Center API. */
const STATUS_LABELS: Record<string, string> = {
  Active: "Actief",
  NotReady: "Niet klaar",
  Preparing: "Wordt voorbereid",
  Upgrading: "Wordt bijgewerkt",
  Removing: "Wordt verwijderd",
  CreatingFailed: "Aanmaken mislukt",
  RemovingFailed: "Verwijderen mislukt",
  SoftDeleting: "Wordt verwijderd (herstelbaar)",
  SoftDeletingFailed: "Verwijderen mislukt",
  SoftDeleted: "Verwijderd (herstelbaar)",
  Recovering: "Wordt hersteld",
  RecoveringFailed: "Herstellen mislukt",
};

const TYPE_LABELS: Record<string, string> = { Production: "Productie", Sandbox: "Sandbox" };

/** Unknown values are shown as returned by the API. */
export function statusLabel(status: string | null): string {
  return status ? (STATUS_LABELS[status] ?? status) : "—";
}

export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type;
}

/**
 * The ring is the release channel an environment gets its versions from:
 * "Production" for general releases, "Preview" for early preview versions.
 */
const RING_LABELS: Record<string, string> = {
  Production: "Productie (algemene releases)",
  Preview: "Preview (vroege versies)",
};

export function ringLabel(ring: string | null): string {
  return ring ? (RING_LABELS[ring] ?? ring) : "—";
}

export function statusClass(status: string | null): string {
  if (status === "Active") return "bg-green-50 text-green-800";
  if (status?.endsWith("Failed")) return "bg-red-50 text-red-800";
  return "bg-zinc-100 text-zinc-700";
}

/** Only link to http(s) URLs from API data. */
export function safeExternalUrl(url: string | null): string | null {
  return url?.startsWith("https://") ? url : null;
}

const APP_TYPE_LABELS: Record<string, string> = { global: "Global", tenant: "PTE", dev: "Dev" };

// Lower-case keys: the live API returns "installed" and "updatePending" where the docs
// write "Installed" and "UpdatePending".
const APP_STATE_LABELS: Record<string, string> = {
  installed: "Geïnstalleerd",
  updatepending: "Update gepland",
  updating: "Wordt bijgewerkt",
};

/** An update of the app is scheduled (and can be cancelled). */
export function isUpdatePending(state: string | null): boolean {
  return state?.toLowerCase() === "updatepending";
}

/** An update is scheduled or running: don't request another one. */
export function isUpdateInProgress(state: string | null): boolean {
  return isUpdatePending(state) || state?.toLowerCase() === "updating";
}

export type AppStatusDisplay = { label: string; tone: "plain" | "scheduled" | "running" };

/**
 * One status for an app, combining its state with the last known status of an update
 * the cockpit started (`operationStatus`), which is more current while BC works on it.
 */
export function appStatusDisplay(
  state: string | null,
  operationStatus: string | null,
): AppStatusDisplay {
  const operation = operationStatus?.toLowerCase();
  if (operation === "running" || state?.toLowerCase() === "updating") {
    return { label: "Wordt bijgewerkt", tone: "running" };
  }
  if (operation === "scheduled" || isUpdatePending(state)) {
    return { label: "Update gepland", tone: "scheduled" };
  }
  return { label: appStateLabel(state), tone: "plain" };
}

/** The app's last update attempt failed. */
export function lastUpdateFailed(result: string | null): boolean {
  return result?.toLowerCase() === "failed";
}

export function appTypeLabel(type: string | null): string {
  return type ? (APP_TYPE_LABELS[type] ?? type) : "—";
}

export function appStateLabel(state: string | null): string {
  return state ? (APP_STATE_LABELS[state.toLowerCase()] ?? state) : "—";
}

/** Apps published by Microsoft (Base Application, System Application, ...). */
export function isMicrosoftApp(publisher: string): boolean {
  return publisher.trim().toLowerCase() === "microsoft";
}

const UPDATE_STATUS_LABELS: Record<string, string> = {
  scheduled: "Gepland",
  running: "Bezig",
  succeeded: "Gelukt",
  failed: "Mislukt",
  canceled: "Geannuleerd",
  skipped: "Overgeslagen",
};

/** Status of the selected BC update (case-insensitive; unknown values as returned). */
export function updateStatusLabel(status: string | null): string {
  return status ? (UPDATE_STATUS_LABELS[status.toLowerCase()] ?? status) : "—";
}

// Keys in lower case: the live API returns e.g. "active" and "ga" where the docs write
// "Active" and "GA".
const ROLLOUT_STATUS_LABELS: Record<string, string> = {
  active: "Actief",
  undermaintenance: "In onderhoud",
  postponed: "Uitgesteld",
};

/** Microsoft's rollout status of a target version. */
export function rolloutStatusLabel(status: string | null): string {
  return status ? (ROLLOUT_STATUS_LABELS[status.toLowerCase()] ?? status) : "—";
}

const TARGET_TYPE_LABELS: Record<string, string> = {
  ga: "GA",
  preview: "Preview",
  earlyaccesspreview: "Early access preview",
};

/** Kind of target version: GA (general availability), Preview or EarlyAccessPreview. */
export function targetTypeLabel(type: string | null): string {
  return type ? (TARGET_TYPE_LABELS[type.toLowerCase()] ?? type) : "—";
}

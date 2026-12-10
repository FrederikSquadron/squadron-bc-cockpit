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

export function statusClass(status: string | null): string {
  if (status === "Active") return "bg-green-50 text-green-800";
  if (status?.endsWith("Failed")) return "bg-red-50 text-red-800";
  return "bg-zinc-100 text-zinc-700";
}

/** Only link to http(s) URLs from API data. */
export function safeExternalUrl(url: string | null): string | null {
  return url?.startsWith("https://") ? url : null;
}

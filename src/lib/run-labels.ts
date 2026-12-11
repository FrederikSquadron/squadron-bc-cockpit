import type { RunAction, RunItemStatus } from "@/server/db/schema";
import { formatDate, formatDateTime } from "./format";
import { formatUpdateWindow } from "./update-window";

export const ACTION_LABELS: Record<RunAction, string> = {
  app_update: "App bijwerken",
  app_update_cancel: "Geplande app-update annuleren",
  bc_update_schedule: "BC-update plannen",
  update_window_set: "Updatevenster instellen",
};

export const ITEM_STATUS: Record<RunItemStatus, { label: string; className: string }> = {
  pending: { label: "wachtend", className: "bg-zinc-100 text-zinc-700" },
  processing: { label: "bezig", className: "bg-zinc-100 text-zinc-700" },
  requested: { label: "aangevraagd", className: "bg-sky-50 text-sky-900" },
  succeeded: { label: "gelukt", className: "bg-green-50 text-green-800" },
  failed: { label: "mislukt", className: "bg-red-50 text-red-800" },
  skipped: { label: "overgeslagen", className: "bg-zinc-100 text-zinc-700" },
};

/** Title of a run: the action, or the bulk action it was started as. */
export function runTitle(action: RunAction, parameters: unknown): string {
  const p = (parameters ?? {}) as Record<string, unknown>;
  if (action === "app_update" && (p.scope === "all" || p.scope === "addOn")) {
    return "App-updates uitvoeren";
  }
  return ACTION_LABELS[action];
}

/** "15/01/2027" for a calendar date "2027-01-15"; other values as they are. */
export function formatCalendarDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? formatDate(new Date(`${value}T12:00:00Z`)) : value;
}

/** Short description of the choices made when a run was started. */
export function describeRunParameters(action: RunAction, parameters: unknown): string | null {
  const p = (parameters ?? {}) as Record<string, unknown>;
  if (action === "app_update") {
    const timing = p.useUpdateWindow === false ? "Meteen uitvoeren" : "In het updatevenster";
    if (p.scope !== "all" && p.scope !== "addOn") return timing;
    const scope =
      p.scope === "addOn"
        ? `Add-on ${typeof p.addOnName === "string" ? p.addOnName : "?"}`
        : "Alle beschikbare AppSource-updates";
    const microsoft = p.excludeMicrosoft === true ? ", zonder Microsoft-apps" : "";
    return `${scope}${microsoft} · ${timing.toLowerCase()}`;
  }
  if (action === "update_window_set") {
    return formatUpdateWindow(
      typeof p.start === "string" ? p.start : null,
      typeof p.end === "string" ? p.end : null,
      typeof p.timeZoneId === "string" ? p.timeZoneId : null,
    );
  }
  if (action !== "bc_update_schedule") return null;
  if (p.mode === "keep" || p.mode === "version") {
    const date = typeof p.date === "string" ? formatCalendarDate(p.date) : "?";
    const version =
      p.mode === "keep" ? "Huidige doelversie behouden" : `Naar ${String(p.targetVersion)}`;
    return `${version} · ${date}, begin van het updatevenster`;
  }
  if (typeof p.selectedDateTime === "string") {
    const when = formatDateTime(new Date(p.selectedDateTime));
    return p.ignoreUpdateWindow === true ? `${when}, ook buiten het updatevenster` : when;
  }
  return "Versie kiezen, datum door Microsoft";
}

/** "28.0 · 15/01/27 22:00", "28.0" or "—". */
export function versionAndDate(version: string | null, dateTime: Date | null): string {
  if (!version) return "—";
  return dateTime ? `${version} · ${formatDateTime(dateTime)}` : version;
}

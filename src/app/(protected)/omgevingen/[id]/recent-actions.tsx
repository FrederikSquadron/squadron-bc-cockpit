import Link from "next/link";
import { Card } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { RunAction, RunItemStatus } from "@/server/db/schema";
import { describeActionError, operationStatusLabel } from "@/server/runs/outcome";
import type { RecentAction } from "@/server/runs/service";
import { RefreshStatusButton } from "./refresh-status-button";

const ACTION_LABELS: Record<RunAction, string> = {
  app_update: "App bijwerken",
  app_update_cancel: "Geplande app-update annuleren",
  bc_update_schedule: "BC-update plannen",
};

const STATUS: Record<RunItemStatus, { label: string; className: string }> = {
  pending: { label: "wachtend", className: "bg-zinc-100 text-zinc-700" },
  processing: { label: "bezig", className: "bg-zinc-100 text-zinc-700" },
  requested: { label: "aangevraagd", className: "bg-sky-50 text-sky-900" },
  succeeded: { label: "gelukt", className: "bg-green-50 text-green-800" },
  failed: { label: "mislukt", className: "bg-red-50 text-red-800" },
  skipped: { label: "overgeslagen", className: "bg-zinc-100 text-zinc-700" },
};

function subject(action: RecentAction): string {
  if (action.action === "bc_update_schedule") {
    const parameters = action.parameters as { selectedDateTime?: string | null };
    const when = parameters.selectedDateTime
      ? ` op ${formatDateTime(new Date(parameters.selectedDateTime))}`
      : " (datum door Microsoft)";
    return `Naar ${action.targetVersion ?? "?"}${when}`;
  }
  const versions =
    action.action === "app_update" && action.fromVersion && action.targetVersion
      ? ` ${action.fromVersion} → ${action.targetVersion}`
      : "";
  return `${action.appName ?? "?"}${versions}`;
}

function when(action: RecentAction): string | null {
  if (action.action !== "app_update") return null;
  const parameters = action.parameters as { useUpdateWindow?: boolean };
  return parameters.useUpdateWindow === false ? "meteen" : "in updatevenster";
}

/** The latest actions the cockpit started on this environment. */
export function RecentActions({
  actions,
  total,
  showAll,
  pagePath,
  environmentId,
}: {
  actions: RecentAction[];
  /** All logged actions on this environment. */
  total: number;
  /** "?acties=alle": the full list instead of the latest ones. */
  showAll: boolean;
  /** Path of the environment page, e.g. "/omgevingen/<id>". */
  pagePath: string;
  /** Set when status follow-up is possible (active environment). */
  environmentId: string | null;
}) {
  const hasOpen = actions.some(
    (action) => action.action === "app_update" && action.status === "requested",
  );
  const first = actions[0];
  return (
    // Anchor, so "show all" lands back at this card.
    <div id="recente-acties" className="scroll-mt-4">
      <Card
        title={showAll ? "Alle acties" : "Recente acties"}
        actions={
          environmentId && hasOpen ? (
            <RefreshStatusButton environmentId={environmentId} />
          ) : undefined
        }
      >
        {actions.length === 0 ? (
          <p className="text-sm text-zinc-600">Nog geen acties vanuit de cockpit.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="py-2 pr-4 font-medium">Wanneer</th>
                  <th className="py-2 pr-4 font-medium">Door</th>
                  <th className="py-2 pr-4 font-medium">Actie</th>
                  <th className="py-2 pr-4 font-medium">Onderwerp</th>
                  <th className="py-2 font-medium">Resultaat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {actions.map((action) => {
                  const status = STATUS[action.status];
                  const timing = when(action);
                  return (
                    <tr key={action.id} className="align-top">
                      <td className="py-2 pr-4 whitespace-nowrap text-zinc-600">
                        {formatDateTime(action.startedAt)}
                      </td>
                      <td className="py-2 pr-4">{action.startedByName}</td>
                      <td className="py-2 pr-4">
                        {ACTION_LABELS[action.action]}
                        {timing && <span className="block text-xs text-zinc-500">{timing}</span>}
                      </td>
                      <td className="py-2 pr-4">{subject(action)}</td>
                      <td className="py-2">
                        {/* Stacked: status, then BC's status, then any error. */}
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`rounded px-1.5 py-0.5 text-xs whitespace-nowrap ${status.className}`}
                          >
                            {status.label}
                          </span>
                          {action.operationStatus && (
                            <span className="text-xs whitespace-nowrap text-zinc-500">
                              BC: {operationStatusLabel(action.operationStatus)}
                            </span>
                          )}
                          {action.status === "failed" && action.errorCode && (
                            <span className="max-w-md text-xs text-red-700">
                              {describeActionError(action.errorCode)} {action.errorMessage} (
                              {action.errorCode})
                            </span>
                          )}
                          {action.status === "skipped" && action.errorMessage && (
                            <span className="max-w-md text-xs text-zinc-500">
                              {action.errorMessage}
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {total > 0 && first && (
          <p className="mt-3 flex flex-wrap gap-3 text-xs text-zinc-500">
            <span>
              {actions.length} van {total} {total === 1 ? "actie" : "acties"} getoond.
            </span>
            {!showAll && total > actions.length && (
              <Link
                href={`${pagePath}?acties=alle#recente-acties`}
                className="text-zinc-900 hover:underline"
              >
                Alle acties tonen
              </Link>
            )}
            {showAll && (
              <Link href={`${pagePath}#recente-acties`} className="text-zinc-900 hover:underline">
                Alleen de recente tonen
              </Link>
            )}
          </p>
        )}
      </Card>
    </div>
  );
}

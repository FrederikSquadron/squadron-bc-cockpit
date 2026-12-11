import Link from "next/link";
import { Suspense } from "react";
import { formatDateTime } from "@/lib/format";
import { describeRunParameters, runTitle } from "@/lib/run-labels";
import { requireUser } from "@/server/auth/session";
import { listRuns, RUN_LIST_LIMIT, type RunSummary } from "@/server/runs/history";
import { RefreshRunStatusButton } from "./refresh-run-status-button";
import { StatusCounts } from "./status-counts";

export default function ActionsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Acties</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Acties laden…</p>}>
        <RunList />
      </Suspense>
    </div>
  );
}

function subject(run: RunSummary): string {
  if (run.environmentCount === 0) return "—";
  if (run.environmentCount > 1) return `${run.environmentCount} omgevingen`;
  return `${run.customerName} / ${run.environmentName}`;
}

async function RunList() {
  await requireUser();
  const runs = await listRuns();
  if (runs.length === 0) {
    return <p className="text-sm text-zinc-600">Nog geen acties vanuit de cockpit.</p>;
  }
  // Open app updates over every run; the button checks them all, not only those listed.
  const openAppUpdates = runs
    .filter((run) => run.action === "app_update")
    .reduce((total, run) => total + run.counts.requested, 0);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-600">
          Alle acties die vanuit de cockpit gestart zijn, de nieuwste eerst
          {runs.length === RUN_LIST_LIMIT ? ` (de laatste ${RUN_LIST_LIMIT})` : ""}.
        </p>
        <RefreshRunStatusButton runId={null} open={openAppUpdates} />
      </div>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
            <tr>
              <th className="px-3 py-2 font-medium">Gestart</th>
              <th className="px-3 py-2 font-medium">Actie</th>
              <th className="px-3 py-2 font-medium">Omgeving</th>
              <th className="px-3 py-2 font-medium">Door</th>
              <th className="px-3 py-2 font-medium">Resultaat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {runs.map((run) => {
              const parameters = describeRunParameters(run.action, run.parameters);
              return (
                <tr key={run.id} className="align-top hover:bg-zinc-50">
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Link href={`/acties/${run.id}`} className="hover:underline">
                      {formatDateTime(run.startedAt)}
                    </Link>
                  </td>
                  <td className="px-3 py-2">
                    <Link href={`/acties/${run.id}`} className="font-medium hover:underline">
                      {runTitle(run.action, run.parameters)}
                    </Link>
                    {run.retryOfRunId && (
                      <span className="ml-1 text-xs text-zinc-500">(nieuwe poging)</span>
                    )}
                    {parameters && (
                      <span className="block text-xs text-zinc-500">{parameters}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {subject(run)}
                    {run.appName && (
                      <span className="block text-xs text-zinc-500">{run.appName}</span>
                    )}
                  </td>
                  <td className="px-3 py-2">{run.startedByName}</td>
                  <td className="px-3 py-2">
                    <StatusCounts counts={run.counts} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

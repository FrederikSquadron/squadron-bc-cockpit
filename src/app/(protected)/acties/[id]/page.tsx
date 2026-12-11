import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { standPerEnvironment, type EnvironmentStand } from "@/lib/run-stand";
import { describeRunParameters, ITEM_STATUS, runTitle, versionAndDate } from "@/lib/run-labels";
import { requireUser } from "@/server/auth/session";
import type { BulkRunItem } from "@/server/db/schema";
import { bulkRunKind } from "@/server/runs/bulk-kind";
import { getRun } from "@/server/runs/history";
import { describeActionError, operationStatusLabel } from "@/server/runs/outcome";
import { Fact } from "../../omgevingen/[id]/fact";
import { StatusCounts } from "../status-counts";
import { RefreshRunStatusButton } from "../refresh-run-status-button";
import { ContinueRunButton, RetryRunButton } from "./run-buttons";

export default function RunPage({ params }: PageProps<"/acties/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/acties" className="text-sm text-zinc-600 hover:underline">
        ← Alle acties
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Run laden…</p>}>
        <RunDetails params={params} />
      </Suspense>
    </div>
  );
}

async function RunDetails({ params }: Pick<PageProps<"/acties/[id]">, "params">) {
  await requireUser();
  const { id } = await params;
  const detail = await getRun(id);
  if (!detail) notFound();
  const { run, items, counts, retries } = detail;

  const bulkKind = bulkRunKind(run);
  const isApp = run.action === "app_update" || run.action === "app_update_cancel";
  const failedItems = items.filter((item) => item.status === "failed" && item.environmentId);
  // Several app items can belong to one environment: count environments.
  const failedProduction = new Set(
    failedItems
      .filter((item) => item.environmentType === "Production")
      .map((item) => item.environmentId),
  ).size;
  const parameters = describeRunParameters(run.action, run.parameters);
  // App updates BC accepted but that haven't finished: their status can be checked.
  const openOperations =
    run.action === "app_update"
      ? items.filter((item) => item.status === "requested" && item.operationId).length
      : 0;
  const stand = isApp ? standPerEnvironment(items) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{runTitle(run.action, run.parameters)}</h1>
        {parameters && <p className="mt-1 text-zinc-600">{parameters}</p>}
      </div>

      <Card>
        <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Gestart door">{run.startedByName}</Fact>
          <Fact label="Gestart op">{formatDateTime(run.startedAt)}</Fact>
          <Fact label="Afgerond">
            {run.completedAt ? formatDateTime(run.completedAt) : "Niet afgerond"}
          </Fact>
          <Fact label="Resultaat">
            <StatusCounts counts={counts} />
          </Fact>
        </dl>
        {(run.retryOfRunId || retries.length > 0) && (
          <div className="mt-4 space-y-1 border-t border-zinc-100 pt-4 text-sm">
            {run.retryOfRunId && (
              <p>
                Nieuwe poging voor wat mislukte in{" "}
                <Link href={`/acties/${run.retryOfRunId}`} className="underline">
                  deze run
                </Link>
                .
              </p>
            )}
            {retries.map((retry) => (
              <p key={retry.id}>
                Opnieuw geprobeerd op{" "}
                <Link href={`/acties/${retry.id}`} className="underline">
                  {formatDateTime(retry.startedAt)}
                </Link>{" "}
                door {retry.startedByName}.
              </p>
            ))}
          </div>
        )}
        {/* Always mounted: a dialog or message stays after its count drops to 0. */}
        {(bulkKind || run.action === "app_update") && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-4 empty:hidden">
            {bulkKind && (
              <>
                <RetryRunButton
                  runId={run.id}
                  kind={bulkKind}
                  failed={failedItems.length}
                  production={failedProduction}
                />
                <ContinueRunButton runId={run.id} kind={bulkKind} pending={counts.pending} />
              </>
            )}
            {run.action === "app_update" && (
              <RefreshRunStatusButton runId={run.id} open={openOperations} />
            )}
          </div>
        )}
      </Card>

      {stand.length > 1 && <StandCard stand={stand} />}

      <Card title={items.length === 1 ? "1 item" : `${items.length} items`}>
        {items.length === 0 ? (
          <p className="text-sm text-zinc-600">Deze run heeft geen items.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="py-2 pr-4 font-medium">Klant / omgeving</th>
                  {isApp && <th className="py-2 pr-4 font-medium">App</th>}
                  <th className="py-2 pr-4 font-medium">Van</th>
                  <th className="py-2 pr-4 font-medium">Naar</th>
                  <th className="py-2 font-medium">Resultaat</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {items.map((item) => (
                  <ItemRow key={item.id} item={item} isApp={isApp} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

/** Per environment how its app items stand, e.g. "2 gelukt, 1 aangevraagd". */
function StandCard({ stand }: { stand: EnvironmentStand[] }) {
  return (
    <Card title={`Per omgeving (${stand.length})`}>
      <ul className="divide-y divide-zinc-100 text-sm">
        {stand.map((env) => (
          <li key={env.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>
              {env.customerName} /{" "}
              {env.environmentId ? (
                <Link
                  href={`/omgevingen/${env.environmentId}`}
                  className="font-medium hover:underline"
                >
                  {env.environmentName}
                </Link>
              ) : (
                <span className="font-medium">{env.environmentName}</span>
              )}
              {env.type === "Production" && (
                <span className="ml-1 text-xs text-zinc-500">(productie)</span>
              )}
            </span>
            <StatusCounts counts={env.counts} />
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ItemRow({ item, isApp }: { item: BulkRunItem; isApp: boolean }) {
  const status = ITEM_STATUS[item.status];
  return (
    <tr className="align-top">
      <td className="py-2 pr-4">
        {item.customerName}
        {item.tenantName !== item.customerName && (
          <span className="text-zinc-500"> · {item.tenantName}</span>
        )}
        <span className="block">
          {item.environmentId ? (
            <Link
              href={`/omgevingen/${item.environmentId}`}
              className="font-medium hover:underline"
            >
              {item.environmentName}
            </Link>
          ) : (
            <span className="font-medium">{item.environmentName}</span>
          )}
          {item.environmentType === "Production" && (
            <span className="ml-1 text-xs text-zinc-500">(productie)</span>
          )}
        </span>
      </td>
      {isApp && <td className="py-2 pr-4">{item.appName ?? "—"}</td>}
      <td className="py-2 pr-4 whitespace-nowrap">{fromText(item, isApp)}</td>
      <td className="py-2 pr-4 whitespace-nowrap">{targetText(item, isApp)}</td>
      <td className="py-2">
        <div className="flex flex-col items-start gap-1">
          <span className={`rounded px-1.5 py-0.5 text-xs whitespace-nowrap ${status.className}`}>
            {status.label}
          </span>
          {item.operationStatus && (
            <span className="text-xs whitespace-nowrap text-zinc-500">
              BC: {operationStatusLabel(item.operationStatus)}
            </span>
          )}
          {item.status === "failed" && item.errorCode && (
            <span className="max-w-md text-xs text-red-700">
              {describeActionError(item.errorCode)} {item.errorMessage} ({item.errorCode})
            </span>
          )}
          {item.status !== "failed" && item.errorMessage && (
            <span className="max-w-md text-xs text-zinc-500">{item.errorMessage}</span>
          )}
        </div>
      </td>
    </tr>
  );
}

/** "Van" column: app version, BC version and date, or update window. */
function fromText(item: BulkRunItem, isApp: boolean): string {
  if (item.fromWindow || item.targetWindow) return item.fromWindow ?? "Niet ingesteld";
  return isApp ? (item.fromVersion ?? "—") : versionAndDate(item.fromVersion, item.fromDateTime);
}

/** "Naar" column, like fromText. */
function targetText(item: BulkRunItem, isApp: boolean): string {
  if (item.targetWindow) return item.targetWindow;
  if (isApp) return item.targetVersion ?? "—";
  return item.targetVersion && !item.targetDateTime && item.status === "succeeded"
    ? `${item.targetVersion} (datum volgt)`
    : versionAndDate(item.targetVersion, item.targetDateTime);
}

"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { BulkAppUpdateParameters } from "@/server/runs/bulk-app-update";
import type { AppPreviewRow, BulkAppUpdatePreview } from "@/server/runs/bulk-app-updates";
import { previewBulkAppUpdatesAction, startBulkAppUpdatesAction } from "../acties/actions";
import { RunProgress, useBulkRunner } from "../acties/bulk-runner";

/** Requests the available app updates of several environments at once, with a preview. */
export function BulkAppUpdateDialog({
  environmentIds,
  initialAddOnId,
  onClose,
}: {
  environmentIds: string[];
  /** Preselects "only the apps of one add-on" (from the add-on filter of the list). */
  initialAddOnId: string | null;
  onClose: () => void;
}) {
  const router = useRouter();
  const ids = environmentIds.join(",");
  const [scope, setScope] = useState<"all" | "addOn">(initialAddOnId ? "addOn" : "all");
  const [addOnId, setAddOnId] = useState(initialAddOnId ?? "");
  const [useUpdateWindow, setUseUpdateWindow] = useState(true);
  const [excludeMicrosoft, setExcludeMicrosoft] = useState(false);
  const [confirmProduction, setConfirmProduction] = useState(false);
  const [preview, setPreview] = useState<BulkAppUpdatePreview | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { state, execute } = useBulkRunner();
  const addOnSelectId = useId();

  const complete = scope === "all" || addOnId !== "";
  const parameters: BulkAppUpdateParameters | null = complete
    ? { scope, addOnId: scope === "addOn" ? addOnId : null, useUpdateWindow, excludeMicrosoft }
    : null;

  useEffect(() => {
    let cancelled = false;
    // Timing doesn't change the plan; leave it out so switching it doesn't reload.
    const requested = complete
      ? {
          scope,
          addOnId: scope === "addOn" ? addOnId : null,
          useUpdateWindow: true,
          excludeMicrosoft,
        }
      : null;
    previewBulkAppUpdatesAction(ids.split(","), requested)
      .then((result) => {
        if (cancelled) return;
        setPreview(result);
        setPreviewFailed(false);
      })
      .catch(() => {
        if (!cancelled) setPreviewFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ids, scope, addOnId, excludeMicrosoft, complete]);

  const rows = preview?.rows ?? [];
  const withUpdates = rows.filter(
    (row) => row.plan?.kind === "update" && row.plan.updates.length > 0,
  );
  const appCount = withUpdates.reduce(
    (sum, row) => sum + (row.plan?.kind === "update" ? row.plan.updates.length : 0),
    0,
  );
  const skippedEnvironments = rows.filter((row) => row.plan && !withUpdates.includes(row)).length;
  const production = withUpdates.filter((row) => row.type === "Production").length;
  const canStart = parameters !== null && appCount > 0 && (production === 0 || confirmProduction);

  async function start() {
    if (!parameters) return;
    setError(null);
    const message = await execute(() =>
      startBulkAppUpdatesAction({
        ...parameters,
        environmentIds: ids.split(","),
        confirmProduction,
      }),
    );
    if (message) setError(message);
    else router.refresh();
  }

  const phase = state.phase;
  return (
    <Modal
      title="App-updates uitvoeren"
      size="lg"
      onClose={onClose}
      busy={phase === "running"}
      footer={
        phase === "idle" ? (
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Annuleren
            </Button>
            <Button type="button" disabled={!canStart} onClick={start}>
              {appCount === 1 ? "1 app-update aanvragen" : `${appCount} app-updates aanvragen`}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            disabled={phase === "running"}
            onClick={onClose}
          >
            Sluiten
          </Button>
        )
      }
    >
      {phase === "idle" ? (
        <>
          <div className="grid gap-6 md:grid-cols-2">
            <fieldset className="space-y-2">
              <legend className="mb-1 font-medium">Welke apps</legend>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="bulk-app-scope"
                  className="mt-0.5"
                  checked={scope === "all"}
                  onChange={() => setScope("all")}
                />
                <span>Alle beschikbare AppSource-updates</span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="bulk-app-scope"
                  className="mt-0.5"
                  checked={scope === "addOn"}
                  onChange={() => setScope("addOn")}
                />
                <span>Alleen de apps van één add-on</span>
              </label>
              {scope === "addOn" && (
                <div className="ml-6">
                  <label htmlFor={addOnSelectId} className="sr-only">
                    Add-on
                  </label>
                  <select
                    id={addOnSelectId}
                    value={addOnId}
                    onChange={(event) => setAddOnId(event.target.value)}
                    className="rounded-md border border-zinc-300 bg-white px-3 py-1.5"
                  >
                    <option value="">Kies een add-on…</option>
                    {(preview?.addOns ?? []).map((addOn) => (
                      <option key={addOn.id} value={addOn.id}>
                        {addOn.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <label className="flex items-start gap-2 pt-1">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={excludeMicrosoft}
                  onChange={(event) => setExcludeMicrosoft(event.target.checked)}
                />
                <span>Zonder Microsoft-apps</span>
              </label>
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-1 font-medium">Wanneer</legend>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="bulk-app-when"
                  className="mt-0.5"
                  checked={useUpdateWindow}
                  onChange={() => setUseUpdateWindow(true)}
                />
                <span>
                  In het updatevenster van elke omgeving{" "}
                  <span className="text-zinc-500">(aanbevolen)</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="bulk-app-when"
                  className="mt-0.5"
                  checked={!useUpdateWindow}
                  onChange={() => setUseUpdateWindow(false)}
                />
                <span>
                  Meteen uitvoeren{" "}
                  <span className="text-zinc-500">
                    (gebruikers kunnen gevraagd worden opnieuw aan te melden)
                  </span>
                </span>
              </label>
              {!useUpdateWindow && production > 0 && (
                <p className="rounded-md bg-amber-50 p-2 text-amber-900">
                  Er zitten productieomgevingen bij: de updates starten daar ook meteen, tijdens de
                  werkuren.
                </p>
              )}
            </fieldset>
          </div>

          <p className="text-xs text-zinc-500">
            Elke omgeving wordt vlak voor het aanvragen opnieuw opgehaald; is er intussen een
            nieuwere versie, dan wordt die genomen. Vereiste apps installeert of werkt BC mee bij.
          </p>

          {previewFailed && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">
              Het voorbeeld kon niet geladen worden.
            </p>
          )}
          {preview && (
            <>
              {parameters && (
                <p className="text-zinc-700">
                  {appCount === 1 ? "1 app-update" : `${appCount} app-updates`} in{" "}
                  {withUpdates.length === 1 ? "1 omgeving" : `${withUpdates.length} omgevingen`}
                  {production > 0 && ` (${production} productie)`}
                  {skippedEnvironments > 0 &&
                    `, ${skippedEnvironments === 1 ? "1 omgeving" : `${skippedEnvironments} omgevingen`} zonder iets bij te werken`}
                  .
                </p>
              )}
              <PreviewTable rows={rows} />
            </>
          )}

          {production > 0 && (
            <ProductionConfirm
              checked={confirmProduction}
              onChange={setConfirmProduction}
              count={production}
            />
          )}
          {error && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">
              {error}
            </p>
          )}
        </>
      ) : (
        <>
          <RunProgress state={state} />
          {phase === "done" && (
            <p className="text-xs text-zinc-500">
              Aangevraagde updates lopen verder in Business Central. De apps en hun status staan bij
              elke omgeving; vernieuw de details om de laatste stand te zien.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}

function PreviewTable({ rows }: { rows: AppPreviewRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-zinc-200">
      <table className="w-full text-left">
        <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
          <tr>
            <th className="px-3 py-2 font-medium">Klant / omgeving</th>
            <th className="px-3 py-2 font-medium">Apps</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row) => (
            <tr key={row.environmentId} className="align-top">
              <td className="px-3 py-2">
                <span className="block text-xs text-zinc-500">
                  {row.customerName}
                  {row.tenantName !== row.customerName && ` · ${row.tenantName}`}
                </span>
                <span className="font-medium">{row.environmentName}</span>
                {row.type === "Production" && (
                  <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900">
                    productie
                  </span>
                )}
                <span className="block text-xs text-zinc-500">
                  {row.detailsLastSyncAt
                    ? `Details van ${formatDateTime(new Date(row.detailsLastSyncAt))}`
                    : "Details nooit opgehaald"}
                </span>
              </td>
              <td className="px-3 py-2">
                <PlanCell row={row} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PlanCell({ row }: { row: AppPreviewRow }) {
  const plan = row.plan;
  if (!plan) return <span className="text-zinc-400">—</span>;
  if (plan.kind === "skip") return <SkipText reason={plan.reason} />;
  return (
    <ul className="space-y-1">
      {plan.updates.map((update) => (
        <li key={update.appId}>
          <span className="font-medium">{update.name}</span>{" "}
          <span className="whitespace-nowrap text-zinc-600">
            {update.fromVersion} → {update.targetVersion}
          </span>
          {update.requirementCount > 0 && (
            <span className="text-xs text-zinc-500">
              {" "}
              +{" "}
              {update.requirementCount === 1
                ? "1 vereiste app"
                : `${update.requirementCount} vereiste apps`}
            </span>
          )}
        </li>
      ))}
      {plan.skipped.map((skipped) => (
        <li key={skipped.appId} className="text-zinc-500">
          <span className="font-medium">{skipped.name}</span>: overgeslagen. {skipped.reason}
        </li>
      ))}
    </ul>
  );
}

function SkipText({ reason }: { reason: string }) {
  return (
    <span className="text-zinc-500">
      <span className="block text-xs font-medium tracking-wide uppercase">Overgeslagen</span>
      {reason}
    </span>
  );
}

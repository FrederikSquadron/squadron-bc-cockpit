"use client";

import { useMemo, useState } from "react";
import { Button, Input } from "@/components/ui";
import {
  appStatusDisplay,
  appTypeLabel,
  isMicrosoftApp,
  isUpdateInProgress,
  isUpdatePending,
  lastUpdateFailed,
} from "@/lib/environment-labels";
import { AppUpdateDialog, type ActionEnvironment, type UpdatableApp } from "./app-update-dialog";
import { CancelUpdateButton } from "./cancel-update-button";

export type AppRow = {
  appId: string;
  name: string;
  publisher: string;
  version: string;
  appType: string | null;
  state: string | null;
  lastUpdateAttemptResult: string | null;
  availableVersion: string | null;
  /** Number of apps to install or update first. */
  requirementCount: number;
  /** Names of the add-ons the app belongs to. */
  addOns: string[];
};

const STATUS_TONES = {
  plain: "",
  scheduled: "rounded bg-sky-50 px-1.5 py-0.5 text-xs text-sky-900",
  running: "rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900",
} as const;

/** Last known BC status of an open operation the cockpit started for this app, if any. */
function openOperation(app: AppRow, open: Record<string, string> | undefined): string | null {
  return open?.[app.appId.toLowerCase()] ?? null;
}

/** An update can be requested unless one is already scheduled or running. */
function canUpdate(
  app: AppRow,
  open: Record<string, string> | undefined,
): app is AppRow & { availableVersion: string } {
  return (
    app.availableVersion !== null &&
    !isUpdateInProgress(app.state) &&
    openOperation(app, open) === null
  );
}

/**
 * Apps of one environment, filtered in the browser (a few hundred rows at most).
 * With `actions`, updates can be requested and scheduled updates cancelled.
 */
export function AppsTable({
  apps,
  initialOnlyUpdates,
  actions,
}: {
  apps: AppRow[];
  initialOnlyUpdates: boolean;
  actions: {
    environment: ActionEnvironment;
    batchSize: number;
    /** Open operations the cockpit started, per lower-case app ID. */
    openOperations: Record<string, string>;
  } | null;
}) {
  const [dialogApps, setDialogApps] = useState<UpdatableApp[] | null>(null);
  const [showMicrosoft, setShowMicrosoft] = useState(false);
  const [onlyUpdates, setOnlyUpdates] = useState(initialOnlyUpdates);
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");

  const types = useMemo(
    () =>
      [...new Set(apps.map((app) => app.appType).filter((t): t is string => Boolean(t)))].sort(),
    [apps],
  );
  const microsoftCount = apps.filter((app) => isMicrosoftApp(app.publisher)).length;
  const term = search.trim().toLowerCase();
  const visible = apps.filter(
    (app) =>
      (showMicrosoft || !isMicrosoftApp(app.publisher)) &&
      (!onlyUpdates || app.availableVersion !== null) &&
      (!type || app.appType === type) &&
      (!term ||
        app.name.toLowerCase().includes(term) ||
        app.publisher.toLowerCase().includes(term) ||
        app.addOns.some((addOn) => addOn.toLowerCase().includes(term))),
  );

  // "All updates" covers every app with an update, also those hidden by the filters.
  const open = actions?.openOperations;
  const updatable: UpdatableApp[] = apps.filter((app) => canUpdate(app, open));

  return (
    <div className="space-y-3">
      {actions && updatable.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>
            {updatable.length === 1
              ? "1 app heeft een update die je kan aanvragen."
              : `${updatable.length} apps hebben een update die je kan aanvragen.`}
          </span>
          <Button type="button" onClick={() => setDialogApps(updatable)}>
            Alle updates uitvoeren ({updatable.length})
          </Button>
        </div>
      )}
      {actions && dialogApps && (
        <AppUpdateDialog
          environment={actions.environment}
          apps={dialogApps}
          batchSize={actions.batchSize}
          onClose={() => setDialogApps(null)}
        />
      )}
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Zoek op naam, uitgever of add-on"
          aria-label="Zoek op naam, uitgever of add-on"
          className="max-w-xs"
        />
        <label className="flex items-center gap-2">
          <span className="text-zinc-600">Type</span>
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
          >
            <option value="">Alle</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {appTypeLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={onlyUpdates}
            onChange={(event) => setOnlyUpdates(event.target.checked)}
          />
          Alleen met update
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={showMicrosoft}
            onChange={(event) => setShowMicrosoft(event.target.checked)}
          />
          Microsoft-apps tonen ({microsoftCount})
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-zinc-600">Geen apps voor deze filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-600">
              <tr>
                <th className="py-2 pr-4 font-medium">Naam</th>
                <th className="py-2 pr-4 font-medium">Uitgever</th>
                <th className="py-2 pr-4 font-medium">Versie</th>
                <th className="py-2 pr-4 font-medium">Type</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 font-medium">Beschikbare update</th>
                {actions && <th className="py-2 font-medium" aria-label="Acties" />}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {visible.map((app) => (
                <tr key={app.appId}>
                  <td className="py-2 pr-4">
                    <span className="font-medium">{app.name}</span>
                    {/* Own line under the name, so the labels always start on the left. */}
                    {app.addOns.length > 0 && (
                      <span className="mt-1 flex flex-wrap gap-1">
                        {app.addOns.map((addOn) => (
                          <span
                            key={addOn}
                            className="rounded bg-violet-50 px-1.5 py-0.5 text-xs whitespace-nowrap text-violet-900"
                          >
                            {addOn}
                          </span>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 text-zinc-600">{app.publisher}</td>
                  <td className="py-2 pr-4 font-mono text-xs">{app.version}</td>
                  <td className="py-2 pr-4">{appTypeLabel(app.appType)}</td>
                  <td className="py-2 pr-4 whitespace-nowrap">
                    <AppStatus app={app} operationStatus={openOperation(app, open)} />
                  </td>
                  <td className="py-2 pr-4">
                    {app.availableVersion ? (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-xs text-amber-900">
                        {app.availableVersion}
                      </span>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                    {app.requirementCount > 0 && (
                      <span className="mt-0.5 block text-xs text-zinc-500">
                        + {app.requirementCount}{" "}
                        {app.requirementCount === 1 ? "vereiste app" : "vereiste apps"}
                      </span>
                    )}
                  </td>
                  {actions && (
                    <td className="py-2 text-right whitespace-nowrap">
                      {canUpdate(app, open) && (
                        <button
                          type="button"
                          onClick={() => setDialogApps([app])}
                          className="text-xs font-medium text-zinc-900 hover:underline"
                        >
                          Bijwerken
                        </button>
                      )}
                      {(isUpdatePending(app.state) ||
                        openOperation(app, open)?.toLowerCase() === "scheduled") && (
                        <CancelUpdateButton
                          environmentId={actions.environment.id}
                          appId={app.appId}
                          appName={app.name}
                        />
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-zinc-500">
        {visible.length} van {apps.length} apps getoond.
      </p>
    </div>
  );
}

function AppStatus({ app, operationStatus }: { app: AppRow; operationStatus: string | null }) {
  const status = appStatusDisplay(app.state, operationStatus);
  return (
    <>
      <span className={STATUS_TONES[status.tone]}>{status.label}</span>
      {lastUpdateFailed(app.lastUpdateAttemptResult) && (
        <span
          className="mt-0.5 block text-xs text-red-700"
          title="De laatste update van deze app is mislukt"
        >
          laatste update mislukt
        </span>
      )}
    </>
  );
}

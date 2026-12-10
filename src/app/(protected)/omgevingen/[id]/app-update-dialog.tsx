"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button } from "@/components/ui";
import { refreshEnvironmentDetailsAction } from "../actions";
import { completeRunAction, processAppUpdateItemsAction, startAppUpdatesAction } from "./actions";

export type ActionEnvironment = {
  id: string;
  name: string;
  type: string;
  /** e.g. "22:00 – 04:00 (Romance Standard Time)", or null when not set. */
  updateWindow: string | null;
};

export type UpdatableApp = {
  appId: string;
  name: string;
  version: string;
  availableVersion: string;
  requirementCount: number;
};

type Result = { id: string; label: string; status: string; message: string };

const FAILED_REQUEST = "De aanvraag is mislukt (netwerk of server).";

const STATUS_CLASSES: Record<string, string> = {
  requested: "bg-sky-50 text-sky-900",
  succeeded: "bg-green-50 text-green-800",
  skipped: "bg-zinc-100 text-zinc-700",
  failed: "bg-red-50 text-red-800",
};
const STATUS_LABELS: Record<string, string> = {
  requested: "aangevraagd",
  succeeded: "gelukt",
  skipped: "overgeslagen",
  failed: "mislukt",
};

/** Confirms and requests the update of one or more apps of one environment. */
export function AppUpdateDialog({
  environment,
  apps,
  batchSize,
  onClose,
}: {
  environment: ActionEnvironment;
  apps: UpdatableApp[];
  batchSize: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [useUpdateWindow, setUseUpdateWindow] = useState(true);
  const [confirmProduction, setConfirmProduction] = useState(false);
  const [phase, setPhase] = useState<"confirm" | "running" | "done">("confirm");
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState<string | null>(null);

  const isProduction = environment.type === "Production";
  const canStart = !isProduction || confirmProduction;
  const title = apps.length === 1 ? `${apps[0].name} bijwerken` : `${apps.length} apps bijwerken`;

  async function run() {
    setError(null);
    setPhase("running");
    let started;
    try {
      started = await startAppUpdatesAction({
        environmentId: environment.id,
        appIds: apps.map((app) => app.appId),
        useUpdateWindow,
        confirmProduction,
      });
    } catch {
      started = { ok: false as const, message: FAILED_REQUEST };
    }
    if (!started.ok) {
      setError(started.message);
      setPhase("confirm");
      return;
    }

    const collected: Result[] = [];
    setProgress({ done: 0, total: started.items.length });
    for (let start = 0; start < started.items.length; start += batchSize) {
      const batch = started.items.slice(start, start + batchSize);
      let batchResults: Result[];
      try {
        batchResults = await processAppUpdateItemsAction(
          started.runId,
          batch.map((item) => item.id),
        );
      } catch {
        batchResults = [];
      }
      for (const item of batch) {
        collected.push(
          batchResults.find((result) => result.id === item.id) ?? {
            ...item,
            status: "failed",
            message: `${FAILED_REQUEST} Controleer in het beheercentrum of de update toch gestart is.`,
          },
        );
      }
      setResults([...collected]);
      setProgress({
        done: Math.min(start + batchSize, started.items.length),
        total: started.items.length,
      });
    }
    await completeRunAction(started.runId).catch(() => {});
    // Show the new app states (e.g. "Update gepland").
    await refreshEnvironmentDetailsAction([environment.id]).catch(() => {});
    setPhase("done");
    router.refresh();
  }

  const counts = results.reduce<Record<string, number>>((acc, result) => {
    acc[result.status] = (acc[result.status] ?? 0) + 1;
    return acc;
  }, {});

  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={phase === "running"}
      footer={
        phase === "confirm" ? (
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Annuleren
            </Button>
            <Button type="button" disabled={!canStart} onClick={run}>
              {apps.length === 1 ? "Update aanvragen" : `${apps.length} updates aanvragen`}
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
      <p>
        Omgeving <strong>{environment.name}</strong> ({isProduction ? "productie" : "sandbox"})
      </p>

      {phase === "confirm" && (
        <>
          <div className="overflow-x-auto rounded-md border border-zinc-200">
            <table className="w-full text-left">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                <tr>
                  <th className="px-3 py-2 font-medium">App</th>
                  <th className="px-3 py-2 font-medium">Huidig</th>
                  <th className="px-3 py-2 font-medium">Nieuw</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {apps.map((app) => (
                  <tr key={app.appId}>
                    <td className="px-3 py-1.5">
                      {app.name}
                      {app.requirementCount > 0 && (
                        <span className="ml-2 text-xs text-zinc-500">
                          + {app.requirementCount}{" "}
                          {app.requirementCount === 1 ? "vereiste app" : "vereiste apps"}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-xs">{app.version}</td>
                    <td className="px-3 py-1.5 font-mono text-xs">{app.availableVersion}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-zinc-600">
            Vereiste apps worden mee geïnstalleerd of bijgewerkt, zoals in het beheercentrum. Apps
            waar andere van afhangen, worden eerst aangevraagd.
          </p>

          <fieldset className="space-y-2">
            <legend className="mb-1 font-medium">Wanneer</legend>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="when"
                className="mt-0.5"
                checked={useUpdateWindow}
                onChange={() => setUseUpdateWindow(true)}
              />
              <span>
                In het updatevenster van de omgeving
                {environment.updateWindow ? ` (${environment.updateWindow})` : ""}{" "}
                <span className="text-zinc-500">(aanbevolen)</span>
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="when"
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
          </fieldset>

          {isProduction && (
            <ProductionConfirm checked={confirmProduction} onChange={setConfirmProduction} />
          )}
          {error && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">
              {error}
            </p>
          )}
        </>
      )}

      {phase !== "confirm" && (
        <>
          <p role="status" className="text-zinc-700">
            {phase === "running"
              ? `Bezig: ${progress.done} van ${progress.total} aangevraagd…`
              : [
                  counts.requested && `${counts.requested} aangevraagd`,
                  counts.succeeded && `${counts.succeeded} gelukt`,
                  counts.skipped && `${counts.skipped} overgeslagen`,
                  counts.failed && `${counts.failed} mislukt`,
                ]
                  .filter(Boolean)
                  .join(", ") + "."}
          </p>
          <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
            {results.map((result) => (
              <li key={result.id} className="flex flex-wrap items-start gap-2 px-3 py-2">
                <span
                  className={`rounded px-1.5 py-0.5 text-xs ${STATUS_CLASSES[result.status] ?? ""}`}
                >
                  {STATUS_LABELS[result.status] ?? result.status}
                </span>
                <span className="font-medium">{result.label}</span>
                <span className="w-full text-zinc-600">{result.message}</span>
              </li>
            ))}
          </ul>
          {phase === "done" && (
            <p className="text-xs text-zinc-500">
              BC voert de updates uit; het eindresultaat zie je in de app-status na het vernieuwen
              van de details, en in het beheercentrum onder Operations.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}

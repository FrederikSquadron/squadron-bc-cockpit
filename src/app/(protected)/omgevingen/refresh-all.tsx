"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import {
  environmentIdsOfTenantsAction,
  refreshEnvironmentDetailsAction,
  refreshTenantsAction,
  type RefreshResult,
} from "./actions";

type Mode = "environments" | "details" | "everything";

const MODE_LABELS: Record<Mode, string> = {
  environments: "Omgevingen",
  details: "Details (apps, updates en updatevenster)",
  everything: "Alles",
};

type PhaseSummary = {
  title: string;
  total: number;
  ok: number;
  skipped: number;
  failures: RefreshResult[];
};

type Progress =
  | { status: "idle" }
  | { status: "running"; phase: string; done: number; total: number; unit: string }
  | { status: "done"; phases: PhaseSummary[] };

const FAILED_REQUEST = "De aanvraag is mislukt (netwerk of server). Probeer opnieuw.";

/**
 * Refreshes environment lists and/or environment details (apps and updates) for many
 * tenants or environments. Next.js runs Server Actions one at a time per client, so the
 * work is sent in small batches that the server handles in parallel; each request stays
 * short.
 */
export function RefreshAll({
  tenants,
  environments,
  tenantBatchSize,
  detailsBatchSize,
  scopeLabel,
}: {
  /** Tenants in scope: those of the customer filter, or all. */
  tenants: { id: string; label: string }[];
  /** Environments in the current (filtered) list. */
  environments: { id: string; label: string }[];
  tenantBatchSize: number;
  detailsBatchSize: number;
  /** e.g. "alle klanten" or "klant Casier". */
  scopeLabel: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("environments");
  const [progress, setProgress] = useState<Progress>({ status: "idle" });
  const running = progress.status === "running";

  async function runPhase(
    title: string,
    unit: string,
    items: { id: string; label: string }[],
    batchSize: number,
    action: (ids: string[]) => Promise<RefreshResult[]>,
  ): Promise<PhaseSummary> {
    const summary: PhaseSummary = { title, total: items.length, ok: 0, skipped: 0, failures: [] };
    setProgress({ status: "running", phase: title, done: 0, total: items.length, unit });
    for (let start = 0; start < items.length; start += batchSize) {
      const batch = items.slice(start, start + batchSize);
      try {
        const results = await action(batch.map((item) => item.id));
        for (const result of results) {
          if (result.status === "ok") summary.ok++;
          else if (result.status === "skipped") summary.skipped++;
          else summary.failures.push(result);
        }
      } catch {
        for (const item of batch) {
          summary.failures.push({ ...item, status: "error", message: FAILED_REQUEST });
        }
      }
      setProgress({
        status: "running",
        phase: title,
        done: Math.min(start + batchSize, items.length),
        total: items.length,
        unit,
      });
    }
    return summary;
  }

  async function run() {
    const phases: PhaseSummary[] = [];
    if (mode === "environments" || mode === "everything") {
      phases.push(
        await runPhase("Omgevingen", "tenants", tenants, tenantBatchSize, refreshTenantsAction),
      );
    }
    if (mode === "details") {
      phases.push(
        await runPhase(
          "Details",
          "omgevingen",
          environments,
          detailsBatchSize,
          refreshEnvironmentDetailsAction,
        ),
      );
    }
    if (mode === "everything") {
      // The lists were just refreshed: fetch details for what the tenants have now.
      let ids: string[] = [];
      try {
        ids = await environmentIdsOfTenantsAction(tenants.map((tenant) => tenant.id));
      } catch {
        phases.push({
          title: "Details",
          total: 0,
          ok: 0,
          skipped: 0,
          failures: [{ id: "-", label: "Details", status: "error", message: FAILED_REQUEST }],
        });
      }
      if (ids.length > 0) {
        const known = new Map(environments.map((env) => [env.id, env.label]));
        const items = ids.map((id) => ({ id, label: known.get(id) ?? "" }));
        phases.push(
          await runPhase(
            "Details",
            "omgevingen",
            items,
            detailsBatchSize,
            refreshEnvironmentDetailsAction,
          ),
        );
      }
    }
    setProgress({ status: "done", phases });
    router.refresh();
  }

  const nothingToDo =
    (mode === "details" && environments.length === 0) ||
    (mode !== "details" && tenants.length === 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="refresh-mode" className="sr-only">
          Wat vernieuwen
        </label>
        <select
          id="refresh-mode"
          value={mode}
          onChange={(event) => setMode(event.target.value as Mode)}
          disabled={running}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm"
        >
          {(Object.keys(MODE_LABELS) as Mode[]).map((key) => (
            <option key={key} value={key}>
              {MODE_LABELS[key]}
            </option>
          ))}
        </select>
        <Button type="button" variant="secondary" disabled={running || nothingToDo} onClick={run}>
          {running ? "Bezig met vernieuwen…" : "Vernieuwen"}
        </Button>
        {running ? (
          <span className="text-sm text-zinc-600" role="status">
            {progress.phase}: {progress.done} / {progress.total} {progress.unit}
          </span>
        ) : (
          <span className="text-xs text-zinc-500">
            {scopeText(mode, tenants, environments, scopeLabel)}
          </span>
        )}
      </div>
      {progress.status === "done" && (
        <div role="status" className="space-y-2 text-sm">
          {progress.phases.map((phase) => (
            <div key={phase.title} className="space-y-1">
              <p className={phase.failures.length === 0 ? "text-green-700" : "text-zinc-700"}>
                <span className="font-medium">{phase.title}:</span> {phase.ok} van {phase.total}{" "}
                vernieuwd
                {phase.skipped > 0 ? `, ${phase.skipped} overgeslagen (niet actief)` : ""}
                {phase.failures.length > 0 ? `, ${phase.failures.length} mislukt:` : "."}
              </p>
              {phase.failures.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-5 text-red-700">
                  {phase.failures.map((failure) => (
                    <li key={failure.id}>
                      {failure.label && <span className="font-medium">{failure.label}: </span>}
                      {failure.message}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function scopeText(
  mode: Mode,
  tenants: unknown[],
  environments: unknown[],
  scopeLabel: string,
): string {
  const tenantText = tenants.length === 1 ? "1 tenant" : `${tenants.length} tenants`;
  const envText = environments.length === 1 ? "1 omgeving" : `${environments.length} omgevingen`;
  if (mode === "details") return `${envText} uit de huidige lijst`;
  if (mode === "everything") return `${tenantText} (${scopeLabel}), met hun omgevingen`;
  return `${tenantText} (${scopeLabel})`;
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { refreshTenantsAction, type TenantRefreshResult } from "./actions";

type Target = { tenantId: string; label: string };

type Progress =
  | { status: "idle" }
  | { status: "running"; done: number; total: number }
  | {
      status: "done";
      total: number;
      succeeded: number;
      failures: (TenantRefreshResult & { label: string })[];
    };

/**
 * Refreshes the environments of many tenants. Next.js runs Server Actions one at a time
 * per client, so the tenants are sent in small batches that the server handles in
 * parallel; each request stays short.
 */
export function RefreshAll({
  targets,
  batchSize,
  scopeLabel,
}: {
  targets: Target[];
  batchSize: number;
  /** e.g. "alle tenants" or "de tenants van Casier". */
  scopeLabel: string;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<Progress>({ status: "idle" });
  const running = progress.status === "running";

  async function run() {
    const labels = new Map(targets.map((target) => [target.tenantId, target.label]));
    const failures: (TenantRefreshResult & { label: string })[] = [];
    let succeeded = 0;
    setProgress({ status: "running", done: 0, total: targets.length });
    for (let start = 0; start < targets.length; start += batchSize) {
      const batch = targets.slice(start, start + batchSize).map((target) => target.tenantId);
      try {
        const results = await refreshTenantsAction(batch);
        for (const result of results) {
          if (result.ok) succeeded++;
          else failures.push({ ...result, label: labels.get(result.tenantId) ?? "" });
        }
      } catch {
        for (const tenantId of batch) {
          failures.push({
            tenantId,
            ok: false,
            message: "De aanvraag is mislukt (netwerk of server). Probeer opnieuw.",
            label: labels.get(tenantId) ?? "",
          });
        }
      }
      setProgress({
        status: "running",
        done: Math.min(start + batchSize, targets.length),
        total: targets.length,
      });
    }
    setProgress({ status: "done", total: targets.length, succeeded, failures });
    router.refresh();
  }

  if (targets.length === 0) return null;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          disabled={running}
          onClick={run}
          title={`Haalt de omgevingen opnieuw op voor ${scopeLabel}`}
        >
          {running ? "Bezig met vernieuwen…" : "Alles vernieuwen"}
        </Button>
        {running ? (
          <span className="text-sm text-zinc-600" role="status">
            {progress.done} / {progress.total} tenants
          </span>
        ) : (
          <span className="text-xs text-zinc-500">
            {targets.length === 1 ? "1 tenant" : `${targets.length} tenants`} ({scopeLabel})
          </span>
        )}
      </div>
      {progress.status === "done" && (
        <div role="status" className="space-y-1 text-sm">
          <p className={progress.failures.length === 0 ? "text-green-700" : "text-zinc-700"}>
            {progress.succeeded} van {progress.total} tenants vernieuwd
            {progress.failures.length > 0 ? `, ${progress.failures.length} mislukt:` : "."}
          </p>
          {progress.failures.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-5 text-red-700">
              {progress.failures.map((failure) => (
                <li key={failure.tenantId}>
                  <span className="font-medium">{failure.label}</span>: {failure.message}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

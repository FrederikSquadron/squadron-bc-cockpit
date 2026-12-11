"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import {
  RUN_STATUS_BATCH,
  summarizeStatusRefresh,
  type EnvironmentStatusRefresh,
} from "@/lib/run-status";
import { openRunEnvironmentsAction, refreshRunStatusesAction } from "./actions";

const FAILED_REQUEST = "De aanvraag is mislukt (netwerk of server).";

/**
 * Asks BC for the status of the open app updates of a run (or of every run: null), a few
 * environments per request, then reloads the page. The message stays after the last open
 * update finished.
 */
export function RefreshRunStatusButton({
  runId,
  open,
}: {
  runId: string | null;
  /** Open app updates; the button is hidden at 0. */
  open: number;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function run() {
    setMessage(null);
    setProgress({ done: 0, total: 0 });
    try {
      const environments = await openRunEnvironmentsAction(runId);
      setProgress({ done: 0, total: environments.length });
      const results: EnvironmentStatusRefresh[] = [];
      for (let from = 0; from < environments.length; from += RUN_STATUS_BATCH) {
        const batch = environments.slice(from, from + RUN_STATUS_BATCH);
        const batchResults = await refreshRunStatusesAction(
          runId,
          batch.map((env) => env.environmentId),
        ).catch(() => null);
        for (const env of batch) {
          results.push(
            batchResults?.find((result) => result.environmentId === env.environmentId) ?? {
              ...env,
              checked: 0,
              finished: 0,
              succeeded: 0,
              failed: 0,
              error: FAILED_REQUEST,
            },
          );
        }
        setProgress({ done: results.length, total: environments.length });
        // Show what is already known while the next batch is checked.
        router.refresh();
      }
      const failedEnvironments = results.filter((result) => result.error);
      setMessage(
        [
          summarizeStatusRefresh(results),
          ...failedEnvironments.map((result) => `${result.label}: ${result.error}`),
        ].join(" "),
      );
    } catch {
      setMessage(FAILED_REQUEST);
    }
    setProgress(null);
    router.refresh();
  }

  if (open === 0 && !message) return null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      {open > 0 && (
        <Button type="button" variant="secondary" disabled={progress !== null} onClick={run}>
          Status vernieuwen ({open})
        </Button>
      )}
      <span role="status" className="text-sm text-zinc-600">
        {progress
          ? progress.total === 0
            ? "Bezig…"
            : `Bezig: ${progress.done} van ${progress.total} omgevingen gecontroleerd…`
          : message}
      </span>
    </div>
  );
}

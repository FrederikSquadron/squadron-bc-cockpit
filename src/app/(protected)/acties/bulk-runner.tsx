"use client";

import Link from "next/link";
import { useState } from "react";
import { BULK_SCHEDULE_BATCH } from "@/server/runs/bulk-schedule";
import { completeBulkRunAction, processBulkScheduleItemsAction } from "./actions";

export type RunResult = { id: string; label: string; status: string; message: string };

export type StartedRun =
  | { ok: true; runId: string; items: { id: string; label: string }[]; skipped: RunResult[] }
  | { ok: false; message: string };

export type RunnerState = {
  phase: "idle" | "running" | "done";
  runId: string | null;
  done: number;
  total: number;
  results: RunResult[];
};

const FAILED_REQUEST = "De aanvraag is mislukt (netwerk of server).";

const IDLE: RunnerState = { phase: "idle", runId: null, done: 0, total: 0, results: [] };

/**
 * Runs a bulk run from the browser: creates it with `start`, then sends its items to the
 * server in small batches, so every request stays short. Returns an error message when the
 * run could not be created.
 */
export function useBulkRunner() {
  const [state, setState] = useState<RunnerState>(IDLE);

  async function execute(start: () => Promise<StartedRun>): Promise<string | null> {
    setState({ ...IDLE, phase: "running" });
    let started: StartedRun;
    try {
      started = await start();
    } catch {
      started = { ok: false, message: FAILED_REQUEST };
    }
    if (!started.ok) {
      setState(IDLE);
      return started.message;
    }

    const { runId, items } = started;
    const collected: RunResult[] = [];
    const update = (done: number) =>
      setState({
        phase: "running",
        runId,
        done,
        total: items.length,
        results: [...collected, ...started.skipped],
      });
    update(0);
    for (let from = 0; from < items.length; from += BULK_SCHEDULE_BATCH) {
      const batch = items.slice(from, from + BULK_SCHEDULE_BATCH);
      let batchResults: RunResult[];
      try {
        batchResults = await processBulkScheduleItemsAction(
          runId,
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
            message: `${FAILED_REQUEST} Controleer in het beheercentrum of de update toch gepland is.`,
          },
        );
      }
      update(Math.min(from + BULK_SCHEDULE_BATCH, items.length));
    }
    await completeBulkRunAction(runId).catch(() => {});
    setState({
      phase: "done",
      runId,
      done: items.length,
      total: items.length,
      results: [...collected, ...started.skipped],
    });
    return null;
  }

  return { state, execute, reset: () => setState(IDLE) };
}

const STATUS_CLASSES: Record<string, string> = {
  succeeded: "bg-green-50 text-green-800",
  skipped: "bg-zinc-100 text-zinc-700",
  failed: "bg-red-50 text-red-800",
  pending: "bg-zinc-100 text-zinc-700",
};
const STATUS_LABELS: Record<string, string> = {
  succeeded: "gelukt",
  skipped: "overgeslagen",
  failed: "mislukt",
  pending: "wachtend",
};

/** Progress line and the result per environment. */
export function RunProgress({ state }: { state: RunnerState }) {
  if (state.phase === "idle") return null;
  const counts = state.results.reduce<Record<string, number>>((acc, result) => {
    acc[result.status] = (acc[result.status] ?? 0) + 1;
    return acc;
  }, {});
  return (
    <div className="space-y-3">
      <p role="status" className="text-zinc-700">
        {state.phase === "running"
          ? `Bezig: ${state.done} van ${state.total} verwerkt…`
          : [
              counts.succeeded && `${counts.succeeded} gelukt`,
              counts.skipped && `${counts.skipped} overgeslagen`,
              counts.failed && `${counts.failed} mislukt`,
            ]
              .filter(Boolean)
              .join(", ") + "."}
        {state.phase === "done" && state.runId && (
          <>
            {" "}
            <Link href={`/acties/${state.runId}`} className="text-zinc-900 underline">
              Naar de run
            </Link>
          </>
        )}
      </p>
      {state.results.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {state.results.map((result) => (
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
      )}
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { refreshEnvironmentDetailsAction, type RefreshResult } from "../actions";
import { refreshOperationStatusesAction } from "./actions";

/** Fetches apps, updates and the update window of one environment, then reloads the page. */
export function RefreshDetailsButton({ environmentId }: { environmentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<RefreshResult | null>(null);

  function run() {
    startTransition(async () => {
      try {
        const [first] = await refreshEnvironmentDetailsAction([environmentId]);
        // Also the status of app updates started from the cockpit (e.g. running).
        await refreshOperationStatusesAction(environmentId).catch(() => null);
        setResult(first ?? null);
      } catch {
        setResult({
          id: environmentId,
          label: "",
          status: "error",
          message: "De aanvraag is mislukt (netwerk of server). Probeer opnieuw.",
        });
      }
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button type="button" variant="secondary" disabled={pending} onClick={run}>
        {pending ? "Bezig met ophalen…" : "Details vernieuwen"}
      </Button>
      {!pending && result && (
        <p
          role="status"
          className={`max-w-md text-right text-xs ${result.status === "ok" ? "text-green-700" : result.status === "skipped" ? "text-zinc-600" : "text-red-700"}`}
        >
          {result.message}
        </p>
      )}
    </div>
  );
}

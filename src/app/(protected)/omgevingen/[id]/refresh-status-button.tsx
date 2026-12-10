"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { refreshEnvironmentDetailsAction } from "../actions";
import { refreshOperationStatusesAction } from "./actions";

/** Asks BC for the status of open app updates, then reloads the page data. */
export function RefreshStatusButton({ environmentId }: { environmentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function run() {
    startTransition(async () => {
      try {
        const { checked, finished } = await refreshOperationStatusesAction(environmentId);
        // Finished updates change the installed versions: fetch the apps again.
        if (finished > 0) await refreshEnvironmentDetailsAction([environmentId]).catch(() => {});
        setMessage(
          checked === 0
            ? "Geen status opgehaald."
            : `${checked} gecontroleerd, ${finished} afgerond.`,
        );
      } catch {
        setMessage("De aanvraag is mislukt (netwerk of server).");
      }
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-3">
      {!pending && message && (
        <span role="status" className="text-xs text-zinc-600">
          {message}
        </span>
      )}
      <Button type="button" variant="secondary" disabled={pending} onClick={run}>
        {pending ? "Bezig…" : "Status vernieuwen"}
      </Button>
    </div>
  );
}

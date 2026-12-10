"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal } from "@/components/modal";
import { Button } from "@/components/ui";
import { refreshEnvironmentDetailsAction } from "../actions";
import { cancelAppUpdateAction, refreshOperationStatusesAction } from "./actions";

/** Cancels the scheduled update of one app, after confirmation. */
export function CancelUpdateButton({
  environmentId,
  appId,
  appName,
}: {
  environmentId: string;
  appId: string;
  appName: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  async function cancel() {
    setBusy(true);
    try {
      const outcome = await cancelAppUpdateAction({ environmentId, appId });
      setResult({ ok: outcome.status === "succeeded", message: outcome.message });
      await refreshEnvironmentDetailsAction([environmentId]).catch(() => {});
      await refreshOperationStatusesAction(environmentId).catch(() => null);
      router.refresh();
    } catch {
      setResult({ ok: false, message: "De aanvraag is mislukt (netwerk of server)." });
    }
    setBusy(false);
  }

  const close = () => {
    setOpen(false);
    setResult(null);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-red-700 hover:underline"
      >
        Annuleren
      </button>
      {open && (
        <Modal
          title="Geplande update annuleren"
          onClose={close}
          busy={busy}
          footer={
            result ? (
              <Button type="button" variant="secondary" onClick={close}>
                Sluiten
              </Button>
            ) : (
              <>
                <Button type="button" variant="secondary" disabled={busy} onClick={close}>
                  Terug
                </Button>
                <Button type="button" variant="danger" disabled={busy} onClick={cancel}>
                  {busy ? "Bezig…" : "Update annuleren"}
                </Button>
              </>
            )
          }
        >
          {result ? (
            <p role="status" className={result.ok ? "text-green-700" : "text-red-700"}>
              {result.message}
            </p>
          ) : (
            <p>
              De geplande update van <strong>{appName}</strong> annuleren? De app blijft op de
              huidige versie.
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

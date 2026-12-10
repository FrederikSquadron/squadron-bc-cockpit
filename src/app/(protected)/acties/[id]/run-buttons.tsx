"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button } from "@/components/ui";
import { pendingBulkItemsAction, retryBulkRunAction } from "../actions";
import { RunProgress, useBulkRunner, type StartedRun } from "../bulk-runner";

/** Starts a new run with the same choices for the failed environments. */
export function RetryRunButton({
  runId,
  failed,
  production,
}: {
  runId: string;
  failed: number;
  production: number;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {failed > 0 && (
        <Button type="button" onClick={() => setOpen(true)}>
          Mislukte opnieuw proberen ({failed})
        </Button>
      )}
      {open && (
        <RunDialog
          title="Mislukte omgevingen opnieuw proberen"
          intro={
            <p>
              Er start een nieuwe run met dezelfde keuzes voor{" "}
              {failed === 1 ? "1 mislukte omgeving" : `${failed} mislukte omgevingen`}
              {production > 0 && ` (${production} productie)`}. Elke omgeving wordt eerst opnieuw
              gecontroleerd; wat niet meer kan, wordt overgeslagen.
            </p>
          }
          production={production}
          confirmLabel="Opnieuw proberen"
          start={(confirmProduction) => retryBulkRunAction({ runId, confirmProduction })}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/** Processes the items an interrupted run never got to. */
export function ContinueRunButton({ runId, pending }: { runId: string; pending: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {pending > 0 && (
        <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
          Verder uitvoeren ({pending})
        </Button>
      )}
      {open && (
        <RunDialog
          title="Run verder uitvoeren"
          intro={
            <p>
              {pending === 1 ? "1 omgeving werd" : `${pending} omgevingen werden`} nog niet
              verwerkt, bijvoorbeeld omdat het venster gesloten werd. Ze worden nu alsnog gepland
              met de keuzes van deze run.
            </p>
          }
          production={0}
          confirmLabel="Verder uitvoeren"
          start={async () => {
            const items = await pendingBulkItemsAction(runId);
            return items.length > 0
              ? { ok: true as const, runId, items, skipped: [] }
              : { ok: false as const, message: "Er zijn geen wachtende omgevingen meer." };
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function RunDialog({
  title,
  intro,
  production,
  confirmLabel,
  start,
  onClose,
}: {
  title: string;
  intro: ReactNode;
  production: number;
  confirmLabel: string;
  start: (confirmProduction: boolean) => Promise<StartedRun>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [confirmProduction, setConfirmProduction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { state, execute } = useBulkRunner();

  async function run() {
    setError(null);
    const message = await execute(() => start(confirmProduction));
    if (message) setError(message);
    router.refresh();
  }

  return (
    <Modal
      title={title}
      onClose={onClose}
      busy={state.phase === "running"}
      footer={
        state.phase === "idle" ? (
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Annuleren
            </Button>
            <Button type="button" disabled={production > 0 && !confirmProduction} onClick={run}>
              {confirmLabel}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            disabled={state.phase === "running"}
            onClick={onClose}
          >
            Sluiten
          </Button>
        )
      }
    >
      {state.phase === "idle" ? (
        <>
          {intro}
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
        <RunProgress state={state} />
      )}
    </Modal>
  );
}

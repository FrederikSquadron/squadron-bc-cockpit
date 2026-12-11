"use client";

import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button } from "@/components/ui";
import type { BulkRunKind } from "@/server/runs/bulk-kind";
import { pendingBulkItemsAction, retryBulkRunAction } from "../actions";
import { RunProgress, useBulkRunner, type StartedRun } from "../bulk-runner";

/** "3 mislukte omgevingen", "1 app-update", ... */
function countText(kind: BulkRunKind, count: number, adjective?: string): string {
  const noun =
    kind === "appUpdate"
      ? count === 1
        ? "app-update"
        : "app-updates"
      : count === 1
        ? "omgeving"
        : "omgevingen";
  return [count, adjective, noun].filter(Boolean).join(" ");
}

/** Starts a new run with the same choices for the failed environments or apps. */
export function RetryRunButton({
  runId,
  kind,
  failed,
  production,
}: {
  runId: string;
  kind: BulkRunKind;
  failed: number;
  /** Production environments among the failed items. */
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
          title={
            kind === "appUpdate"
              ? "Mislukte app-updates opnieuw proberen"
              : "Mislukte omgevingen opnieuw proberen"
          }
          intro={
            <p>
              Er start een nieuwe run met dezelfde keuzes voor {countText(kind, failed, "mislukte")}
              {production > 0 &&
                ` (${production === 1 ? "1 productieomgeving" : `${production} productieomgevingen`})`}
              . Elke omgeving wordt eerst opnieuw gecontroleerd; wat niet meer kan, wordt
              overgeslagen.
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
export function ContinueRunButton({
  runId,
  kind,
  pending,
}: {
  runId: string;
  kind: BulkRunKind;
  pending: number;
}) {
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
              {countText(kind, pending)} {pending === 1 ? "werd" : "werden"} nog niet verwerkt,
              bijvoorbeeld omdat het venster gesloten werd. Ze worden nu alsnog{" "}
              {kind === "appUpdate" ? "aangevraagd" : "gepland"} met de keuzes van deze run.
            </p>
          }
          production={0}
          confirmLabel="Verder uitvoeren"
          start={async () => {
            const { items, batchSize } = await pendingBulkItemsAction(runId);
            return items.length > 0
              ? { ok: true as const, runId, items, skipped: [], batchSize }
              : { ok: false as const, message: "Er is niets meer dat wacht." };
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

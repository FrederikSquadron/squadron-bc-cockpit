"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { toBrusselsParts } from "@/lib/time";
import type { BulkSchedulePreview, PreviewRow } from "@/server/runs/bulk";
import type { BulkScheduleMode } from "@/server/runs/bulk-schedule";
import { previewBulkScheduleAction, startBulkScheduleAction } from "../acties/actions";
import { RunProgress, useBulkRunner } from "../acties/bulk-runner";

/** Plans the next BC update of several environments at once, with a preview first. */
export function BulkScheduleDialog({
  environmentIds,
  onClose,
}: {
  environmentIds: string[];
  onClose: () => void;
}) {
  const router = useRouter();
  const ids = environmentIds.join(",");
  const [mode, setMode] = useState<BulkScheduleMode>("keep");
  const [targetVersion, setTargetVersion] = useState("");
  const [date, setDate] = useState("");
  // Earliest date the browser offers; the server checks the exact moment.
  const [today] = useState(() => toBrusselsParts(new Date()).date);
  const [confirmProduction, setConfirmProduction] = useState(false);
  const [preview, setPreview] = useState<BulkSchedulePreview | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { state, execute } = useBulkRunner();
  const versionId = useId();
  const dateId = useId();

  const complete = date !== "" && (mode === "keep" || targetVersion !== "");
  const parameters = complete
    ? { mode, targetVersion: mode === "version" ? targetVersion : null, date }
    : null;

  useEffect(() => {
    let cancelled = false;
    const requested = complete
      ? { mode, targetVersion: mode === "version" ? targetVersion : null, date }
      : null;
    previewBulkScheduleAction(ids.split(","), requested)
      .then((result) => {
        if (cancelled) return;
        setPreview(result);
        setPreviewFailed(false);
      })
      .catch(() => {
        if (!cancelled) setPreviewFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ids, mode, targetVersion, date, complete]);

  const rows = preview?.rows ?? [];
  const scheduled = rows.filter((row) => row.outcome?.kind === "schedule");
  const skipped = rows.filter((row) => row.outcome?.kind === "skip");
  const production = scheduled.filter((row) => row.type === "Production").length;
  const canStart =
    parameters !== null && scheduled.length > 0 && (production === 0 || confirmProduction);

  async function start() {
    if (!parameters) return;
    setError(null);
    const message = await execute(() =>
      startBulkScheduleAction({
        ...parameters,
        environmentIds: ids.split(","),
        confirmProduction,
      }),
    );
    if (message) setError(message);
    else router.refresh();
  }

  const phase = state.phase;
  return (
    <Modal
      title="BC-update plannen"
      size="lg"
      onClose={onClose}
      busy={phase === "running"}
      footer={
        phase === "idle" ? (
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Annuleren
            </Button>
            <Button type="button" disabled={!canStart} onClick={start}>
              {scheduled.length === 1
                ? "1 omgeving plannen"
                : `${scheduled.length} omgevingen plannen`}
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
      {phase === "idle" ? (
        <>
          {/* Choices side by side on wide screens, the preview below. */}
          <div className="grid gap-6 md:grid-cols-2">
            <fieldset className="space-y-2">
              <legend className="mb-1 font-medium">Doelversie</legend>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="bulk-mode"
                  className="mt-0.5"
                  checked={mode === "keep"}
                  onChange={() => setMode("keep")}
                />
                <span>
                  Huidige doelversie behouden{" "}
                  <span className="text-zinc-500">(alleen de datum verschuift)</span>
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="radio"
                  name="bulk-mode"
                  className="mt-0.5"
                  checked={mode === "version"}
                  onChange={() => setMode("version")}
                />
                <span>Eén doelversie voor alle omgevingen</span>
              </label>
              {mode === "version" && (
                <div className="ml-6 space-y-1">
                  <label htmlFor={versionId} className="sr-only">
                    Doelversie
                  </label>
                  <select
                    id={versionId}
                    value={targetVersion}
                    onChange={(event) => setTargetVersion(event.target.value)}
                    className="rounded-md border border-zinc-300 bg-white px-3 py-1.5"
                  >
                    <option value="">Kies een versie…</option>
                    {(preview?.versions ?? []).map((option) => (
                      <option key={option.version} value={option.version}>
                        {versionOptionLabel(option, rows.length)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </fieldset>

            <div className="space-y-1">
              <label htmlFor={dateId} className="block font-medium">
                Datum
              </label>
              <input
                id={dateId}
                type="date"
                min={today}
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5"
              />
              <p className="text-xs text-zinc-500">
                Het uur is het begin van het updatevenster van elke omgeving, in de tijdzone van dat
                venster. De update blijft binnen het updatevenster.
              </p>
            </div>
          </div>

          {previewFailed && (
            <p role="alert" className="rounded-md bg-red-50 p-3 text-red-800">
              Het voorbeeld kon niet geladen worden.
            </p>
          )}
          {preview && (
            <>
              {parameters && (
                <p className="text-zinc-700">
                  {scheduled.length === 1
                    ? "1 omgeving wordt gepland"
                    : `${scheduled.length} omgevingen worden gepland`}
                  {production > 0 && ` (${production} productie)`}
                  {skipped.length > 0 && `, ${skipped.length} overgeslagen`}.
                </p>
              )}
              <PreviewTable rows={rows} />
            </>
          )}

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
        <>
          <RunProgress state={state} />
          {phase === "done" && (
            <p className="text-xs text-zinc-500">
              De nieuwe datums staan meteen in de omgevingenlijst. Elke omgeving werd vlak voor het
              plannen opnieuw gecontroleerd.
            </p>
          )}
        </>
      )}
    </Modal>
  );
}

function versionOptionLabel(
  option: { version: string; available: number; planned: number },
  total: number,
): string {
  const parts = [
    option.available > 0 && `uitgebracht bij ${option.available}`,
    option.planned > 0 && `gepland bij ${option.planned}`,
  ].filter(Boolean);
  return `${option.version} (${parts.join(", ")} van ${total})`;
}

function currentText(row: PreviewRow): string {
  if (!row.currentVersion) return "—";
  return row.currentDateTime
    ? `${row.currentVersion} · ${formatDateTime(new Date(row.currentDateTime))}`
    : row.currentVersion;
}

function PreviewTable({ rows }: { rows: PreviewRow[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-zinc-200">
      <table className="w-full text-left">
        <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
          <tr>
            <th className="px-3 py-2 font-medium">Klant / omgeving</th>
            <th className="px-3 py-2 font-medium">Nu</th>
            <th className="px-3 py-2 font-medium">Wordt</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row) => (
            <tr key={row.environmentId} className="align-top">
              <td className="px-3 py-2">
                <span className="block text-xs text-zinc-500">
                  {row.customerName}
                  {row.tenantName !== row.customerName && ` · ${row.tenantName}`}
                </span>
                <span className="font-medium">{row.environmentName}</span>
                {row.type === "Production" && (
                  <span className="ml-2 rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900">
                    productie
                  </span>
                )}
              </td>
              <td className="px-3 py-2 whitespace-nowrap text-zinc-600">{currentText(row)}</td>
              <td className="px-3 py-2">
                {!row.outcome ? (
                  <span className="text-zinc-400">—</span>
                ) : row.outcome.kind === "schedule" ? (
                  <span className="font-medium whitespace-nowrap">
                    {row.outcome.targetVersion} ·{" "}
                    {row.outcome.dateTime
                      ? formatDateTime(new Date(row.outcome.dateTime))
                      : "versie kiezen, datum volgt"}
                  </span>
                ) : (
                  <span className="text-zinc-500">
                    <span className="block text-xs font-medium tracking-wide uppercase">
                      Overgeslagen
                    </span>
                    {row.outcome.reason}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button, Input } from "@/components/ui";
import { refreshEnvironmentDetailsAction } from "../actions";
import type { ActionEnvironment } from "./app-update-dialog";
import { scheduleBcUpdateAction } from "./actions";

export type SchedulableTarget = {
  version: string;
  available: boolean;
  selected: boolean;
  /** e.g. "januari 2027" for a planned version. */
  expectedLabel: string | null;
  /** Belgian date ("YYYY-MM-DD") of the last allowed moment, for the date picker. */
  latestDate: string | null;
  /** e.g. "1/03/2027 01:00". */
  latestLabel: string | null;
};

/** Selects the target version and date of the next BC update, after confirmation. */
export function ScheduleUpdateButton({
  environment,
  targets,
  defaultDate,
  defaultTime,
}: {
  environment: ActionEnvironment;
  targets: SchedulableTarget[];
  /** Belgian date of the current next update, if any. */
  defaultDate: string;
  /** Start of the update window when it's in Belgian time, else empty. */
  defaultTime: string;
}) {
  const router = useRouter();
  const initial = targets.find((target) => target.selected) ?? targets[0];
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState(initial?.version ?? "");
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState(defaultTime);
  const [ignoreUpdateWindow, setIgnoreUpdateWindow] = useState(false);
  const [confirmProduction, setConfirmProduction] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  if (targets.length === 0) return null;
  const target = targets.find((t) => t.version === version);
  const isProduction = environment.type === "Production";
  const canSubmit =
    Boolean(target) &&
    (!target?.available || (date !== "" && time !== "")) &&
    (!isProduction || confirmProduction);

  async function submit() {
    setBusy(true);
    try {
      const outcome = await scheduleBcUpdateAction({
        environmentId: environment.id,
        targetVersion: version,
        date: target?.available ? date : undefined,
        time: target?.available ? time : undefined,
        ignoreUpdateWindow,
        confirmProduction,
      });
      if (outcome.status === "refused") {
        // Validation message: keep the form open so the input can be corrected.
        setResult({ ok: false, message: outcome.message });
      } else {
        setResult({ ok: outcome.status === "succeeded", message: outcome.message });
        await refreshEnvironmentDetailsAction([environment.id]).catch(() => {});
        router.refresh();
      }
    } catch {
      setResult({ ok: false, message: "De aanvraag is mislukt (netwerk of server)." });
    }
    setBusy(false);
  }

  const close = () => {
    setOpen(false);
    setResult(null);
  };
  const finished = result?.ok === true;

  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Update plannen
      </Button>
      {open && (
        <Modal
          title="BC-update plannen"
          onClose={close}
          busy={busy}
          footer={
            finished ? (
              <Button type="button" variant="secondary" onClick={close}>
                Sluiten
              </Button>
            ) : (
              <>
                <Button type="button" variant="secondary" disabled={busy} onClick={close}>
                  Annuleren
                </Button>
                <Button type="button" disabled={busy || !canSubmit} onClick={submit}>
                  {busy ? "Bezig…" : "Update plannen"}
                </Button>
              </>
            )
          }
        >
          <p>
            Omgeving <strong>{environment.name}</strong> ({isProduction ? "productie" : "sandbox"})
          </p>
          {!finished && (
            <>
              <label className="block space-y-1">
                <span className="font-medium">Doelversie</span>
                <select
                  value={version}
                  onChange={(event) => setVersion(event.target.value)}
                  disabled={busy}
                  className="block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5"
                >
                  {targets.map((t) => (
                    <option key={t.version} value={t.version}>
                      {t.version}
                      {t.available ? "" : ` (verwacht ${t.expectedLabel ?? "later"})`}
                      {t.selected ? " – nu gekozen" : ""}
                    </option>
                  ))}
                </select>
              </label>

              {target?.available ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="font-medium">Datum</span>
                      <Input
                        type="date"
                        value={date}
                        max={target.latestDate ?? undefined}
                        onChange={(event) => setDate(event.target.value)}
                        disabled={busy}
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium">Uur (Belgische tijd)</span>
                      <Input
                        type="time"
                        value={time}
                        onChange={(event) => setTime(event.target.value)}
                        disabled={busy}
                      />
                    </label>
                  </div>
                  <p className="text-xs text-zinc-600">
                    {environment.updateWindow ? `Updatevenster: ${environment.updateWindow}. ` : ""}
                    Valt het gekozen moment buiten het venster, dan start de update in het
                    eerstvolgende venster.
                    {target.latestLabel && ` Ten laatste: ${target.latestLabel}.`}
                  </p>
                  <label className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={ignoreUpdateWindow}
                      onChange={(event) => setIgnoreUpdateWindow(event.target.checked)}
                      disabled={busy}
                    />
                    <span>
                      Mag buiten het updatevenster lopen{" "}
                      <span className="text-zinc-500">
                        (de update start dan op het gekozen moment en wordt niet afgebroken aan het
                        einde van het venster)
                      </span>
                    </span>
                  </label>
                </>
              ) : (
                <p className="text-xs text-zinc-600">
                  Deze versie is nog niet uitgebracht. Je kiest alleen de versie; Microsoft plant de
                  update enkele dagen nadat ze beschikbaar is, minstens zeven dagen later. De datum
                  kan je daarna nog aanpassen.
                </p>
              )}

              {isProduction && (
                <ProductionConfirm
                  checked={confirmProduction}
                  onChange={setConfirmProduction}
                  disabled={busy}
                />
              )}
            </>
          )}
          {result && (
            <p
              role={result.ok ? "status" : "alert"}
              className={`rounded-md p-3 ${result.ok ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}
            >
              {result.message}
            </p>
          )}
        </Modal>
      )}
    </>
  );
}

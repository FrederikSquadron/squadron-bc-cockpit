"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Modal, ProductionConfirm } from "@/components/modal";
import { Button } from "@/components/ui";
import {
  DEFAULT_TIME_ZONE,
  DEFAULT_WINDOW,
  WINDOW_TIMES,
  formatDuration,
  formatUpdateWindow,
  isWindowTime,
  validateUpdateWindow,
  windowDurationMinutes,
} from "@/lib/update-window";
import type { TimeZoneOption } from "@/server/bc-admin/updates";
import { refreshEnvironmentDetailsAction } from "../actions";
import type { ActionEnvironment } from "./app-update-dialog";
import { listTimeZonesAction, setUpdateWindowAction } from "./actions";

const selectClass = "block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5";

/** "Wijzigen" next to the update window: sets start, end and time zone of one environment. */
export function UpdateWindowButton({
  environment,
  current,
  nextUpdate,
}: {
  environment: ActionEnvironment;
  current: { start: string | null; end: string | null; timeZoneId: string | null };
  /** e.g. "28.1 op 15/01/2027 22:00", when a BC update is planned. */
  nextUpdate: string | null;
}) {
  const router = useRouter();
  const initial = {
    start: current.start && isWindowTime(current.start) ? current.start : DEFAULT_WINDOW.start,
    end: current.end && isWindowTime(current.end) ? current.end : DEFAULT_WINDOW.end,
    timeZoneId: current.timeZoneId ?? DEFAULT_TIME_ZONE,
  };
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [timeZoneId, setTimeZoneId] = useState(initial.timeZoneId);
  const [zones, setZones] = useState<TimeZoneOption[] | null>(null);
  const [zonesError, setZonesError] = useState<string | null>(null);
  const [confirmProduction, setConfirmProduction] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const isProduction = environment.type === "Production";
  const invalid = validateUpdateWindow({ start, end, timeZoneId });
  const unchanged =
    start === current.start && end === current.end && timeZoneId === current.timeZoneId;
  const canSubmit = !invalid && !unchanged && (!isProduction || confirmProduction);

  // The current zone stays selectable, also while the list loads or when it fails.
  const zoneOptions: TimeZoneOption[] =
    zones && zones.some((zone) => zone.id === timeZoneId)
      ? zones
      : [{ id: timeZoneId, displayName: timeZoneId }, ...(zones ?? [])];

  async function loadZones() {
    setZonesError(null);
    try {
      const list = await listTimeZonesAction(environment.id);
      if (list.ok) setZones(list.zones);
      else setZonesError(list.message);
    } catch {
      setZonesError("De tijdzones konden niet opgehaald worden (netwerk of server).");
    }
  }

  function openDialog() {
    setStart(initial.start);
    setEnd(initial.end);
    setTimeZoneId(initial.timeZoneId);
    setConfirmProduction(false);
    setResult(null);
    setOpen(true);
    if (!zones) void loadZones();
  }

  async function submit() {
    setBusy(true);
    try {
      const outcome = await setUpdateWindowAction({
        environmentId: environment.id,
        start,
        end,
        timeZoneId,
        confirmProduction,
      });
      if (outcome.status === "refused") {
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
      <button
        type="button"
        onClick={openDialog}
        className="text-xs text-zinc-900 underline hover:no-underline"
      >
        Wijzigen
      </button>
      {open && (
        <Modal
          title="Updatevenster instellen"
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
                  {busy ? "Bezig…" : "Venster instellen"}
                </Button>
              </>
            )
          }
        >
          <p>
            Omgeving <strong>{environment.name}</strong> ({isProduction ? "productie" : "sandbox"})
          </p>
          <p className="text-zinc-600">
            Nu:{" "}
            {formatUpdateWindow(current.start, current.end, current.timeZoneId) ?? "niet ingesteld"}
          </p>
          {!finished && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="font-medium">Begin</span>
                  <select
                    value={start}
                    onChange={(event) => setStart(event.target.value)}
                    disabled={busy}
                    className={selectClass}
                  >
                    {WINDOW_TIMES.map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-medium">Einde</span>
                  <select
                    value={end}
                    onChange={(event) => setEnd(event.target.value)}
                    disabled={busy}
                    className={selectClass}
                  >
                    {WINDOW_TIMES.map((time) => (
                      <option key={time} value={time}>
                        {time}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-medium">Tijdzone</span>
                <select
                  value={timeZoneId}
                  onChange={(event) => setTimeZoneId(event.target.value)}
                  disabled={busy}
                  className={selectClass}
                >
                  {zoneOptions.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.displayName}
                    </option>
                  ))}
                </select>
                {!zones && !zonesError && (
                  <span className="block text-xs text-zinc-500">Tijdzones laden…</span>
                )}
                {zonesError && (
                  <span className="block text-xs text-red-700">
                    {zonesError}{" "}
                    <button type="button" onClick={() => void loadZones()} className="underline">
                      Opnieuw proberen
                    </button>
                  </span>
                )}
              </label>
              <p className={`text-xs ${invalid ? "text-red-700" : "text-zinc-600"}`}>
                {invalid ??
                  `Venster van ${formatDuration(windowDurationMinutes(start, end))}${
                    end < start ? ", tot de volgende dag" : ""
                  }.`}
              </p>
              <p className="text-xs text-zinc-600">
                Een BC-update start altijd binnen het updatevenster; een update die niet klaar is
                voor het einde van het venster, wordt afgebroken en een week later opnieuw gepland.
                {nextUpdate &&
                  ` De geplande update (${nextUpdate}) kan daardoor op een ander uur starten.`}
              </p>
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

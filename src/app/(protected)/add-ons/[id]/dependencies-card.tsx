"use client";

import { useState } from "react";
import { Alert, Button, Card } from "@/components/ui";
import type { DependencyEnvironment, DependencyLookup } from "@/server/add-ons/dependencies";
import type { AppRef } from "@/server/add-ons/dependency-graph";
import { addDependencyAppsAction, lookUpDependenciesAction } from "../actions";

const selectClass = "block w-full rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm";

/** Asks BC, in one environment, which apps the add-on's apps need and which use them. */
export function DependenciesCard({
  addOnId,
  environments,
}: {
  addOnId: string;
  environments: DependencyEnvironment[];
}) {
  const [environmentId, setEnvironmentId] = useState(environments[0]?.id ?? "");
  const [working, setWorking] = useState<"lookup" | "add" | null>(null);
  const busy = working !== null;
  const [lookup, setLookup] = useState<DependencyLookup | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function lookUp() {
    setWorking("lookup");
    setMessage(null);
    setSelected(new Set());
    setAdded(new Set());
    try {
      setLookup(await lookUpDependenciesAction(addOnId, environmentId));
    } catch {
      setLookup({ ok: false, message: "De aanvraag is mislukt (netwerk of server)." });
    }
    setWorking(null);
  }

  async function addSelected() {
    setWorking("add");
    try {
      const result = await addDependencyAppsAction(addOnId, [...selected]);
      setMessage({ ok: result.ok, text: result.message });
      if (result.ok) {
        setAdded((current) => new Set([...current, ...result.added]));
        setSelected(new Set());
      }
    } catch {
      setMessage({ ok: false, text: "De aanvraag is mislukt (netwerk of server)." });
    }
    setWorking(null);
  }

  function toggle(appId: string, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(appId);
      else next.delete(appId);
      return next;
    });
  }

  // A render helper, not a component: it reads this component's state.
  function appList(title: string, apps: AppRef[]) {
    return (
      <div className="space-y-1">
        <p className="text-xs font-medium text-zinc-500">{title}</p>
        {apps.length === 0 ? (
          <p className="text-zinc-500">Geen</p>
        ) : (
          <ul className="space-y-1">
            {apps.map((app) => {
              const inAddOn = app.inAddOn || added.has(app.appId);
              return (
                <li key={app.appId} className="flex items-start gap-2">
                  {app.addable && !inAddOn ? (
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      id={`dep-${title}-${app.appId}`}
                      checked={selected.has(app.appId)}
                      onChange={(event) => toggle(app.appId, event.target.checked)}
                      disabled={busy}
                    />
                  ) : (
                    <span className="inline-block w-[13px]" aria-hidden />
                  )}
                  <label htmlFor={`dep-${title}-${app.appId}`}>
                    {app.name}
                    {inAddOn && (
                      <span className="ml-2 rounded bg-green-50 px-1.5 py-0.5 text-xs text-green-800">
                        in add-on
                      </span>
                    )}
                    {!inAddOn && !app.addable && (
                      <span className="ml-2 text-xs text-zinc-500">
                        (geen AppSource-app van deze omgeving)
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  return (
    <Card title="Afhankelijkheden">
      <div className="space-y-4 text-sm">
        <p className="text-zinc-600">
          Business Central geeft per app welke apps ervan afhangen. De cockpit vraagt dat op voor
          elke AppSource-app in de gekozen omgeving (niet die van Microsoft) en toont per app van
          deze add-on wat hij nodig heeft en wie hem gebruikt. Er wordt niets gewijzigd of bewaard.
        </p>
        {environments.length === 0 ? (
          <p className="text-zinc-600">
            Geen actieve omgeving gevonden met een app van deze add-on. Voeg eerst een app toe.
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-72 flex-1 space-y-1">
              <span className="font-medium">Omgeving</span>
              <select
                value={environmentId}
                onChange={(event) => setEnvironmentId(event.target.value)}
                disabled={busy}
                className={selectClass}
              >
                {environments.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.label} ({env.appCount} {env.appCount === 1 ? "app" : "apps"} van de add-on)
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" variant="secondary" disabled={busy} onClick={lookUp}>
              {working === "lookup" ? "Bezig met ophalen…" : "Afhankelijkheden ophalen"}
            </Button>
          </div>
        )}

        {lookup && !lookup.ok && <Alert>{lookup.message}</Alert>}
        {lookup?.ok && (
          <>
            <p className="text-xs text-zinc-500">
              {lookup.checked} apps nagevraagd
              {lookup.failed > 0 && `, ${lookup.failed} mislukt: ${lookup.failureMessage}`}.
            </p>
            <div className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
              {lookup.apps.map((app) => (
                <div key={app.appId} className="space-y-3 p-3">
                  <p className="font-medium">{app.name}</p>
                  {!app.installed ? (
                    <p className="text-zinc-500">Niet geïnstalleerd in deze omgeving.</p>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {appList("Heeft nodig", app.needs)}
                      {app.checked ? (
                        appList("Wordt gebruikt door", app.usedBy)
                      ) : (
                        <p className="text-zinc-500">Kon niet nagevraagd worden.</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
            {message && <Alert tone={message.ok ? "success" : "error"}>{message.text}</Alert>}
            <Button type="button" disabled={busy || selected.size === 0} onClick={addSelected}>
              {working === "add"
                ? "Bezig…"
                : `Geselecteerde apps toevoegen${selected.size > 0 ? ` (${selected.size})` : ""}`}
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

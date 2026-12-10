"use client";

import { useMemo, useState } from "react";
import { Input } from "@/components/ui";
import { appStateLabel, appTypeLabel, isMicrosoftApp } from "@/lib/environment-labels";

export type AppRow = {
  appId: string;
  name: string;
  publisher: string;
  version: string;
  appType: string | null;
  state: string | null;
  lastUpdateAttemptResult: string | null;
  availableVersion: string | null;
  /** Number of apps to install or update first. */
  requirementCount: number;
};

/** Apps of one environment, filtered in the browser (a few hundred rows at most). */
export function AppsTable({
  apps,
  initialOnlyUpdates,
}: {
  apps: AppRow[];
  initialOnlyUpdates: boolean;
}) {
  const [showMicrosoft, setShowMicrosoft] = useState(false);
  const [onlyUpdates, setOnlyUpdates] = useState(initialOnlyUpdates);
  const [type, setType] = useState("");
  const [search, setSearch] = useState("");

  const types = useMemo(
    () =>
      [...new Set(apps.map((app) => app.appType).filter((t): t is string => Boolean(t)))].sort(),
    [apps],
  );
  const microsoftCount = apps.filter((app) => isMicrosoftApp(app.publisher)).length;
  const term = search.trim().toLowerCase();
  const visible = apps.filter(
    (app) =>
      (showMicrosoft || !isMicrosoftApp(app.publisher)) &&
      (!onlyUpdates || app.availableVersion !== null) &&
      (!type || app.appType === type) &&
      (!term ||
        app.name.toLowerCase().includes(term) ||
        app.publisher.toLowerCase().includes(term)),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-4 text-sm">
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Zoek op naam of uitgever"
          aria-label="Zoek op naam of uitgever"
          className="max-w-xs"
        />
        <label className="flex items-center gap-2">
          <span className="text-zinc-600">Type</span>
          <select
            value={type}
            onChange={(event) => setType(event.target.value)}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1.5"
          >
            <option value="">Alle</option>
            {types.map((t) => (
              <option key={t} value={t}>
                {appTypeLabel(t)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={onlyUpdates}
            onChange={(event) => setOnlyUpdates(event.target.checked)}
          />
          Alleen met update
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={showMicrosoft}
            onChange={(event) => setShowMicrosoft(event.target.checked)}
          />
          Microsoft-apps tonen ({microsoftCount})
        </label>
      </div>

      {visible.length === 0 ? (
        <p className="text-sm text-zinc-600">Geen apps voor deze filters.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-600">
              <tr>
                <th className="py-2 pr-4 font-medium">Naam</th>
                <th className="py-2 pr-4 font-medium">Uitgever</th>
                <th className="py-2 pr-4 font-medium">Versie</th>
                <th className="py-2 pr-4 font-medium">Type</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium">Beschikbare update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {visible.map((app) => (
                <tr key={app.appId}>
                  <td className="py-2 pr-4 font-medium">{app.name}</td>
                  <td className="py-2 pr-4 text-zinc-600">{app.publisher}</td>
                  <td className="py-2 pr-4 font-mono text-xs">{app.version}</td>
                  <td className="py-2 pr-4">{appTypeLabel(app.appType)}</td>
                  <td className="py-2 pr-4">
                    {appStateLabel(app.state)}
                    {app.lastUpdateAttemptResult === "Failed" && (
                      <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-800">
                        laatste update mislukt
                      </span>
                    )}
                  </td>
                  <td className="py-2">
                    {app.availableVersion ? (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-xs text-amber-900">
                        {app.availableVersion}
                      </span>
                    ) : (
                      <span className="text-zinc-400">—</span>
                    )}
                    {app.requirementCount > 0 && (
                      <span className="ml-2 text-xs text-zinc-500">
                        + {app.requirementCount}{" "}
                        {app.requirementCount === 1 ? "vereiste app" : "vereiste apps"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-zinc-500">
        {visible.length} van {apps.length} apps getoond.
      </p>
    </div>
  );
}

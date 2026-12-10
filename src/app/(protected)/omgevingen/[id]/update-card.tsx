import type { ReactNode } from "react";
import { Card } from "@/components/ui";
import { rolloutStatusLabel, targetTypeLabel, updateStatusLabel } from "@/lib/environment-labels";
import { formatDate, formatDateTime, formatMonth } from "@/lib/format";
import type { Environment } from "@/server/db/schema";
import type { UpdateTarget } from "@/server/bc-admin/updates";
import { Fact } from "./fact";

function yesNo(value: boolean | null): string {
  return value === null ? "—" : value ? "Ja" : "Nee";
}

function isoDate(value: string | null): Date | null {
  return value ? new Date(value) : null;
}

/** Next BC update, update window and all target versions of an environment. */
export function UpdateCard({
  environment: env,
  action,
  windowAction,
}: {
  environment: Environment;
  /** e.g. the "Update plannen" button. */
  action?: ReactNode;
  /** e.g. "Wijzigen" for the update window. */
  windowAction?: ReactNode;
}) {
  // Update targets are stored on every successful fetch (possibly as an empty list).
  if (env.updateTargets === null) {
    return (
      <Card title="BC-update">
        <p className="text-sm text-zinc-600">Nog niet opgehaald.</p>
      </Card>
    );
  }

  const targets: UpdateTarget[] = env.updateTargets;
  const window =
    env.updateWindowStart || env.updateWindowEnd
      ? `${env.updateWindowStart ?? "?"} – ${env.updateWindowEnd ?? "?"}`
      : null;

  return (
    <Card title="BC-update" actions={action}>
      <div className="space-y-6">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-4 text-sm sm:grid-cols-4">
          <Fact label="Volgende update">
            {env.nextUpdateVersion ? (
              <span className="font-mono">{env.nextUpdateVersion}</span>
            ) : (
              "Geen gekozen"
            )}
          </Fact>
          <Fact label="Gepland op">
            {env.nextUpdateAt
              ? formatDateTime(env.nextUpdateAt)
              : env.nextUpdateExpectedMonth
                ? `Verwacht ${formatMonth(env.nextUpdateExpectedMonth)}`
                : "—"}
          </Fact>
          <Fact label="Uiterlijk te plannen tegen">
            {env.nextUpdateLatestAt ? formatDate(env.nextUpdateLatestAt) : "—"}
          </Fact>
          <Fact label="Status">{updateStatusLabel(env.nextUpdateStatus)}</Fact>
          <Fact label="Mag buiten updatevenster">{yesNo(env.nextUpdateIgnoreWindow)}</Fact>
          <Fact label="Uitrol bij Microsoft">
            {rolloutStatusLabel(env.nextUpdateRolloutStatus)}
          </Fact>
          <Fact label="Laatst beschikbare versie">
            <span className="font-mono">{env.latestAvailableVersion ?? "—"}</span>
          </Fact>
          <Fact label="Updatevenster">
            {window ? (
              <>
                <span className="tabular-nums">{window}</span>
                {env.updateWindowTimeZone && (
                  <span className="block text-xs text-zinc-500">{env.updateWindowTimeZone}</span>
                )}
              </>
            ) : (
              "Niet ingesteld"
            )}
            {windowAction && <span className="block">{windowAction}</span>}
          </Fact>
        </dl>

        {targets.length > 0 && (
          <div className="overflow-x-auto rounded-md border border-zinc-200">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                <tr>
                  <th className="px-3 py-2 font-medium">Doelversie</th>
                  <th className="px-3 py-2 font-medium">Soort</th>
                  <th className="px-3 py-2 font-medium">Beschikbaar</th>
                  <th className="px-3 py-2 font-medium">Gekozen datum</th>
                  <th className="px-3 py-2 font-medium">Uiterlijk te plannen tegen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {targets.map((target) => {
                  const selectedAt = isoDate(target.selectedDateTime);
                  const latestAt = isoDate(target.latestSelectableDateTime);
                  return (
                    <tr key={target.targetVersion} className={target.selected ? "bg-sky-50" : ""}>
                      <td className="px-3 py-2">
                        <span className="font-mono text-xs">{target.targetVersion}</span>
                        {target.selected && (
                          <span className="ml-2 rounded bg-sky-100 px-1.5 py-0.5 text-xs text-sky-900">
                            gekozen
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">{targetTypeLabel(target.type)}</td>
                      <td className="px-3 py-2">
                        {target.available
                          ? "Ja"
                          : target.expectedMonth
                            ? `Verwacht ${formatMonth(target.expectedMonth)}`
                            : "Nog niet"}
                      </td>
                      <td className={`px-3 py-2 ${target.selected ? "" : "text-zinc-400"}`}>
                        {selectedAt ? formatDateTime(selectedAt) : "—"}
                      </td>
                      <td className="px-3 py-2">{latestAt ? formatDate(latestAt) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="border-t border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-600">
              Alleen de gekozen doelversie wordt uitgevoerd. Een datum bij een andere versie (in het
              grijs) is een eerder bewaarde keuze; die geldt pas als die versie gekozen wordt.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

import Link from "next/link";
import { Card } from "@/components/ui";
import { statusClass, statusLabel } from "@/lib/environment-labels";
import { formatDateTime } from "@/lib/format";
import { environmentListHref } from "@/lib/links";
import type { AddOnEnvironment, AddOnOverview, VersionCount } from "@/server/add-ons/overview";
import { isDetailsSyncable } from "@/server/environments/details";

function VersionCounts({ counts }: { counts: VersionCount[] }) {
  if (counts.length === 0) return <span className="text-zinc-400">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {counts.map((item) => (
        <span key={item.version} className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">
          <span className="font-mono">{item.version}</span> · {item.count}
        </span>
      ))}
    </span>
  );
}

/** Counts, versions per app and the version of every app per environment. */
export function OverviewCard({
  addOnId,
  overview,
  updateFirst,
  orderHref,
}: {
  addOnId: string;
  overview: AddOnOverview;
  /** Environments with an update first, instead of by customer. */
  updateFirst: boolean;
  /** Link that switches the order. */
  orderHref: string;
}) {
  const environments: AddOnEnvironment[] = updateFirst
    ? [...overview.environments].sort((a, b) => Number(b.hasUpdate) - Number(a.hasUpdate))
    : overview.environments;
  const sandboxCount = overview.environmentCount - overview.productionCount;

  return (
    <Card title="Overzicht">
      {overview.environmentCount === 0 ? (
        <p className="text-sm text-zinc-600">
          Geen enkele opgehaalde omgeving heeft een app van deze add-on.
        </p>
      ) : (
        <div className="space-y-6 text-sm">
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
            <p>
              <span className="font-semibold">{overview.environmentCount}</span>{" "}
              {overview.environmentCount === 1 ? "omgeving" : "omgevingen"} (
              {overview.productionCount} productie, {sandboxCount} sandbox), waarvan{" "}
              <span className="font-semibold">{overview.withUpdateCount}</span> met een update.
            </p>
            <div className="flex gap-4">
              <Link href={environmentListHref({ addon: addOnId })} className="hover:underline">
                Toon in omgevingenlijst
              </Link>
              {overview.withUpdateCount > 0 && (
                <Link
                  href={environmentListHref({ addon: addOnId, addonUpdate: "ja" })}
                  className="hover:underline"
                >
                  Alleen met update
                </Link>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="py-2 pr-4 font-medium">App</th>
                  <th className="py-2 pr-4 font-medium">Geïnstalleerde versies · omgevingen</th>
                  <th className="py-2 font-medium">Update beschikbaar naar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {overview.apps.map((app) => (
                  <tr key={app.appId} className="align-top">
                    <td className="py-2 pr-4 font-medium">{app.name}</td>
                    <td className="py-2 pr-4">
                      <VersionCounts counts={app.versions} />
                    </td>
                    <td className="py-2">
                      <VersionCounts counts={app.updates} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-medium">Per omgeving</h3>
              <Link href={orderHref} className="text-xs hover:underline" scroll={false}>
                {updateFirst ? "Sorteren op klant" : "Omgevingen met update eerst"}
              </Link>
            </div>
            <div className="overflow-x-auto rounded-md border border-zinc-200">
              <table className="w-full text-left">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Klant / omgeving</th>
                    {overview.apps.map((app) => (
                      <th key={app.appId} className="min-w-28 px-3 py-2 text-xs font-medium">
                        {app.name}
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium">Details opgehaald</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {environments.map((env) => (
                    <tr key={env.id} className={`align-top ${env.hasUpdate ? "bg-sky-50/40" : ""}`}>
                      <td className="px-3 py-2">
                        <span className="block text-xs text-zinc-500">
                          {env.customerName}
                          {env.tenantName !== env.customerName && ` · ${env.tenantName}`}
                        </span>
                        <Link
                          href={`/omgevingen/${env.id}`}
                          className="font-medium hover:underline"
                        >
                          {env.name}
                        </Link>
                        {env.type === "Production" && (
                          <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-900">
                            productie
                          </span>
                        )}
                        {!isDetailsSyncable(env.status) && (
                          <span
                            className={`ml-1 rounded px-1.5 py-0.5 text-xs ${statusClass(env.status)}`}
                          >
                            {statusLabel(env.status)}
                          </span>
                        )}
                      </td>
                      {overview.apps.map((app) => {
                        const installed = env.apps[app.appId];
                        return (
                          <td key={app.appId} className="px-3 py-2 font-mono text-xs">
                            {installed ? (
                              <>
                                {installed.version}
                                {installed.availableVersion && (
                                  <span className="block text-sky-700">
                                    → {installed.availableVersion}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-xs whitespace-nowrap text-zinc-600">
                        {env.detailsLastSyncAt ? formatDateTime(env.detailsLastSyncAt) : "Nooit"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-zinc-500">
              Versies zoals bij de laatste ophaling van de details. Vernieuw de details in de
              omgevingenlijst voor de actuele stand.
            </p>
          </div>
        </div>
      )}
    </Card>
  );
}

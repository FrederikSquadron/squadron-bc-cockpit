import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, Input, LinkButton } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { dependencyEnvironments } from "@/server/add-ons/dependencies";
import {
  getAddOn,
  getAddOnOverview,
  MIN_SEARCH_LENGTH,
  searchKnownApps,
} from "@/server/add-ons/service";
import { requireUser } from "@/server/auth/session";
import { addAppsAction, removeAppAction } from "../actions";
import { AddAppsForm, RemoveAppButton } from "../add-on-forms";
import { DependenciesCard } from "./dependencies-card";
import { OverviewCard } from "./overview-card";

export default function AddOnPage({ params, searchParams }: PageProps<"/add-ons/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/add-ons" className="text-sm text-zinc-600 hover:underline">
        ← Alle add-ons
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Add-on laden…</p>}>
        <AddOnDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AddOnDetail({
  params,
  searchParams,
}: Pick<PageProps<"/add-ons/[id]">, "params" | "searchParams">) {
  await requireUser();
  const { id } = await params;
  const { zoek, volgorde } = await searchParams;
  const search = (Array.isArray(zoek) ? zoek[0] : zoek)?.trim() ?? "";
  const updateFirst = volgorde === "update";
  const [addOn, results, environments] = await Promise.all([
    getAddOn(id),
    searchKnownApps(id, search),
    dependencyEnvironments(id),
  ]);
  if (!addOn) notFound();
  const overview = await getAddOnOverview(addOn.id, addOn.apps);

  // The order link keeps the search.
  const orderParams = new URLSearchParams();
  if (search) orderParams.set("zoek", search);
  if (!updateFirst) orderParams.set("volgorde", "update");
  const orderQuery = orderParams.toString();
  const orderHref = `/add-ons/${addOn.id}${orderQuery ? `?${orderQuery}` : ""}`;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{addOn.name}</h1>
          {addOn.description && <p className="text-zinc-600">{addOn.description}</p>}
          <p className="text-xs text-zinc-500">
            Laatst gewijzigd {formatDateTime(addOn.updatedAt)} door {addOn.updatedBy}
          </p>
        </div>
        <LinkButton href={`/add-ons/${addOn.id}/bewerken`} variant="secondary">
          Wijzigen
        </LinkButton>
      </div>

      {addOn.apps.length > 0 && (
        <OverviewCard
          addOnId={addOn.id}
          overview={overview}
          updateFirst={updateFirst}
          orderHref={orderHref}
        />
      )}

      <Card title={`Apps (${addOn.apps.length})`}>
        {addOn.apps.length === 0 ? (
          <p className="text-sm text-zinc-600">
            Nog geen apps. Zoek hieronder de apps die bij deze add-on horen.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="py-2 pr-4 font-medium">App</th>
                  <th className="py-2 pr-4 font-medium">Uitgever</th>
                  <th className="py-2 pr-4 text-right font-medium">Omgevingen</th>
                  <th className="py-2 pr-4 font-medium">Toegevoegd</th>
                  <th className="py-2 font-medium">
                    <span className="sr-only">Acties</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {addOn.apps.map((app) => (
                  <tr key={app.appId} className="align-top">
                    <td className="py-2 pr-4">
                      <span className="font-medium">{app.name}</span>
                      <span className="block font-mono text-xs text-zinc-500">{app.appId}</span>
                    </td>
                    <td className="py-2 pr-4">{app.publisher}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{app.environmentCount}</td>
                    <td className="py-2 pr-4 text-xs text-zinc-600">
                      {formatDateTime(app.addedAt)}
                      <span className="block">{app.addedBy}</span>
                    </td>
                    <td className="py-2 text-right">
                      <RemoveAppButton
                        action={removeAppAction.bind(null, addOn.id, app.appId)}
                        appName={app.name}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {addOn.apps.length > 0 && <DependenciesCard addOnId={addOn.id} environments={environments} />}

      {/* Anchor, so a search lands back at this card. */}
      <div id="apps-toevoegen" className="scroll-mt-4">
        <Card title="Apps toevoegen">
          <div className="space-y-4">
            <form
              method="get"
              action={`/add-ons/${addOn.id}#apps-toevoegen`}
              className="flex max-w-md gap-2"
              role="search"
            >
              <Input
                name="zoek"
                defaultValue={search}
                placeholder="Naam, uitgever of app-ID"
                aria-label="Zoek een app"
              />
              <button
                type="submit"
                className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm hover:bg-zinc-100"
              >
                Zoeken
              </button>
            </form>
            <p className="text-xs text-zinc-500">
              Je kiest uit de AppSource-apps die in de opgehaalde omgevingen staan. Haal eerst de
              details van de omgevingen op als een app ontbreekt.
            </p>
            {search.length >= MIN_SEARCH_LENGTH &&
              (results.length === 0 ? (
                <p className="text-sm text-zinc-600">
                  Geen apps gevonden voor &quot;{search}&quot; die nog niet in deze add-on zitten.
                </p>
              ) : (
                // Keyed on the search, so a new search starts with a fresh form state.
                <AddAppsForm
                  key={search}
                  action={addAppsAction.bind(null, addOn.id)}
                  apps={results}
                />
              ))}
            {search.length > 0 && search.length < MIN_SEARCH_LENGTH && (
              <p className="text-sm text-zinc-600">Geef minstens {MIN_SEARCH_LENGTH} tekens in.</p>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}

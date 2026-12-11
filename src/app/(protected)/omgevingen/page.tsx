import Link from "next/link";
import { Suspense } from "react";
import { safeExternalUrl, statusClass, statusLabel, typeLabel } from "@/lib/environment-labels";
import { formatDate, formatDateTime, formatMonth } from "@/lib/format";
import { formatStorage } from "@/lib/storage";
import { requireUser } from "@/server/auth/session";
import { describeSyncError } from "@/server/environments/errors";
import {
  hasDetailsFilters,
  hasFilters,
  parseEnvironmentFilters,
  versionOptions,
} from "@/server/environments/filters";
import {
  countEnvironmentsWithoutDetails,
  listEnvironmentRows,
  listFilterOptions,
  listTenantsForSync,
  tenantsNeedingAttention,
  type EnvironmentListRow,
  type TenantForSync,
} from "@/server/environments/list";
import { MAX_DETAILS_BATCH } from "@/server/environments/details";
import { MAX_SYNC_BATCH } from "@/server/environments/service";
import { EnvironmentName } from "@/components/environment-name";
import { FilterForm } from "./filter-form";
import { RefreshAll } from "./refresh-all";
import { RowCheckbox, SelectAllCheckbox, SelectionBar, SelectionProvider } from "./selection";

export default function EnvironmentsPage({ searchParams }: PageProps<"/omgevingen">) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Omgevingen</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Omgevingen laden…</p>}>
        <EnvironmentList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function EnvironmentList({ searchParams }: Pick<PageProps<"/omgevingen">, "searchParams">) {
  await requireUser();
  const filters = parseEnvironmentFilters(await searchParams);
  const [rows, options, syncTenants, withoutDetails] = await Promise.all([
    listEnvironmentRows(filters),
    listFilterOptions(),
    listTenantsForSync(filters.klant),
    hasDetailsFilters(filters) ? countEnvironmentsWithoutDetails(filters) : Promise.resolve(0),
  ]);
  const filteredCustomer = filters.klant
    ? options.customers.find((customer) => customer.id === filters.klant)
    : undefined;
  const customerCount = new Set(rows.map((row) => row.customerId)).size;
  const attention = tenantsNeedingAttention(syncTenants);

  return (
    <div className="space-y-4">
      <FilterForm
        values={filters}
        hasFilters={hasFilters(filters)}
        options={{
          customers: options.customers.map((c) => ({ value: c.id, label: c.name })),
          types: options.types.map((t) => ({ value: t, label: typeLabel(t) })),
          versions: versionOptions(options.versions),
          countries: options.countries.map((c) => ({ value: c, label: c })),
          statuses: options.statuses.map((s) => ({ value: s, label: statusLabel(s) })),
          addOns: options.addOns.map((addOn) => ({ value: addOn.id, label: addOn.name })),
        }}
      />

      <RefreshAll
        tenants={syncTenants.map((tenant) => ({
          id: tenant.tenantId,
          label:
            tenant.tenantName === tenant.customerName
              ? tenant.customerName
              : `${tenant.customerName} / ${tenant.tenantName}`,
        }))}
        environments={rows.map((row) => ({
          id: row.id,
          label: `${row.customerName} / ${row.name}`,
        }))}
        tenantBatchSize={MAX_SYNC_BATCH}
        detailsBatchSize={MAX_DETAILS_BATCH}
        scopeLabel={filteredCustomer ? `klant ${filteredCustomer.name}` : "alle klanten"}
      />

      {filteredCustomer && (
        <p className="text-sm text-zinc-700">
          Klant: <span className="font-medium">{filteredCustomer.name}</span> ·{" "}
          <Link href={`/klanten/${filteredCustomer.id}`} className="hover:underline">
            naar klantpagina
          </Link>
        </p>
      )}

      <AttentionNotice neverSynced={attention.neverSynced} failed={attention.failed} />

      {withoutDetails > 0 && (
        <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
          {withoutDetails === 1
            ? "1 omgeving valt buiten de filters op updates of apps omdat de details ervan nog niet opgehaald zijn."
            : `${withoutDetails} omgevingen vallen buiten de filters op updates of apps omdat de details ervan nog niet opgehaald zijn.`}{" "}
          Kies &quot;Details&quot; bij vernieuwen om ze op te halen.
        </p>
      )}

      {/* Keyed on the filters: a new result starts with an empty selection. */}
      <SelectionProvider
        key={JSON.stringify(filters)}
        rows={rows.map((row) => ({ id: row.id, type: row.type, customerId: row.customerId }))}
      >
        <p className="text-sm text-zinc-600">
          {rows.length === 1 ? "1 omgeving" : `${rows.length} omgevingen`} bij{" "}
          {customerCount === 1 ? "1 klant" : `${customerCount} klanten`}
        </p>

        <SelectionBar addOnId={filters.addon ?? null} />

        {rows.length === 0 ? (
          <p className="text-sm text-zinc-600">
            {hasFilters(filters)
              ? "Geen omgevingen voor deze filters."
              : 'Nog geen omgevingen opgehaald. Gebruik "Alles vernieuwen" of haal ze op bij een klant.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                <tr>
                  <th className="w-8 py-2 pr-1 pl-3">
                    <SelectAllCheckbox />
                  </th>
                  <th className="px-3 py-2 font-medium">Klant / tenant</th>
                  <th className="px-3 py-2 font-medium">Omgeving</th>
                  <th className="px-3 py-2 font-medium">Type</th>
                  <th className="px-3 py-2 font-medium">Versie</th>
                  <th className="px-3 py-2 font-medium">Land</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 text-right font-medium">Opslag</th>
                  <th className="px-3 py-2 text-right font-medium">Updates</th>
                  <th className="px-3 py-2 font-medium">Volgende update</th>
                  <th className="px-3 py-2 font-medium">Laatst opgehaald</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {rows.map((row) => {
                  const url = safeExternalUrl(row.webClientLoginUrl);
                  return (
                    <tr key={row.id} className="hover:bg-zinc-50">
                      <td className="py-2 pr-1 pl-3">
                        <RowCheckbox id={row.id} label={`${row.customerName} / ${row.name}`} />
                      </td>
                      <td className="px-3 py-2">
                        <Link href={`/klanten/${row.customerId}`} className="hover:underline">
                          {row.customerName}
                        </Link>
                        {/* The tenant usually carries the customer's name: only show it when not. */}
                        {row.tenantName !== row.customerName && (
                          <span className="block text-xs text-zinc-500">{row.tenantName}</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <EnvironmentName id={row.id} name={row.name} bcUrl={url} />
                      </td>
                      <td className="px-3 py-2">{typeLabel(row.type)}</td>
                      <td className="px-3 py-2 font-mono text-xs">{row.version ?? "—"}</td>
                      <td className="px-3 py-2">{row.countryCode ?? "—"}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-xs ${statusClass(row.status)}`}
                        >
                          {statusLabel(row.status)}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                        {row.storageKb === null ? (
                          <span className="text-zinc-400" title="Opslag onbekend">
                            —
                          </span>
                        ) : (
                          formatStorage(row.storageKb)
                        )}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.updateCount === null ? (
                          <span className="text-zinc-400" title="Details nog niet opgehaald">
                            —
                          </span>
                        ) : row.updateCount > 0 ? (
                          <Link
                            href={`/omgevingen/${row.id}?updates=1`}
                            className="rounded bg-amber-50 px-1.5 py-0.5 text-xs text-amber-900 hover:underline"
                          >
                            {row.updateCount}
                          </Link>
                        ) : (
                          <span className="text-zinc-500">0</span>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <NextUpdate row={row} />
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-zinc-500">
                        {formatDateTime(row.lastFetchedAt)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SelectionProvider>
    </div>
  );
}

/** "28.6 · 15/12/2026", "28.7 · verwacht januari 2027", "Geen" or "—" (never fetched). */
function NextUpdate({ row }: { row: EnvironmentListRow }) {
  if (!row.detailsFetched) {
    return (
      <span className="text-zinc-400" title="Details nog niet opgehaald">
        —
      </span>
    );
  }
  if (!row.nextUpdateVersion) return <span className="text-zinc-500">Geen</span>;
  const when = row.nextUpdateAt
    ? formatDate(row.nextUpdateAt)
    : row.nextUpdateExpectedMonth
      ? `verwacht ${formatMonth(row.nextUpdateExpectedMonth)}`
      : null;
  return (
    <span>
      <span className="font-mono text-xs">{row.nextUpdateVersion}</span>
      {when && <span className="text-zinc-600"> · {when}</span>}
    </span>
  );
}

const MAX_LISTED = 10;

/** Warns that the list is incomplete for tenants that were never or not successfully fetched. */
function AttentionNotice({
  neverSynced,
  failed,
}: {
  neverSynced: TenantForSync[];
  failed: TenantForSync[];
}) {
  if (neverSynced.length === 0 && failed.length === 0) return null;
  return (
    <div className="space-y-2 rounded-md bg-amber-50 p-3 text-sm text-amber-900">
      <p className="font-medium">De lijst is mogelijk onvolledig.</p>
      {neverSynced.length > 0 && (
        <TenantLinks
          intro={
            neverSynced.length === 1
              ? "1 tenant is nog nooit opgehaald:"
              : `${neverSynced.length} tenants zijn nog nooit opgehaald:`
          }
          tenants={neverSynced}
        />
      )}
      {failed.length > 0 && (
        <TenantLinks
          intro={
            failed.length === 1
              ? "Bij 1 tenant mislukte de laatste ophaling (hieronder de oudere gegevens):"
              : `Bij ${failed.length} tenants mislukte de laatste ophaling (hieronder de oudere gegevens):`
          }
          tenants={failed}
          showError
        />
      )}
    </div>
  );
}

function TenantLinks({
  intro,
  tenants,
  showError = false,
}: {
  intro: string;
  tenants: TenantForSync[];
  showError?: boolean;
}) {
  const shown = tenants.slice(0, MAX_LISTED);
  return (
    <div>
      <p>{intro}</p>
      <ul className="list-disc pl-5">
        {shown.map((tenant) => (
          <li key={tenant.tenantId}>
            <Link href={`/klanten/${tenant.customerId}`} className="underline">
              {tenant.customerName}
            </Link>
            {tenant.tenantName !== tenant.customerName && ` / ${tenant.tenantName}`}
            {showError && tenant.lastSyncErrorCode && (
              <span className="text-amber-800">
                {" "}
                – {describeSyncError(tenant.lastSyncErrorCode).summary}
              </span>
            )}
          </li>
        ))}
        {tenants.length > MAX_LISTED && <li>en nog {tenants.length - MAX_LISTED} andere</li>}
      </ul>
    </div>
  );
}

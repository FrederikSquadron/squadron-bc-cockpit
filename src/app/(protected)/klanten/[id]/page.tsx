import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Alert, Card, LinkButton } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { adminConsentUrl } from "@/server/auth/admin-consent";
import { redirectUri } from "@/server/auth/msal";
import { requireUser } from "@/server/auth/session";
import { BC_ADMIN_SCOPE } from "@/server/bc-admin/client";
import { env } from "@/server/config/env";
import { getCustomerWithTenants } from "@/server/customers/service";
import { listEnvironmentsByTenant } from "@/server/environments/service";
import { addTenantAction, deleteTenantAction, renameTenantAction } from "../actions";
import { AddTenantForm, TenantRow } from "../tenant-forms";
import { EnvironmentsSection } from "./environments-section";

export default function CustomerPage({ params, searchParams }: PageProps<"/klanten/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/klanten" className="text-sm text-zinc-600 hover:underline">
        ← Alle klanten
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Klant laden…</p>}>
        <CustomerDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CustomerDetail({
  params,
  searchParams,
}: Pick<PageProps<"/klanten/[id]">, "params" | "searchParams">) {
  await requireUser();
  const { id } = await params;
  const { consent, consentError, consentTenant } = await searchParams;
  const customer = await getCustomerWithTenants(id);
  if (!customer) notFound();
  const environmentsByTenant = await listEnvironmentsByTenant(
    customer.tenants.map((tenant) => tenant.id),
  );
  const consentUrls = new Map(
    customer.tenants.map((tenant) => [
      tenant.id,
      adminConsentUrl({
        entraTenantId: tenant.entraTenantId,
        clientId: env().AUTH_ENTRA_CLIENT_ID,
        scope: BC_ADMIN_SCOPE,
        redirectUri: redirectUri(),
        returnTo: `/klanten/${customer.id}?consentTenant=${tenant.id}`,
      }),
    ]),
  );
  // After a successful consent, fetch that tenant's environments right away.
  const autoSyncTenantId =
    consent === "ok" && customer.tenants.some((tenant) => tenant.id === consentTenant)
      ? (consentTenant as string)
      : undefined;

  return (
    <>
      {consent === "ok" && (
        <Alert tone="success">
          Toestemming gegeven in de klanttenant.{" "}
          {autoSyncTenantId
            ? "De omgevingen worden nu opgehaald."
            : "Haal de omgevingen nu opnieuw op."}
        </Alert>
      )}
      {consent === "error" && (
        <Alert>
          Toestemming is niet gegeven
          {typeof consentError === "string" && consentError ? `: ${consentError}` : "."}
        </Alert>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{customer.name}</h1>
          <p className="text-sm text-zinc-600">
            Jira-sleutel: <span className="font-mono">{customer.jiraKey ?? "—"}</span>
          </p>
          <p className="text-xs text-zinc-500">
            Aangemaakt {formatDateTime(customer.createdAt)} door {customer.createdBy} · laatst
            gewijzigd {formatDateTime(customer.updatedAt)} door {customer.updatedBy}
          </p>
        </div>
        <LinkButton href={`/klanten/${customer.id}/bewerken`} variant="secondary">
          Klant wijzigen
        </LinkButton>
      </div>

      <EnvironmentsSection
        customerId={customer.id}
        tenants={customer.tenants}
        environmentsByTenant={environmentsByTenant}
        consentUrls={consentUrls}
        autoSyncTenantId={autoSyncTenantId}
      />

      <Card title={`Tenants (${customer.tenants.length})`}>
        {customer.tenants.length === 0 ? (
          <p className="text-sm text-zinc-600">Deze klant heeft nog geen tenants.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 text-zinc-600">
                <tr>
                  <th className="py-2 pr-4 font-medium">Naam</th>
                  <th className="py-2 pr-4 font-medium">Tenant-ID</th>
                  <th className="py-2 pr-4 font-medium">Toegevoegd</th>
                  <th className="py-2">
                    <span className="sr-only">Acties</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {customer.tenants.map((tenant) => (
                  <TenantRow
                    key={tenant.id}
                    tenant={{
                      name: tenant.name,
                      entraTenantId: tenant.entraTenantId,
                      createdLabel: formatDateTime(tenant.createdAt),
                    }}
                    renameAction={renameTenantAction.bind(null, customer.id, tenant.id)}
                    deleteAction={deleteTenantAction.bind(null, customer.id, tenant.id)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Tenant toevoegen">
        <AddTenantForm action={addTenantAction.bind(null, customer.id)} />
      </Card>
    </>
  );
}

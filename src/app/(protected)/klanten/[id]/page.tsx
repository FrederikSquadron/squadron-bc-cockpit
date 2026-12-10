import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card, LinkButton } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { requireUser } from "@/server/auth/session";
import { getCustomerWithTenants } from "@/server/customers/service";
import { addTenantAction, deleteTenantAction, renameTenantAction } from "../actions";
import { AddTenantForm, TenantRow } from "../tenant-forms";

export default function CustomerPage({ params }: PageProps<"/klanten/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/klanten" className="text-sm text-zinc-600 hover:underline">
        ← Alle klanten
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Klant laden…</p>}>
        <CustomerDetail params={params} />
      </Suspense>
    </div>
  );
}

async function CustomerDetail({ params }: Pick<PageProps<"/klanten/[id]">, "params">) {
  await requireUser();
  const { id } = await params;
  const customer = await getCustomerWithTenants(id);
  if (!customer) notFound();

  return (
    <>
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

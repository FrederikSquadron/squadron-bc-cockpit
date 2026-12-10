import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { requireUser } from "@/server/auth/session";
import { getCustomerWithTenants } from "@/server/customers/service";
import { deleteCustomerAction, updateCustomerAction } from "../../actions";
import { CustomerForm, DeleteCustomerForm } from "../../customer-forms";

export default function EditCustomerPage({ params }: PageProps<"/klanten/[id]/bewerken">) {
  return (
    <div className="max-w-xl space-y-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Klant laden…</p>}>
        <EditCustomer params={params} />
      </Suspense>
    </div>
  );
}

async function EditCustomer({ params }: Pick<PageProps<"/klanten/[id]/bewerken">, "params">) {
  await requireUser();
  const { id } = await params;
  const customer = await getCustomerWithTenants(id);
  if (!customer) notFound();

  return (
    <>
      <Link href={`/klanten/${customer.id}`} className="text-sm text-zinc-600 hover:underline">
        ← {customer.name}
      </Link>
      <h1 className="text-2xl font-semibold">Klant wijzigen</h1>
      <Card>
        <CustomerForm
          action={updateCustomerAction.bind(null, customer.id)}
          initialValues={{ name: customer.name, jiraKey: customer.jiraKey ?? "" }}
          submitLabel="Opslaan"
          cancelHref={`/klanten/${customer.id}`}
        />
      </Card>
      <Card title="Klant verwijderen">
        <DeleteCustomerForm
          action={deleteCustomerAction.bind(null, customer.id)}
          customerName={customer.name}
          tenantCount={customer.tenants.length}
        />
      </Card>
    </>
  );
}

import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import { getAddOn } from "@/server/add-ons/service";
import { requireUser } from "@/server/auth/session";
import { deleteAddOnAction, updateAddOnAction } from "../../actions";
import { AddOnForm, DeleteAddOnForm } from "../../add-on-forms";

export default function EditAddOnPage({ params }: PageProps<"/add-ons/[id]/bewerken">) {
  return (
    <div className="max-w-xl space-y-6">
      <Suspense fallback={<p className="text-sm text-zinc-500">Add-on laden…</p>}>
        <EditAddOn params={params} />
      </Suspense>
    </div>
  );
}

async function EditAddOn({ params }: Pick<PageProps<"/add-ons/[id]/bewerken">, "params">) {
  await requireUser();
  const { id } = await params;
  const addOn = await getAddOn(id);
  if (!addOn) notFound();

  return (
    <>
      <Link href={`/add-ons/${addOn.id}`} className="text-sm text-zinc-600 hover:underline">
        ← {addOn.name}
      </Link>
      <h1 className="text-2xl font-semibold">Add-on wijzigen</h1>
      <Card>
        <AddOnForm
          action={updateAddOnAction.bind(null, addOn.id)}
          initialValues={{ name: addOn.name, description: addOn.description ?? "" }}
          submitLabel="Opslaan"
          cancelHref={`/add-ons/${addOn.id}`}
        />
      </Card>
      <Card title="Add-on verwijderen">
        <DeleteAddOnForm action={deleteAddOnAction.bind(null, addOn.id)} addOnName={addOn.name} />
      </Card>
    </>
  );
}

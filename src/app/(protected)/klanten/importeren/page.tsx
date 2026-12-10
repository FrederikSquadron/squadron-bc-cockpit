import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { Alert } from "@/components/ui";
import { requireUser } from "@/server/auth/session";
import { TokenError } from "@/server/auth/tokens";
import { findTenantOwners, listCustomerOptions } from "@/server/customers/service";
import { GraphError } from "@/server/graph/client";
import {
  listDelegatedAdminCustomers,
  type DelegatedAdminCustomer,
} from "@/server/graph/delegated-admin";
import { importGdapAction } from "../actions";
import { ImportTable, type ImportRow } from "./import-table";

export default function ImportPage() {
  return (
    <div className="space-y-6">
      <Link href="/klanten" className="text-sm text-zinc-600 hover:underline">
        ← Alle klanten
      </Link>
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Importeren uit GDAP</h1>
        <p className="max-w-3xl text-sm text-zinc-600">
          Klanten met een actieve GDAP-relatie met Squadron, opgehaald uit Microsoft Graph. Niet
          elke GDAP-klant is een Business Central-klant: kies zelf welke tenants je importeert, als
          nieuwe klant of gekoppeld aan een bestaande klant.
        </p>
      </div>
      <Suspense
        fallback={<p className="text-sm text-zinc-500">GDAP-klanten ophalen bij Microsoft…</p>}
      >
        <GdapImport />
      </Suspense>
    </div>
  );
}

async function GdapImport() {
  await requireUser();

  let gdapCustomers: DelegatedAdminCustomer[];
  try {
    gdapCustomers = await listDelegatedAdminCustomers();
  } catch (error) {
    unstable_rethrow(error);
    console.error("[gdap] Listing delegated admin customers failed", error);
    return <GdapError error={error} />;
  }

  const [owners, customerOptions] = await Promise.all([
    findTenantOwners(gdapCustomers.map((customer) => customer.tenantId)),
    listCustomerOptions(),
  ]);
  const customerIdByName = new Map(customerOptions.map((c) => [c.name.toLowerCase(), c.id]));

  const rows: ImportRow[] = gdapCustomers.map((customer) => ({
    tenantId: customer.tenantId,
    displayName: customer.displayName,
    linkedTo: owners.get(customer.tenantId) ?? null,
    suggestedCustomerId: customerIdByName.get(customer.displayName.toLowerCase()) ?? null,
  }));

  if (rows.length === 0) {
    return (
      <Alert tone="info">
        Microsoft Graph gaf geen klanten met een actieve GDAP-relatie terug.
      </Alert>
    );
  }

  return <ImportTable rows={rows} customers={customerOptions} action={importGdapAction} />;
}

function GdapError({ error }: { error: unknown }) {
  const signInAgain = (
    <a
      href="/api/auth/login?returnTo=%2Fklanten%2Fimporteren"
      className="mt-3 inline-flex rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-700"
    >
      Opnieuw aanmelden
    </a>
  );

  let message: string;
  let action: React.ReactNode = null;
  let detail: string | undefined;

  if (error instanceof TokenError) {
    detail = error.entraCode;
    if (error.code === "consent_required") {
      message =
        "De app heeft nog geen toestemming (admin consent) voor de Microsoft Graph-machtiging DelegatedAdminRelationship.Read.All in de Squadron-tenant. Laat een beheerder admin consent geven in de app registration.";
    } else if (error.code === "interaction_required" || error.code === "no_session") {
      message = "Je aanmelding moet vernieuwd worden om GDAP-gegevens op te halen.";
      action = signInAgain;
    } else {
      message = "Er kon geen token voor Microsoft Graph opgehaald worden.";
    }
  } else if (error instanceof GraphError) {
    detail = [error.status && `HTTP ${error.status}`, error.graphCode].filter(Boolean).join(" · ");
    if (error.status === 401) {
      message = "Microsoft Graph aanvaardt je aanmelding niet meer.";
      action = signInAgain;
    } else if (error.status === 403) {
      message =
        "Microsoft Graph weigert de toegang. Je account heeft in de Squadron-tenant vermoedelijk geen rol die GDAP-relaties mag lezen (bv. via Partner Center), of de machtiging DelegatedAdminRelationship.Read.All ontbreekt.";
    } else {
      message = "GDAP-klanten ophalen bij Microsoft Graph is mislukt. Probeer het later opnieuw.";
    }
  } else {
    message = "GDAP-klanten ophalen is mislukt. Probeer het later opnieuw.";
  }

  return (
    <div role="alert" className="rounded-md bg-red-50 p-4 text-sm text-red-800">
      <p>{message}</p>
      {detail && <p className="mt-1 font-mono text-xs text-red-700">{detail}</p>}
      {action}
    </div>
  );
}

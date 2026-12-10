import { Card } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import type { Environment, Tenant } from "@/server/db/schema";
import { describeSyncError } from "@/server/environments/errors";
import { syncCustomerAction, syncTenantAction } from "../actions";
import { SyncButton } from "../sync-button";

/** Dutch labels for the environment status values documented for the Admin Center API. */
const STATUS_LABELS: Record<string, string> = {
  Active: "Actief",
  NotReady: "Niet klaar",
  Preparing: "Wordt voorbereid",
  Upgrading: "Wordt bijgewerkt",
  Removing: "Wordt verwijderd",
  CreatingFailed: "Aanmaken mislukt",
  RemovingFailed: "Verwijderen mislukt",
  SoftDeleting: "Wordt verwijderd (herstelbaar)",
  SoftDeletingFailed: "Verwijderen mislukt",
  SoftDeleted: "Verwijderd (herstelbaar)",
  Recovering: "Wordt hersteld",
  RecoveringFailed: "Herstellen mislukt",
};

const TYPE_LABELS: Record<string, string> = { Production: "Productie", Sandbox: "Sandbox" };

function statusClass(status: string | null): string {
  if (status === "Active") return "bg-green-50 text-green-800";
  if (status?.endsWith("Failed")) return "bg-red-50 text-red-800";
  return "bg-zinc-100 text-zinc-700";
}

export function EnvironmentsSection({
  customerId,
  tenants,
  environmentsByTenant,
  consentUrls,
  autoSyncTenantId,
}: {
  customerId: string;
  tenants: Tenant[];
  environmentsByTenant: Map<string, Environment[]>;
  /** Admin consent URL per tenant (database ID). */
  consentUrls: Map<string, string>;
  /** Tenant whose environments are fetched on load (right after admin consent). */
  autoSyncTenantId?: string;
}) {
  return (
    <Card
      title="Business Central-omgevingen"
      actions={
        tenants.length > 1 ? (
          <SyncButton
            action={syncCustomerAction.bind(null, customerId)}
            label="Alles vernieuwen"
            showTenantNames
          />
        ) : undefined
      }
    >
      {tenants.length === 0 ? (
        <p className="text-sm text-zinc-600">Voeg eerst een tenant toe.</p>
      ) : (
        <div className="space-y-8">
          {tenants.map((tenant) => (
            <TenantEnvironments
              key={tenant.id}
              customerId={customerId}
              tenant={tenant}
              environments={environmentsByTenant.get(tenant.id) ?? []}
              consentUrl={consentUrls.get(tenant.id)}
              autoSync={tenant.id === autoSyncTenantId}
            />
          ))}
          <p className="text-xs text-zinc-500">
            Omgevingen worden opgehaald met jouw account via GDAP. Zie je een omgeving niet, dan kan
            de klant de partnertoegang voor die omgeving uitgeschakeld hebben (instelling
            &quot;Partner access&quot; in het Business Central-beheercentrum).
          </p>
        </div>
      )}
    </Card>
  );
}

function TenantEnvironments({
  customerId,
  tenant,
  environments,
  consentUrl,
  autoSync,
}: {
  customerId: string;
  tenant: Tenant;
  environments: Environment[];
  consentUrl: string | undefined;
  autoSync: boolean;
}) {
  // While the automatic fetch after consent runs, the old (consent) error is outdated.
  const error =
    !autoSync && tenant.lastSyncStatus === "error" && tenant.lastSyncErrorCode
      ? { code: tenant.lastSyncErrorCode, ...describeSyncError(tenant.lastSyncErrorCode) }
      : null;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="font-medium">{tenant.name}</h3>
          <p className="text-xs text-zinc-500">
            {tenant.lastSyncAt
              ? `Laatst opgehaald ${formatDateTime(tenant.lastSyncAt)}${
                  tenant.lastSyncStatus === "error" ? " (mislukt)" : ""
                }`
              : "Nog nooit opgehaald"}
          </p>
        </div>
        <SyncButton
          action={syncTenantAction.bind(null, customerId, tenant.id)}
          label="Omgevingen ophalen"
          autoStart={autoSync}
        />
      </div>

      {error && (
        <div role="alert" className="space-y-1 rounded-md bg-red-50 p-3 text-sm text-red-800">
          <p>{error.summary}</p>
          {error.kind === "consent" && consentUrl && (
            <p>
              <a href={consentUrl} className="font-medium underline">
                Toestemming geven in deze tenant
              </a>{" "}
              (aanmelden met een account dat apps mag goedkeuren in de klanttenant; daarna kom je
              hier terug).
            </p>
          )}
          <p className="font-mono text-xs break-words text-red-700">
            {error.code}: {tenant.lastSyncErrorMessage}
          </p>
          {environments.length > 0 && (
            <p className="text-xs">
              Hieronder staan de gegevens van de laatste geslaagde ophaling.
            </p>
          )}
        </div>
      )}

      {environments.length === 0 ? (
        tenant.lastSyncStatus === "ok" && (
          <p className="text-sm text-zinc-600">Geen omgevingen gevonden in deze tenant.</p>
        )
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 text-zinc-600">
              <tr>
                <th className="py-2 pr-4 font-medium">Naam</th>
                <th className="py-2 pr-4 font-medium">Type</th>
                <th className="py-2 pr-4 font-medium">Versie</th>
                <th className="py-2 pr-4 font-medium">Land</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 font-medium">Laatst opgehaald</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {environments.map((env) => (
                <tr key={env.id}>
                  <td className="py-2 pr-4 font-medium">
                    {env.webClientLoginUrl?.startsWith("https://") ? (
                      <a
                        href={env.webClientLoginUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="hover:underline"
                      >
                        {env.name}
                      </a>
                    ) : (
                      env.name
                    )}
                  </td>
                  <td className="py-2 pr-4">{TYPE_LABELS[env.type] ?? env.type}</td>
                  <td className="py-2 pr-4 font-mono text-xs">{env.version ?? "—"}</td>
                  <td className="py-2 pr-4">{env.countryCode ?? "—"}</td>
                  <td className="py-2 pr-4">
                    <span className={`rounded px-1.5 py-0.5 text-xs ${statusClass(env.status)}`}>
                      {env.status ? (STATUS_LABELS[env.status] ?? env.status) : "—"}
                    </span>
                  </td>
                  <td className="py-2 text-zinc-500">{formatDateTime(env.lastFetchedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

import Link from "next/link";
import { Card } from "@/components/ui";
import { safeExternalUrl, statusClass, statusLabel, typeLabel } from "@/lib/environment-labels";
import { formatDateTime } from "@/lib/format";
import { environmentListHref } from "@/lib/links";
import { countAgainstLimit, formatStorage, storageUsage, type StorageLevel } from "@/lib/storage";
import type { Environment, Tenant } from "@/server/db/schema";
import { describeSyncError } from "@/server/environments/errors";
import { syncCustomerAction, syncTenantAction } from "../actions";
import { SyncButton } from "../sync-button";
import { EnvironmentName } from "@/components/environment-name";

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
        tenants.length > 0 ? (
          <div className="flex items-start gap-3">
            <Link
              href={environmentListHref({ klant: customerId })}
              className="py-1.5 text-sm text-zinc-600 hover:underline"
            >
              Bekijk in omgevingenlijst
            </Link>
            {tenants.length > 1 && (
              <SyncButton
                action={syncCustomerAction.bind(null, customerId)}
                label="Alles vernieuwen"
                showTenantNames
              />
            )}
          </div>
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

      <TenantStorage tenant={tenant} environments={environments} />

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
                <th className="py-2 pr-4 text-right font-medium">Opslag</th>
                <th className="py-2 font-medium">Laatst opgehaald</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {environments.map((env) => (
                <tr key={env.id}>
                  <td className="py-2 pr-4 font-medium">
                    <EnvironmentName
                      id={env.id}
                      name={env.name}
                      bcUrl={safeExternalUrl(env.webClientLoginUrl)}
                    />
                  </td>
                  <td className="py-2 pr-4">{typeLabel(env.type)}</td>
                  <td className="py-2 pr-4 font-mono text-xs">{env.version ?? "—"}</td>
                  <td className="py-2 pr-4">{env.countryCode ?? "—"}</td>
                  <td className="py-2 pr-4">
                    <span className={`rounded px-1.5 py-0.5 text-xs ${statusClass(env.status)}`}>
                      {statusLabel(env.status)}
                    </span>
                  </td>
                  <td className="py-2 pr-4 text-right whitespace-nowrap tabular-nums">
                    {formatStorage(env.storageKb)}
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

const BAR_CLASS: Record<StorageLevel, string> = {
  ok: "bg-green-600",
  warning: "bg-amber-500",
  critical: "bg-red-600",
  over: "bg-red-600",
};

/** Used storage against the quota, and the environment count against the limits. */
function TenantStorage({ tenant, environments }: { tenant: Tenant; environments: Environment[] }) {
  if (!tenant.storageLastSyncAt) {
    return tenant.lastSyncAt ? (
      <p className="text-xs text-zinc-500">
        Opslag en quota nog niet opgehaald. Haal de omgevingen opnieuw op.
      </p>
    ) : null;
  }
  const used = tenant.storageUsedKb;
  const usage = used === null ? null : storageUsage(used, tenant.storageQuotaKb);
  const production = environments.filter((env) => env.type === "Production").length;
  const sandbox = environments.filter((env) => env.type === "Sandbox").length;
  const overEnvironments =
    (tenant.productionQuota !== null && production > tenant.productionQuota) ||
    (tenant.sandboxQuota !== null && sandbox > tenant.sandboxQuota);

  return (
    <div className="space-y-2 rounded-md border border-zinc-200 p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p>
          <span className="font-medium">Opslag:</span>{" "}
          {used === null ? (
            "onbekend"
          ) : tenant.storageQuotaKb === null ? (
            <>{formatStorage(used)} · quota onbekend</>
          ) : (
            <>
              {formatStorage(used)} van {formatStorage(tenant.storageQuotaKb)}
              {usage && ` (${usage.percent}%)`}
            </>
          )}
        </p>
        <p className="text-zinc-700">
          Productie: {countAgainstLimit(production, tenant.productionQuota)} · Sandbox:{" "}
          {countAgainstLimit(sandbox, tenant.sandboxQuota)}
        </p>
      </div>
      {usage && (
        <div className="space-y-1">
          <div
            className="h-3 overflow-hidden rounded-full bg-zinc-200"
            role="meter"
            aria-label="Gebruikte opslag"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(usage.percent, 100)}
          >
            <div
              className={`h-full ${BAR_CLASS[usage.level]}`}
              style={{ width: `${Math.min(usage.percent, 100)}%` }}
            />
          </div>
          {used !== null && tenant.storageQuotaKb !== null && (
            <div className="flex justify-between text-xs text-zinc-600">
              <span>{formatStorage(used)} gebruikt</span>
              <span>
                {used <= tenant.storageQuotaKb
                  ? `${formatStorage(tenant.storageQuotaKb - used)} beschikbaar`
                  : `${formatStorage(used - tenant.storageQuotaKb)} boven quota`}
              </span>
            </div>
          )}
        </div>
      )}
      {usage?.level === "warning" && (
        <p className="text-amber-800">De tenant gebruikt 70% of meer van zijn opslagquota.</p>
      )}
      {usage?.level === "critical" && (
        <p className="text-red-800">
          De tenant gebruikt 85% of meer van zijn opslagquota: bijna vol.
        </p>
      )}
      {(usage?.level === "over" || overEnvironments) && (
        <p className="text-red-800">
          {usage?.level === "over"
            ? "De opslagquota is overschreden"
            : "Er zijn meer omgevingen dan toegelaten"}
          : nieuwe omgevingen aanmaken of kopiëren is geblokkeerd. De bestaande omgevingen blijven
          werken.
        </p>
      )}
      {tenant.storageLastSyncStatus === "error" && (
        <p className="text-xs text-red-700">
          Opslag of quota konden niet (volledig) opgehaald worden bij de laatste ophaling
          {tenant.storageLastSyncErrorCode && (
            <span className="font-mono"> ({tenant.storageLastSyncErrorCode})</span>
          )}
          . De getoonde waarden kunnen ouder zijn.
        </p>
      )}
      <p className="text-xs text-zinc-500">
        Opgehaald {formatDateTime(tenant.storageLastSyncAt)}. De opslag per omgeving staat in de
        tabel hieronder; per tabel zie je ze in BC op de pagina Table Information.
      </p>
    </div>
  );
}

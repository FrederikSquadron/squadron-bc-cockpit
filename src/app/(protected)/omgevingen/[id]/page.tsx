import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui";
import {
  ringLabel,
  safeExternalUrl,
  statusClass,
  statusLabel,
  typeLabel,
} from "@/lib/environment-labels";
import { formatDateTime, formatMonth } from "@/lib/format";
import { toBrusselsParts } from "@/lib/time";
import { formatUpdateWindow } from "@/lib/update-window";
import { environmentListHref } from "@/lib/links";
import { formatStorage, tableInformationUrl } from "@/lib/storage";
import { addOnNamesByApp } from "@/server/add-ons/service";
import { requireUser } from "@/server/auth/session";
import { isDetailsSyncable } from "@/server/environments/details";
import { describeSyncError } from "@/server/environments/errors";
import { getEnvironmentDetail } from "@/server/environments/list";
import { isGaTarget } from "@/server/runs/schedule";
import {
  ALL_ACTIONS_LIMIT,
  APP_UPDATE_BATCH,
  countEnvironmentActions,
  listRecentEnvironmentActions,
  openOperationStatusByApp,
} from "@/server/runs/service";
import type { Environment } from "@/server/db/schema";
import { AppsTable } from "./apps-table";
import { Fact } from "./fact";
import type { ActionEnvironment } from "./app-update-dialog";
import { RecentActions } from "./recent-actions";
import { RefreshDetailsButton } from "./refresh-details-button";
import { ScheduleUpdateButton, type SchedulableTarget } from "./schedule-update-button";
import { UpdateCard } from "./update-card";
import { UpdateWindowButton } from "./update-window-button";

export default function EnvironmentPage({ params, searchParams }: PageProps<"/omgevingen/[id]">) {
  return (
    <div className="space-y-6">
      <Link href="/omgevingen" className="text-sm text-zinc-600 hover:underline">
        ← Alle omgevingen
      </Link>
      <Suspense fallback={<p className="text-sm text-zinc-500">Omgeving laden…</p>}>
        <EnvironmentDetail params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function EnvironmentDetail({
  params,
  searchParams,
}: Pick<PageProps<"/omgevingen/[id]">, "params" | "searchParams">) {
  await requireUser();
  const { id } = await params;
  const { updates, acties } = await searchParams;
  const showAllActions = acties === "alle";
  const [detail, recentActions, actionCount, openOperations] = await Promise.all([
    getEnvironmentDetail(id),
    showAllActions
      ? listRecentEnvironmentActions(id, ALL_ACTIONS_LIMIT)
      : listRecentEnvironmentActions(id),
    countEnvironmentActions(id),
    openOperationStatusByApp(id),
  ]);
  if (!detail) notFound();
  const addOnsByApp = await addOnNamesByApp(detail.apps.map((app) => app.appId));

  const env = detail.environment;
  // Write actions only on active environments (BC refuses the others anyway).
  const actionEnvironment: ActionEnvironment | null = isDetailsSyncable(env.status)
    ? { id: env.id, name: env.name, type: env.type, updateWindow: updateWindowText(env) }
    : null;
  const bcUrl = safeExternalUrl(env.webClientLoginUrl);
  const updateCount = detail.apps.filter((app) => app.availableVersion !== null).length;
  const error =
    env.detailsLastSyncStatus === "error" && env.detailsLastSyncErrorCode
      ? { code: env.detailsLastSyncErrorCode, ...describeSyncError(env.detailsLastSyncErrorCode) }
      : null;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-sm text-zinc-600">
            <Link href={`/klanten/${detail.customerId}`} className="hover:underline">
              {detail.customerName}
            </Link>{" "}
            / {detail.tenantName}
          </p>
          <h1 className="text-2xl font-semibold">{env.name}</h1>
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          {bcUrl && (
            <a href={bcUrl} target="_blank" rel="noreferrer" className="hover:underline">
              Openen in BC ↗
            </a>
          )}
          <Link
            href={environmentListHref({ klant: detail.customerId })}
            className="hover:underline"
          >
            Omgevingen van deze klant
          </Link>
        </div>
      </div>

      <dl className="grid grid-cols-2 gap-x-8 gap-y-3 text-sm sm:grid-cols-4 lg:grid-cols-7">
        <Fact label="Type">{typeLabel(env.type)}</Fact>
        <Fact label="Versie">
          <span className="font-mono">{env.version ?? "—"}</span>
        </Fact>
        <Fact label="Status">
          <span className={`rounded px-1.5 py-0.5 text-xs ${statusClass(env.status)}`}>
            {statusLabel(env.status)}
          </span>
        </Fact>
        <Fact label="Land">{env.countryCode ?? "—"}</Fact>
        <Fact label="Datacenter">{env.locationName ?? "—"}</Fact>
        <Fact label="Releasering">{ringLabel(env.ringName)}</Fact>
        <Fact label="Opslag">
          <span className="tabular-nums">
            {env.storageFetchedAt ? formatStorage(env.storageKb) : "—"}
          </span>
          {actionEnvironment && (
            <a
              href={tableInformationUrl(detail.entraTenantId, env.name)}
              target="_blank"
              rel="noreferrer"
              className="ml-2 text-xs text-zinc-600 hover:underline"
              title="Grootte per tabel, op de pagina Table Information in BC"
            >
              per tabel ↗
            </a>
          )}
        </Fact>
      </dl>
      <p className="-mt-3 text-xs text-zinc-500">
        Omgeving laatst opgehaald {formatDateTime(env.lastFetchedAt)}
      </p>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-4">
          <p className="text-sm text-zinc-600">
            {env.detailsLastSyncAt
              ? `Apps en updates laatst opgehaald ${formatDateTime(env.detailsLastSyncAt)}${
                  env.detailsLastSyncStatus === "error" ? " (mislukt)" : ""
                }.`
              : "Apps en updates zijn nog nooit opgehaald."}
            {!isDetailsSyncable(env.status) &&
              " Ze worden alleen opgehaald voor actieve omgevingen."}
          </p>
          {isDetailsSyncable(env.status) && <RefreshDetailsButton environmentId={env.id} />}
        </div>

        {error && (
          <div role="alert" className="space-y-1 rounded-md bg-red-50 p-3 text-sm text-red-800">
            <p>{error.summary}</p>
            {error.kind === "consent" && (
              <p>
                Geef toestemming via de{" "}
                <Link href={`/klanten/${detail.customerId}`} className="font-medium underline">
                  klantpagina
                </Link>
                .
              </p>
            )}
            <p className="font-mono text-xs break-words text-red-700">
              {error.code}: {env.detailsLastSyncErrorMessage}
            </p>
            {env.updateTargets !== null && (
              <p className="text-xs">
                Hieronder staan de gegevens van de laatste geslaagde ophaling.
              </p>
            )}
          </div>
        )}
      </section>

      <UpdateCard
        environment={env}
        action={
          actionEnvironment && env.updateTargets ? (
            <ScheduleUpdateButton
              environment={actionEnvironment}
              targets={schedulableTargets(env)}
              defaultDate={env.nextUpdateAt ? toBrusselsParts(env.nextUpdateAt).date : ""}
              defaultTime={defaultScheduleTime(env)}
            />
          ) : undefined
        }
        windowAction={
          actionEnvironment ? (
            <UpdateWindowButton
              environment={actionEnvironment}
              current={{
                start: env.updateWindowStart,
                end: env.updateWindowEnd,
                timeZoneId: env.updateWindowTimeZone,
              }}
              nextUpdate={
                env.nextUpdateVersion && env.nextUpdateAt
                  ? `${env.nextUpdateVersion} op ${formatDateTime(env.nextUpdateAt)}`
                  : null
              }
            />
          ) : undefined
        }
      />

      <Card
        title={
          env.detailsLastSyncStatus === "ok" || detail.apps.length > 0
            ? `Apps (${detail.apps.length}, ${updateCount} met update)`
            : "Apps"
        }
      >
        <div className="space-y-4">
          {detail.apps.length > 0 ? (
            <AppsTable
              initialOnlyUpdates={updates === "1"}
              actions={
                actionEnvironment
                  ? { environment: actionEnvironment, batchSize: APP_UPDATE_BATCH, openOperations }
                  : null
              }
              apps={detail.apps.map((app) => ({
                appId: app.appId,
                name: app.name,
                publisher: app.publisher,
                version: app.version,
                appType: app.appType,
                state: app.state,
                lastUpdateAttemptResult: app.lastUpdateAttemptResult,
                availableVersion: app.availableVersion,
                requirementCount: Array.isArray(app.updateRequirements)
                  ? app.updateRequirements.length
                  : 0,
                addOns: addOnsByApp.get(app.appId.toLowerCase()) ?? [],
              }))}
            />
          ) : (
            <p className="text-sm text-zinc-600">
              {env.detailsLastSyncStatus === "ok" ? "Geen apps gevonden." : "Nog niet opgehaald."}
            </p>
          )}
        </div>
      </Card>

      <RecentActions
        actions={recentActions}
        total={actionCount}
        showAll={showAllActions}
        pagePath={`/omgevingen/${env.id}`}
        environmentId={actionEnvironment ? actionEnvironment.id : null}
      />
    </>
  );
}

/** "22:00 – 04:00 (Romance Standard Time)", or null when no window is set. */
function updateWindowText(env: Environment): string | null {
  return formatUpdateWindow(env.updateWindowStart, env.updateWindowEnd, env.updateWindowTimeZone);
}

/** Start of the update window, but only when it's Belgian time ("Romance Standard Time"). */
function defaultScheduleTime(env: Environment): string {
  const start = env.updateWindowStart ?? "";
  return env.updateWindowTimeZone === "Romance Standard Time" && /^\d{2}:\d{2}$/.test(start)
    ? start
    : "";
}

/** GA target versions for the schedule dialog, with their limits in Belgian time. */
function schedulableTargets(env: Environment): SchedulableTarget[] {
  return (env.updateTargets ?? []).filter(isGaTarget).map((target) => {
    const latest = target.latestSelectableDateTime
      ? new Date(target.latestSelectableDateTime)
      : null;
    return {
      version: target.targetVersion,
      available: target.available,
      selected: target.selected,
      expectedLabel: target.expectedMonth ? formatMonth(target.expectedMonth) : null,
      latestDate: latest ? toBrusselsParts(latest).date : null,
      latestLabel: latest ? formatDateTime(latest) : null,
    };
  });
}

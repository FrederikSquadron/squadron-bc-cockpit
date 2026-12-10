import "server-only";
import { and, desc, eq, ilike, inArray, isNull, not, or, sql } from "drizzle-orm";
import { mapWithLimit } from "@/lib/concurrency";
import { withDelegatedTokens } from "@/server/auth/tokens";
import { getUninstallRequirements } from "@/server/bc-admin/app-operations";
import { isGuid } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { addOnApps, customers, environmentApps, environments, tenants } from "@/server/db/schema";
import { isDetailsSyncable } from "@/server/environments/details";
import { describeSyncError, toSyncFailure } from "@/server/environments/errors";
import { loadEnvironments } from "@/server/runs/service";
import {
  buildDependencyView,
  type AddOnAppDependencies,
  type DependentRef,
} from "./dependency-graph";

/** BC calls at the same time; one per app of the environment. */
const PARALLEL_CALLS = 5;
/** Upper bound of apps asked per lookup, so one lookup stays short. */
const MAX_APPS = 150;

export type DependencyEnvironment = {
  id: string;
  label: string;
  /** Apps of the add-on installed there. */
  appCount: number;
};

/** Active environments with at least one app of the add-on, most apps first. */
export async function dependencyEnvironments(addOnId: string): Promise<DependencyEnvironment[]> {
  if (!isGuid(addOnId)) return [];
  const appCount = sql<number>`count(distinct ${environmentApps.appId})`.mapWith(Number);
  const rows = await db()
    .select({
      id: environments.id,
      name: environments.name,
      status: environments.status,
      customerName: customers.name,
      appCount,
    })
    .from(environmentApps)
    .innerJoin(addOnApps, eq(addOnApps.appId, environmentApps.appId))
    .innerJoin(environments, eq(environments.id, environmentApps.environmentId))
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(eq(addOnApps.addOnId, addOnId))
    .groupBy(environments.id, customers.name)
    .orderBy(desc(appCount), sql`lower(${customers.name})`, environments.name)
    .limit(200);
  return rows
    .filter((row) => isDetailsSyncable(row.status))
    .map((row) => ({
      id: row.id,
      label: `${row.customerName} / ${row.name}`,
      appCount: row.appCount,
    }));
}

export type DependencyLookup =
  | {
      ok: true;
      apps: AddOnAppDependencies[];
      /** Apps of the environment asked, and how many of those calls failed. */
      checked: number;
      failed: number;
      failureMessage: string | null;
    }
  | { ok: false; message: string };

/**
 * Asks BC, for every AppSource app in the environment (not Microsoft's), which apps
 * depend on it, and turns that around per app of the add-on. Read-only; nothing stored.
 */
export async function lookUpDependencies(
  addOnId: string,
  environmentId: string,
): Promise<DependencyLookup> {
  if (!isGuid(addOnId) || !isGuid(environmentId)) {
    return { ok: false, message: "Ongeldige aanvraag." };
  }
  const [members, contexts] = await Promise.all([
    db()
      .select({ appId: addOnApps.appId, name: addOnApps.name })
      .from(addOnApps)
      .where(eq(addOnApps.addOnId, addOnId)),
    loadEnvironments([environmentId]),
  ]);
  const env = contexts.get(environmentId);
  if (!env) return { ok: false, message: "Omgeving niet gevonden." };
  if (!isDetailsSyncable(env.status)) return { ok: false, message: "De omgeving is niet actief." };
  if (members.length === 0) return { ok: false, message: "Voeg eerst een app toe aan de add-on." };

  const memberIds = members.map((member) => member.appId);
  const installed = await db()
    .select({
      appId: environmentApps.appId,
      name: environmentApps.name,
      publisher: environmentApps.publisher,
    })
    .from(environmentApps)
    .where(
      and(
        eq(environmentApps.environmentId, environmentId),
        or(isNull(environmentApps.appType), sql`lower(${environmentApps.appType}) = 'global'`),
        // Microsoft's apps don't depend on add-ons; the add-on's own apps always count.
        or(
          not(ilike(environmentApps.publisher, "microsoft%")),
          inArray(environmentApps.appId, memberIds),
        ),
      ),
    )
    .orderBy(environmentApps.name)
    .limit(MAX_APPS);

  const failures: string[] = [];
  const dependents = new Map<string, DependentRef[]>();
  const describe = (error: unknown) => {
    const failure = toSyncFailure(error);
    // For an unexpected answer, BC's own response is the useful part.
    const detail = failure.code === "UnexpectedResponse" ? ` ${failure.message}` : "";
    return `${describeSyncError(failure.code).summary}${detail} (${failure.code})`;
  };
  try {
    await withDelegatedTokens((getToken) =>
      mapWithLimit(installed, PARALLEL_CALLS, async (app) => {
        try {
          const list = await getUninstallRequirements(
            env.entraTenantId,
            env.name,
            app.appId,
            getToken,
          );
          dependents.set(app.appId, list);
        } catch (error) {
          failures.push(describe(error));
        }
      }),
    );
  } catch (error) {
    // No token session (signed out): nothing was asked.
    return {
      ok: false,
      message: `De afhankelijkheden konden niet opgehaald worden. ${describe(error)}`,
    };
  }

  if (installed.length > 0 && failures.length === installed.length) {
    return {
      ok: false,
      message: `De afhankelijkheden konden niet opgehaald worden. ${failures[0]}`,
    };
  }
  return {
    ok: true,
    apps: buildDependencyView({ addOnApps: members, installed, dependents }),
    checked: installed.length,
    failed: failures.length,
    failureMessage: failures[0] ?? null,
  };
}

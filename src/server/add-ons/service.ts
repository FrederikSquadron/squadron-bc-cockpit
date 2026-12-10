import "server-only";
import { and, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import type { MutationResult } from "@/server/customers/service";
import { isGuid, toFieldErrors } from "@/server/customers/validation";
import { db } from "@/server/db/client";
import { isForeignKeyViolation, uniqueViolation } from "@/server/db/errors";
import { escapeLike } from "@/server/db/like";
import {
  addOnApps,
  addOns,
  customers,
  environmentApps,
  environments,
  tenants,
} from "@/server/db/schema";
import { summarizeAddOn, type AddOnOverview } from "./overview";
import { addOnInputSchema, parseAppIds } from "./validation";

/**
 * Add-on catalog: named groups of AppSource apps. Callers (pages, Server Actions) must
 * have verified the session first; `actor` is the signed-in user's e-mail.
 */

const ADD_ON_NOT_FOUND = "Deze add-on bestaat niet (meer).";

function nameConflict(error: unknown): MutationResult<never> | undefined {
  return uniqueViolation(error) === "add_on_name_lower_uq"
    ? { ok: false, fieldErrors: { name: "Er bestaat al een add-on met deze naam." } }
    : undefined;
}

const byLowerName = sql`lower(${addOns.name})`;

// ---------- Queries ----------

export type AddOnListItem = {
  id: string;
  name: string;
  description: string | null;
  appCount: number;
  /** Environments with at least one app of the add-on. */
  environmentCount: number;
  /** Of those, environments where an app of the add-on has an update. */
  withUpdateCount: number;
};

// Explicit aliases: Drizzle leaves column names unqualified in single-table selects.
const appCount = sql<number>`(select count(*) from add_on_app x where x.add_on_id = add_on.id)`;
const environmentCount = sql<number>`(select count(distinct ea.environment_id) from environment_app ea inner join add_on_app x on x.app_id = ea.app_id where x.add_on_id = add_on.id)`;
const withUpdateCount = sql<number>`(select count(distinct ea.environment_id) from environment_app ea inner join add_on_app x on x.app_id = ea.app_id where x.add_on_id = add_on.id and ea.available_version is not null)`;

export async function listAddOns(): Promise<AddOnListItem[]> {
  return db()
    .select({
      id: addOns.id,
      name: addOns.name,
      description: addOns.description,
      appCount: appCount.mapWith(Number),
      environmentCount: environmentCount.mapWith(Number),
      withUpdateCount: withUpdateCount.mapWith(Number),
    })
    .from(addOns)
    .orderBy(byLowerName);
}

/** Versions of the add-on's apps in every environment that has at least one of them. */
export async function getAddOnOverview(
  id: string,
  apps: { appId: string; name: string }[],
): Promise<AddOnOverview> {
  if (!isGuid(id)) return summarizeAddOn([], []);
  const rows = await db()
    .select({
      environmentId: environments.id,
      environmentName: environments.name,
      environmentType: environments.type,
      environmentStatus: environments.status,
      detailsLastSyncAt: environments.detailsLastSyncAt,
      customerName: customers.name,
      tenantName: tenants.name,
      appId: environmentApps.appId,
      version: environmentApps.version,
      availableVersion: environmentApps.availableVersion,
    })
    .from(environmentApps)
    .innerJoin(addOnApps, eq(addOnApps.appId, environmentApps.appId))
    .innerJoin(environments, eq(environments.id, environmentApps.environmentId))
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(eq(addOnApps.addOnId, id));
  return summarizeAddOn(apps, rows);
}

/** Names of the add-ons each app belongs to, for the given app IDs. */
export async function addOnNamesByApp(appIds: string[]): Promise<Map<string, string[]>> {
  const ids = [...new Set(appIds.map((id) => id.toLowerCase()))].filter(isGuid);
  if (ids.length === 0) return new Map();
  const rows = await db()
    .select({ appId: addOnApps.appId, name: addOns.name })
    .from(addOnApps)
    .innerJoin(addOns, eq(addOns.id, addOnApps.addOnId))
    .where(inArray(addOnApps.appId, ids))
    .orderBy(byLowerName);
  const byApp = new Map<string, string[]>();
  for (const row of rows) byApp.set(row.appId, [...(byApp.get(row.appId) ?? []), row.name]);
  return byApp;
}

export type AddOnAppItem = {
  appId: string;
  name: string;
  publisher: string;
  addedAt: Date;
  addedBy: string;
  /** Environments where the app is installed. */
  environmentCount: number;
};

export async function getAddOn(id: string) {
  if (!isGuid(id)) return null;
  const [addOn] = await db().select().from(addOns).where(eq(addOns.id, id)).limit(1);
  if (!addOn) return null;
  const apps: AddOnAppItem[] = await db()
    .select({
      appId: addOnApps.appId,
      name: addOnApps.name,
      publisher: addOnApps.publisher,
      addedAt: addOnApps.addedAt,
      addedBy: addOnApps.addedBy,
      environmentCount:
        sql<number>`(select count(distinct ea.environment_id) from environment_app ea where ea.app_id = ${addOnApps.appId})`.mapWith(
          Number,
        ),
    })
    .from(addOnApps)
    .where(eq(addOnApps.addOnId, id))
    .orderBy(sql`lower(${addOnApps.name})`);
  return { ...addOn, apps };
}

export type KnownApp = {
  appId: string;
  name: string;
  publisher: string;
  environmentCount: number;
};

/** Shortest search term for known apps. */
export const MIN_SEARCH_LENGTH = 2;
const MAX_SEARCH_RESULTS = 50;

/** AppSource apps (global, not PTEs) as installed in the environments, one row per app ID. */
function knownApps(where: SQL | undefined) {
  return db()
    .select({
      appId: environmentApps.appId,
      // Names can differ between versions; any of them identifies the app.
      name: sql<string>`max(${environmentApps.name})`,
      publisher: sql<string>`max(${environmentApps.publisher})`,
      environmentCount: sql<number>`count(distinct ${environmentApps.environmentId})`.mapWith(
        Number,
      ),
    })
    .from(environmentApps)
    .where(
      and(
        or(isNull(environmentApps.appType), sql`lower(${environmentApps.appType}) = 'global'`),
        where,
      ),
    )
    .groupBy(environmentApps.appId);
}

/**
 * Known apps matching a name, publisher or app ID, without the apps already in the
 * add-on. Empty for a term shorter than MIN_SEARCH_LENGTH.
 */
export async function searchKnownApps(addOnId: string, term: string): Promise<KnownApp[]> {
  const search = term.trim();
  if (!isGuid(addOnId) || search.length < MIN_SEARCH_LENGTH) return [];
  const pattern = `%${escapeLike(search)}%`;
  return knownApps(
    and(
      or(
        ilike(environmentApps.name, pattern),
        ilike(environmentApps.publisher, pattern),
        isGuid(search) ? eq(environmentApps.appId, search.toLowerCase()) : undefined,
      ),
      sql`not exists (select 1 from add_on_app x where x.add_on_id = ${addOnId} and x.app_id = ${environmentApps.appId})`,
    ),
  )
    .orderBy(sql`lower(max(${environmentApps.name}))`)
    .limit(MAX_SEARCH_RESULTS);
}

// ---------- Mutations ----------

type AddOnRawInput = { name: unknown; description: unknown };

export async function createAddOn(
  raw: AddOnRawInput,
  actor: string,
): Promise<MutationResult<{ id: string }>> {
  const parsed = addOnInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  try {
    const [row] = await db()
      .insert(addOns)
      .values({ ...parsed.data, createdBy: actor, updatedBy: actor })
      .returning({ id: addOns.id });
    return { ok: true, data: { id: row.id } };
  } catch (error) {
    const conflict = nameConflict(error);
    if (conflict) return conflict;
    throw error;
  }
}

export async function updateAddOn(
  id: string,
  raw: AddOnRawInput,
  actor: string,
): Promise<MutationResult> {
  if (!isGuid(id)) return { ok: false, message: ADD_ON_NOT_FOUND };
  const parsed = addOnInputSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, fieldErrors: toFieldErrors(parsed.error) };
  try {
    const updated = await db()
      .update(addOns)
      .set({ ...parsed.data, updatedBy: actor, updatedAt: sql`now()` })
      .where(eq(addOns.id, id))
      .returning({ id: addOns.id });
    if (updated.length === 0) return { ok: false, message: ADD_ON_NOT_FOUND };
    return { ok: true, data: undefined };
  } catch (error) {
    const conflict = nameConflict(error);
    if (conflict) return conflict;
    throw error;
  }
}

/** Deletes an add-on and its app list. Apps in the environments are not touched. */
export async function deleteAddOn(id: string): Promise<MutationResult> {
  if (!isGuid(id)) return { ok: false, message: ADD_ON_NOT_FOUND };
  const deleted = await db().delete(addOns).where(eq(addOns.id, id)).returning({ id: addOns.id });
  if (deleted.length === 0) return { ok: false, message: ADD_ON_NOT_FOUND };
  return { ok: true, data: undefined };
}

function touch(id: string, actor: string) {
  return db()
    .update(addOns)
    .set({ updatedBy: actor, updatedAt: sql`now()` })
    .where(eq(addOns.id, id));
}

/** Adds known apps to an add-on; apps already in it are left as they are. */
export async function addAppsToAddOn(
  id: string,
  rawAppIds: unknown[],
  actor: string,
): Promise<MutationResult<{ added: number }>> {
  if (!isGuid(id)) return { ok: false, message: ADD_ON_NOT_FOUND };
  const appIds = parseAppIds(rawAppIds);
  if (appIds.length === 0) return { ok: false, message: "Selecteer minstens één app." };

  const apps = await knownApps(inArray(environmentApps.appId, appIds));
  if (apps.length === 0) return { ok: false, message: "Deze apps zijn niet (meer) gekend." };
  try {
    const inserted = await db()
      .insert(addOnApps)
      .values(
        apps.map((app) => ({
          addOnId: id,
          appId: app.appId,
          name: app.name,
          publisher: app.publisher,
          addedBy: actor,
        })),
      )
      .onConflictDoNothing()
      .returning({ appId: addOnApps.appId });
    await touch(id, actor);
    return { ok: true, data: { added: inserted.length } };
  } catch (error) {
    if (isForeignKeyViolation(error)) return { ok: false, message: ADD_ON_NOT_FOUND };
    throw error;
  }
}

export async function removeAppFromAddOn(
  id: string,
  appId: string,
  actor: string,
): Promise<MutationResult> {
  if (!isGuid(id) || !isGuid(appId)) return { ok: false, message: ADD_ON_NOT_FOUND };
  await db()
    .delete(addOnApps)
    .where(and(eq(addOnApps.addOnId, id), eq(addOnApps.appId, appId.toLowerCase())));
  await touch(id, actor);
  return { ok: true, data: undefined };
}

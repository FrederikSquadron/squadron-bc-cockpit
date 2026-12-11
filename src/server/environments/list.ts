import "server-only";
import { and, count, eq, ilike, isNotNull, isNull, like, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/server/db/client";
import { escapeLike } from "@/server/db/like";
import { isGuid } from "@/server/customers/validation";
import { STORAGE_CRITICAL_RATIO, STORAGE_WARNING_RATIO } from "@/lib/storage";
import { addOns, customers, environmentApps, environments, tenants } from "@/server/db/schema";
import { withoutDetailsFilters, type EnvironmentFilters } from "./filters";

export type EnvironmentListRow = {
  id: string;
  name: string;
  type: string;
  version: string | null;
  countryCode: string | null;
  status: string | null;
  webClientLoginUrl: string | null;
  lastFetchedAt: Date;
  /** Used database storage in kB; null when unknown or never fetched. */
  storageKb: number | null;
  /** Apps with an available update; null when the details were never fetched. */
  updateCount: number | null;
  /** The details (apps, updates) were fetched successfully at least once. */
  detailsFetched: boolean;
  nextUpdateVersion: string | null;
  nextUpdateAvailable: boolean | null;
  nextUpdateAt: Date | null;
  nextUpdateExpectedMonth: string | null;
  tenantId: string;
  tenantName: string;
  customerId: string;
  customerName: string;
};

function filterConditions(filters: EnvironmentFilters): SQL | undefined {
  const conditions: (SQL | undefined)[] = [];
  if (filters.klant) conditions.push(eq(customers.id, filters.klant));
  if (filters.type) conditions.push(eq(environments.type, filters.type));
  if (filters.versie) {
    // "28" matches 28, 28.5, 28.5.1234.0; "28.5" matches 28.5 and 28.5.x.
    conditions.push(
      or(
        eq(environments.version, filters.versie),
        like(environments.version, `${escapeLike(filters.versie)}.%`),
      ),
    );
  }
  if (filters.land) conditions.push(eq(environments.countryCode, filters.land));
  if (filters.status) conditions.push(eq(environments.status, filters.status));
  if (filters.opslag) {
    const ratio = filters.opslag === "kritiek" ? STORAGE_CRITICAL_RATIO : STORAGE_WARNING_RATIO;
    conditions.push(
      sql`${tenants.storageQuotaKb} > 0 and ${tenants.storageUsedKb} >= ${tenants.storageQuotaKb} * ${ratio}::numeric`,
    );
  }
  if (filters.q) {
    const pattern = `%${escapeLike(filters.q)}%`;
    conditions.push(
      or(
        ilike(customers.name, pattern),
        ilike(tenants.name, pattern),
        ilike(environments.name, pattern),
      ),
    );
  }
  // Raw names in the subqueries: see updateCountSql.
  const hasAppUpdate = sql`exists (select 1 from environment_app a where a.environment_id = environment.id and a.available_version is not null)`;
  if (filters.appUpdates === "ja") conditions.push(hasAppUpdate);
  if (filters.appUpdates === "nee") {
    conditions.push(and(isNotNull(environments.updateTargets), sql`not ${hasAppUpdate}`));
  }
  if (filters.app) {
    const pattern = `%${escapeLike(filters.app)}%`;
    conditions.push(
      sql`exists (select 1 from environment_app a where a.environment_id = environment.id and (a.name ilike ${pattern} or a.publisher ilike ${pattern}))`,
    );
  }
  if (filters.addon) {
    const addOnApp = (extra: SQL) =>
      sql`exists (select 1 from environment_app a inner join add_on_app x on x.app_id = a.app_id where a.environment_id = environment.id and x.add_on_id = ${filters.addon} ${extra})`;
    conditions.push(addOnApp(sql``));
    const withUpdate = addOnApp(sql`and a.available_version is not null`);
    if (filters.addonUpdate === "ja") conditions.push(withUpdate);
    if (filters.addonUpdate === "nee") conditions.push(sql`not ${withUpdate}`);
  }
  // Dates are whole days in Belgian time; "tot" includes that day.
  if (filters.updateVan) {
    conditions.push(
      sql`${environments.nextUpdateAt} >= ((${filters.updateVan}::date)::timestamp at time zone 'Europe/Brussels')`,
    );
  }
  if (filters.updateTot) {
    conditions.push(
      sql`${environments.nextUpdateAt} < ((${filters.updateTot}::date + 1)::timestamp at time zone 'Europe/Brussels')`,
    );
  }
  if (filters.versieLager) {
    // Numeric comparison per part ("28.10" > "28.5"); non-numeric versions never match.
    // CASE keeps the cast from running on values that aren't version numbers.
    conditions.push(
      sql`case when ${environments.version} ~ '^[0-9]{1,18}([.][0-9]{1,18})*$' then string_to_array(${environments.version}, '.')::bigint[] < string_to_array(${filters.versieLager}, '.')::bigint[] else false end`,
    );
  }
  return conditions.length > 0 ? and(...conditions) : undefined;
}

// Explicit names: Drizzle leaves column names unqualified in some selects (see customers).
const updateCountSql = sql<
  number | null
>`case when environment.update_targets is null then null else (select count(*) from environment_app a where a.environment_id = environment.id and a.available_version is not null) end`.mapWith(
  (value: unknown) => (value === null ? null : Number(value)),
);

/** All environments matching the filters, with their tenant and customer. */
export async function listEnvironmentRows(
  filters: EnvironmentFilters,
): Promise<EnvironmentListRow[]> {
  return db()
    .select({
      id: environments.id,
      name: environments.name,
      type: environments.type,
      version: environments.version,
      countryCode: environments.countryCode,
      status: environments.status,
      webClientLoginUrl: environments.webClientLoginUrl,
      lastFetchedAt: environments.lastFetchedAt,
      storageKb: environments.storageKb,
      updateCount: updateCountSql,
      detailsFetched: sql<boolean>`${environments.updateTargets} is not null`,
      nextUpdateVersion: environments.nextUpdateVersion,
      nextUpdateAvailable: environments.nextUpdateAvailable,
      nextUpdateAt: environments.nextUpdateAt,
      nextUpdateExpectedMonth: environments.nextUpdateExpectedMonth,
      tenantId: tenants.id,
      tenantName: tenants.name,
      customerId: customers.id,
      customerName: customers.name,
    })
    .from(environments)
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(filterConditions(filters))
    .orderBy(
      sql`lower(${customers.name})`,
      sql`case when ${environments.type} = 'Production' then 0 else 1 end`,
      sql`lower(${environments.name})`,
    );
}

/**
 * Environments that match the filters apart from the details filters, but whose details
 * were never fetched successfully (update targets are always stored on success): the details filters can't match them, so the user is told.
 */
export async function countEnvironmentsWithoutDetails(
  filters: EnvironmentFilters,
): Promise<number> {
  const [row] = await db()
    .select({ value: count() })
    .from(environments)
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(
      and(filterConditions(withoutDetailsFilters(filters)), isNull(environments.updateTargets)),
    );
  return row?.value ?? 0;
}

/** Values that occur in the data, for the filter dropdowns. */
export async function listFilterOptions() {
  const distinct = async (column: AnyPgColumn) =>
    (
      await db()
        .selectDistinct({ value: column })
        .from(environments)
        .where(isNotNull(column))
        .orderBy(column)
    )
      .map((row) => (row as { value: unknown }).value)
      .filter((value): value is string => typeof value === "string" && value !== "");

  const [customerOptions, types, versions, countries, statuses, addOnOptions] = await Promise.all([
    db()
      .select({ id: customers.id, name: customers.name })
      .from(customers)
      .orderBy(sql`lower(${customers.name})`),
    distinct(environments.type),
    distinct(environments.version),
    distinct(environments.countryCode),
    distinct(environments.status),
    db()
      .select({ id: addOns.id, name: addOns.name })
      .from(addOns)
      .orderBy(sql`lower(${addOns.name})`),
  ]);
  return { customers: customerOptions, types, versions, countries, statuses, addOns: addOnOptions };
}

export type TenantForSync = {
  tenantId: string;
  tenantName: string;
  customerId: string;
  customerName: string;
  lastSyncAt: Date | null;
  lastSyncStatus: "ok" | "error" | null;
  lastSyncErrorCode: string | null;
};

/** Tenants in scope of "refresh all": the filtered customer's tenants, or all tenants. */
export async function listTenantsForSync(customerId?: string): Promise<TenantForSync[]> {
  return db()
    .select({
      tenantId: tenants.id,
      tenantName: tenants.name,
      customerId: customers.id,
      customerName: customers.name,
      lastSyncAt: tenants.lastSyncAt,
      lastSyncStatus: tenants.lastSyncStatus,
      lastSyncErrorCode: tenants.lastSyncErrorCode,
    })
    .from(tenants)
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(customerId ? eq(customers.id, customerId) : undefined)
    .orderBy(sql`lower(${customers.name})`, sql`lower(${tenants.name})`);
}

/** Tenants whose environments are missing or possibly outdated in the list. */
export function tenantsNeedingAttention(list: TenantForSync[]) {
  return {
    neverSynced: list.filter((tenant) => tenant.lastSyncAt === null),
    failed: list.filter((tenant) => tenant.lastSyncStatus === "error"),
  };
}

/** One environment with its tenant, customer and apps (sorted by name), or null. */
export async function getEnvironmentDetail(id: string) {
  if (!isGuid(id)) return null;
  const [row] = await db()
    .select({
      environment: environments,
      tenantId: tenants.id,
      tenantName: tenants.name,
      entraTenantId: tenants.entraTenantId,
      customerId: customers.id,
      customerName: customers.name,
    })
    .from(environments)
    .innerJoin(tenants, eq(tenants.id, environments.tenantId))
    .innerJoin(customers, eq(customers.id, tenants.customerId))
    .where(eq(environments.id, id))
    .limit(1);
  if (!row) return null;
  const apps = await db()
    .select()
    .from(environmentApps)
    .where(eq(environmentApps.environmentId, id))
    .orderBy(sql`lower(${environmentApps.name})`);
  return { ...row, apps };
}

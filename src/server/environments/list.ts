import "server-only";
import { and, eq, ilike, isNotNull, like, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/server/db/client";
import { isGuid } from "@/server/customers/validation";
import { customers, environmentApps, environments, tenants } from "@/server/db/schema";
import type { EnvironmentFilters } from "./filters";

export type EnvironmentListRow = {
  id: string;
  name: string;
  type: string;
  version: string | null;
  countryCode: string | null;
  status: string | null;
  webClientLoginUrl: string | null;
  lastFetchedAt: Date;
  /** Apps with an available update; null when the details were never fetched. */
  updateCount: number | null;
  tenantId: string;
  tenantName: string;
  customerId: string;
  customerName: string;
};

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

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
  return conditions.length > 0 ? and(...conditions) : undefined;
}

// Explicit names: Drizzle leaves column names unqualified in some selects (see customers).
const updateCountSql = sql<
  number | null
>`case when environment.details_last_sync_at is null then null else (select count(*) from environment_app a where a.environment_id = environment.id and a.available_version is not null) end`.mapWith(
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
      updateCount: updateCountSql,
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

  const [customerOptions, types, versions, countries, statuses] = await Promise.all([
    db()
      .select({ id: customers.id, name: customers.name })
      .from(customers)
      .orderBy(sql`lower(${customers.name})`),
    distinct(environments.type),
    distinct(environments.version),
    distinct(environments.countryCode),
    distinct(environments.status),
  ]);
  return { customers: customerOptions, types, versions, countries, statuses };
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

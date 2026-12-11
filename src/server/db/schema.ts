import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { UpdateTarget } from "@/server/bc-admin/updates";

/** Audit columns shared by business tables; "by" holds the user's e-mail. */
const auditColumns = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  createdBy: text("created_by").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").notNull(),
};

/** A Squadron customer. */
export const customers = pgTable(
  "customer",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    /** Optional Jira project key, for a later Jira integration. */
    jiraKey: text("jira_key"),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("customer_name_lower_uq").on(sql`lower(${table.name})`),
    uniqueIndex("customer_jira_key_uq").on(table.jiraKey),
  ],
);

/** A Microsoft Entra tenant of a customer. A tenant belongs to exactly one customer. */
export const tenants = pgTable(
  "tenant",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** RESTRICT: a customer can only be deleted once it has no tenants. */
    customerId: uuid("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "restrict" }),
    entraTenantId: uuid("entra_tenant_id").notNull(),
    name: text("name").notNull(),
    /** Last attempt to fetch the environments from the Admin Center API (null = never). */
    lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
    lastSyncStatus: text("last_sync_status", { enum: ["ok", "error"] }),
    /** Error code of the last failed sync (e.g. an AADSTS code or an Admin Center API code). */
    lastSyncErrorCode: text("last_sync_error_code"),
    /** Error message of the last failed sync, as returned by Entra or the API. */
    lastSyncErrorMessage: text("last_sync_error_message"),
    /** Sum of the known used storage of all environments of the tenant, in kB. */
    storageUsedKb: bigint("storage_used_kb", { mode: "number" }),
    /** Total storage quota of the tenant in kB; null when unknown. */
    storageQuotaKb: bigint("storage_quota_kb", { mode: "number" }),
    /** Allowed number of production and sandbox environments; null when unknown. */
    productionQuota: integer("production_quota"),
    sandboxQuota: integer("sandbox_quota"),
    /** "Get allowed quotas" response as returned (its shape isn't documented). */
    quotasRaw: jsonb("quotas_raw"),
    /** Last attempt to fetch storage and quotas (done with every environment sync). */
    storageLastSyncAt: timestamp("storage_last_sync_at", { withTimezone: true }),
    storageLastSyncStatus: text("storage_last_sync_status", { enum: ["ok", "error"] }),
    storageLastSyncErrorCode: text("storage_last_sync_error_code"),
    storageLastSyncErrorMessage: text("storage_last_sync_error_message"),
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("tenant_entra_tenant_id_uq").on(table.entraTenantId),
    index("tenant_customer_id_idx").on(table.customerId),
  ],
);

/**
 * A Business Central environment of a tenant, as last returned by the Admin Center API.
 * The most used fields are stored as columns; the full API object is kept in `raw`.
 */
export const environments = pgTable(
  "environment",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** CASCADE: the environments are a copy of the API data and go with their tenant. */
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    /** Environment name, unique within a tenant (e.g. "Production"). */
    name: text("name").notNull(),
    /** "Production" or "Sandbox". */
    type: text("type").notNull(),
    countryCode: text("country_code"),
    status: text("status"),
    version: text("version"),
    ringName: text("ring_name"),
    locationName: text("location_name"),
    webClientLoginUrl: text("web_client_login_url"),
    gracePeriodStartDate: timestamp("grace_period_start_date", { withTimezone: true }),
    enforcedUpdatePeriodStartDate: timestamp("enforced_update_period_start_date", {
      withTimezone: true,
    }),
    raw: jsonb("raw").notNull(),
    /** Used database storage in kB; null when unknown or never fetched. */
    storageKb: bigint("storage_kb", { mode: "number" }),
    /** When the used storage was last fetched successfully. */
    storageFetchedAt: timestamp("storage_fetched_at", { withTimezone: true }),
    /** When this environment was last returned by the API. */
    lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }).notNull().defaultNow(),
    /** Last attempt to fetch the details (apps, available updates) of this environment. */
    detailsLastSyncAt: timestamp("details_last_sync_at", { withTimezone: true }),
    detailsLastSyncStatus: text("details_last_sync_status", { enum: ["ok", "error"] }),
    detailsLastSyncErrorCode: text("details_last_sync_error_code"),
    detailsLastSyncErrorMessage: text("details_last_sync_error_message"),
    /** Next BC update: the selected target version (fetched with the details). */
    nextUpdateVersion: text("next_update_version"),
    /** False when the selected version isn't released yet (planned version). */
    nextUpdateAvailable: boolean("next_update_available"),
    /** E.g. "scheduled". */
    nextUpdateStatus: text("next_update_status"),
    nextUpdateAt: timestamp("next_update_at", { withTimezone: true }),
    /** Last date the update to this version can be scheduled for. */
    nextUpdateLatestAt: timestamp("next_update_latest_at", { withTimezone: true }),
    nextUpdateIgnoreWindow: boolean("next_update_ignore_window"),
    /** E.g. "Active", "UnderMaintenance", "Postponed". */
    nextUpdateRolloutStatus: text("next_update_rollout_status"),
    /** Expected release month of a planned version, "YYYY-MM". */
    nextUpdateExpectedMonth: text("next_update_expected_month"),
    latestAvailableVersion: text("latest_available_version"),
    /** All target versions, as parsed from the API. */
    updateTargets: jsonb("update_targets").$type<UpdateTarget[]>(),
    /** Update window in the environment's time zone ("HH:mm"). */
    updateWindowStart: text("update_window_start"),
    updateWindowEnd: text("update_window_end"),
    /** Windows time zone ID, e.g. "Romance Standard Time". */
    updateWindowTimeZone: text("update_window_time_zone"),
    updatesRaw: jsonb("updates_raw"),
    updateSettingsRaw: jsonb("update_settings_raw"),
  },
  (table) => [uniqueIndex("environment_tenant_id_name_uq").on(table.tenantId, table.name)],
);

/**
 * An app installed on an environment, as last returned by the Admin Center API
 * ("Get Installed Apps"), merged with its available update ("Get available global app
 * updates"). The full API objects are kept in `raw` and `updateRaw`.
 */
export const environmentApps = pgTable(
  "environment_app",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** CASCADE: app data is a copy of the API data and goes with its environment. */
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => environments.id, { onDelete: "cascade" }),
    appId: uuid("app_id").notNull(),
    name: text("name").notNull(),
    publisher: text("publisher").notNull(),
    version: text("version").notNull(),
    /** "global", "tenant" (PTE) or "dev". */
    appType: text("app_type"),
    /** "installed", "updatePending" or "updating" (case varies; compare case-insensitively). */
    state: text("state"),
    lastUpdateAttemptResult: text("last_update_attempt_result"),
    /** Newest available version of a global app; null when there is no update. */
    availableVersion: text("available_version"),
    /** Apps to install or update first, as returned with the available update. */
    updateRequirements: jsonb("update_requirements"),
    raw: jsonb("raw").notNull(),
    updateRaw: jsonb("update_raw"),
    lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("environment_app_environment_id_app_id_uq").on(table.environmentId, table.appId),
  ],
);

/**
 * Used storage of an environment at one moment, saved with every successful storage
 * fetch, for a trend later on.
 */
export const storageSnapshots = pgTable(
  "storage_snapshot",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    /** CASCADE: the history goes with its environment. */
    environmentId: uuid("environment_id")
      .notNull()
      .references(() => environments.id, { onDelete: "cascade" }),
    /** Null when BC couldn't calculate it. */
    storageKb: bigint("storage_kb", { mode: "number" }),
    takenAt: timestamp("taken_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("storage_snapshot_environment_id_taken_at_idx").on(table.environmentId, table.takenAt),
  ],
);

/** A named group of AppSource apps that belong together, e.g. "Continia Document Capture". */
export const addOns = pgTable(
  "add_on",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    description: text("description"),
    ...auditColumns,
  },
  (table) => [uniqueIndex("add_on_name_lower_uq").on(sql`lower(${table.name})`)],
);

/**
 * An app of an add-on. An app can belong to several add-ons (e.g. Continia Core). Name
 * and publisher are a snapshot, so the catalog stays readable when no environment has
 * the app anymore.
 */
export const addOnApps = pgTable(
  "add_on_app",
  {
    addOnId: uuid("add_on_id")
      .notNull()
      .references(() => addOns.id, { onDelete: "cascade" }),
    appId: uuid("app_id").notNull(),
    name: text("name").notNull(),
    publisher: text("publisher").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).notNull().defaultNow(),
    addedBy: text("added_by").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.addOnId, table.appId] }),
    index("add_on_app_app_id_idx").on(table.appId),
  ],
);

export type Customer = typeof customers.$inferSelect;
export type Tenant = typeof tenants.$inferSelect;
export type Environment = typeof environments.$inferSelect;
export type EnvironmentApp = typeof environmentApps.$inferSelect;
export type AddOn = typeof addOns.$inferSelect;
export type AddOnApp = typeof addOnApps.$inferSelect;

/**
 * Server-side user sessions. The browser only holds a random session ID;
 * this table holds a SHA-256 hash of it plus the encrypted MSAL token cache.
 */
export const authSessions = pgTable(
  "auth_session",
  {
    /** SHA-256 hex of the session ID stored in the cookie. */
    idHash: text("id_hash").primaryKey(),
    /** Entra object ID of the user. */
    userObjectId: text("user_object_id").notNull(),
    /** Entra tenant ID the user signed in with (always the Squadron tenant). */
    tenantId: text("tenant_id").notNull(),
    /** MSAL home account ID (`<oid>.<home tenant id>`), used for silent token requests. */
    homeAccountId: text("home_account_id").notNull(),
    userName: text("user_name").notNull(),
    userEmail: text("user_email").notNull(),
    /** MSAL token cache, AES-256-GCM encrypted. */
    tokenCache: text("token_cache").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("auth_session_expires_at_idx").on(table.expiresAt)],
);

export type AuthSession = typeof authSessions.$inferSelect;

/** Actions the cockpit can run against environments. */
export const RUN_ACTIONS = [
  "app_update",
  "app_update_cancel",
  "bc_update_schedule",
  "update_window_set",
] as const;
export type RunAction = (typeof RUN_ACTIONS)[number];

/** One action started by a user, on one or more environments. */
export const bulkRuns = pgTable(
  "bulk_run",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    action: text("action", { enum: RUN_ACTIONS }).notNull(),
    /** Choices made when starting, e.g. { useUpdateWindow: true }. */
    parameters: jsonb("parameters").notNull(),
    startedByName: text("started_by_name").notNull(),
    startedByEmail: text("started_by_email").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    /** Set when every item was processed (not when BC finished the operations). */
    completedAt: timestamp("completed_at", { withTimezone: true }),
    /** The run whose failed items this run tries again. */
    retryOfRunId: uuid("retry_of_run_id").references((): AnyPgColumn => bulkRuns.id, {
      onDelete: "set null",
    }),
  },
  (table) => [
    index("bulk_run_started_at_idx").on(table.startedAt),
    index("bulk_run_retry_of_run_id_idx").on(table.retryOfRunId),
  ],
);

export const RUN_ITEM_STATUSES = [
  "pending",
  "processing",
  "requested",
  "succeeded",
  "failed",
  "skipped",
] as const;
export type RunItemStatus = (typeof RUN_ITEM_STATUSES)[number];

/**
 * One environment (and app, for app actions) within a run. Names are a snapshot, so the
 * history stays readable when the environment or its customer is removed later.
 */
export const bulkRunItems = pgTable(
  "bulk_run_item",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => bulkRuns.id, { onDelete: "cascade" }),
    /** SET NULL: the history outlives the environment. */
    environmentId: uuid("environment_id").references(() => environments.id, {
      onDelete: "set null",
    }),
    customerName: text("customer_name").notNull(),
    tenantName: text("tenant_name").notNull(),
    environmentName: text("environment_name").notNull(),
    environmentType: text("environment_type").notNull(),
    appId: uuid("app_id"),
    appName: text("app_name"),
    appPublisher: text("app_publisher"),
    fromVersion: text("from_version"),
    targetVersion: text("target_version"),
    /** BC update: the date planned before and the date requested (null: version only). */
    fromDateTime: timestamp("from_date_time", { withTimezone: true }),
    targetDateTime: timestamp("target_date_time", { withTimezone: true }),
    /** Update window before and as requested, e.g. "22:00 – 04:00 (Romance Standard Time)". */
    fromWindow: text("from_window"),
    targetWindow: text("target_window"),
    /** Processing order within the run (dependencies first). */
    sequence: integer("sequence").notNull().default(0),
    /**
     * pending → processing → requested (BC accepted, operation scheduled or running),
     * succeeded, failed or skipped.
     */
    status: text("status", { enum: RUN_ITEM_STATUSES }).notNull().default("pending"),
    /** BC app operation ID and its last known status, e.g. "scheduled". */
    operationId: text("operation_id"),
    operationStatus: text("operation_status"),
    errorCode: text("error_code"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("bulk_run_item_run_id_idx").on(table.runId),
    index("bulk_run_item_environment_id_idx").on(table.environmentId),
  ],
);

export type BulkRun = typeof bulkRuns.$inferSelect;
export type BulkRunItem = typeof bulkRunItems.$inferSelect;

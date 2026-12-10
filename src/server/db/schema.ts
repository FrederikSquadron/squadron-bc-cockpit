import { sql } from "drizzle-orm";
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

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
    ...auditColumns,
  },
  (table) => [
    uniqueIndex("tenant_entra_tenant_id_uq").on(table.entraTenantId),
    index("tenant_customer_id_idx").on(table.customerId),
  ],
);

export type Customer = typeof customers.$inferSelect;
export type Tenant = typeof tenants.$inferSelect;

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

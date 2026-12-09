import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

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

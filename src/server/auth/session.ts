import "server-only";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env, isSecureDeployment } from "@/server/config/env";
import { db } from "@/server/db/client";
import { authSessions } from "@/server/db/schema";
import { SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "./cookies";
import { decrypt, encrypt, randomToken, sha256 } from "./crypto";

/** The signed-in user as exposed to the rest of the app. Keep this narrow. */
export type CurrentUser = {
  objectId: string;
  name: string;
  email: string;
};

/**
 * All session time checks use the database clock (`now()`), never `new Date()`:
 * one clock for issuing and checking, and no current-time reads during
 * rendering (Cache Components / Partial Prefetching reject those).
 */
const dbNow = sql`now()`;

export type NewSession = {
  userObjectId: string;
  tenantId: string;
  homeAccountId: string;
  userName: string;
  userEmail: string;
  /** Serialized MSAL token cache (plaintext JSON; encrypted before storage). */
  serializedTokenCache: string;
};

/**
 * Creates a session row and sets the session cookie.
 * Only callable from a Route Handler or Server Function.
 */
export async function createSession(input: NewSession): Promise<void> {
  const sessionId = randomToken();

  // Opportunistic cleanup of expired sessions.
  await db().delete(authSessions).where(lt(authSessions.expiresAt, dbNow));

  await db()
    .insert(authSessions)
    .values({
      idHash: sha256(sessionId),
      userObjectId: input.userObjectId,
      tenantId: input.tenantId,
      homeAccountId: input.homeAccountId,
      userName: input.userName,
      userEmail: input.userEmail,
      tokenCache: encrypt(input.serializedTokenCache, env().SESSION_ENCRYPTION_KEY, "token-cache"),
      expiresAt: sql`now() + make_interval(secs => ${SESSION_MAX_AGE_SECONDS})`,
    });

  (await cookies()).set(SESSION_COOKIE, sessionId, {
    httpOnly: true,
    secure: isSecureDeployment(),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/** Returns the signed-in user, or null when there is no valid session. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const sessionId = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!sessionId) return null;

  const [row] = await db()
    .select({
      objectId: authSessions.userObjectId,
      name: authSessions.userName,
      email: authSessions.userEmail,
    })
    .from(authSessions)
    .where(and(eq(authSessions.idHash, sha256(sessionId)), gt(authSessions.expiresAt, dbNow)))
    .limit(1);

  return row ?? null;
}

/** Returns the signed-in user or redirects to the login page. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Token-related state of the current session, for silent token acquisition. */
export type SessionTokenState = {
  idHash: string;
  homeAccountId: string;
  /** Decrypted, serialized MSAL token cache. */
  serializedTokenCache: string;
};

export async function getSessionTokenState(): Promise<SessionTokenState | null> {
  const sessionId = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!sessionId) return null;

  const [row] = await db()
    .select({
      idHash: authSessions.idHash,
      homeAccountId: authSessions.homeAccountId,
      tokenCache: authSessions.tokenCache,
    })
    .from(authSessions)
    .where(and(eq(authSessions.idHash, sha256(sessionId)), gt(authSessions.expiresAt, dbNow)))
    .limit(1);
  if (!row) return null;

  return {
    idHash: row.idHash,
    homeAccountId: row.homeAccountId,
    serializedTokenCache: decrypt(row.tokenCache, env().SESSION_ENCRYPTION_KEY, "token-cache"),
  };
}

/** Persists an updated MSAL token cache (e.g. after a refresh) for the session. */
export async function saveSessionTokenCache(idHash: string, serializedTokenCache: string) {
  await db()
    .update(authSessions)
    .set({
      tokenCache: encrypt(serializedTokenCache, env().SESSION_ENCRYPTION_KEY, "token-cache"),
    })
    .where(eq(authSessions.idHash, idHash));
}

/**
 * Deletes the current session row and cookie.
 * Only callable from a Route Handler or Server Function.
 */
export async function deleteCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(SESSION_COOKIE)?.value;
  if (sessionId) {
    await db()
      .delete(authSessions)
      .where(eq(authSessions.idHash, sha256(sessionId)));
  }
  cookieStore.delete(SESSION_COOKIE);
}

import "server-only";
import { InteractionRequiredAuthError } from "@azure/msal-node";
import { authorityFor, createMsalClient } from "./msal";
import { getSessionTokenState, saveSessionTokenCache } from "./session";

export type TokenErrorCode =
  /** No valid session: the user must sign in. */
  | "no_session"
  /** The app lacks consent for the requested scope in the target tenant. */
  | "consent_required"
  /** The user must sign in again (e.g. refresh token expired, MFA or policy). */
  | "interaction_required"
  /** Anything else (network, misconfiguration, ...). */
  | "failed";

export class TokenError extends Error {
  constructor(
    readonly code: TokenErrorCode,
    message: string,
    /** Entra error code (e.g. AADSTS65001), when available. */
    readonly entraCode?: string,
  ) {
    super(message);
    this.name = "TokenError";
  }
}

function entraCodeOf(message: string): string | undefined {
  return message.match(/AADSTS\d+/)?.[0];
}

/** Acquires a delegated access token for the given scopes and (optional) tenant. */
export type TokenAcquirer = (scopes: string[], tenantId?: string) => Promise<string>;

/**
 * Loads the session's MSAL token cache once and hands out an acquirer that gets
 * delegated tokens for the signed-in user, silently. `tenantId` selects the authority:
 * Squadron's own tenant by default, or a customer tenant (GDAP). Calls may run in
 * parallel: they share one MSAL client and cache, which is saved once at the end, so
 * concurrent requests don't overwrite each other's tokens.
 */
export async function withDelegatedTokens<T>(
  fn: (acquire: TokenAcquirer) => Promise<T>,
): Promise<T> {
  const state = await getSessionTokenState();
  if (!state) throw new TokenError("no_session", "No valid session");

  const client = createMsalClient();
  const cache = client.getTokenCache();
  cache.deserialize(state.serializedTokenCache);
  const before = cache.serialize();

  const account = await cache.getAccountByHomeId(state.homeAccountId);
  if (!account) throw new TokenError("interaction_required", "Account not found in token cache");

  const acquire: TokenAcquirer = async (scopes, tenantId) => {
    try {
      const result = await client.acquireTokenSilent({
        account,
        scopes,
        authority: authorityFor(tenantId),
      });
      if (!result?.accessToken) throw new TokenError("failed", "Empty token response");
      return result.accessToken;
    } catch (error) {
      if (error instanceof TokenError) throw error;
      const message = error instanceof Error ? error.message : String(error);
      const entraCode = entraCodeOf(message);
      if (error instanceof InteractionRequiredAuthError) {
        const consent = error.errorCode === "consent_required" || entraCode === "AADSTS65001";
        throw new TokenError(
          consent ? "consent_required" : "interaction_required",
          message,
          entraCode,
        );
      }
      throw new TokenError("failed", message, entraCode);
    }
  };

  try {
    return await fn(acquire);
  } finally {
    // Persist refreshed tokens (MSAL may have rotated the refresh token).
    const after = cache.serialize();
    if (after !== before) await saveSessionTokenCache(state.idHash, after);
  }
}

/** Acquires one delegated token; see `withDelegatedTokens`. */
export function acquireDelegatedToken(scopes: string[], tenantId?: string): Promise<string> {
  return withDelegatedTokens((acquire) => acquire(scopes, tenantId));
}

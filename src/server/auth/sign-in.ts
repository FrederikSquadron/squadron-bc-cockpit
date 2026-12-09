import "server-only";
import { CryptoProvider, ResponseMode } from "@azure/msal-node";
import { cookies } from "next/headers";
import { env, isSecureDeployment } from "@/server/config/env";
import { AUTH_FLOW_COOKIE, AUTH_FLOW_MAX_AGE_SECONDS } from "./cookies";
import { decrypt, encrypt, randomToken } from "./crypto";
import { SIGN_IN_SCOPES, createMsalClient, redirectUri } from "./msal";
import { sanitizeReturnTo } from "./return-to";
import { createSession } from "./session";

/** Error codes shown on the login page (messages live in the UI). */
export type SignInErrorCode =
  "access_denied" | "flow_expired" | "wrong_tenant" | "signin_failed" | "config";

type AuthFlowState = {
  state: string;
  nonce: string;
  codeVerifier: string;
  returnTo: string;
};

export type CompleteSignInResult =
  { ok: true; returnTo: string } | { ok: false; error: SignInErrorCode };

/**
 * Starts the authorization code flow with PKCE against the Squadron tenant.
 * Stores state, nonce and the PKCE verifier in a short-lived encrypted cookie
 * and returns the Entra authorize URL to redirect to.
 */
export async function startSignIn(returnTo: string | null): Promise<string> {
  const { SESSION_ENCRYPTION_KEY } = env();
  const { verifier, challenge } = await new CryptoProvider().generatePkceCodes();

  const flow: AuthFlowState = {
    state: randomToken(),
    nonce: randomToken(),
    codeVerifier: verifier,
    returnTo: sanitizeReturnTo(returnTo),
  };

  const authorizeUrl = await createMsalClient().getAuthCodeUrl({
    scopes: SIGN_IN_SCOPES,
    redirectUri: redirectUri(),
    responseMode: ResponseMode.QUERY,
    codeChallenge: challenge,
    codeChallengeMethod: "S256",
    state: flow.state,
    nonce: flow.nonce,
    prompt: "select_account",
  });

  (await cookies()).set(
    AUTH_FLOW_COOKIE,
    encrypt(JSON.stringify(flow), SESSION_ENCRYPTION_KEY, "auth-flow"),
    {
      httpOnly: true,
      secure: isSecureDeployment(),
      sameSite: "lax",
      path: "/api/auth",
      maxAge: AUTH_FLOW_MAX_AGE_SECONDS,
    },
  );

  return authorizeUrl;
}

/**
 * Handles the redirect back from Entra: validates state, redeems the code,
 * enforces that the user belongs to the Squadron tenant and creates a session.
 */
export async function completeSignIn(params: URLSearchParams): Promise<CompleteSignInResult> {
  const { AUTH_ENTRA_TENANT_ID, SESSION_ENCRYPTION_KEY } = env();
  const cookieStore = await cookies();
  const flowCookie = cookieStore.get(AUTH_FLOW_COOKIE)?.value;
  cookieStore.delete({ name: AUTH_FLOW_COOKIE, path: "/api/auth" });

  const entraError = params.get("error");
  if (entraError) {
    console.warn(`[auth] Entra returned error "${entraError}": ${params.get("error_description")}`);
    return { ok: false, error: entraError === "access_denied" ? "access_denied" : "signin_failed" };
  }

  let flow: AuthFlowState;
  try {
    if (!flowCookie) return { ok: false, error: "flow_expired" };
    flow = JSON.parse(decrypt(flowCookie, SESSION_ENCRYPTION_KEY, "auth-flow")) as AuthFlowState;
  } catch {
    return { ok: false, error: "flow_expired" };
  }

  const code = params.get("code");
  if (!code || params.get("state") !== flow.state) {
    return { ok: false, error: "flow_expired" };
  }

  const client = createMsalClient();
  const result = await client.acquireTokenByCode({
    code,
    scopes: SIGN_IN_SCOPES,
    redirectUri: redirectUri(),
    codeVerifier: flow.codeVerifier,
    nonce: flow.nonce,
  });

  const account = result.account;
  const claims = result.idTokenClaims as Record<string, unknown>;
  if (!account || claims.nonce !== flow.nonce) {
    console.warn("[auth] Token response without account or with a nonce mismatch");
    return { ok: false, error: "signin_failed" };
  }

  // Only members of the Squadron tenant: the token must be issued by Squadron's
  // tenant (tid) and the user's home tenant must be Squadron too (no B2B guests).
  const homeTenantId = account.homeAccountId.split(".")[1];
  if (claims.tid !== AUTH_ENTRA_TENANT_ID || homeTenantId !== AUTH_ENTRA_TENANT_ID) {
    console.warn(
      `[auth] Rejected sign-in from tenant ${String(claims.tid)} (home ${homeTenantId})`,
    );
    return { ok: false, error: "wrong_tenant" };
  }

  await createSession({
    userObjectId: account.localAccountId,
    tenantId: account.tenantId,
    homeAccountId: account.homeAccountId,
    userName: account.name ?? account.username,
    userEmail: account.username,
    serializedTokenCache: client.getTokenCache().serialize(),
  });

  return { ok: true, returnTo: flow.returnTo };
}

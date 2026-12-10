import { sanitizeReturnTo } from "./return-to";

/**
 * Tenant-wide admin consent for our app in a customer tenant, via the Microsoft identity
 * platform admin consent endpoint (Microsoft Learn: "Admin consent on the Microsoft
 * identity platform"). The response comes back on our regular sign-in callback, which is
 * already a registered redirect URI; the `state` prefix tells the two flows apart.
 */
const STATE_PREFIX = "consent:";
const MAX_ERROR_LENGTH = 300;
const DEFAULT_RETURN_TO = "/klanten";

export function adminConsentUrl(input: {
  entraTenantId: string;
  clientId: string;
  /** Scope to consent to; a `/.default` scope requests all configured permissions of that API. */
  scope: string;
  redirectUri: string;
  /** Relative path to return to after consent. */
  returnTo: string;
}): string {
  const url = new URL(
    `https://login.microsoftonline.com/${encodeURIComponent(input.entraTenantId)}/v2.0/adminconsent`,
  );
  url.searchParams.set("client_id", input.clientId);
  url.searchParams.set("scope", input.scope);
  url.searchParams.set("redirect_uri", input.redirectUri);
  url.searchParams.set("state", `${STATE_PREFIX}${input.returnTo}`);
  return url.toString();
}

export type AdminConsentResult = { returnTo: string; ok: boolean; error?: string };

/**
 * Recognizes an admin consent response (`admin_consent=True`). Returns null for anything
 * else, so the caller continues with the sign-in flow. The `tenant` parameter is ignored
 * on purpose: it can be forged and is never used to authorize anything.
 */
export function parseAdminConsentResponse(params: URLSearchParams): AdminConsentResult | null {
  if (params.get("admin_consent") === null) return null;
  const state = params.get("state") ?? "";
  const returnTo = state.startsWith(STATE_PREFIX)
    ? sanitizeReturnTo(state.slice(STATE_PREFIX.length))
    : DEFAULT_RETURN_TO;
  const error = params.get("error");
  if (!error) return { returnTo, ok: true };
  // The description holds the AADSTS code plus trace IDs on separate lines; keep the first.
  const description = (params.get("error_description") ?? "").split(/\r?\n/)[0].trim();
  return {
    returnTo,
    ok: false,
    error: (description ? `${error}: ${description}` : error).slice(0, MAX_ERROR_LENGTH),
  };
}

/** Destination after an admin consent response, with the outcome as query parameters. */
export function adminConsentRedirectPath(result: AdminConsentResult): string {
  const url = new URL(result.returnTo === "/" ? DEFAULT_RETURN_TO : result.returnTo, "http://x");
  url.searchParams.set("consent", result.ok ? "ok" : "error");
  if (result.error) url.searchParams.set("consentError", result.error);
  return `${url.pathname}${url.search}`;
}

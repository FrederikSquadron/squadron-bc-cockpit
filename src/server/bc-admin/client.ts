import "server-only";
import { acquireDelegatedToken, type TokenAcquirer } from "@/server/auth/tokens";

/**
 * Business Central administration center API.
 * Docs: https://learn.microsoft.com/dynamics365/business-central/dev-itpro/administration/administration-center-api
 */
export const BC_ADMIN_BASE_URL = "https://api.businesscentral.dynamics.com";
/** Latest Admin Center API version according to Microsoft Learn (checked for step 3). */
export const BC_ADMIN_API_VERSION = "v2.29";
/** Delegated scope: all permissions configured on the app for Business Central. */
export const BC_ADMIN_SCOPE = `${BC_ADMIN_BASE_URL}/.default`;

const REQUEST_TIMEOUT_MS = 30_000;
const MAX_MESSAGE_LENGTH = 1000;

export class BcAdminError extends Error {
  constructor(
    /** HTTP status, or 0 when the request never got a response (network, timeout). */
    readonly status: number,
    /** Admin Center API error code from the response body, e.g. "EnvironmentNotFound". */
    readonly apiCode: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "BcAdminError";
  }
}

type ApiErrorBody = { code?: unknown; message?: unknown; error?: ApiErrorBody };

/**
 * Reads the documented error object `{ code, message, target, ... }`. Errors raised
 * before the API handles the request (e.g. authentication) may not follow that format,
 * so an `{ error: {...} }` wrapper and plain text bodies are accepted too.
 */
export function parseErrorBody(text: string): { code?: string; message?: string } {
  let body: ApiErrorBody | undefined;
  try {
    body = JSON.parse(text) as ApiErrorBody;
  } catch {
    const trimmed = text.trim();
    return trimmed ? { message: trimmed.slice(0, MAX_MESSAGE_LENGTH) } : {};
  }
  const source = body?.error && typeof body.error === "object" ? body.error : body;
  return {
    code: typeof source?.code === "string" ? source.code : undefined,
    message:
      typeof source?.message === "string" ? source.message.slice(0, MAX_MESSAGE_LENGTH) : undefined,
  };
}

/**
 * GETs an Admin Center API path (relative to `/admin/{version}`) in a customer tenant,
 * on behalf of the signed-in user (delegated, via GDAP). Pass `getToken` to share one
 * token session between parallel calls (see `withDelegatedTokens`).
 */
export async function bcAdminGet<T>(
  path: string,
  entraTenantId: string,
  getToken: TokenAcquirer = acquireDelegatedToken,
): Promise<T> {
  const token = await getToken([BC_ADMIN_SCOPE], entraTenantId);
  const url = `${BC_ADMIN_BASE_URL}/admin/${BC_ADMIN_API_VERSION}${path}`;

  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new BcAdminError(0, undefined, `Admin Center API not reachable: ${message}`);
  }

  if (!response.ok) {
    const { code, message } = parseErrorBody(await response.text().catch(() => ""));
    throw new BcAdminError(
      response.status,
      code,
      message ?? `Admin Center API request failed with HTTP ${response.status}`,
    );
  }
  return (await response.json()) as T;
}

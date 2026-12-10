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

/** Retries after HTTP 429 (too many requests) or 503 (temporarily unavailable). */
const RETRYABLE_STATUSES = new Set([429, 503]);
export const MAX_RETRIES = 2;
const MAX_RETRY_DELAY_MS = 10_000;

/**
 * How long to wait before retry `attempt` (1-based): the `Retry-After` header in seconds
 * when present, else an increasing pause (1 s, 2 s, ...). Capped, so a request stays short.
 */
export function retryDelayMs(attempt: number, retryAfter: string | null): number {
  const seconds = retryAfter !== null && retryAfter.trim() !== "" ? Number(retryAfter) : NaN;
  const delay = Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : attempt * 1000;
  return Math.min(delay, MAX_RETRY_DELAY_MS);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * GETs an Admin Center API path (relative to `/admin/{version}`) in a customer tenant,
 * on behalf of the signed-in user (delegated, via GDAP). Pass `getToken` to share one
 * token session between parallel calls (see `withDelegatedTokens`). Throttling (429/503)
 * is retried up to MAX_RETRIES times, as Microsoft recommends for Business Central APIs.
 */
export async function bcAdminGet<T>(
  path: string,
  entraTenantId: string,
  getToken: TokenAcquirer = acquireDelegatedToken,
): Promise<T> {
  return (await request("GET", path, entraTenantId, undefined, getToken)) as T;
}

/**
 * POST, PATCH or PUT to the Admin Center API. Only 429 is retried: then BC certainly didn't
 * process the request. After a 503 or a timeout we can't know, so a write isn't repeated.
 */
export async function bcAdminSend<T>(
  method: "POST" | "PATCH" | "PUT",
  path: string,
  entraTenantId: string,
  body: unknown,
  getToken: TokenAcquirer = acquireDelegatedToken,
): Promise<T> {
  return (await request(method, path, entraTenantId, body, getToken)) as T;
}

/** Statuses retried per method: reads are safe to repeat, writes only when throttled. */
function isRetryable(method: string, status: number): boolean {
  return method === "GET" ? RETRYABLE_STATUSES.has(status) : status === 429;
}

async function request(
  method: "GET" | "POST" | "PATCH" | "PUT",
  path: string,
  entraTenantId: string,
  body: unknown,
  getToken: TokenAcquirer,
): Promise<unknown> {
  const token = await getToken([BC_ADMIN_SCOPE], entraTenantId);
  const url = `${BC_ADMIN_BASE_URL}/admin/${BC_ADMIN_API_VERSION}${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  for (let attempt = 0; ; attempt++) {
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new BcAdminError(0, undefined, `Admin Center API not reachable: ${message}`);
    }

    if (response.ok) return parseSuccessBody(await response.text());

    if (isRetryable(method, response.status) && attempt < MAX_RETRIES) {
      await response.body?.cancel().catch(() => {});
      await sleep(retryDelayMs(attempt + 1, response.headers.get("Retry-After")));
      continue;
    }

    const { code, message } = parseErrorBody(await response.text().catch(() => ""));
    throw new BcAdminError(
      response.status,
      code,
      message ?? `Admin Center API request failed with HTTP ${response.status}`,
    );
  }
}

/** JSON body of a successful response; an empty body (e.g. 204) is returned as null. */
export function parseSuccessBody(text: string): unknown {
  if (text.trim() === "") return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new BcAdminError(200, "UnexpectedResponse", "Admin Center API returned invalid JSON");
  }
}

/** Path of an environment, with the name URL-encoded. */
export function environmentPath(environmentName: string, suffix = ""): string {
  return `/applications/BusinessCentral/environments/${encodeURIComponent(environmentName)}${suffix}`;
}

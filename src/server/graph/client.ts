import "server-only";
import { acquireDelegatedToken } from "@/server/auth/tokens";

const GRAPH_BASE_URL = "https://graph.microsoft.com/v1.0";
const REQUEST_TIMEOUT_MS = 20_000;

export class GraphError extends Error {
  constructor(
    readonly status: number,
    /** Graph error code from the response body, e.g. "Authorization_RequestDenied". */
    readonly graphCode: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "GraphError";
  }
}

type GraphPage<T> = { value: T[]; "@odata.nextLink"?: string };

async function graphFetch<T>(url: string, token: string): Promise<T> {
  // Never send the token anywhere but Microsoft Graph (nextLink comes from the response).
  if (!url.startsWith(`${GRAPH_BASE_URL}/`)) {
    throw new GraphError(0, undefined, `Refusing to call non-Graph URL: ${url}`);
  }
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as
      { error?: { code?: string; message?: string } } | undefined;
    throw new GraphError(
      response.status,
      body?.error?.code,
      body?.error?.message ?? `Graph request failed with HTTP ${response.status}`,
    );
  }
  return (await response.json()) as T;
}

/**
 * GETs a Graph collection on behalf of the signed-in user, following
 * `@odata.nextLink` until all pages are read (bounded by `maxPages`).
 */
export async function graphGetAll<T>(
  pathAndQuery: string,
  scopes: string[],
  maxPages = 20,
): Promise<T[]> {
  const token = await acquireDelegatedToken(scopes);
  const items: T[] = [];
  let url: string | undefined = `${GRAPH_BASE_URL}${pathAndQuery}`;
  for (let page = 0; url && page < maxPages; page++) {
    const result: GraphPage<T> = await graphFetch<GraphPage<T>>(url, token);
    items.push(...result.value);
    url = result["@odata.nextLink"];
  }
  return items;
}

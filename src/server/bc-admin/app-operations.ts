import "server-only";
import { z } from "zod";
import type { TokenAcquirer } from "@/server/auth/tokens";
import { BcAdminError, bcAdminGet, bcAdminSend, environmentPath } from "./client";

/** App operation as returned by update, cancel and "Get App Operations" (v2.29). */
const operationSchema = z.object({
  id: z.string().min(1),
  status: z.string().nullish(),
  errorMessage: z.string().nullish(),
});

export type AppOperation = { id: string; status: string | null; errorMessage: string | null };

export function parseAppOperation(body: unknown): AppOperation {
  const parsed = operationSchema.safeParse(body);
  if (!parsed.success) {
    throw new BcAdminError(200, "UnexpectedResponse", "App operation has an unexpected shape");
  }
  return {
    id: parsed.data.id,
    status: parsed.data.status ?? null,
    errorMessage: parsed.data.errorMessage || null,
  };
}

function appPath(environmentName: string, appId: string, suffix: string): string {
  return environmentPath(environmentName, `/apps/${encodeURIComponent(appId)}${suffix}`);
}

/** Request body of "Update a Global App", with the cockpit's safe defaults. */
export function appUpdateBody(targetVersion: string, useEnvironmentUpdateWindow: boolean) {
  return {
    targetVersion,
    useEnvironmentUpdateWindow,
    // Like the admin center: install or update required apps along with the update.
    installOrUpdateNeededDependencies: true,
    allowPreviewVersion: false,
  };
}

/** Starts (or schedules, with the update window) the update of a global app. */
export async function updateApp(
  entraTenantId: string,
  environmentName: string,
  appId: string,
  targetVersion: string,
  useEnvironmentUpdateWindow: boolean,
  getToken?: TokenAcquirer,
): Promise<AppOperation> {
  const body = await bcAdminSend<unknown>(
    "POST",
    appPath(environmentName, appId, "/update"),
    entraTenantId,
    appUpdateBody(targetVersion, useEnvironmentUpdateWindow),
    getToken,
  );
  return parseAppOperation(body);
}

/** Install, update and uninstall operations of one app. */
export async function listAppOperations(
  entraTenantId: string,
  environmentName: string,
  appId: string,
  getToken?: TokenAcquirer,
): Promise<AppOperation[]> {
  const body = await bcAdminGet<unknown>(
    appPath(environmentName, appId, "/operations"),
    entraTenantId,
    getToken,
  );
  const list = z.object({ value: z.array(z.unknown()) }).safeParse(body);
  if (!list.success) {
    throw new BcAdminError(200, "UnexpectedResponse", "App operations: no 'value' array");
  }
  return list.data.value.map(parseAppOperation);
}

/**
 * One operation of an app. The docs say a single operation is returned when an ID is
 * given; a `value` list is accepted too, in case the live API wraps it.
 */
export async function getAppOperation(
  entraTenantId: string,
  environmentName: string,
  appId: string,
  operationId: string,
  getToken?: TokenAcquirer,
): Promise<AppOperation> {
  const body = await bcAdminGet<unknown>(
    appPath(environmentName, appId, `/operations/${encodeURIComponent(operationId)}`),
    entraTenantId,
    getToken,
  );
  return parseSingleOperation(body, operationId);
}

export function parseSingleOperation(body: unknown, operationId: string): AppOperation {
  const list = z.object({ value: z.array(z.unknown()) }).safeParse(body);
  if (!list.success) return parseAppOperation(body);
  const operations = list.data.value.map(parseAppOperation);
  const match = operations.find((op) => op.id.toLowerCase() === operationId.toLowerCase());
  if (!match) {
    throw new BcAdminError(200, "UnexpectedResponse", "Operation not found in the response");
  }
  return match;
}

/** Cancels a scheduled global app update (not PTEs). */
export async function cancelAppUpdate(
  entraTenantId: string,
  environmentName: string,
  appId: string,
  scheduledOperationId: string,
  getToken?: TokenAcquirer,
): Promise<AppOperation> {
  const body = await bcAdminSend<unknown>(
    "POST",
    appPath(environmentName, appId, "/update/cancel"),
    entraTenantId,
    { ScheduledOperationId: scheduledOperationId },
    getToken,
  );
  return parseAppOperation(body);
}

/** Statuses are documented in lower case but sometimes capitalized; compare case-insensitively. */
export function isScheduled(operation: AppOperation): boolean {
  return operation.status?.toLowerCase() === "scheduled";
}

/** One app that depends on the targeted app ("Get Uninstall Requirements", v2.25+). */
export type DependentApp = {
  appId: string;
  name: string;
  publisher: string | null;
  /** App type, e.g. "global" or "tenant" (PTE); case varies. */
  type: string | null;
};

const dependentSchema = z
  .object({
    // Documented as appId; installed apps turned out to use id, so accept both.
    appId: z.string().nullish(),
    id: z.string().nullish(),
    name: z.string().nullish(),
    publisher: z.string().nullish(),
    // Live: appType holds the app type and type the operation ("uninstall"). The docs
    // only have type, holding the app type.
    appType: z.string().nullish(),
    type: z.string().nullish(),
  })
  .refine((app) => Boolean(app.appId || app.id), "missing appId");

/** Short excerpt of an unexpected body, to show what BC actually returned. */
function excerpt(body: unknown): string {
  const text = JSON.stringify(body) ?? String(body);
  return text.length > 300 ? `${text.slice(0, 300)}…` : text;
}

/** The list in the body: live it's `requirements`, documented as `value`. */
function requirementList(body: unknown): unknown {
  if (Array.isArray(body)) return body;
  if (typeof body !== "object" || body === null) return undefined;
  const record = body as { requirements?: unknown; value?: unknown };
  if ("requirements" in record) return record.requirements ?? [];
  if ("value" in record) return record.value ?? [];
  return undefined;
}

/**
 * Live the API returns `{ requirements: [{ appId, name, publisher, version, appType,
 * type: "uninstall" }] }`; the docs show `{ value: [...] }`. Both are accepted, and an
 * empty body or list means no dependents.
 */
export function parseUninstallRequirements(body: unknown): DependentApp[] {
  if (body === null || body === undefined) return [];
  const list = requirementList(body);
  const parsed = z.array(dependentSchema).safeParse(list);
  if (!parsed.success) {
    throw new BcAdminError(
      200,
      "UnexpectedResponse",
      `Uninstall requirements have an unexpected shape: ${excerpt(body)}`,
    );
  }
  return parsed.data.map((app) => {
    const appId = (app.appId || app.id)!.toLowerCase();
    return {
      appId,
      name: app.name || appId,
      publisher: app.publisher || null,
      type: app.appType || app.type || null,
    };
  });
}

/**
 * The apps that depend on an app: they would have to be uninstalled first. Read-only;
 * the reverse gives the dependencies of an app.
 */
export async function getUninstallRequirements(
  entraTenantId: string,
  environmentName: string,
  appId: string,
  getToken?: TokenAcquirer,
): Promise<DependentApp[]> {
  const body = await bcAdminGet<unknown>(
    appPath(environmentName, appId, "/uninstallRequirements"),
    entraTenantId,
    getToken,
  );
  return parseUninstallRequirements(body);
}

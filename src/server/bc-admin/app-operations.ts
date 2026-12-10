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

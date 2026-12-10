import "server-only";
import { z } from "zod";
import type { TokenAcquirer } from "@/server/auth/tokens";
import { BcAdminError, bcAdminGet, environmentPath } from "./client";

/** "Get Installed Apps" item (Admin Center API v2.29); other fields stay in `raw`. */
const installedAppSchema = z.object({
  appId: z.guid(),
  name: z.string(),
  publisher: z.string(),
  version: z.string(),
  state: z.string().nullish(),
  appType: z.string().nullish(),
  lastUpdateAttemptResult: z.string().nullish(),
});

/** "Get available global app updates" item (Admin Center API v2.29). */
const availableUpdateSchema = z.object({
  appId: z.guid(),
  version: z.string().min(1),
  requirements: z.array(z.unknown()).nullish(),
});

const listSchema = z.object({ value: z.array(z.unknown()) });

/** An installed app, merged with its available update (if any), ready for storage. */
export type AdminApp = {
  appId: string;
  name: string;
  publisher: string;
  version: string;
  appType: string | null;
  state: string | null;
  lastUpdateAttemptResult: string | null;
  availableVersion: string | null;
  updateRequirements: unknown[] | null;
  raw: unknown;
  updateRaw: unknown;
};

/**
 * The v2.29 docs name the app ID `appId`, but live "Get Installed Apps" responses lack it;
 * older docs named it `id`. Accept either so both shapes parse.
 */
function withAppId(raw: unknown): unknown {
  if (raw !== null && typeof raw === "object" && !("appId" in raw) && "id" in raw) {
    return { ...raw, appId: (raw as { id: unknown }).id };
  }
  return raw;
}

/** Field names only (never values), to diagnose unexpected shapes without leaking data. */
function fieldNames(raw: unknown): string {
  return raw !== null && typeof raw === "object" ? Object.keys(raw).join(", ") : typeof raw;
}

function parseList<T>(
  body: unknown,
  schema: z.ZodType<T>,
  what: string,
): { item: T; raw: unknown }[] {
  const list = listSchema.safeParse(body);
  if (!list.success) {
    throw new BcAdminError(200, "UnexpectedResponse", `${what}: response has no 'value' array`);
  }
  return list.data.value.map((raw, index) => {
    const parsed = schema.safeParse(withAppId(raw));
    if (!parsed.success) {
      throw new BcAdminError(
        200,
        "UnexpectedResponse",
        `${what} ${index} has an unexpected shape: ${parsed.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; ")} (fields: ${fieldNames(raw)})`,
      );
    }
    return { item: parsed.data, raw };
  });
}

/**
 * Merges installed apps with the available updates by app ID (case-insensitive).
 * Updates for apps that aren't in the installed list are ignored.
 */
export function mergeAppsWithUpdates(installedBody: unknown, updatesBody: unknown): AdminApp[] {
  const installed = parseList(installedBody, installedAppSchema, "Installed app");
  const updates = parseList(updatesBody, availableUpdateSchema, "Available update");
  const updateById = new Map(updates.map((update) => [update.item.appId.toLowerCase(), update]));

  const seen = new Set<string>();
  const apps: AdminApp[] = [];
  for (const { item, raw } of installed) {
    const appId = item.appId.toLowerCase();
    if (seen.has(appId)) continue; // one row per app per environment
    seen.add(appId);
    const update = updateById.get(appId);
    apps.push({
      appId,
      name: item.name,
      publisher: item.publisher,
      version: item.version,
      appType: item.appType ?? null,
      state: item.state ?? null,
      lastUpdateAttemptResult: item.lastUpdateAttemptResult ?? null,
      availableVersion: update?.item.version ?? null,
      updateRequirements: update ? (update.item.requirements ?? []) : null,
      raw,
      updateRaw: update?.raw ?? null,
    });
  }
  return apps;
}

/** Installed apps of an environment, with their available updates. Two API calls. */
export async function listEnvironmentApps(
  entraTenantId: string,
  environmentName: string,
  getToken?: TokenAcquirer,
): Promise<AdminApp[]> {
  const [installed, updates] = await Promise.all([
    bcAdminGet<unknown>(environmentPath(environmentName, "/apps"), entraTenantId, getToken),
    bcAdminGet<unknown>(
      environmentPath(environmentName, "/apps/availableUpdates"),
      entraTenantId,
      getToken,
    ),
  ]);
  return mergeAppsWithUpdates(installed, updates);
}

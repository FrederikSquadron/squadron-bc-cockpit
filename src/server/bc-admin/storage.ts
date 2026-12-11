import "server-only";
import { z } from "zod";
import type { TokenAcquirer } from "@/server/auth/tokens";
import { BcAdminError, bcAdminGet } from "./client";

/**
 * Used storage per environment ("Get used storage for all environments", v2.29):
 * `{ value: [{ environmentType, environmentName, applicationFamily, databaseStorageInKilobytes }] }`.
 */
const usedStorageSchema = z.object({
  environmentName: z.string().min(1),
  applicationFamily: z.string().nullish(),
  databaseStorageInKilobytes: z.number().nullish(),
});

export type EnvironmentStorage = {
  environmentName: string;
  /** Null when BC couldn't calculate it (the API returns -1 then). */
  storageKb: number | null;
};

/** Parses the used storage response. Throws BcAdminError on an unexpected shape. */
export function parseUsedStorageResponse(body: unknown): EnvironmentStorage[] {
  const response = z.object({ value: z.array(z.unknown()) }).safeParse(body);
  if (!response.success) {
    throw new BcAdminError(200, "UnexpectedResponse", "Used storage has no 'value' array");
  }
  return response.data.value.flatMap((raw) => {
    const parsed = usedStorageSchema.safeParse(raw);
    if (!parsed.success) return [];
    const item = parsed.data;
    // The endpoint covers all application families; the cockpit only knows Business Central.
    if (item.applicationFamily && item.applicationFamily.toLowerCase() !== "businesscentral") {
      return [];
    }
    const kb = item.databaseStorageInKilobytes;
    return [
      {
        environmentName: item.environmentName,
        storageKb: typeof kb === "number" && Number.isFinite(kb) && kb >= 0 ? kb : null,
      },
    ];
  });
}

export type TenantQuotas = {
  /** Total database storage the tenant may use, in kB; null when not in the response. */
  storageKb: number | null;
  /** Allowed number of production environments; null when not in the response. */
  production: number | null;
  /** Allowed number of sandbox environments; null when not in the response. */
  sandbox: number | null;
  raw: unknown;
};

const count = z.number().int().nonnegative();
const kilobytes = z.number().nonnegative();

/**
 * Microsoft Learn only says "Returns quotas object" for "Get allowed quotas". Older
 * versions of the docs showed `{ environmentsCount: { production, sandbox },
 * storageInKilobytes: { default, userLicenses, additionalCapacity, total } }`; that shape
 * is read here, and anything else gives nulls. The full object is kept as `raw`.
 */
const quotasSchema = z.object({
  environmentsCount: z
    .object({ production: count.nullish(), sandbox: count.nullish() })
    .partial()
    .nullish()
    .catch(null),
  storageInKilobytes: z
    .object({
      default: kilobytes.nullish(),
      userLicenses: kilobytes.nullish(),
      additionalCapacity: kilobytes.nullish(),
      total: kilobytes.nullish(),
    })
    .partial()
    .nullish()
    .catch(null),
});

export function parseQuotasResponse(body: unknown): TenantQuotas {
  const parsed = quotasSchema.safeParse(body);
  const data = parsed.success ? parsed.data : {};
  const storage = data.storageInKilobytes;
  const parts = [storage?.default, storage?.userLicenses, storage?.additionalCapacity].filter(
    (value): value is number => typeof value === "number",
  );
  return {
    storageKb: storage?.total ?? (parts.length > 0 ? parts.reduce((a, b) => a + b, 0) : null),
    production: data.environmentsCount?.production ?? null,
    sandbox: data.environmentsCount?.sandbox ?? null,
    raw: body,
  };
}

/** Used storage of all environments of a customer tenant. */
export async function getUsedStorage(
  entraTenantId: string,
  getToken?: TokenAcquirer,
): Promise<EnvironmentStorage[]> {
  return parseUsedStorageResponse(
    await bcAdminGet<unknown>("/environments/usedstorage", entraTenantId, getToken),
  );
}

/** Storage and environment quotas of a customer tenant. */
export async function getQuotas(
  entraTenantId: string,
  getToken?: TokenAcquirer,
): Promise<TenantQuotas> {
  return parseQuotasResponse(
    await bcAdminGet<unknown>("/environments/quotas", entraTenantId, getToken),
  );
}

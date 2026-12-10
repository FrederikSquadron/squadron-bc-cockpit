import "server-only";
import { z } from "zod";
import type { TokenAcquirer } from "@/server/auth/tokens";
import { BcAdminError, bcAdminGet } from "./client";

/**
 * Fields of the environment object we use (Admin Center API v2.29, "Get environments").
 * Unknown fields are ignored here; the complete object is kept as `raw`.
 */
const environmentSchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  countryCode: z.string().nullish(),
  status: z.string().nullish(),
  ringName: z.string().nullish(),
  locationName: z.string().nullish(),
  webClientLoginUrl: z.string().nullish(),
  versionDetails: z
    .object({
      version: z.string().nullish(),
      gracePeriodStartDate: z.string().nullish(),
      enforcedUpdatePeriodStartDate: z.string().nullish(),
    })
    .nullish(),
});

const responseSchema = z.object({ value: z.array(z.unknown()) });

/** An environment as returned by the Admin Center API, flattened for storage. */
export type AdminEnvironment = {
  name: string;
  type: string;
  countryCode: string | null;
  status: string | null;
  version: string | null;
  ringName: string | null;
  locationName: string | null;
  webClientLoginUrl: string | null;
  gracePeriodStartDate: Date | null;
  enforcedUpdatePeriodStartDate: Date | null;
  raw: unknown;
};

function toDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Parses a "Get environments" response body. Throws BcAdminError on an unexpected shape. */
export function parseEnvironmentsResponse(body: unknown): AdminEnvironment[] {
  const response = responseSchema.safeParse(body);
  if (!response.success) {
    throw new BcAdminError(200, "UnexpectedResponse", "Response has no 'value' array");
  }
  return response.data.value.map((raw, index) => {
    const parsed = environmentSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BcAdminError(
        200,
        "UnexpectedResponse",
        `Environment ${index} has an unexpected shape: ${parsed.error.issues
          .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
          .join("; ")}`,
      );
    }
    const env = parsed.data;
    return {
      name: env.name,
      type: env.type,
      countryCode: env.countryCode ?? null,
      status: env.status ?? null,
      version: env.versionDetails?.version ?? null,
      ringName: env.ringName ?? null,
      locationName: env.locationName ?? null,
      webClientLoginUrl: env.webClientLoginUrl ?? null,
      gracePeriodStartDate: toDate(env.versionDetails?.gracePeriodStartDate),
      enforcedUpdatePeriodStartDate: toDate(env.versionDetails?.enforcedUpdatePeriodStartDate),
      raw,
    };
  });
}

/** Lists the Business Central environments of a customer tenant. */
export async function listEnvironments(
  entraTenantId: string,
  getToken?: TokenAcquirer,
): Promise<AdminEnvironment[]> {
  const body = await bcAdminGet<unknown>(
    "/applications/BusinessCentral/environments",
    entraTenantId,
    getToken,
  );
  return parseEnvironmentsResponse(body);
}

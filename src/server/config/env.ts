import "server-only";
import { z } from "zod";

/**
 * Server-side environment variables, validated on first use (not at import
 * time) so that `next build` does not require secrets to be present.
 */
const envSchema = z.object({
  AUTH_ENTRA_CLIENT_ID: z.uuid("AUTH_ENTRA_CLIENT_ID must be the Application (client) ID"),
  AUTH_ENTRA_CLIENT_SECRET: z.string().min(1, "AUTH_ENTRA_CLIENT_SECRET is required"),
  AUTH_ENTRA_TENANT_ID: z.uuid("AUTH_ENTRA_TENANT_ID must be the Squadron tenant ID (GUID)"),
  APP_BASE_URL: z
    .url("APP_BASE_URL must be an absolute URL, e.g. http://localhost:3000")
    .transform((url) => url.replace(/\/+$/, "")),
  SESSION_ENCRYPTION_KEY: z
    .string()
    .refine(
      (value) => Buffer.from(value, "base64").length === 32,
      "SESSION_ENCRYPTION_KEY must be 32 random bytes, base64-encoded",
    ),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function env(): Env {
  if (cached) return cached;
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `- ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid or missing environment variables:\n${details}`);
  }
  cached = result.data;
  return cached;
}

/** True when the app is served over HTTPS (production / Vercel). */
export function isSecureDeployment(): boolean {
  return env().APP_BASE_URL.startsWith("https://");
}

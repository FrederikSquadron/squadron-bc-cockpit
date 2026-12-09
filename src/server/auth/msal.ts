import "server-only";
import { ConfidentialClientApplication, LogLevel } from "@azure/msal-node";
import { env } from "@/server/config/env";

/** Scopes requested at sign-in. MSAL adds openid, profile and offline_access itself. */
export const SIGN_IN_SCOPES = ["User.Read"];

export const CALLBACK_PATH = "/api/auth/callback";

export function redirectUri(): string {
  return `${env().APP_BASE_URL}${CALLBACK_PATH}`;
}

/** Authority URL for a given Entra tenant (Squadron's own tenant by default). */
export function authorityFor(tenantId: string = env().AUTH_ENTRA_TENANT_ID): string {
  return `https://login.microsoftonline.com/${tenantId}`;
}

/**
 * Creates a fresh MSAL client per request. Its in-memory token cache starts
 * empty; callers load and persist the user's cache explicitly (see session.ts),
 * so tokens of different users never share an instance.
 */
export function createMsalClient(): ConfidentialClientApplication {
  const { AUTH_ENTRA_CLIENT_ID, AUTH_ENTRA_CLIENT_SECRET } = env();
  return new ConfidentialClientApplication({
    auth: {
      clientId: AUTH_ENTRA_CLIENT_ID,
      clientSecret: AUTH_ENTRA_CLIENT_SECRET,
      authority: authorityFor(),
    },
    system: {
      loggerOptions: {
        logLevel: LogLevel.Warning,
        piiLoggingEnabled: false,
        loggerCallback: (level, message) => {
          if (level === LogLevel.Error) console.error(`[msal] ${message}`);
          else console.warn(`[msal] ${message}`);
        },
      },
    },
  });
}

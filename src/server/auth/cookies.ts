/** Cookie names shared by the auth routes, the session layer and proxy.ts. */
export const SESSION_COOKIE = "bcc_session";
export const AUTH_FLOW_COOKIE = "bcc_auth_flow";

/** Absolute session lifetime. */
export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;

/** How long a started sign-in may take before the callback is rejected. */
export const AUTH_FLOW_MAX_AGE_SECONDS = 10 * 60;

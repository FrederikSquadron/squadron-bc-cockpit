import { BcAdminError } from "@/server/bc-admin/client";
import { TokenError } from "@/server/auth/tokens";

/** A failed sync as stored on the tenant: a stable code plus the original (English) message. */
export type SyncFailure = { code: string; message: string };

const MAX_MESSAGE_LENGTH = 1000;

/**
 * Turns an error from the token or API layer into a code we can store and explain.
 * Codes: an AADSTS code, `token_<reason>`, `HTTP_<status>[/<api code>]`,
 * `network`, `UnexpectedResponse` or `unknown`.
 */
export function toSyncFailure(error: unknown): SyncFailure {
  const message = (error instanceof Error ? error.message : String(error)).slice(
    0,
    MAX_MESSAGE_LENGTH,
  );
  if (error instanceof TokenError) {
    return { code: error.entraCode ?? `token_${error.code}`, message };
  }
  if (error instanceof BcAdminError) {
    if (error.apiCode === "UnexpectedResponse") return { code: error.apiCode, message };
    if (error.status === 0) return { code: "network", message };
    const code = error.apiCode ? `HTTP_${error.status}/${error.apiCode}` : `HTTP_${error.status}`;
    return { code, message };
  }
  return { code: "unknown", message };
}

/**
 * Failures caused by the user's own sign-in, not by the tenant. These are shown to the
 * user but not stored on the tenant, so they don't paint the tenant as broken.
 */
export function isUserSessionFailure(code: string): boolean {
  return code === "token_no_session" || code === "token_interaction_required";
}

export type SyncErrorKind = "consent" | "no_bc" | "no_access" | "signin" | "unavailable" | "other";

const CONSENT_CODES = new Set([
  "token_consent_required",
  "AADSTS65001", // DelegationDoesNotExist: no consent for the app
  "AADSTS650056", // Misconfigured application / admin has not consented
  "AADSTS700016", // App not found in the tenant
]);

/** Classifies a stored failure code and gives a Dutch explanation for the interface. */
export function describeSyncError(code: string): { kind: SyncErrorKind; summary: string } {
  if (CONSENT_CODES.has(code)) {
    return {
      kind: "consent",
      summary:
        "De app heeft nog geen toestemming (consent) in deze klanttenant. Een beheerder van de klant, of Squadron via GDAP met een rol die apps mag goedkeuren (bv. Cloud Application Administrator), moet toestemming geven.",
    };
  }
  if (code === "AADSTS500011" || code === "AADSTS650052") {
    return {
      kind: "no_bc",
      summary:
        "Business Central is niet gekend in deze tenant: de klant heeft (nog) geen Business Central of de service is er niet geactiveerd.",
    };
  }
  if (code === "AADSTS50020") {
    return {
      kind: "no_access",
      summary:
        "Je account heeft geen toegang tot deze tenant. Controleer of er een actieve GDAP-relatie met deze klant is.",
    };
  }
  if (code === "token_no_session" || code === "token_interaction_required") {
    return {
      kind: "signin",
      summary: "Je aanmelding is verlopen of vraagt een nieuwe bevestiging. Meld opnieuw aan.",
    };
  }
  if (code.startsWith("HTTP_401") || code.startsWith("HTTP_403")) {
    return {
      kind: "no_access",
      summary:
        "Business Central weigert de toegang. Controleer of je via GDAP een rol met Business Central-beheerrechten hebt voor deze klant (bv. Dynamics 365 Business Central Administrator).",
    };
  }
  if (code === "network" || code.startsWith("HTTP_5")) {
    return {
      kind: "unavailable",
      summary:
        "De Admin Center API is niet bereikbaar of gaf een serverfout. Probeer later opnieuw.",
    };
  }
  if (code === "UnexpectedResponse") {
    return { kind: "other", summary: "De Admin Center API gaf een onverwacht antwoord." };
  }
  return { kind: "other", summary: "Onbekende fout bij het ophalen van de omgevingen." };
}

/** Dutch one-line outcome of a sync, for the interface. */
export function syncResultMessage(
  result: { ok: true; count: number } | { ok: false; failure: SyncFailure },
): string {
  if (result.ok) {
    return result.count === 1 ? "1 omgeving opgehaald." : `${result.count} omgevingen opgehaald.`;
  }
  return `${describeSyncError(result.failure.code).summary} (${result.failure.code})`;
}

/** Dutch one-line outcome of fetching an environment's details (apps and updates). */
export function detailsResultMessage(
  result:
    | { status: "ok"; appCount: number; updateCount: number; nextUpdateVersion?: string | null }
    | { status: "skipped" }
    | { status: "error"; failure: SyncFailure },
): string {
  if (result.status === "skipped") return "Overgeslagen: de omgeving is niet actief.";
  if (result.status === "error") return syncResultMessage({ ok: false, failure: result.failure });
  const apps = result.appCount === 1 ? "1 app" : `${result.appCount} apps`;
  const next = result.nextUpdateVersion ? ` Volgende BC-update: ${result.nextUpdateVersion}.` : "";
  return `${apps}, ${result.updateCount} met update.${next}`;
}

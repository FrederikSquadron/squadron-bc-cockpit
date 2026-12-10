import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => {
  class TokenError extends Error {
    constructor(
      readonly code: string,
      message: string,
      readonly entraCode?: string,
    ) {
      super(message);
    }
  }
  return { TokenError, acquireDelegatedToken: vi.fn() };
});

const { TokenError } = await import("@/server/auth/tokens");
const { BcAdminError } = await import("@/server/bc-admin/client");
const {
  describeSyncError,
  detailsResultMessage,
  isUserSessionFailure,
  syncResultMessage,
  toSyncFailure,
} = await import("./errors");

describe("toSyncFailure", () => {
  it("uses the Entra code of a token error", () => {
    const error = new TokenError("consent_required", "AADSTS65001: no consent", "AADSTS65001");
    expect(toSyncFailure(error)).toEqual({
      code: "AADSTS65001",
      message: "AADSTS65001: no consent",
    });
  });

  it("falls back to the token error reason", () => {
    expect(toSyncFailure(new TokenError("interaction_required", "Sign in")).code).toBe(
      "token_interaction_required",
    );
  });

  it("combines HTTP status and API code", () => {
    expect(toSyncFailure(new BcAdminError(403, "Unauthorized", "x")).code).toBe(
      "HTTP_403/Unauthorized",
    );
    expect(toSyncFailure(new BcAdminError(401, undefined, "x")).code).toBe("HTTP_401");
    expect(toSyncFailure(new BcAdminError(0, undefined, "x")).code).toBe("network");
    expect(toSyncFailure(new BcAdminError(200, "UnexpectedResponse", "x")).code).toBe(
      "UnexpectedResponse",
    );
  });

  it("keeps unknown errors and truncates long messages", () => {
    const failure = toSyncFailure(new Error("x".repeat(5000)));
    expect(failure.code).toBe("unknown");
    expect(failure.message).toHaveLength(1000);
  });
});

describe("describeSyncError", () => {
  it.each([
    ["AADSTS65001", "consent"],
    ["token_consent_required", "consent"],
    ["AADSTS500011", "no_bc"],
    ["AADSTS50020", "no_access"],
    ["HTTP_401", "no_access"],
    ["HTTP_403/Unauthorized", "no_access"],
    ["token_interaction_required", "signin"],
    ["network", "unavailable"],
    ["HTTP_503", "unavailable"],
    ["AADSTS99999", "other"],
  ])("classifies %s as %s", (code, kind) => {
    expect(describeSyncError(code).kind).toBe(kind);
  });
});

describe("isUserSessionFailure", () => {
  it("is true only for sign-in problems", () => {
    expect(isUserSessionFailure("token_no_session")).toBe(true);
    expect(isUserSessionFailure("token_interaction_required")).toBe(true);
    expect(isUserSessionFailure("AADSTS65001")).toBe(false);
  });
});

describe("syncResultMessage", () => {
  it("counts fetched environments", () => {
    expect(syncResultMessage({ ok: true, count: 1 })).toBe("1 omgeving opgehaald.");
    expect(syncResultMessage({ ok: true, count: 3 })).toBe("3 omgevingen opgehaald.");
  });

  it("explains a failure and keeps the code", () => {
    const message = syncResultMessage({
      ok: false,
      failure: { code: "AADSTS65001", message: "x" },
    });
    expect(message).toContain("toestemming");
    expect(message).toContain("(AADSTS65001)");
  });
});

describe("detailsResultMessage", () => {
  it("summarizes apps and updates", () => {
    expect(detailsResultMessage({ status: "ok", appCount: 64, updateCount: 3 })).toBe(
      "64 apps, 3 met update.",
    );
    expect(detailsResultMessage({ status: "ok", appCount: 1, updateCount: 0 })).toBe(
      "1 app, 0 met update.",
    );
    expect(
      detailsResultMessage({
        status: "ok",
        appCount: 2,
        updateCount: 1,
        nextUpdateVersion: "28.6",
      }),
    ).toBe("2 apps, 1 met update. Volgende BC-update: 28.6.");
  });

  it("explains skipped and failed environments", () => {
    expect(detailsResultMessage({ status: "skipped" })).toContain("niet actief");
    expect(
      detailsResultMessage({ status: "error", failure: { code: "HTTP_403", message: "x" } }),
    ).toContain("(HTTP_403)");
  });
});

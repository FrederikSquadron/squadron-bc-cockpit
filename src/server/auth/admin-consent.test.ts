import { describe, expect, it } from "vitest";
import {
  adminConsentRedirectPath,
  adminConsentUrl,
  parseAdminConsentResponse,
} from "./admin-consent";

const TENANT = "4803ec07-bbd7-4cc0-905a-b44e9b7daae2";

describe("adminConsentUrl", () => {
  it("builds the v2.0 admin consent URL with redirect and state", () => {
    const url = new URL(
      adminConsentUrl({
        entraTenantId: TENANT,
        clientId: "client",
        scope: "https://api.businesscentral.dynamics.com/.default",
        redirectUri: "http://localhost:3000/api/auth/callback",
        returnTo: "/klanten/abc",
      }),
    );
    expect(url.origin + url.pathname).toBe(
      `https://login.microsoftonline.com/${TENANT}/v2.0/adminconsent`,
    );
    expect(url.searchParams.get("client_id")).toBe("client");
    expect(url.searchParams.get("scope")).toBe("https://api.businesscentral.dynamics.com/.default");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3000/api/auth/callback");
    expect(url.searchParams.get("state")).toBe("consent:/klanten/abc");
  });
});

describe("parseAdminConsentResponse", () => {
  it("ignores a normal sign-in callback", () => {
    expect(parseAdminConsentResponse(new URLSearchParams("code=x&state=y"))).toBeNull();
  });

  it("reads a successful consent", () => {
    const params = new URLSearchParams(
      `admin_consent=True&tenant=${TENANT}&state=consent:/klanten/abc`,
    );
    expect(parseAdminConsentResponse(params)).toEqual({ returnTo: "/klanten/abc", ok: true });
  });

  it("keeps the first line of the error description", () => {
    const params = new URLSearchParams({
      admin_consent: "True",
      error: "consent_required",
      error_description: "AADSTS65004: Denied.\r\nTrace ID: 123",
      state: "consent:/klanten/abc",
    });
    expect(parseAdminConsentResponse(params)).toEqual({
      returnTo: "/klanten/abc",
      ok: false,
      error: "consent_required: AADSTS65004: Denied.",
    });
  });

  it("refuses an external return address", () => {
    const params = new URLSearchParams("admin_consent=True&state=consent://evil.example");
    expect(parseAdminConsentResponse(params)?.returnTo).toBe("/");
    expect(adminConsentRedirectPath({ returnTo: "/", ok: true })).toBe("/klanten?consent=ok");
  });

  it("falls back to the customer list without our state", () => {
    expect(parseAdminConsentResponse(new URLSearchParams("admin_consent=True"))?.returnTo).toBe(
      "/klanten",
    );
  });
});

describe("adminConsentRedirectPath", () => {
  it("adds the outcome as query parameters", () => {
    expect(adminConsentRedirectPath({ returnTo: "/klanten/abc", ok: false, error: "x: y" })).toBe(
      "/klanten/abc?consent=error&consentError=x%3A+y",
    );
  });
});

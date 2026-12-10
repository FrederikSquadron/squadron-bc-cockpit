import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const acquireDelegatedToken = vi.fn(async () => "test-token");
vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken }));

const { BcAdminError, bcAdminGet, parseErrorBody } = await import("./client");

const TENANT = "4803ec07-bbd7-4cc0-905a-b44e9b7daae2";

describe("parseErrorBody", () => {
  it("reads the documented top-level error object", () => {
    expect(
      parseErrorBody('{"code":"EnvironmentNotFound","message":"Not found","target":"x"}'),
    ).toEqual({ code: "EnvironmentNotFound", message: "Not found" });
  });

  it("reads an { error: {...} } wrapper", () => {
    expect(parseErrorBody('{"error":{"code":"Unauthorized","message":"Denied"}}')).toEqual({
      code: "Unauthorized",
      message: "Denied",
    });
  });

  it("keeps a plain text body as the message", () => {
    expect(parseErrorBody("  Forbidden  ")).toEqual({ message: "Forbidden" });
    expect(parseErrorBody("")).toEqual({});
  });
});

describe("bcAdminGet", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    acquireDelegatedToken.mockClear();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("requests a token for the customer tenant and calls the versioned admin URL", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ value: [] }));
    await expect(bcAdminGet("/applications/BusinessCentral/environments", TENANT)).resolves.toEqual(
      { value: [] },
    );
    expect(acquireDelegatedToken).toHaveBeenCalledWith(
      ["https://api.businesscentral.dynamics.com/.default"],
      TENANT,
    );
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.businesscentral.dynamics.com/admin/v2.29/applications/BusinessCentral/environments",
    );
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token");
  });

  it("maps an error response to BcAdminError with status and API code", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ code: "Unauthorized", message: "No access" }, { status: 403 }),
    );
    const error = await bcAdminGet("/x", TENANT).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BcAdminError);
    expect(error).toMatchObject({ status: 403, apiCode: "Unauthorized", message: "No access" });
  });

  it("maps a network failure to status 0", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const error = await bcAdminGet("/x", TENANT).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, apiCode: undefined });
  });
});

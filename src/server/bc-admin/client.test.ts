import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const acquireDelegatedToken = vi.fn(async () => "test-token");
vi.mock("@/server/auth/tokens", () => ({ acquireDelegatedToken }));

const {
  BcAdminError,
  MAX_RETRIES,
  bcAdminGet,
  bcAdminSend,
  environmentPath,
  parseErrorBody,
  retryDelayMs,
} = await import("./client");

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

  it("returns null for an empty or null body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await expect(bcAdminGet("/x", TENANT)).resolves.toBeNull();
    fetchMock.mockResolvedValueOnce(new Response("null", { status: 200 }));
    await expect(bcAdminGet("/x", TENANT)).resolves.toBeNull();
  });

  it("rejects a body that is not JSON", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html>", { status: 200 }));
    await expect(bcAdminGet("/x", TENANT)).rejects.toMatchObject({
      apiCode: "UnexpectedResponse",
    });
  });

  it("maps a network failure to status 0", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    const error = await bcAdminGet("/x", TENANT).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 0, apiCode: undefined });
  });
});

describe("retryDelayMs", () => {
  it("follows Retry-After in seconds", () => {
    expect(retryDelayMs(1, "3")).toBe(3000);
    expect(retryDelayMs(1, "0")).toBe(0);
  });

  it("increases without Retry-After and caps long waits", () => {
    expect(retryDelayMs(1, null)).toBe(1000);
    expect(retryDelayMs(2, "")).toBe(2000);
    expect(retryDelayMs(1, "600")).toBe(10_000);
  });
});

describe("bcAdminGet retries", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  const throttled = () => new Response("", { status: 429, headers: { "Retry-After": "0" } });

  it("retries after 429 and returns the later success", async () => {
    fetchMock.mockResolvedValueOnce(throttled()).mockResolvedValueOnce(Response.json({ ok: 1 }));
    await expect(bcAdminGet("/x", TENANT)).resolves.toEqual({ ok: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after the maximum number of retries", async () => {
    fetchMock.mockImplementation(async () => throttled());
    const error = await bcAdminGet("/x", TENANT).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(1 + MAX_RETRIES);
  });

  it("does not retry other errors", async () => {
    fetchMock.mockResolvedValueOnce(new Response("", { status: 403 }));
    await bcAdminGet("/x", TENANT).catch(() => {});
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("bcAdminSend", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("sends the method and a JSON body", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ id: "op", status: "scheduled" }));
    await expect(
      bcAdminSend("POST", "/apps/x/update", TENANT, { targetVersion: "1.0.0.0" }),
    ).resolves.toEqual({ id: "op", status: "scheduled" });
    const init = fetchMock.mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ targetVersion: "1.0.0.0" });
  });

  it("retries a write only when throttled (429), never after 503", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response("", { status: 429, headers: { "Retry-After": "0" } }))
      .mockResolvedValueOnce(Response.json({}));
    await bcAdminSend("PATCH", "/x", TENANT, {});
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fetchMock.mockReset();
    fetchMock.mockResolvedValue(new Response("", { status: 503 }));
    await expect(bcAdminSend("POST", "/x", TENANT, {})).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("environmentPath", () => {
  it("encodes the environment name", () => {
    expect(environmentPath("Sandbox UAT", "/apps")).toBe(
      "/applications/BusinessCentral/environments/Sandbox%20UAT/apps",
    );
  });
});

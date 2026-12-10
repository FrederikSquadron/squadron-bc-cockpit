import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({
  acquireDelegatedToken: vi.fn(async () => "test-token"),
}));

const { GraphError, graphGetAll } = await import("./client");

const BASE = "https://graph.microsoft.com/v1.0";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("graphGetAll", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("follows nextLink pages and sends the bearer token", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ value: [1, 2], "@odata.nextLink": `${BASE}/things?$skiptoken=x` }),
      )
      .mockResolvedValueOnce(jsonResponse({ value: [3] }));

    await expect(graphGetAll<number>("/things", ["scope"])).resolves.toEqual([1, 2, 3]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/things`);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer test-token");
  });

  it("refuses to follow a nextLink outside Microsoft Graph", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ value: [1], "@odata.nextLink": "https://evil.example/steal" }),
    );
    await expect(graphGetAll("/things", ["scope"])).rejects.toBeInstanceOf(GraphError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps an error response to GraphError with status and code", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ error: { code: "Authorization_RequestDenied", message: "Denied" } }, 403),
    );
    const error = await graphGetAll("/things", ["scope"]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GraphError);
    expect(error).toMatchObject({ status: 403, graphCode: "Authorization_RequestDenied" });
  });
});

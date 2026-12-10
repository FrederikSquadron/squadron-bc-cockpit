import { beforeEach, describe, expect, it, vi } from "vitest";

const saveSessionTokenCache = vi.fn(async () => {});
const getSessionTokenState = vi.fn();
vi.mock("./session", () => ({ getSessionTokenState, saveSessionTokenCache }));

// Minimal stand-in for the MSAL client: a cache whose content changes on each token request.
let cacheContent = "initial";
const acquireTokenSilent = vi.fn(async ({ authority }: { authority: string }) => {
  cacheContent += `|${authority}`;
  return { accessToken: `token-for-${authority}` };
});
vi.mock("./msal", () => ({
  authorityFor: (tenantId = "home") => `https://login.microsoftonline.com/${tenantId}`,
  createMsalClient: () => ({
    getTokenCache: () => ({
      deserialize: (value: string) => {
        cacheContent = value;
      },
      serialize: () => cacheContent,
      getAccountByHomeId: async () => ({ homeAccountId: "account" }),
    }),
    acquireTokenSilent,
  }),
}));

const { TokenError, withDelegatedTokens } = await import("./tokens");

describe("withDelegatedTokens", () => {
  beforeEach(() => {
    saveSessionTokenCache.mockClear();
    acquireTokenSilent.mockClear();
    getSessionTokenState.mockResolvedValue({
      idHash: "hash",
      homeAccountId: "account",
      serializedTokenCache: "initial",
    });
  });

  it("serves parallel requests from one cache and saves it once", async () => {
    const tokens = await withDelegatedTokens((acquire) =>
      Promise.all([acquire(["s"], "t1"), acquire(["s"], "t2"), acquire(["s"], "t3")]),
    );
    expect(tokens).toEqual([
      "token-for-https://login.microsoftonline.com/t1",
      "token-for-https://login.microsoftonline.com/t2",
      "token-for-https://login.microsoftonline.com/t3",
    ]);
    expect(saveSessionTokenCache).toHaveBeenCalledTimes(1);
    const saved = (saveSessionTokenCache.mock.calls[0] as unknown[])[1] as string;
    expect(saved).toContain("/t1");
    expect(saved).toContain("/t2");
    expect(saved).toContain("/t3");
  });

  it("does not save an unchanged cache", async () => {
    await withDelegatedTokens(async () => "nothing");
    expect(saveSessionTokenCache).not.toHaveBeenCalled();
  });

  it("fails without a session", async () => {
    getSessionTokenState.mockResolvedValue(null);
    await expect(withDelegatedTokens(async () => "x")).rejects.toBeInstanceOf(TokenError);
  });

  it("maps a token failure with its Entra code", async () => {
    acquireTokenSilent.mockRejectedValueOnce(new Error("AADSTS500011: resource not found"));
    const error = await withDelegatedTokens((acquire) => acquire(["s"], "t1")).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(TokenError);
    expect(error).toMatchObject({ code: "failed", entraCode: "AADSTS500011" });
  });
});

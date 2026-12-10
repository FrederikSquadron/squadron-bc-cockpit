import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({
  TokenError: class TokenError extends Error {},
  acquireDelegatedToken: vi.fn(),
  withDelegatedTokens: vi.fn(),
}));
vi.mock("@/server/db/client", () => ({ db: vi.fn() }));
vi.mock("@/server/bc-admin/apps", () => ({ listEnvironmentApps: vi.fn() }));
vi.mock("@/server/bc-admin/updates", () => ({ getEnvironmentUpdates: vi.fn() }));

const { toEnvironmentUpdateValues, syncEnvironmentDetails } = await import("./details");
const { withDelegatedTokens } = await import("@/server/auth/tokens");
const { db } = await import("@/server/db/client");
const { listEnvironmentApps } = await import("@/server/bc-admin/apps");
const { getEnvironmentUpdates } = await import("@/server/bc-admin/updates");

const ENV_A = "11111111-1111-4111-8111-111111111111";
const ENV_B = "22222222-2222-4222-8222-222222222222";

describe("syncEnvironmentDetails", () => {
  it("fails only the environment whose save fails, not the whole batch", async () => {
    const targets = [ENV_A, ENV_B].map((id, index) => ({
      id,
      name: `Env${index}`,
      status: "Active",
      entraTenantId: "33333333-3333-4333-8333-333333333333",
      tenantName: "Klant",
    }));
    // Minimal query-builder stand-in: every chain resolves; the first batch fails.
    const chain: Record<string, unknown> = {};
    for (const method of ["from", "innerJoin", "set", "values", "onConflictDoUpdate"]) {
      chain[method] = () => chain;
    }
    chain.where = () => Object.assign(Promise.resolve(targets), chain);
    const batch = vi
      .fn()
      .mockRejectedValueOnce(new Error("database write failed"))
      .mockResolvedValue([]);
    vi.mocked(db).mockReturnValue({
      select: () => chain,
      update: () => chain,
      delete: () => chain,
      insert: () => chain,
      batch,
    } as never);
    vi.mocked(withDelegatedTokens).mockImplementation((fn) => fn(vi.fn()));
    vi.mocked(listEnvironmentApps).mockResolvedValue([]);
    vi.mocked(getEnvironmentUpdates).mockResolvedValue({
      info: { targets: [], next: null, latestAvailableVersion: null },
      window: null,
      raw: { updates: { value: [] }, settings: null },
    });

    const results = await syncEnvironmentDetails([ENV_A, ENV_B]);

    expect(results.map((result) => result.status).sort()).toEqual(["error", "ok"]);
    const failed = results.find((result) => result.status === "error");
    expect(failed).toMatchObject({
      failure: { code: "unknown", message: "database write failed" },
    });
  });
});

describe("toEnvironmentUpdateValues", () => {
  const target = {
    targetVersion: "28.6",
    available: true,
    selected: true,
    type: "GA",
    updateStatus: "scheduled",
    selectedDateTime: "2026-12-15T21:00:00.000Z",
    latestSelectableDateTime: "2027-01-31T00:00:00.000Z",
    ignoreUpdateWindow: false,
    rolloutStatus: "Active",
    expectedMonth: null,
  };

  it("maps the selected update and the update window to columns", () => {
    const values = toEnvironmentUpdateValues({
      info: { targets: [target], next: target, latestAvailableVersion: "28.6" },
      window: { start: "22:00", end: "06:00", timeZoneId: "Romance Standard Time" },
      raw: { updates: { value: [] }, settings: {} },
    });
    expect(values).toMatchObject({
      nextUpdateVersion: "28.6",
      nextUpdateAvailable: true,
      nextUpdateStatus: "scheduled",
      nextUpdateAt: new Date("2026-12-15T21:00:00.000Z"),
      nextUpdateLatestAt: new Date("2027-01-31T00:00:00.000Z"),
      nextUpdateIgnoreWindow: false,
      latestAvailableVersion: "28.6",
      updateTargets: [target],
      updateWindowStart: "22:00",
      updateWindowEnd: "06:00",
      updateWindowTimeZone: "Romance Standard Time",
    });
  });

  it("clears the columns when nothing is selected or set", () => {
    const values = toEnvironmentUpdateValues({
      info: { targets: [], next: null, latestAvailableVersion: null },
      window: null,
      raw: { updates: { value: [] }, settings: null },
    });
    expect(values).toMatchObject({
      nextUpdateVersion: null,
      nextUpdateAvailable: null,
      nextUpdateAt: null,
      updateWindowStart: null,
      updateWindowTimeZone: null,
    });
  });
});

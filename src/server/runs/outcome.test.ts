import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/tokens", () => ({
  TokenError: class TokenError extends Error {},
  acquireDelegatedToken: vi.fn(),
}));

const {
  actionErrorMessage,
  describeActionError,
  itemStatusForOperation,
  operationStatusLabel,
  requestedMessage,
} = await import("./outcome");

describe("itemStatusForOperation", () => {
  it("maps BC operation statuses", () => {
    expect(itemStatusForOperation("scheduled")).toBe("requested");
    expect(itemStatusForOperation("Running")).toBe("requested");
    expect(itemStatusForOperation("succeeded")).toBe("succeeded");
    expect(itemStatusForOperation("canceled")).toBe("skipped");
    expect(itemStatusForOperation("failed")).toBe("failed");
    expect(itemStatusForOperation("skipped")).toBe("skipped");
    expect(itemStatusForOperation(null)).toBe("requested");
  });

  it("labels operation statuses in Dutch", () => {
    expect(operationStatusLabel("Scheduled")).toBe("gepland");
    expect(operationStatusLabel(null)).toBe("—");
  });
});

describe("requestedMessage", () => {
  it("follows the user's choice for a scheduled operation", () => {
    expect(requestedMessage("scheduled", true)).toBe("Gepland in het updatevenster.");
    expect(requestedMessage("Scheduled", false)).toContain("zo snel mogelijk");
    expect(requestedMessage("running", true)).toBe("Gestart.");
  });
});

describe("describeActionError", () => {
  it("explains rights problems with the GDAP role and permission set", () => {
    expect(describeActionError("HTTP_403")).toContain("EXTEND. MGT. - ADMIN");
  });

  it("warns that a server error may still have started the action", () => {
    expect(describeActionError("HTTP_503")).toContain("toch gestart");
    expect(describeActionError("network")).toContain("toch gestart");
  });

  it("explains the update window errors", () => {
    expect(describeActionError("HTTP_400/invalidRange")).toContain("minstens 6 uur");
    expect(describeActionError("HTTP_400/ScheduledUpgradeConstraintViolation")).toContain(
      "geplande BC-update",
    );
  });

  it("reuses the sign-in and consent explanations", () => {
    expect(describeActionError("AADSTS65001")).toContain("toestemming");
  });

  it("adds BC's message and the code", () => {
    expect(
      actionErrorMessage({ code: "HTTP_400/InvalidInput", message: "Version not available." }),
    ).toBe("Business Central weigert de aanvraag. Version not available. (HTTP_400/InvalidInput)");
  });
});

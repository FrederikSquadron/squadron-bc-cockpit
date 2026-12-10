import { describe, expect, it } from "vitest";
import { isForeignKeyViolation, uniqueViolation } from "./errors";

describe("uniqueViolation", () => {
  it("finds the constraint in a wrapped driver error", () => {
    const driverError = Object.assign(new Error("duplicate key"), {
      code: "23505",
      constraint: "customer_name_lower_uq",
    });
    const wrapped = Object.assign(new Error("Failed query"), { cause: driverError });
    expect(uniqueViolation(wrapped)).toBe("customer_name_lower_uq");
  });

  it("returns undefined for other errors", () => {
    expect(uniqueViolation(new Error("boom"))).toBeUndefined();
    expect(uniqueViolation(Object.assign(new Error("fk"), { code: "23503" }))).toBeUndefined();
  });
});

describe("isForeignKeyViolation", () => {
  it("detects code 23503 in the cause chain", () => {
    const wrapped = { cause: { code: "23503" } };
    expect(isForeignKeyViolation(wrapped)).toBe(true);
    expect(isForeignKeyViolation(new Error("x"))).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { sanitizeReturnTo } from "./return-to";

describe("sanitizeReturnTo", () => {
  it.each([
    ["/omgevingen?klant=1", "/omgevingen?klant=1"],
    ["/", "/"],
  ])("keeps relative path %s", (input, expected) => {
    expect(sanitizeReturnTo(input)).toBe(expected);
  });

  it.each([
    [null],
    [undefined],
    [""],
    ["https://evil.example"],
    ["//evil.example"],
    ["/\\evil.example"],
    ["omgevingen"],
    ["/login?error=x"],
    ["/api/auth/login"],
    ["/x\r\nSet-Cookie: a=b"],
  ])("falls back to / for %s", (input) => {
    expect(sanitizeReturnTo(input)).toBe("/");
  });
});

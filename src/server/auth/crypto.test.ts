import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decrypt, encrypt, randomToken, sha256 } from "./crypto";

const key = randomBytes(32).toString("base64");

describe("encrypt/decrypt", () => {
  it("round-trips a value", () => {
    const payload = encrypt('{"hello":"wereld"}', key, "token-cache");
    expect(decrypt(payload, key, "token-cache")).toBe('{"hello":"wereld"}');
  });

  it("produces a different ciphertext each time", () => {
    expect(encrypt("x", key, "token-cache")).not.toBe(encrypt("x", key, "token-cache"));
  });

  it("rejects a value encrypted for another purpose", () => {
    const payload = encrypt("x", key, "auth-flow");
    expect(() => decrypt(payload, key, "token-cache")).toThrow();
  });

  it("rejects a tampered value", () => {
    const payload = Buffer.from(encrypt("secret", key, "token-cache"), "base64url");
    payload[payload.length - 1] ^= 0xff;
    expect(() => decrypt(payload.toString("base64url"), key, "token-cache")).toThrow();
  });

  it("rejects a different key", () => {
    const payload = encrypt("x", key, "token-cache");
    expect(() => decrypt(payload, randomBytes(32).toString("base64"), "token-cache")).toThrow();
  });

  it("rejects keys that are not 32 bytes", () => {
    expect(() => encrypt("x", randomBytes(16).toString("base64"), "token-cache")).toThrow();
  });
});

describe("randomToken/sha256", () => {
  it("creates unique URL-safe tokens", () => {
    const a = randomToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(randomToken());
  });

  it("hashes deterministically", () => {
    expect(sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

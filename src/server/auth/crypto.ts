import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/**
 * Purpose labels are bound to the ciphertext as additional authenticated data,
 * so a value encrypted for one purpose cannot be replayed as another.
 */
export type EncryptionPurpose = "token-cache" | "auth-flow";

function keyFromBase64(keyBase64: string): Buffer {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) {
    throw new Error("Encryption key must be 32 bytes");
  }
  return key;
}

/** Encrypts with AES-256-GCM. Output: base64url(iv | tag | ciphertext). */
export function encrypt(plaintext: string, keyBase64: string, purpose: EncryptionPurpose): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, keyFromBase64(keyBase64), iv);
  cipher.setAAD(Buffer.from(purpose, "utf8"));
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, ciphertext]).toString("base64url");
}

/** Decrypts a value produced by `encrypt`. Throws if tampered with or the purpose differs. */
export function decrypt(payload: string, keyBase64: string, purpose: EncryptionPurpose): string {
  const data = Buffer.from(payload, "base64url");
  if (data.length < IV_LENGTH + TAG_LENGTH) {
    throw new Error("Encrypted payload is too short");
  }
  const iv = data.subarray(0, IV_LENGTH);
  const tag = data.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
  const ciphertext = data.subarray(IV_LENGTH + TAG_LENGTH);
  const decipher = createDecipheriv(ALGORITHM, keyFromBase64(keyBase64), iv);
  decipher.setAAD(Buffer.from(purpose, "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

/** Cryptographically random, URL-safe token. */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/** SHA-256 hex digest; used so the database never stores raw session IDs. */
export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

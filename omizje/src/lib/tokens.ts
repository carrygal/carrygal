import { createHash, randomBytes } from "node:crypto";

/** URL-safe random token. 18 bytes = 144 bits of entropy → 24 characters. */
export function generateToken(bytes = 18) {
  return randomBytes(bytes).toString("base64url");
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,64}$/;
export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_PATTERN.test(v);
}

import crypto from "crypto";
import { promisify } from "util";
import { env } from "../config/env";

const scryptAsync = promisify(crypto.scrypt);

export function sha256(input: string): string {
  return crypto.createHash("sha256").update(input).digest("hex");
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

/**
 * Hash password with per-user 16-byte random salt + server-side pepper using scrypt.
 * Format: scrypt$<saltHex>$<derivedHex>
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(`${password}:${env.PASSWORD_PEPPER}`, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, originalHex] = parts;
  const derived = (await scryptAsync(`${password}:${env.PASSWORD_PEPPER}`, salt, 64)) as Buffer;
  const originalBuf = Buffer.from(originalHex, "hex");
  if (derived.length !== originalBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, originalBuf);
}

/**
 * Create an HMAC-SHA256 signed device cookie value: `<rawDeviceToken>.<signatureHex>`
 */
export function signDeviceToken(rawDeviceToken: string): string {
  const sig = crypto
    .createHmac("sha256", env.DEVICE_COOKIE_SECRET)
    .update(rawDeviceToken)
    .digest("hex");
  return `${rawDeviceToken}.${sig}`;
}

export function verifySignedDeviceToken(cookieValue: string | undefined): string | null {
  if (!cookieValue || !cookieValue.includes(".")) {
    return null;
  }
  const [rawToken, providedSig] = cookieValue.split(".");
  if (!rawToken || !providedSig) return null;

  const expectedSig = crypto
    .createHmac("sha256", env.DEVICE_COOKIE_SECRET)
    .update(rawToken)
    .digest("hex");

  const a = Buffer.from(providedSig, "hex");
  const b = Buffer.from(expectedSig, "hex");
  if (a.length !== b.length) return null;
  if (!crypto.timingSafeEqual(a, b)) return null;

  return rawToken;
}

import Redis from "ioredis";
import { env } from "../config/env";

export const redis = new Redis(env.REDIS_URL, {
  maxRetriesPerRequest: 3,
  enableReadyCheck: true,
  lazyConnect: true,
});

redis.on("error", (err) => {
  console.error("[Redis] Connection error:", err.message);
});

/**
 * Acquire a short-lived distributed lock in Redis to prevent duplicate
 * concurrent document generation (e.g., double clicks or page reload races).
 */
export async function acquireLock(key: string, ttlSeconds = 15): Promise<boolean> {
  const result = await redis.set(`lock:${key}`, "1", "EX", ttlSeconds, "NX");
  return result === "OK";
}

export async function releaseLock(key: string): Promise<void> {
  await redis.del(`lock:${key}`);
}

/**
 * Store a single-use action ticket (nonce) in Redis bound to a user and device.
 * Consuming it atomically via GETDEL prevents page-reload replay attacks.
 */
export async function issueGenerationTicket(
  ticketId: string,
  userId: string,
  deviceId: string,
  ttlSeconds = 300
): Promise<void> {
  const payload = JSON.stringify({ userId, deviceId, issuedAt: Date.now() });
  await redis.set(`gen_ticket:${ticketId}`, payload, "EX", ttlSeconds);
}

export async function consumeGenerationTicket(
  ticketId: string,
  userId: string,
  deviceId: string
): Promise<boolean> {
  const raw = await redis.getdel(`gen_ticket:${ticketId}`);
  if (!raw) return false;
  try {
    const parsed = JSON.parse(raw) as { userId: string; deviceId: string };
    return parsed.userId === userId && parsed.deviceId === deviceId;
  } catch {
    return false;
  }
}

export async function revokeSessionInCache(jti: string, ttlSeconds = 60 * 60 * 24 * 7): Promise<void> {
  await redis.set(`revoked_jti:${jti}`, "1", "EX", ttlSeconds);
}

export async function isSessionRevokedInCache(jti: string): Promise<boolean> {
  const val = await redis.get(`revoked_jti:${jti}`);
  return val === "1";
}

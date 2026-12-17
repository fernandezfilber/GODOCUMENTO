import { NextFunction, Request, Response } from "express";
import { redis } from "../lib/redis";
import { getClientIp } from "./device";

interface RateLimitOptions {
  prefix: string;
  windowSeconds: number;
  maxRequests: number;
  keyBy?: "ip" | "device" | "user";
  message?: string;
}

export function createRateLimiter(options: RateLimitOptions) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      let identifier = getClientIp(req);
      if (options.keyBy === "device" && req.device?.id) {
        identifier = req.device.id;
      } else if (options.keyBy === "user" && req.auth?.userId) {
        identifier = req.auth.userId;
      }

      const key = `rl:${options.prefix}:${identifier}`;
      const count = await redis.incr(key);
      if (count === 1) {
        await redis.expire(key, options.windowSeconds);
      }

      if (count > options.maxRequests) {
        const ttl = await redis.ttl(key);
        res.status(429).json({
          error: "RATE_LIMITED",
          message:
            options.message ||
            "Demasiadas solicitudes en poco tiempo. Espera unos segundos e inténtalo de nuevo.",
          retryAfterSeconds: ttl > 0 ? ttl : options.windowSeconds,
        });
        return;
      }

      next();
    } catch (err) {
      // Fail open only if Redis is momentarily unreachable in non-critical paths;
      // log clearly so operators notice immediately.
      console.error("[RateLimit] Redis error:", err);
      next();
    }
  };
}

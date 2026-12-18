import { NextFunction, Request, Response } from "express";
import { isProd } from "../config/env";
import { randomToken, sha256, signDeviceToken, verifySignedDeviceToken } from "../lib/crypto";
import { prisma } from "../lib/prisma";

export interface DeviceContext {
  id: string;
  fingerprintHash: string;
  label: string;
  userAgent: string;
  ipAddress: string;
  isNew: boolean;
}

declare global {
  namespace Express {
    interface Request {
      device?: DeviceContext;
      auth?: {
        userId: string;
        deviceId: string;
        sessionId: string;
        jti: string;
        role: "USER" | "ADMIN";
      };
    }
  }
}

export function getClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "127.0.0.1";
}

export function deriveDeviceLabel(userAgent: string, platformHeader?: string): string {
  const ua = userAgent.toLowerCase();
  let browser = "Navegador";
  if (ua.includes("edg/")) browser = "Edge";
  else if (ua.includes("chrome/") && !ua.includes("edg/")) browser = "Chrome";
  else if (ua.includes("firefox/")) browser = "Firefox";
  else if (ua.includes("safari/") && !ua.includes("chrome/")) browser = "Safari";

  let os = platformHeader || "Dispositivo";
  if (ua.includes("iphone") || ua.includes("ipad")) os = "iOS";
  else if (ua.includes("android")) os = "Android";
  else if (ua.includes("windows")) os = "Windows";
  else if (ua.includes("mac os")) os = "macOS";
  else if (ua.includes("linux")) os = "Linux";

  return `${browser} en ${os}`;
}

export async function ensureDeviceContext(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (req.path === "/plans/webhook") {
    next();
    return;
  }

  try {
    const userAgent = (req.headers["user-agent"] || "unknown").slice(0, 512);
    const ipAddress = getClientIp(req);
    const ipHash = sha256(ipAddress);
    const rawFpHeader = req.headers["x-device-fingerprint"];
    const clientFp =
      typeof rawFpHeader === "string" && rawFpHeader.length >= 8
        ? rawFpHeader.slice(0, 200)
        : `${userAgent}|${req.headers["accept-language"] || ""}`;
    const fingerprintHash = sha256(clientFp);
    const platformHeader =
      typeof req.headers["x-device-platform"] === "string"
        ? req.headers["x-device-platform"].slice(0, 100)
        : undefined;
    const label = deriveDeviceLabel(userAgent, platformHeader);

    const cookieToken = verifySignedDeviceToken(req.cookies?.gd_device);
    let device = cookieToken
      ? await prisma.device.findUnique({
          where: { deviceTokenHash: sha256(cookieToken) },
        })
      : null;

    let isNew = false;

    if (!device) {
      // Fallback: match by hardware/browser fingerprint + userAgent if cookies were cleared
      // Still issues a fresh signed HttpOnly cookie for strict binding.
      const existingByFp = await prisma.device.findFirst({
        where: { fingerprintHash, userAgent },
        orderBy: { lastSeenAt: "desc" },
      });

      const newRawToken = randomToken(32);
      const newTokenHash = sha256(newRawToken);

      if (existingByFp) {
        device = await prisma.device.update({
          where: { id: existingByFp.id },
          data: {
            deviceTokenHash: newTokenHash,
            ipHash,
            platform: platformHeader,
            lastSeenAt: new Date(),
          },
        });
      } else {
        isNew = true;
        device = await prisma.device.create({
          data: {
            deviceTokenHash: newTokenHash,
            fingerprintHash,
            userAgent,
            platform: platformHeader,
            ipHash,
            lastSeenAt: new Date(),
          },
        });
      }

      res.cookie("gd_device", signDeviceToken(newRawToken), {
        httpOnly: true,
        secure: isProd,
        sameSite: "lax",
        path: "/",
        maxAge: 1000 * 60 * 60 * 24 * 365, // 1 year
      });
    } else {
      await prisma.device.update({
        where: { id: device.id },
        data: {
          fingerprintHash,
          ipHash,
          userAgent,
          lastSeenAt: new Date(),
        },
      });
    }

    if (device.isBlocked) {
      res.status(403).json({
        error: "DEVICE_BLOCKED",
        message: "Este dispositivo ha sido bloqueado por políticas de seguridad.",
      });
      return;
    }

    req.device = {
      id: device.id,
      fingerprintHash,
      label,
      userAgent,
      ipAddress,
      isNew,
    };

    next();
  } catch (err) {
    next(err);
  }
}

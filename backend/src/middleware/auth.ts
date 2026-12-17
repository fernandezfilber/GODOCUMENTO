import { NextFunction, Request, Response } from "express";
import { verifyAccessToken } from "../lib/jwt";
import { prisma } from "../lib/prisma";
import { isSessionRevokedInCache } from "../lib/redis";
import { recordAuditLog } from "../services/audit";

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.device) {
      res.status(400).json({
        error: "DEVICE_REQUIRED",
        message: "No se pudo verificar el dispositivo.",
      });
      return;
    }

    const cookieToken = req.cookies?.gd_access as string | undefined;
    const authHeader = req.headers.authorization;
    const bearerToken =
      authHeader && authHeader.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
    const token = cookieToken || bearerToken;

    if (!token) {
      res.status(401).json({
        error: "AUTH_REQUIRED",
        message: "Debes iniciar sesión o registrarte para continuar.",
      });
      return;
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch {
      res.status(401).json({
        error: "INVALID_TOKEN",
        message: "Tu sesión expiró o no es válida. Inicia sesión nuevamente.",
      });
      return;
    }

    // Strict device binding check: token issued for Device A cannot be replayed on Device B
    if (payload.deviceId !== req.device.id) {
      await recordAuditLog({
        userId: payload.sub,
        deviceId: req.device.id,
        action: "DEVICE_MISMATCH_BLOCKED",
        ipAddress: req.device.ipAddress,
        userAgent: req.device.userAgent,
        metadata: { tokenDeviceId: payload.deviceId, requestDeviceId: req.device.id },
      });
      res.status(401).json({
        error: "DEVICE_MISMATCH",
        message: "Dispositivo no reconocido para esta sesión. Vuelve a iniciar sesión.",
      });
      return;
    }

    if (await isSessionRevokedInCache(payload.jti)) {
      res.status(401).json({
        error: "SESSION_REVOKED",
        message: "La sesión fue cerrada o revocada.",
      });
      return;
    }

    const [user, userDevice] = await Promise.all([
      prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, status: true, tokenVersion: true, role: true },
      }),
      prisma.userDevice.findUnique({
        where: { userId_deviceId: { userId: payload.sub, deviceId: req.device.id } },
        select: { revokedAt: true, trusted: true },
      }),
    ]);

    if (!user || user.status !== "ACTIVE" || user.tokenVersion !== payload.tv) {
      res.status(401).json({
        error: "USER_INVALID",
        message: "Cuenta inactiva o sesión invalidada.",
      });
      return;
    }

    if (!userDevice || userDevice.revokedAt !== null || !userDevice.trusted) {
      res.status(401).json({
        error: "DEVICE_REVOKED",
        message: "Este dispositivo fue revocado. Inicia sesión nuevamente.",
      });
      return;
    }

    req.auth = {
      userId: user.id,
      deviceId: req.device.id,
      sessionId: payload.sessionId,
      jti: payload.jti,
      role: user.role,
    };

    next();
  } catch (err) {
    next(err);
  }
}

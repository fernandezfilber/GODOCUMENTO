import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { verifyAccessToken } from "../lib/jwt";
import { addBillingPeriod } from "../lib/mercadoPago";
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

    const [user, userDevice, subscription] = await Promise.all([
      prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          email: true,
          googleVerified: true,
          emailVerifiedAt: true,
          status: true,
          tokenVersion: true,
          role: true,
        },
      }),
      prisma.userDevice.findUnique({
        where: { userId_deviceId: { userId: payload.sub, deviceId: req.device.id } },
        select: { revokedAt: true, trusted: true },
      }),
      prisma.subscription.findUnique({
        where: { userId: payload.sub },
        include: { plan: { select: { code: true } } },
      }),
    ]);

    if (!user || user.status !== "ACTIVE" || user.tokenVersion !== payload.tv) {
      res.status(401).json({
        error: "USER_INVALID",
        message: "Cuenta inactiva o sesión invalidada.",
      });
      return;
    }

    const configuredAdmins = env.ADMIN_EMAILS.split(",")
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);
    let role = user.role;
    const hasVerifiedAdminEmail =
      user.googleVerified || user.emailVerifiedAt !== null;
    if (
      role !== "ADMIN" &&
      hasVerifiedAdminEmail &&
      configuredAdmins.includes(user.email.toLowerCase())
    ) {
      const promoted = await prisma.user.update({
        where: { id: user.id },
        data: { role: "ADMIN" },
        select: { role: true },
      });
      role = promoted.role;
      await recordAuditLog({
        userId: user.id,
        deviceId: req.device.id,
        action: "ADMIN_ROLE_GRANTED_FROM_ALLOWLIST",
        resourceType: "User",
        resourceId: user.id,
        ipAddress: req.device.ipAddress,
        userAgent: req.device.userAgent,
      });
    }

    if (!userDevice || userDevice.revokedAt !== null || !userDevice.trusted) {
      res.status(401).json({
        error: "DEVICE_REVOKED",
        message: "Este dispositivo fue revocado. Inicia sesión nuevamente.",
      });
      return;
    }

    const now = new Date();
    if (
      subscription &&
      subscription.plan.code !== "FREE" &&
      subscription.currentPeriodEnd <= now
    ) {
      const freePlan = await prisma.plan.findUnique({ where: { code: "FREE" } });
      if (freePlan) {
        const expired = await prisma.subscription.updateMany({
          where: { id: subscription.id, currentPeriodEnd: { lte: now } },
          data: {
            planId: freePlan.id,
            status: "ACTIVE",
            currentPeriodStart: now,
            currentPeriodEnd: addBillingPeriod(now, "MONTHLY"),
            billingPeriod: "MONTHLY",
          },
        });
        if (expired.count > 0) {
          await recordAuditLog({
            userId: user.id,
            deviceId: req.device.id,
            action: "SUBSCRIPTION_EXPIRED",
            resourceType: "Subscription",
            resourceId: subscription.id,
            ipAddress: req.device.ipAddress,
            userAgent: req.device.userAgent,
            metadata: { previousPlanCode: subscription.plan.code },
          });
        }
      }
    }

    req.auth = {
      userId: user.id,
      deviceId: req.device.id,
      sessionId: payload.sessionId,
      jti: payload.jti,
      role,
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (req.auth?.role !== "ADMIN") {
    res.status(403).json({
      error: "ADMIN_REQUIRED",
      message: "No tienes permisos para administrar suscripciones.",
    });
    return;
  }
  next();
}

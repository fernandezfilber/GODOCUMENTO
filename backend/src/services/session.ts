import { Response } from "express";
import { isProd } from "../config/env";
import { randomToken, sha256 } from "../lib/crypto";
import { signAccessToken, signRefreshToken } from "../lib/jwt";
import { prisma } from "../lib/prisma";
import { DeviceContext } from "../middleware/device";

export function currentPeriodKey(date = new Date()): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  res.cookie("gd_access", accessToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: 1000 * 60 * 15, // 15 minutes
  });

  res.cookie("gd_refresh", refreshToken, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
  });
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie("gd_access", { path: "/" });
  res.clearCookie("gd_refresh", { path: "/api/auth" });
}

/**
 * Ensures a newly created user gets the FREE plan, an initial Company profile,
 * and an initial monthly UsagePeriod row inside a single transaction.
 */
export async function provisionNewUserDefaults(
  userId: string,
  fullName: string,
  email: string
): Promise<void> {
  const freePlan = await prisma.plan.findUnique({ where: { code: "FREE" } });
  if (!freePlan) {
    throw new Error("FREE plan not seeded in database");
  }

  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  await prisma.$transaction([
    prisma.subscription.create({
      data: {
        userId,
        planId: freePlan.id,
        status: "ACTIVE",
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      },
    }),
    prisma.company.create({
      data: {
        userId,
        businessName: `${fullName} E.I.R.L.`,
        tradeName: fullName,
        ruc: "00000000000",
        email,
        representativeName: fullName,
        numberingPrefix: "GD",
        nextSequence: 1,
      },
    }),
    prisma.usagePeriod.create({
      data: {
        userId,
        periodKey: currentPeriodKey(now),
        contractsGenerated: 0,
        conversionsRun: 0,
        storageUsedBytes: BigInt(0),
      },
    }),
  ]);
}

/**
 * Creates a device-bound session (Access + Rotating Refresh Token) and marks
 * the device as recognized for the user.
 */
export async function createDeviceBoundSession(params: {
  userId: string;
  role: "USER" | "ADMIN";
  tokenVersion: number;
  device: DeviceContext;
  res: Response;
  familyId?: string;
}): Promise<{ sessionId: string; jti: string }> {
  const { userId, role, tokenVersion, device, res } = params;
  const familyId = params.familyId || randomToken(16);

  await prisma.userDevice.upsert({
    where: { userId_deviceId: { userId, deviceId: device.id } },
    update: {
      deviceLabel: device.label,
      trusted: true,
      revokedAt: null,
      lastSeenAt: new Date(),
      verifiedAt: new Date(),
    },
    create: {
      userId,
      deviceId: device.id,
      deviceLabel: device.label,
      trusted: true,
      verifiedAt: new Date(),
      lastSeenAt: new Date(),
    },
  });

  const sessionId = randomToken(16);
  const { token: refreshToken, jti } = signRefreshToken({
    sub: userId,
    deviceId: device.id,
    sessionId,
    familyId,
    tv: tokenVersion,
  });

  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);

  await prisma.refreshSession.create({
    data: {
      id: sessionId,
      userId,
      deviceId: device.id,
      familyId,
      tokenHash: sha256(refreshToken),
      jti,
      expiresAt,
      ipAddress: device.ipAddress.slice(0, 64),
      userAgent: device.userAgent.slice(0, 512),
    },
  });

  const accessToken = signAccessToken({
    sub: userId,
    deviceId: device.id,
    sessionId,
    jti,
    tv: tokenVersion,
    role,
  });

  setAuthCookies(res, accessToken, refreshToken);
  return { sessionId, jti };
}

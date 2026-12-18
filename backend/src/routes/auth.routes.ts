import { Router } from "express";
import { z } from "zod";
import { env, isProd } from "../config/env";
import { hashPassword, sha256, verifyPassword } from "../lib/crypto";
import {
  createGoogleAuthUrl,
  verifyGoogleIdToken,
  verifyGoogleOAuthCallback,
} from "../lib/google";
import { verifyRefreshToken } from "../lib/jwt";
import { prisma } from "../lib/prisma";
import { redis, revokeSessionInCache } from "../lib/redis";
import { requireAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { recordAuditLog } from "../services/audit";
import { getCompanyAccess, hasActiveEnterprisePlan } from "../services/companyAccess";
import {
  clearAuthCookies,
  createDeviceBoundSession,
  currentPeriodKey,
  provisionNewUserDefaults,
} from "../services/session";

const router = Router();

const authLimiter = createRateLimiter({
  prefix: "auth",
  windowSeconds: 60,
  maxRequests: 20,
  keyBy: "ip",
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2, "Ingresa tu nombre completo").max(150),
  email: z.string().trim().email("Correo electrónico inválido").toLowerCase(),
  password: z
    .string()
    .min(8, "La contraseña debe tener al menos 8 caracteres")
    .max(128)
    .regex(/[A-Za-z]/, "Debe incluir al menos una letra")
    .regex(/[0-9]/, "Debe incluir al menos un número"),
});

const loginSchema = z.object({
  email: z.string().trim().email("Correo inválido").toLowerCase(),
  password: z.string().min(1, "Ingresa tu contraseña"),
});

const googleVerifySchema = z.object({
  idToken: z.string().min(20, "Token de Google requerido"),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Za-z]/)
    .regex(/[0-9]/),
});

router.get("/device-status", async (req, res) => {
  const device = req.device!;
  const hasSessionCookie = Boolean(req.cookies?.gd_access || req.cookies?.gd_refresh);
  res.json({
    device: {
      id: device.id,
      label: device.label,
      isNew: device.isNew,
      recognized: true,
    },
    hasSessionCookie,
  });
});

router.post("/register", authLimiter, async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos inválidos",
      issues: parsed.error.issues,
    });
    return;
  }

  const device = req.device!;
  const { fullName, email, password } = parsed.data;

  // Anti-abuse: prevent unlimited free accounts from a single device
  const deviceRecord = await prisma.device.findUnique({ where: { id: device.id } });
  if (deviceRecord && deviceRecord.freeAccountsCount >= 3) {
    await recordAuditLog({
      deviceId: device.id,
      action: "REGISTER_DEVICE_LIMIT_BLOCKED",
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { email },
    });
    res.status(403).json({
      error: "DEVICE_ACCOUNT_LIMIT",
      message:
        "Este dispositivo alcanzó el máximo de cuentas gratuitas permitidas. Inicia sesión con tu cuenta existente.",
    });
    return;
  }

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    res.status(409).json({
      error: "EMAIL_EXISTS",
      message: "Ya existe una cuenta registrada con este correo electrónico.",
    });
    return;
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash,
      fullName,
      status: "ACTIVE",
      lastLoginAt: new Date(),
    },
  });

  await provisionNewUserDefaults(user.id, user.fullName, user.email);
  await prisma.device.update({
    where: { id: device.id },
    data: { freeAccountsCount: { increment: 1 } },
  });

  await createDeviceBoundSession({
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    device,
    res,
  });

  await recordAuditLog({
    userId: user.id,
    deviceId: device.id,
    action: "USER_REGISTERED",
    ipAddress: device.ipAddress,
    userAgent: device.userAgent,
  });

  res.status(201).json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      googleVerified: user.googleVerified,
      role: user.role,
    },
    device: {
      id: device.id,
      label: device.label,
    },
  });
});

router.post("/login", authLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Credenciales inválidas",
    });
    return;
  }

  const device = req.device!;
  const { email, password } = parsed.data;
  const user = await prisma.user.findUnique({ where: { email } });

  if (!user || !user.passwordHash) {
    await recordAuditLog({
      deviceId: device.id,
      action: "LOGIN_FAILED",
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { email, reason: "USER_NOT_FOUND_OR_GOOGLE_ONLY" },
    });
    res.status(401).json({
      error: "INVALID_CREDENTIALS",
      message:
        "Correo o contraseña incorrectos. Si creaste tu cuenta con Google, usa el botón de Google.",
    });
    return;
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    res.status(423).json({
      error: "ACCOUNT_LOCKED",
      message: "Cuenta bloqueada temporalmente por múltiples intentos fallidos. Intenta en 15 minutos.",
    });
    return;
  }

  if (user.status !== "ACTIVE") {
    res.status(403).json({
      error: "ACCOUNT_SUSPENDED",
      message: "Tu cuenta se encuentra suspendida o pendiente de verificación.",
    });
    return;
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    const attempts = user.failedLoginAttempts + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;

    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: attempts,
        lockedUntil,
      },
    });

    await recordAuditLog({
      userId: user.id,
      deviceId: device.id,
      action: "LOGIN_FAILED",
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { attempts },
    });

    res.status(401).json({
      error: "INVALID_CREDENTIALS",
      message: "Correo o contraseña incorrectos.",
    });
    return;
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
    },
  });

  await createDeviceBoundSession({
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    device,
    res,
  });

  await recordAuditLog({
    userId: user.id,
    deviceId: device.id,
    action: "LOGIN_SUCCESS",
    ipAddress: device.ipAddress,
    userAgent: device.userAgent,
  });

  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      googleVerified: user.googleVerified,
      role: user.role,
    },
    device: {
      id: device.id,
      label: device.label,
    },
  });
});

/**
 * Verifies a Google Identity Services ID token cryptographically on the server.
 * Ensures email_verified === true, audience matches GOOGLE_CLIENT_ID, and binds via immutable `sub`.
 */
router.post("/google/verify", authLimiter, async (req, res) => {
  const parsed = googleVerifySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Token de Google inválido.",
    });
    return;
  }

  const device = req.device!;
  let googleProfile;
  try {
    googleProfile = await verifyGoogleIdToken(parsed.data.idToken);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "No se pudo verificar la cuenta de Google";
    await recordAuditLog({
      deviceId: device.id,
      action: "GOOGLE_VERIFICATION_FAILED",
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { error: msg },
    });
    res.status(401).json({
      error: "GOOGLE_VERIFICATION_FAILED",
      message: msg,
    });
    return;
  }

  let user = await prisma.user.findUnique({
    where: { googleSub: googleProfile.sub },
  });

  if (!user) {
    const byEmail = await prisma.user.findUnique({
      where: { email: googleProfile.email },
    });

    if (byEmail) {
      // Link verified Google identity to existing account
      user = await prisma.user.update({
        where: { id: byEmail.id },
        data: {
          googleSub: googleProfile.sub,
          googleEmail: googleProfile.email,
          googleVerified: true,
          emailVerifiedAt: byEmail.emailVerifiedAt || new Date(),
          avatarUrl: byEmail.avatarUrl || googleProfile.avatarUrl,
          lastLoginAt: new Date(),
        },
      });
    } else {
      const deviceRecord = await prisma.device.findUnique({ where: { id: device.id } });
      if (deviceRecord && deviceRecord.freeAccountsCount >= 3) {
        res.status(403).json({
          error: "DEVICE_ACCOUNT_LIMIT",
          message: "Este dispositivo alcanzó el límite de cuentas gratuitas.",
        });
        return;
      }

      user = await prisma.user.create({
        data: {
          email: googleProfile.email,
          fullName: googleProfile.fullName,
          avatarUrl: googleProfile.avatarUrl,
          emailVerifiedAt: new Date(),
          googleSub: googleProfile.sub,
          googleEmail: googleProfile.email,
          googleVerified: true,
          status: "ACTIVE",
          lastLoginAt: new Date(),
        },
      });
      await provisionNewUserDefaults(user.id, user.fullName, user.email);
      await prisma.device.update({
        where: { id: device.id },
        data: { freeAccountsCount: { increment: 1 } },
      });
    }
  } else {
    if (user.status !== "ACTIVE") {
      res.status(403).json({
        error: "ACCOUNT_SUSPENDED",
        message: "Tu cuenta se encuentra suspendida.",
      });
      return;
    }
    user = await prisma.user.update({
      where: { id: user.id },
      data: {
        googleEmail: googleProfile.email,
        googleVerified: true,
        lastLoginAt: new Date(),
      },
    });
  }

  await createDeviceBoundSession({
    userId: user.id,
    role: user.role,
    tokenVersion: user.tokenVersion,
    device,
    res,
  });

  await recordAuditLog({
    userId: user.id,
    deviceId: device.id,
    action: "GOOGLE_AUTH_VERIFIED",
    ipAddress: device.ipAddress,
    userAgent: device.userAgent,
    metadata: { googleSub: googleProfile.sub, googleEmail: googleProfile.email },
  });

  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      googleVerified: user.googleVerified,
      role: user.role,
    },
    device: {
      id: device.id,
      label: device.label,
    },
  });
});

router.get("/google/url", authLimiter, async (req, res) => {
  try {
    const url = await createGoogleAuthUrl(req.device!.id);
    res.json({ url });
  } catch (err) {
    res.status(503).json({
      error: "GOOGLE_NOT_CONFIGURED",
      message:
        err instanceof Error
          ? err.message
          : "Configura GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en .env",
    });
  }
});

router.get("/google/callback", authLimiter, async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const device = req.device!;

  if (!code || !state) {
    res.redirect(`${env.FRONTEND_URL}/login?error=google_missing_params`);
    return;
  }

  try {
    const profile = await verifyGoogleOAuthCallback(code, state, device.id);
    let user = await prisma.user.findUnique({ where: { googleSub: profile.sub } });
    if (!user) {
      const existing = await prisma.user.findUnique({ where: { email: profile.email } });
      if (existing) {
        user = await prisma.user.update({
          where: { id: existing.id },
          data: {
            googleSub: profile.sub,
            googleEmail: profile.email,
            googleVerified: true,
            emailVerifiedAt: existing.emailVerifiedAt || new Date(),
            lastLoginAt: new Date(),
          },
        });
      } else {
        user = await prisma.user.create({
          data: {
            email: profile.email,
            fullName: profile.fullName,
            avatarUrl: profile.avatarUrl,
            emailVerifiedAt: new Date(),
            googleSub: profile.sub,
            googleEmail: profile.email,
            googleVerified: true,
            status: "ACTIVE",
            lastLoginAt: new Date(),
          },
        });
        await provisionNewUserDefaults(user.id, user.fullName, user.email);
      }
    }

    await createDeviceBoundSession({
      userId: user.id,
      role: user.role,
      tokenVersion: user.tokenVersion,
      device,
      res,
    });

    await recordAuditLog({
      userId: user.id,
      deviceId: device.id,
      action: "GOOGLE_OAUTH_CALLBACK_VERIFIED",
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
    });

    res.redirect(`${env.FRONTEND_URL}/`);
  } catch (err) {
    console.error("[Google OAuth Callback] Error:", err);
    res.redirect(`${env.FRONTEND_URL}/login?error=google_verification_failed`);
  }
});

/**
 * Refresh token rotation with reuse detection and strict device binding.
 */
router.post("/refresh", authLimiter, async (req, res) => {
  const rawRefresh = req.cookies?.gd_refresh as string | undefined;
  const device = req.device!;

  if (!rawRefresh) {
    res.status(401).json({ error: "REFRESH_MISSING", message: "No hay sesión activa." });
    return;
  }

  let payload;
  try {
    payload = verifyRefreshToken(rawRefresh);
  } catch {
    clearAuthCookies(res);
    res.status(401).json({ error: "REFRESH_INVALID", message: "Sesión inválida." });
    return;
  }

  if (payload.deviceId !== device.id) {
    clearAuthCookies(res);
    res.status(401).json({
      error: "DEVICE_MISMATCH",
      message: "Dispositivo no coincide con la sesión.",
    });
    return;
  }

  const tokenHash = sha256(rawRefresh);
  const existingSession = await prisma.refreshSession.findUnique({
    where: { tokenHash },
    include: { user: true },
  });

  if (!existingSession || existingSession.revokedAt || existingSession.expiresAt < new Date()) {
    clearAuthCookies(res);
    res.status(401).json({ error: "SESSION_EXPIRED", message: "Sesión expirada o revocada." });
    return;
  }

  // Reuse detection: if this refresh token was already rotated, revoke the whole family!
  if (existingSession.rotatedAt !== null) {
    await prisma.refreshSession.updateMany({
      where: { familyId: existingSession.familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "REFRESH_TOKEN_REUSE_DETECTED" },
    });
    await revokeSessionInCache(existingSession.jti);
    await recordAuditLog({
      userId: existingSession.userId,
      deviceId: device.id,
      action: "REFRESH_REUSE_ATTACK_BLOCKED",
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { familyId: existingSession.familyId },
    });
    clearAuthCookies(res);
    res.status(401).json({
      error: "SESSION_COMPROMISED",
      message: "Se detectó uso anómalo de la sesión. Inicia sesión nuevamente.",
    });
    return;
  }

  if (
    existingSession.user.status !== "ACTIVE" ||
    existingSession.user.tokenVersion !== payload.tv
  ) {
    clearAuthCookies(res);
    res.status(401).json({ error: "USER_INVALID", message: "Cuenta inactiva." });
    return;
  }

  await prisma.refreshSession.update({
    where: { id: existingSession.id },
    data: { rotatedAt: new Date() },
  });
  await revokeSessionInCache(existingSession.jti);

  await createDeviceBoundSession({
    userId: existingSession.user.id,
    role: existingSession.user.role,
    tokenVersion: existingSession.user.tokenVersion,
    device,
    res,
    familyId: existingSession.familyId,
  });

  res.json({ ok: true });
});

router.post("/logout", async (req, res) => {
  const rawRefresh = req.cookies?.gd_refresh as string | undefined;
  if (rawRefresh) {
    const tokenHash = sha256(rawRefresh);
    const session = await prisma.refreshSession.findUnique({ where: { tokenHash } });
    if (session) {
      await prisma.refreshSession.update({
        where: { id: session.id },
        data: { revokedAt: new Date(), revokedReason: "USER_LOGOUT" },
      });
      await revokeSessionInCache(session.jti);
    }
  }
  clearAuthCookies(res);
  res.json({ ok: true });
});

router.get("/me", requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const periodKey = currentPeriodKey();

  const [user, usage] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        googleVerified: true,
        googleEmail: true,
        emailVerifiedAt: true,
        notificationsEnabled: true,
        expiryAlertsEnabled: true,
        role: true,
        createdAt: true,
        subscription: {
          include: { plan: true },
        },
        company: true,
      },
    }),
    prisma.usagePeriod.findUnique({
      where: { userId_periodKey: { userId, periodKey } },
    }),
  ]);

  if (!user) {
    res.status(404).json({ error: "NOT_FOUND", message: "Usuario no encontrado." });
    return;
  }

  const companyAccess = await getCompanyAccess(userId);
  const effectiveCompanyPlan =
    companyAccess?.subscription?.plan ?? user.subscription?.plan ?? null;
  const contractUsage =
    companyAccess && companyAccess.ownerId !== userId
      ? await prisma.usagePeriod.findUnique({
          where: {
            userId_periodKey: {
              userId: companyAccess.ownerId,
              periodKey,
            },
          },
        })
      : usage;

  res.json({
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      googleVerified: user.googleVerified,
      googleEmail: user.googleEmail,
      emailVerifiedAt: user.emailVerifiedAt,
      notificationsEnabled: user.notificationsEnabled,
      expiryAlertsEnabled: user.expiryAlertsEnabled,
      role: user.role,
      createdAt: user.createdAt,
    },
    currentDevice: {
      id: req.device!.id,
      label: req.device!.label,
    },
    plan: user.subscription?.plan
      ? {
          code: user.subscription.plan.code,
          name: user.subscription.plan.name,
          pricePen: Number(user.subscription.plan.pricePen),
          maxContractsPerMonth: user.subscription.plan.maxContractsPerMonth,
          maxConversionsPerMonth: user.subscription.plan.maxConversionsPerMonth,
          maxStorageBytes: Number(user.subscription.plan.maxStorageBytes),
          hasWatermark: user.subscription.plan.hasWatermark,
        }
      : null,
    contractPlan: effectiveCompanyPlan
      ? {
          code: effectiveCompanyPlan.code,
          name: effectiveCompanyPlan.name,
          pricePen: Number(effectiveCompanyPlan.pricePen),
          maxContractsPerMonth: effectiveCompanyPlan.maxContractsPerMonth,
          maxConversionsPerMonth: effectiveCompanyPlan.maxConversionsPerMonth,
          maxStorageBytes: Number(effectiveCompanyPlan.maxStorageBytes),
          hasWatermark: effectiveCompanyPlan.hasWatermark,
        }
      : null,
    usage: {
      periodKey,
      contractsGenerated: contractUsage?.contractsGenerated ?? 0,
      conversionsRun: usage?.conversionsRun ?? 0,
      storageUsedBytes: Number(usage?.storageUsedBytes ?? 0),
    },
    company: companyAccess?.company ?? user.company,
    companyPlan: effectiveCompanyPlan
      ? {
          code: effectiveCompanyPlan.code,
          maxStorageBytes: Number(effectiveCompanyPlan.maxStorageBytes),
        }
      : null,
    companyRole: companyAccess?.role ?? null,
    canManageTeam:
      companyAccess?.role === "OWNER" &&
      hasActiveEnterprisePlan(companyAccess.subscription),
  });
});

router.get("/devices", requireAuth, async (req, res) => {
  const userDevices = await prisma.userDevice.findMany({
    where: { userId: req.auth!.userId },
    include: {
      device: {
        select: {
          id: true,
          userAgent: true,
          platform: true,
          lastSeenAt: true,
          createdAt: true,
        },
      },
    },
    orderBy: { lastSeenAt: "desc" },
  });

  res.json({
    devices: userDevices.map((ud) => ({
      deviceId: ud.deviceId,
      label: ud.deviceLabel,
      trusted: ud.trusted,
      isCurrent: ud.deviceId === req.device!.id,
      revokedAt: ud.revokedAt,
      lastSeenAt: ud.lastSeenAt,
      createdAt: ud.createdAt,
    })),
  });
});

router.post("/devices/:deviceId/revoke", requireAuth, async (req, res) => {
  const targetDeviceId = String(req.params.deviceId);
  const userId = req.auth!.userId;

  await prisma.$transaction([
    prisma.userDevice.updateMany({
      where: { userId, deviceId: targetDeviceId },
      data: { revokedAt: new Date(), trusted: false },
    }),
    prisma.refreshSession.updateMany({
      where: { userId, deviceId: targetDeviceId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "DEVICE_REVOKED_BY_USER" },
    }),
  ]);

  await recordAuditLog({
    userId,
    deviceId: req.device!.id,
    action: "DEVICE_REVOKED",
    resourceType: "Device",
    resourceId: targetDeviceId,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  if (targetDeviceId === req.device!.id) {
    clearAuthCookies(res);
  }

  res.json({ ok: true });
});

router.post("/change-password", requireAuth, async (req, res) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "La nueva contraseña debe tener al menos 8 caracteres, letras y números.",
    });
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
  if (!user) {
    res.status(404).json({ error: "NOT_FOUND" });
    return;
  }

  if (user.passwordHash) {
    const ok = await verifyPassword(parsed.data.currentPassword, user.passwordHash);
    if (!ok) {
      res.status(401).json({
        error: "INVALID_CURRENT_PASSWORD",
        message: "La contraseña actual no es correcta.",
      });
      return;
    }
  }

  const newHash = await hashPassword(parsed.data.newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, tokenVersion: { increment: 1 } },
    }),
    prisma.refreshSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "PASSWORD_CHANGED" },
    }),
  ]);

  const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  await createDeviceBoundSession({
    userId: updated.id,
    role: updated.role,
    tokenVersion: updated.tokenVersion,
    device: req.device!,
    res,
  });

  await recordAuditLog({
    userId: user.id,
    deviceId: req.device!.id,
    action: "PASSWORD_CHANGED",
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.json({ ok: true, message: "Contraseña actualizada y sesiones anteriores cerradas." });
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  notificationsEnabled: z.boolean().optional(),
  expiryAlertsEnabled: z.boolean().optional(),
});

router.put("/profile", requireAuth, async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", message: "Datos de perfil inválidos." });
    return;
  }

  const updated = await prisma.user.update({
    where: { id: req.auth!.userId },
    data: parsed.data,
    select: {
      id: true,
      email: true,
      fullName: true,
      notificationsEnabled: true,
      expiryAlertsEnabled: true,
    },
  });

  res.json({ user: updated });
});

const forgotSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

router.post("/forgot-password", authLimiter, async (req, res) => {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", message: "Correo electrónico inválido." });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  let devCode: string | undefined;

  if (user) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    await redis.set(`pw_reset:${user.email}`, sha256(code), "EX", 900);
    await recordAuditLog({
      userId: user.id,
      deviceId: req.device!.id,
      action: "PASSWORD_RESET_REQUESTED",
      ipAddress: req.device!.ipAddress,
      userAgent: req.device!.userAgent,
    });
    if (!isProd) {
      devCode = code;
    }
  }

  res.json({
    ok: true,
    message:
      "Si el correo existe en goDocumento, hemos generado un código de recuperación válido por 15 minutos.",
    ...(devCode ? { devPreviewCode: devCode } : {}),
  });
});

const resetSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  code: z.string().trim().length(6, "El código debe tener 6 dígitos"),
  newPassword: z
    .string()
    .min(8)
    .max(128)
    .regex(/[A-Za-z]/)
    .regex(/[0-9]/),
});

router.post("/reset-password", authLimiter, async (req, res) => {
  const parsed = resetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Verifica el correo, código de 6 dígitos y la nueva contraseña.",
    });
    return;
  }

  const storedHash = await redis.get(`pw_reset:${parsed.data.email}`);
  if (!storedHash || storedHash !== sha256(parsed.data.code)) {
    res.status(400).json({
      error: "INVALID_RESET_CODE",
      message: "Código inválido o expirado.",
    });
    return;
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  if (!user) {
    res.status(404).json({ error: "NOT_FOUND" });
    return;
  }

  await redis.del(`pw_reset:${parsed.data.email}`);
  const newHash = await hashPassword(parsed.data.newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: {
        passwordHash: newHash,
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    }),
    prisma.refreshSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "PASSWORD_RESET" },
    }),
  ]);

  await recordAuditLog({
    userId: user.id,
    deviceId: req.device!.id,
    action: "PASSWORD_RESET_COMPLETED",
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.json({ ok: true, message: "Contraseña restablecida. Ya puedes iniciar sesión." });
});

export default router;

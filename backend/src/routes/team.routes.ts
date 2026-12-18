import { NextFunction, Request, RequestHandler, Response, Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { sendCompanyTeamInvitation } from "../lib/email";
import { randomToken, sha256 } from "../lib/crypto";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { recordAuditLog } from "../services/audit";
import { getCompanyAccess, hasActiveEnterprisePlan } from "../services/companyAccess";

const router = Router();
const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function asyncRoute(
  handler: (req: Request, res: Response) => Promise<void>
): RequestHandler {
  return (req, res, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

const inviteLimiter = createRateLimiter({
  prefix: "team_invite",
  windowSeconds: 60,
  maxRequests: 10,
  keyBy: "user",
  message: "Demasiadas invitaciones. Espera un momento antes de intentarlo otra vez.",
});

const invitationSchema = z.object({
  email: z.string().trim().email().max(255).transform((email) => email.toLowerCase()),
});

const acceptSchema = z.object({
  token: z.string().trim().min(20).max(128),
});

async function getOwnerEnterpriseAccess(userId: string) {
  const access = await getCompanyAccess(userId);
  if (
    !access ||
    access.role !== "OWNER" ||
    !hasActiveEnterprisePlan(access.subscription)
  ) {
    return null;
  }
  return access;
}

router.get("/", requireAuth, asyncRoute(async (req, res) => {
  const access = await getCompanyAccess(req.auth!.userId);
  if (!access || !hasActiveEnterprisePlan(access.subscription)) {
    res.status(403).json({
      error: "ENTERPRISE_REQUIRED",
      message: "El equipo compartido está disponible con el plan Empresa activo.",
    });
    return;
  }

  const memberships = await prisma.companyTeamMember.findMany({
    where: { companyId: access.company.id },
    include: { user: { select: { fullName: true } } },
    orderBy: { createdAt: "asc" },
  });

  res.json({
    company: {
      id: access.company.id,
      businessName: access.company.businessName,
    },
    role: access.role,
    owner: {
      email: access.company.user.email,
      fullName: access.company.user.fullName,
    },
    members: memberships.map((member) => ({
      id: member.id,
      email: member.email,
      fullName: member.user?.fullName ?? null,
      status: member.acceptedAt ? "ACTIVE" : "PENDING",
      createdAt: member.createdAt,
    })),
  });
}));

router.post("/invitations", requireAuth, inviteLimiter, asyncRoute(async (req, res) => {
  const parsed = invitationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Ingresa un correo electrónico válido.",
    });
    return;
  }

  const access = await getOwnerEnterpriseAccess(req.auth!.userId);
  if (!access) {
    res.status(403).json({
      error: "TEAM_OWNER_REQUIRED",
      message: "Solo el propietario de una suscripción Empresa activa puede invitar al equipo.",
    });
    return;
  }
  if (parsed.data.email === access.company.user.email.toLowerCase()) {
    res.status(400).json({
      error: "OWNER_CANNOT_JOIN_TEAM",
      message: "Ese correo ya pertenece al propietario del equipo.",
    });
    return;
  }
  if (!env.SMTP_HOST || !env.SMTP_FROM) {
    res.status(503).json({
      error: "TEAM_EMAIL_NOT_CONFIGURED",
      message: "Configura SMTP_HOST y SMTP_FROM para enviar invitaciones al equipo.",
    });
    return;
  }

  const existing = await prisma.companyTeamMember.findUnique({
    where: {
      companyId_email: {
        companyId: access.company.id,
        email: parsed.data.email,
      },
    },
  });
  if (existing?.acceptedAt) {
    res.status(409).json({
      error: "TEAM_MEMBER_EXISTS",
      message: "Ese correo ya pertenece al equipo.",
    });
    return;
  }

  const rawToken = randomToken(32);
  const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
  const invitation = await prisma.companyTeamMember.upsert({
    where: {
      companyId_email: {
        companyId: access.company.id,
        email: parsed.data.email,
      },
    },
    update: {
      userId: null,
      invitedById: req.auth!.userId,
      tokenHash: sha256(rawToken),
      expiresAt,
    },
    create: {
      companyId: access.company.id,
      email: parsed.data.email,
      invitedById: req.auth!.userId,
      tokenHash: sha256(rawToken),
      expiresAt,
    },
  });

  const invitationUrl = `${env.FRONTEND_URL}/equipo/aceptar?token=${encodeURIComponent(rawToken)}`;
  try {
    await sendCompanyTeamInvitation({
      email: parsed.data.email,
      companyName: access.company.businessName,
      inviterName: access.company.user.fullName,
      invitationUrl,
    });
  } catch (error) {
    console.error("[Team] Failed to send invitation email:", error);
    if (existing) {
      await prisma.companyTeamMember.update({
        where: { id: invitation.id },
        data: {
          tokenHash: existing.tokenHash,
          expiresAt: existing.expiresAt,
          invitedById: existing.invitedById,
        },
      });
    } else {
      await prisma.companyTeamMember.delete({ where: { id: invitation.id } });
    }
    res.status(502).json({
      error: "TEAM_INVITATION_EMAIL_FAILED",
      message: "No se pudo enviar el correo. Verifica la configuración SMTP e inténtalo otra vez.",
    });
    return;
  }

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "TEAM_INVITATION_SENT",
    resourceType: "CompanyTeamMember",
    resourceId: invitation.id,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
    metadata: { email: parsed.data.email },
  });

  res.status(201).json({
    member: {
      id: invitation.id,
      email: invitation.email,
      status: "PENDING",
      expiresAt: invitation.expiresAt,
    },
  });
}));

router.post("/accept", requireAuth, asyncRoute(async (req, res) => {
  const parsed = acceptSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "El enlace de invitación no es válido.",
    });
    return;
  }

  const invitation = await prisma.companyTeamMember.findUnique({
    where: { tokenHash: sha256(parsed.data.token) },
    include: {
      company: {
        include: {
          user: {
            select: { id: true, email: true, fullName: true },
          },
        },
      },
    },
  });
  const now = new Date();
  if (
    !invitation ||
    invitation.acceptedAt ||
    invitation.userId ||
    invitation.expiresAt <= now
  ) {
    res.status(404).json({
      error: "TEAM_INVITATION_INVALID",
      message: "La invitación no existe, ya fue aceptada o venció.",
    });
    return;
  }
  const acceptingUser = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    select: { id: true, email: true },
  });
  if (!acceptingUser || invitation.email.toLowerCase() !== acceptingUser.email.toLowerCase()) {
    res.status(403).json({
      error: "TEAM_INVITATION_EMAIL_MISMATCH",
      message: "Inicia sesión con el correo al que se envió la invitación.",
    });
    return;
  }

  const ownerSubscription = await prisma.subscription.findUnique({
    where: { userId: invitation.company.userId },
    include: { plan: true },
  });
  if (!hasActiveEnterprisePlan(ownerSubscription)) {
    res.status(403).json({
      error: "ENTERPRISE_REQUIRED",
      message: "La invitación no puede aceptarse porque el plan Empresa ya no está activo.",
    });
    return;
  }

  const [existingMembership, ownSubscription] = await Promise.all([
    prisma.companyTeamMember.findUnique({
      where: { userId: acceptingUser.id },
      select: { companyId: true },
    }),
    prisma.subscription.findUnique({
      where: { userId: acceptingUser.id },
      include: { plan: true },
    }),
  ]);
  if (existingMembership || hasActiveEnterprisePlan(ownSubscription)) {
    res.status(409).json({
      error: "TEAM_MEMBERSHIP_CONFLICT",
      message: "Esta cuenta ya pertenece a un equipo o administra un equipo Empresa.",
    });
    return;
  }

  const accepted = await prisma.companyTeamMember.updateMany({
    where: {
      id: invitation.id,
      userId: null,
      acceptedAt: null,
      expiresAt: { gt: now },
    },
    data: {
      userId: req.auth!.userId,
      acceptedAt: now,
    },
  });
  if (accepted.count !== 1) {
    res.status(409).json({
      error: "TEAM_INVITATION_ALREADY_USED",
      message: "Esta invitación ya fue aceptada o dejó de estar disponible.",
    });
    return;
  }

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "TEAM_INVITATION_ACCEPTED",
    resourceType: "CompanyTeamMember",
    resourceId: invitation.id,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
    metadata: { companyId: invitation.companyId },
  });

  res.json({
    ok: true,
    company: { name: invitation.company.businessName },
  });
}));

router.delete("/members/:id", requireAuth, asyncRoute(async (req, res) => {
  const access = await getOwnerEnterpriseAccess(req.auth!.userId);
  if (!access) {
    res.status(403).json({
      error: "TEAM_OWNER_REQUIRED",
      message: "Solo el propietario de una suscripción Empresa activa puede administrar el equipo.",
    });
    return;
  }

  const deleted = await prisma.companyTeamMember.deleteMany({
    where: {
      id: String(req.params.id),
      companyId: access.company.id,
    },
  });
  if (deleted.count !== 1) {
    res.status(404).json({
      error: "TEAM_MEMBER_NOT_FOUND",
      message: "No se encontró ese miembro o invitación.",
    });
    return;
  }

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "TEAM_MEMBER_REMOVED",
    resourceType: "CompanyTeamMember",
    resourceId: String(req.params.id),
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });
  res.json({ ok: true });
}));

export default router;

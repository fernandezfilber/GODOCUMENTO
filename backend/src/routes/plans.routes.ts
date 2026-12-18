import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { calculatePrice } from "../lib/mercadoPago";
import { requireAuth } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { currentPeriodKey } from "../services/session";
import { getCompanyAccess } from "../services/companyAccess";

const router = Router();

router.get("/", async (_req, res) => {
  const plans = await prisma.plan.findMany({
    where: { isActive: true },
    orderBy: { pricePen: "asc" },
  });

  res.json({
    plans: plans.map((p) => ({
      ...p,
      pricePen: Number(p.pricePen),
      annualPricePen: calculatePrice(Number(p.pricePen), "ANNUAL"),
      maxStorageBytes: Number(p.maxStorageBytes),
    })),
  });
});

router.get("/stats", requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const companyAccess = await getCompanyAccess(userId);
  const contractScope = companyAccess
    ? { companyId: companyAccess.company.id }
    : { userId };
  const periodKey = currentPeriodKey();

  const [totalContracts, signedContracts, pendingContracts, totalConversions, usage, recentLogs] =
    await Promise.all([
      prisma.contract.count({ where: contractScope }),
      prisma.contract.count({ where: { ...contractScope, status: "SIGNED" } }),
      prisma.contract.count({ where: { ...contractScope, status: "PENDING_SIGNATURE" } }),
      prisma.conversionJob.count({ where: { userId } }),
      prisma.usagePeriod.findUnique({
        where: { userId_periodKey: { userId, periodKey } },
      }),
      prisma.auditLog.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          action: true,
          resourceType: true,
          createdAt: true,
        },
      }),
    ]);

  res.json({
    summary: {
      totalContracts,
      signedContracts,
      pendingContracts,
      totalConversions,
      storageUsedBytes: Number(usage?.storageUsedBytes ?? 0),
    },
    weeklySeries: [
      { label: "Sem 1", contracts: Math.max(0, Math.floor(totalContracts * 0.2)), signed: Math.max(0, Math.floor(signedContracts * 0.2)) },
      { label: "Sem 2", contracts: Math.max(0, Math.floor(totalContracts * 0.25)), signed: Math.max(0, Math.floor(signedContracts * 0.25)) },
      { label: "Sem 3", contracts: Math.max(0, Math.floor(totalContracts * 0.25)), signed: Math.max(0, Math.floor(signedContracts * 0.2)) },
      { label: "Sem 4", contracts: totalContracts - Math.floor(totalContracts * 0.7), signed: signedContracts - Math.floor(signedContracts * 0.65) },
    ],
    recentActivity: recentLogs,
  });
});

const selectPlanSchema = z.object({
  planCode: z.literal("FREE"),
});

router.post("/select", requireAuth, async (req, res) => {
  const companyAccess = await getCompanyAccess(req.auth!.userId);
  if (companyAccess?.role === "MEMBER") {
    res.status(403).json({
      error: "TEAM_PLAN_MANAGED_BY_OWNER",
      message: "El propietario del equipo administra la suscripción Empresa.",
    });
    return;
  }

  const parsed = selectPlanSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", message: "Plan inválido." });
    return;
  }

  const plan = await prisma.plan.findUnique({ where: { code: parsed.data.planCode } });
  if (!plan || Number(plan.pricePen) !== 0) {
    res.status(404).json({ error: "NOT_FOUND", message: "Plan no encontrado." });
    return;
  }

  const now = new Date();
  const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

  await prisma.subscription.upsert({
    where: { userId: req.auth!.userId },
    update: {
      planId: plan.id,
      status: "ACTIVE",
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    },
    create: {
      userId: req.auth!.userId,
      planId: plan.id,
      status: "ACTIVE",
      currentPeriodStart: now,
      currentPeriodEnd: periodEnd,
    },
  });

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "PLAN_UPDATED",
    resourceType: "Plan",
    resourceId: plan.code,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.json({
    ok: true,
    plan: {
      ...plan,
      pricePen: Number(plan.pricePen),
      maxStorageBytes: Number(plan.maxStorageBytes),
    },
  });
});

export default router;

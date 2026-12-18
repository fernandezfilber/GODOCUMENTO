import { NextFunction, Request, RequestHandler, Response, Router } from "express";
import { z } from "zod";
import { randomToken } from "../lib/crypto";
import {
  addBillingPeriod,
  calculatePrice,
  createMercadoPagoPreference,
  findMercadoPagoPaymentByReference,
  fetchMercadoPagoPayment,
  MercadoPagoPayment,
  verifyMercadoPagoSignature,
} from "../lib/mercadoPago";
import { isEligibleApprovedPayment } from "../lib/subscriptionPayment";
import { prisma } from "../lib/prisma";
import { requireAdmin, requireAuth } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { getCompanyAccess } from "../services/companyAccess";

const router = Router();

function asyncRoute(
  handler: (req: Request, res: Response) => Promise<void>
): RequestHandler {
  return (req, res, next: NextFunction) => {
    void handler(req, res).catch(next);
  };
}

const checkoutSchema = z.object({
  planCode: z.enum(["PERSONAL", "PRO", "ENTERPRISE"]),
  billingPeriod: z.enum(["MONTHLY", "ANNUAL"]),
});

const manualGrantSchema = z.object({
  planCode: z.enum(["FREE", "PERSONAL", "PRO", "ENTERPRISE"]),
  billingPeriod: z.enum(["MONTHLY", "ANNUAL"]).default("MONTHLY"),
});

async function applyMercadoPagoPayment(
  providerPayment: MercadoPagoPayment,
  requestInfo: { ipAddress: string; userAgent: string }
): Promise<string | null> {
  if (!providerPayment.external_reference) return null;

  const payment = await prisma.subscriptionPayment.findUnique({
    where: { externalReference: providerPayment.external_reference },
    include: { plan: true },
  });
  if (!payment) return null;

  if (
    isEligibleApprovedPayment(providerPayment, {
      amount: Number(payment.amount),
      status: payment.status,
    })
  ) {
    const now = new Date();
    const activated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.subscriptionPayment.updateMany({
        where: { id: payment.id, status: { in: ["PENDING", "REJECTED"] } },
        data: {
          status: "APPROVED",
          paymentId: String(providerPayment.id),
          approvedAt: now,
        },
      });
      if (claimed.count !== 1) return false;

      const current = await tx.subscription.findUnique({
        where: { userId: payment.userId },
      });
      const start =
        current?.status === "ACTIVE" &&
        current.planId === payment.planId &&
        current.currentPeriodEnd > now
          ? current.currentPeriodEnd
          : now;
      const end = addBillingPeriod(start, payment.billingPeriod);

      await tx.subscription.upsert({
        where: { userId: payment.userId },
        update: {
          planId: payment.planId,
          status: "ACTIVE",
          currentPeriodStart: start,
          currentPeriodEnd: end,
          billingPeriod: payment.billingPeriod,
        },
        create: {
          userId: payment.userId,
          planId: payment.planId,
          status: "ACTIVE",
          currentPeriodStart: start,
          currentPeriodEnd: end,
          billingPeriod: payment.billingPeriod,
        },
      });
      return true;
    });

    if (activated) {
      await recordAuditLog({
        userId: payment.userId,
        action: "SUBSCRIPTION_PAYMENT_APPROVED",
        resourceType: "SubscriptionPayment",
        resourceId: payment.id,
        ipAddress: requestInfo.ipAddress,
        userAgent: requestInfo.userAgent,
        metadata: {
          planCode: payment.plan.code,
          billingPeriod: payment.billingPeriod,
          amount: Number(payment.amount),
          paymentId: String(providerPayment.id),
        },
      });
      return "APPROVED";
    }

    const currentPayment = await prisma.subscriptionPayment.findUnique({
      where: { id: payment.id },
      select: { status: true },
    });
    return currentPayment?.status ?? null;
  }

  if (providerPayment.status === "rejected" || providerPayment.status === "cancelled") {
    const rejected = await prisma.subscriptionPayment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: { status: "REJECTED", paymentId: String(providerPayment.id) },
    });
    if (rejected.count > 0) {
      await recordAuditLog({
        userId: payment.userId,
        action: "SUBSCRIPTION_PAYMENT_REJECTED",
        resourceType: "SubscriptionPayment",
        resourceId: payment.id,
        ipAddress: requestInfo.ipAddress,
        userAgent: requestInfo.userAgent,
        metadata: { paymentId: String(providerPayment.id) },
      });
      return "REJECTED";
    }
  } else if (providerPayment.status === "approved") {
    const rejected = await prisma.subscriptionPayment.updateMany({
      where: { id: payment.id, status: "PENDING" },
      data: { status: "REJECTED", paymentId: String(providerPayment.id) },
    });
    if (rejected.count > 0) {
      await recordAuditLog({
        userId: payment.userId,
        action: "SUBSCRIPTION_PAYMENT_VALIDATION_FAILED",
        resourceType: "SubscriptionPayment",
        resourceId: payment.id,
        ipAddress: requestInfo.ipAddress,
        userAgent: requestInfo.userAgent,
        metadata: {
          expectedAmount: Number(payment.amount),
          receivedAmount: providerPayment.transaction_amount,
          receivedCurrency: providerPayment.currency_id,
          paymentId: String(providerPayment.id),
        },
      });
      return "REJECTED";
    }
  }

  const currentPayment = await prisma.subscriptionPayment.findUnique({
    where: { id: payment.id },
    select: { status: true },
  });
  return currentPayment?.status ?? null;
}

router.post("/checkout", requireAuth, asyncRoute(async (req, res) => {
  const companyAccess = await getCompanyAccess(req.auth!.userId);
  if (companyAccess?.role === "MEMBER") {
    res.status(403).json({
      error: "TEAM_PLAN_MANAGED_BY_OWNER",
      message: "El propietario del equipo administra la suscripción Empresa.",
    });
    return;
  }

  const parsed = checkoutSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", message: "Plan o periodo inválido." });
    return;
  }

  const plan = await prisma.plan.findUnique({ where: { code: parsed.data.planCode } });
  if (!plan || !plan.isActive || Number(plan.pricePen) <= 0) {
    res.status(404).json({ error: "PLAN_NOT_AVAILABLE", message: "Plan de pago no disponible." });
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: req.auth!.userId },
    select: { email: true },
  });
  if (!user) {
    res.status(401).json({ error: "USER_INVALID", message: "Inicia sesión nuevamente." });
    return;
  }

  const amount = calculatePrice(Number(plan.pricePen), parsed.data.billingPeriod);
  const reference = randomToken(24);
  const payment = await prisma.subscriptionPayment.create({
    data: {
      userId: req.auth!.userId,
      planId: plan.id,
      externalReference: reference,
      billingPeriod: parsed.data.billingPeriod,
      amount,
    },
  });

  try {
    const preference = await createMercadoPagoPreference({
      reference,
      planName: plan.name,
      billingPeriod: parsed.data.billingPeriod,
      amount,
      email: user.email,
    });
    await prisma.subscriptionPayment.update({
      where: { id: payment.id },
      data: { preferenceId: preference.id },
    });
    res.status(201).json({
      checkoutUrl: preference.init_point,
      reference,
      amount,
      currency: "PEN",
    });
  } catch (err) {
    await prisma.subscriptionPayment.update({
      where: { id: payment.id },
      data: { status: "REJECTED" },
    });
    res.status(502).json({
      error: "PAYMENT_PROVIDER_UNAVAILABLE",
      message: err instanceof Error ? err.message : "No se pudo iniciar el pago.",
    });
  }
}));

router.get("/payments/:reference", requireAuth, asyncRoute(async (req, res) => {
  const payment = await prisma.subscriptionPayment.findFirst({
    where: {
      externalReference: String(req.params.reference),
      userId: req.auth!.userId,
    },
    select: {
      externalReference: true,
      status: true,
      billingPeriod: true,
      amount: true,
      plan: { select: { name: true } },
      approvedAt: true,
    },
  });
  if (!payment) {
    res.status(404).json({ error: "NOT_FOUND", message: "No se encontró el pago." });
    return;
  }
  res.json({ payment: { ...payment, amount: Number(payment.amount) } });
}));

router.post("/payments/:reference/confirm", requireAuth, asyncRoute(async (req, res) => {
  const parsed = z
    .object({ paymentId: z.union([z.string(), z.number()]).optional() })
    .safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "VALIDATION_ERROR", message: "ID del pago inválido." });
    return;
  }

  const reference = String(req.params.reference);
  const payment = await prisma.subscriptionPayment.findFirst({
    where: { externalReference: reference, userId: req.auth!.userId },
    select: { id: true, status: true },
  });
  if (!payment) {
    res.status(404).json({ error: "NOT_FOUND", message: "No se encontró el pago." });
    return;
  }

  if (payment.status === "APPROVED") {
    res.json({ status: payment.status });
    return;
  }

  const providerPayment = parsed.data.paymentId
    ? await fetchMercadoPagoPayment(String(parsed.data.paymentId))
    : await findMercadoPagoPaymentByReference(reference);
  if (!providerPayment) {
    res.json({ status: payment.status });
    return;
  }

  if (
    (parsed.data.paymentId &&
      String(providerPayment.id) !== String(parsed.data.paymentId)) ||
    providerPayment.external_reference !== reference
  ) {
    res.status(400).json({
      error: "PAYMENT_REFERENCE_MISMATCH",
      message: "El pago no coincide con esta compra.",
    });
    return;
  }

  const status = await applyMercadoPagoPayment(providerPayment, {
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });
  res.json({ status });
}));

router.post("/payments/confirm-by-id", requireAuth, asyncRoute(async (req, res) => {
  const parsed = z
    .object({ paymentId: z.string().trim().regex(/^\d{1,30}$/) })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: "Ingresa el número de operación numérico de Mercado Pago.",
    });
    return;
  }

  let providerPayment: MercadoPagoPayment;
  try {
    providerPayment = await fetchMercadoPagoPayment(parsed.data.paymentId);
  } catch {
    res.status(502).json({
      error: "PAYMENT_LOOKUP_FAILED",
      message:
        "Mercado Pago no pudo verificar ese número como ID de pago. Confirma el número en el detalle de la operación e inténtalo otra vez.",
    });
    return;
  }

  if (!providerPayment.external_reference) {
    res.status(404).json({
      error: "PAYMENT_NOT_LINKED",
      message: "Ese pago no está asociado a una compra de goDocumento.",
    });
    return;
  }

  const localPayment = await prisma.subscriptionPayment.findFirst({
    where: {
      externalReference: providerPayment.external_reference,
      userId: req.auth!.userId,
    },
    select: { id: true, amount: true },
  });
  if (!localPayment) {
    res.status(404).json({
      error: "PAYMENT_NOT_LINKED",
      message:
        "El pago existe, pero no está asociado a una compra de esta cuenta de goDocumento. No se modificó ningún plan.",
    });
    return;
  }

  const status = await applyMercadoPagoPayment(providerPayment, {
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.json({
    status,
    providerStatus: providerPayment.status,
    amount: providerPayment.transaction_amount,
    expectedAmount: Number(localPayment.amount),
    netReceivedAmount: providerPayment.transaction_details?.net_received_amount,
    currency: providerPayment.currency_id,
  });
}));

router.post("/payments/reconcile-pending", requireAuth, asyncRoute(async (req, res) => {
  const pendingPayments = await prisma.subscriptionPayment.findMany({
    where: { userId: req.auth!.userId, status: "PENDING" },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { externalReference: true },
  });
  const paymentStatuses: Array<{
    status: string | null;
    providerFound: boolean;
    providerStatus?: string;
    providerAmount?: number;
    providerCurrency?: string;
  }> = [];

  for (const payment of pendingPayments) {
    const providerPayment = await findMercadoPagoPaymentByReference(
      payment.externalReference
    );
    if (!providerPayment) {
      paymentStatuses.push({ status: "PENDING", providerFound: false });
      continue;
    }

    if (providerPayment.external_reference !== payment.externalReference) {
      paymentStatuses.push({ status: "PENDING", providerFound: false });
      continue;
    }

    const status = await applyMercadoPagoPayment(providerPayment, {
      ipAddress: req.device!.ipAddress,
      userAgent: req.device!.userAgent,
    });
    paymentStatuses.push({
      status,
      providerFound: true,
      providerStatus: providerPayment.status,
      providerAmount: providerPayment.transaction_amount,
      providerCurrency: providerPayment.currency_id,
    });
  }

  res.json({ payments: paymentStatuses });
}));

router.post("/webhook", asyncRoute(async (req, res) => {
  const bodyId = req.body?.data?.id;
  const queryId = req.query["data.id"];
  const paymentId =
    typeof bodyId === "string" || typeof bodyId === "number"
      ? String(bodyId)
      : typeof queryId === "string"
      ? queryId
      : "";
  const eventType = String(
    req.query.type || req.query.topic || req.body?.type || req.body?.action || ""
  );

  if (!paymentId || !eventType.includes("payment")) {
    res.status(200).json({ received: true });
    return;
  }

  if (
    !verifyMercadoPagoSignature({
      paymentId,
      requestId: req.header("x-request-id"),
      signature: req.header("x-signature"),
    })
  ) {
    res.status(401).json({ error: "INVALID_SIGNATURE" });
    return;
  }

  const providerPayment = await fetchMercadoPagoPayment(paymentId);
  if (String(providerPayment.id) !== paymentId) {
    res.status(400).json({ error: "PAYMENT_ID_MISMATCH" });
    return;
  }
  if (!providerPayment.external_reference) {
    res.status(200).json({ received: true });
    return;
  }

  await applyMercadoPagoPayment(providerPayment, {
    ipAddress: req.ip || "Mercado Pago",
    userAgent: req.get("user-agent") || "Mercado Pago webhook",
  });

  res.status(200).json({ received: true });
}));

router.get("/admin/users", requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const query = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const users = await prisma.user.findMany({
    where: query
      ? {
          OR: [
            { email: { contains: query } },
            { fullName: { contains: query } },
          ],
        }
      : undefined,
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      createdAt: true,
      subscription: {
        include: { plan: { select: { code: true, name: true } } },
      },
    },
  });

  res.json({
    users: users.map((user) => ({
      ...user,
      subscription: user.subscription
        ? {
            ...user.subscription,
            billingPeriod: user.subscription.billingPeriod,
          }
        : null,
    })),
  });
}));

router.post(
  "/admin/users/:userId/subscription",
  requireAuth,
  requireAdmin,
  asyncRoute(async (req, res) => {
    const parsed = manualGrantSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "VALIDATION_ERROR", message: "Plan o periodo inválido." });
      return;
    }

    const [user, plan] = await Promise.all([
      prisma.user.findUnique({
        where: { id: String(req.params.userId) },
        select: { id: true, email: true, fullName: true },
      }),
      prisma.plan.findUnique({ where: { code: parsed.data.planCode } }),
    ]);
    if (!user || !plan || !plan.isActive) {
      res.status(404).json({ error: "NOT_FOUND", message: "Usuario o plan no encontrado." });
      return;
    }

    const now = new Date();
    const current = await prisma.subscription.findUnique({
      where: { userId: user.id },
    });
    const start =
      plan.code !== "FREE" &&
      current?.status === "ACTIVE" &&
      current.planId === plan.id &&
      current.currentPeriodEnd > now
        ? current.currentPeriodEnd
        : now;
    const end =
      plan.code === "FREE"
        ? addBillingPeriod(now, "MONTHLY")
        : addBillingPeriod(start, parsed.data.billingPeriod);
    const subscription = await prisma.subscription.upsert({
      where: { userId: user.id },
      update: {
        planId: plan.id,
        status: "ACTIVE",
        currentPeriodStart: start,
        currentPeriodEnd: end,
        billingPeriod: plan.code === "FREE" ? "MONTHLY" : parsed.data.billingPeriod,
      },
      create: {
        userId: user.id,
        planId: plan.id,
        status: "ACTIVE",
        currentPeriodStart: start,
        currentPeriodEnd: end,
        billingPeriod: plan.code === "FREE" ? "MONTHLY" : parsed.data.billingPeriod,
      },
      include: { plan: { select: { code: true, name: true } } },
    });

    await recordAuditLog({
      userId: req.auth!.userId,
      deviceId: req.device!.id,
      action: plan.code === "FREE" ? "SUBSCRIPTION_REVOKED_MANUALLY" : "SUBSCRIPTION_GRANTED_MANUALLY",
      resourceType: "User",
      resourceId: user.id,
      ipAddress: req.device!.ipAddress,
      userAgent: req.device!.userAgent,
      metadata: {
        planCode: plan.code,
        billingPeriod: plan.code === "FREE" ? "MONTHLY" : parsed.data.billingPeriod,
        expiresAt: end.toISOString(),
      },
    });

    res.json({
      user: { id: user.id, fullName: user.fullName, email: user.email },
      subscription,
    });
  })
);

export default router;

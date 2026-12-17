import fs from "fs";
import path from "path";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { randomToken, sha256 } from "../lib/crypto";
import { generateContractPdfFile } from "../lib/pdf";
import { prisma } from "../lib/prisma";
import {
  acquireLock,
  consumeGenerationTicket,
  issueGenerationTicket,
  releaseLock,
} from "../lib/redis";
import { requireAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import { recordAuditLog } from "../services/audit";
import { currentPeriodKey } from "../services/session";

const router = Router();

const genLimiter = createRateLimiter({
  prefix: "contract_gen",
  windowSeconds: 60,
  maxRequests: 15,
  keyBy: "user",
  message: "Demasiadas generaciones en un minuto. Espera un momento.",
});

const clauseSchema = z.object({
  title: z.string().trim().min(2).max(160),
  body: z.string().trim().min(5).max(3000),
});

const createContractSchema = z.object({
  generationTicket: z.string().min(16, "Ticket de generación requerido"),
  templateCode: z.string().optional(),
  title: z.string().trim().min(3).max(200),
  clientName: z.string().trim().min(2).max(160),
  clientDocType: z.enum(["DNI", "RUC", "CE", "PASAPORTE"]).default("DNI"),
  clientDocNumber: z.string().trim().min(6).max(30),
  clientEmail: z.string().trim().email(),
  serviceType: z.string().trim().min(2).max(160),
  serviceDescription: z.string().trim().max(2000).default(""),
  amount: z.coerce.number().positive().max(10000000),
  currency: z.enum(["PEN", "USD"]).default("PEN"),
  durationMonths: z.coerce.number().int().min(1).max(120).default(12),
  clauses: z.array(clauseSchema).min(1).max(20),
});

const signContractSchema = z.object({
  signerName: z.string().trim().min(2).max(160),
  signerDoc: z.string().trim().max(40).optional(),
  signerEmail: z.string().trim().email().optional(),
  method: z.enum(["DRAW", "UPLOAD", "AUTO"]),
  signatureImageData: z.string().max(400_000).optional(),
});

router.get("/templates", async (_req, res) => {
  const templates = await prisma.contractTemplate.findMany({
    where: { isActive: true },
    orderBy: { createdAt: "asc" },
  });
  res.json({ templates });
});

/**
 * Issues a single-use action ticket stored in Redis, bound to the authenticated user and device.
 * Required before submitting contract generation so page reloads cannot re-trigger generation.
 */
router.post("/generation-ticket", requireAuth, genLimiter, async (req, res) => {
  const ticketId = randomToken(24);
  await issueGenerationTicket(ticketId, req.auth!.userId, req.device!.id, 600);
  res.json({ ticket: ticketId, expiresInSeconds: 600 });
});

router.get("/", requireAuth, async (req, res) => {
  const search = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "ALL";

  const where: Record<string, unknown> = { userId: req.auth!.userId };
  if (
    status !== "ALL" &&
    ["DRAFT", "PENDING_SIGNATURE", "SIGNED", "EXPIRED", "ARCHIVED"].includes(status)
  ) {
    where.status = status;
  }
  if (search) {
    where.OR = [
      { title: { contains: search } },
      { clientName: { contains: search } },
      { contractNumber: { contains: search } },
    ];
  }

  const contracts = await prisma.contract.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 50,
    include: {
      signatures: {
        select: { id: true, signerName: true, signedAt: true, method: true },
      },
    },
  });

  res.json({
    contracts: contracts.map((c) => ({
      ...c,
      amount: Number(c.amount),
    })),
  });
});

router.post("/", requireAuth, genLimiter, async (req, res) => {
  const userId = req.auth!.userId;
  const device = req.device!;
  const idempotencyKey =
    typeof req.headers["idempotency-key"] === "string"
      ? req.headers["idempotency-key"].trim()
      : "";

  if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    res.status(400).json({
      error: "IDEMPOTENCY_KEY_REQUIRED",
      message: "Se requiere una clave de idempotencia válida para evitar duplicados.",
    });
    return;
  }

  const parsed = createContractSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos del contrato inválidos",
      issues: parsed.error.issues,
    });
    return;
  }

  // 1. Check idempotency FIRST: if user reloaded or retried with the same key, return existing!
  const existingByKey = await prisma.contract.findUnique({
    where: {
      userId_idempotencyKey: {
        userId,
        idempotencyKey,
      },
    },
  });

  if (existingByKey) {
    await recordAuditLog({
      userId,
      deviceId: device.id,
      action: "CONTRACT_DUPLICATE_PREVENTED",
      resourceType: "Contract",
      resourceId: existingByKey.id,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { idempotencyKey },
    });
    res.status(200).json({
      deduplicated: true,
      contract: { ...existingByKey, amount: Number(existingByKey.amount) },
    });
    return;
  }

  // 2. Acquire Redis distributed lock to stop parallel double-submit races
  const lockKey = `contract_gen:${userId}`;
  const acquired = await acquireLock(lockKey, 15);
  if (!acquired) {
    res.status(409).json({
      error: "GENERATION_IN_PROGRESS",
      message: "Ya hay una generación en curso. Espera un momento.",
    });
    return;
  }

  try {
    // 3. Consume single-use ticket atomically in Redis (prevents reload POST replays)
    const ticketValid = await consumeGenerationTicket(
      parsed.data.generationTicket,
      userId,
      device.id
    );

    if (!ticketValid) {
      await recordAuditLog({
        userId,
        deviceId: device.id,
        action: "CONTRACT_RELOAD_OR_TICKET_BLOCKED",
        ipAddress: device.ipAddress,
        userAgent: device.userAgent,
      });
      res.status(409).json({
        error: "TICKET_INVALID_OR_USED",
        message:
          "La acción de generación ya fue utilizada o expiró. Para evitar duplicados al recargar, solicita un nuevo envío desde el formulario.",
      });
      return;
    }

    const periodKey = currentPeriodKey();
    const data = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.findUnique({
        where: { userId },
        include: { plan: true },
      });

      if (!subscription || subscription.status !== "ACTIVE") {
        throw new Error("NO_ACTIVE_SUBSCRIPTION");
      }

      const usage = await tx.usagePeriod.upsert({
        where: { userId_periodKey: { userId, periodKey } },
        update: {},
        create: {
          userId,
          periodKey,
          contractsGenerated: 0,
          conversionsRun: 0,
          storageUsedBytes: BigInt(0),
        },
      });

      if (usage.contractsGenerated >= subscription.plan.maxContractsPerMonth) {
        throw new Error("QUOTA_EXCEEDED");
      }

      let company = await tx.company.findUnique({ where: { userId } });
      if (!company) {
        company = await tx.company.create({
          data: {
            userId,
            businessName: "Mi Empresa S.A.C.",
            ruc: "00000000000",
            numberingPrefix: "GD",
            nextSequence: 1,
          },
        });
      }

      const template = data.templateCode
        ? await tx.contractTemplate.findUnique({ where: { code: data.templateCode } })
        : null;

      const year = new Date().getUTCFullYear();
      const seq = String(company.nextSequence).padStart(4, "0");
      const contractNumber = `${company.numberingPrefix}-${year}-${seq}`;

      const generationHash = sha256(
        JSON.stringify({
          userId,
          contractNumber,
          clientDocNumber: data.clientDocNumber,
          amount: data.amount,
          ts: Date.now(),
        })
      );

      const contract = await tx.contract.create({
        data: {
          userId,
          companyId: company.id,
          templateId: template?.id ?? null,
          deviceId: device.id,
          contractNumber,
          title: data.title,
          clientName: data.clientName,
          clientDocType: data.clientDocType,
          clientDocNumber: data.clientDocNumber,
          clientEmail: data.clientEmail,
          serviceType: data.serviceType,
          serviceDescription: data.serviceDescription,
          amount: data.amount,
          currency: data.currency,
          durationMonths: data.durationMonths,
          status: "PENDING_SIGNATURE",
          dataJson: {
            clientDocType: data.clientDocType,
            clientDocNumber: data.clientDocNumber,
            clientEmail: data.clientEmail,
          },
          clausesJson: data.clauses,
          idempotencyKey,
          generationHash,
        },
      });

      await tx.company.update({
        where: { id: company.id },
        data: { nextSequence: { increment: 1 } },
      });

      await tx.usagePeriod.update({
        where: { id: usage.id },
        data: { contractsGenerated: { increment: 1 } },
      });

      return { contract, company, plan: subscription.plan };
    });

    const pdfFileName = `${result.contract.contractNumber}-${result.contract.id}.pdf`;
    const pdfMeta = await generateContractPdfFile(pdfFileName, {
      contractNumber: result.contract.contractNumber,
      title: result.contract.title,
      companyName: result.company.businessName,
      companyRuc: result.company.ruc,
      companyAddress: result.company.address,
      companyPhone: result.company.phone,
      companyEmail: result.company.email,
      primaryColor: result.company.primaryColor,
      clientName: result.contract.clientName,
      clientDocType: result.contract.clientDocType,
      clientDocNumber: result.contract.clientDocNumber,
      clientEmail: result.contract.clientEmail,
      serviceType: result.contract.serviceType,
      serviceDescription: result.contract.serviceDescription,
      amount: Number(result.contract.amount).toFixed(2),
      currency: result.contract.currency,
      durationMonths: result.contract.durationMonths,
      clauses: data.clauses,
      hasWatermark: result.plan.hasWatermark,
      signature: null,
    });

    const updatedContract = await prisma.contract.update({
      where: { id: result.contract.id },
      data: { pdfStorageKey: pdfFileName },
    });

    await prisma.documentFile.create({
      data: {
        userId,
        contractId: updatedContract.id,
        deviceId: device.id,
        folder: "CONTRACTS",
        fileName: `${result.contract.contractNumber}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: BigInt(pdfMeta.sizeBytes),
        storageKey: pdfFileName,
        sha256Hash: result.contract.generationHash,
      },
    });

    await prisma.usagePeriod.update({
      where: { userId_periodKey: { userId, periodKey } },
      data: { storageUsedBytes: { increment: BigInt(pdfMeta.sizeBytes) } },
    });

    await recordAuditLog({
      userId,
      deviceId: device.id,
      action: "CONTRACT_GENERATED",
      resourceType: "Contract",
      resourceId: updatedContract.id,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { contractNumber: updatedContract.contractNumber },
    });

    res.status(201).json({
      deduplicated: false,
      contract: {
        ...updatedContract,
        amount: Number(updatedContract.amount),
      },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "QUOTA_EXCEEDED") {
      res.status(403).json({
        error: "QUOTA_EXCEEDED",
        message: "Alcanzaste el límite de contratos mensuales de tu plan actual. Mejora tu plan para continuar.",
      });
      return;
    }
    if (err instanceof Error && err.message === "NO_ACTIVE_SUBSCRIPTION") {
      res.status(403).json({
        error: "SUBSCRIPTION_REQUIRED",
        message: "No tienes una suscripción activa.",
      });
      return;
    }
    throw err;
  } finally {
    await releaseLock(lockKey);
  }
});

router.get("/:id", requireAuth, async (req, res) => {
  const contract = await prisma.contract.findFirst({
    where: { id: req.params.id, userId: req.auth!.userId },
    include: {
      company: true,
      signatures: { orderBy: { signedAt: "desc" } },
    },
  });

  if (!contract) {
    res.status(404).json({ error: "NOT_FOUND", message: "Contrato no encontrado." });
    return;
  }

  res.json({
    contract: {
      ...contract,
      amount: Number(contract.amount),
    },
  });
});

router.get("/:id/pdf", requireAuth, async (req, res) => {
  const contract = await prisma.contract.findFirst({
    where: { id: req.params.id, userId: req.auth!.userId },
  });

  if (!contract || !contract.pdfStorageKey) {
    res.status(404).json({ error: "PDF_NOT_FOUND", message: "PDF no disponible." });
    return;
  }

  const safeName = path.basename(contract.pdfStorageKey);
  const fullPath = path.resolve(env.STORAGE_DIR, "pdfs", safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "FILE_MISSING", message: "Archivo PDF no encontrado en almacenamiento." });
    return;
  }

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader(
    "Content-Disposition",
    `inline; filename="${contract.contractNumber}.pdf"`
  );
  fs.createReadStream(fullPath).pipe(res);
});

router.post("/:id/sign", requireAuth, async (req, res) => {
  const parsed = signContractSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos de firma inválidos",
    });
    return;
  }

  const userId = req.auth!.userId;
  const device = req.device!;

  const contract = await prisma.contract.findFirst({
    where: { id: req.params.id, userId },
    include: { company: true },
  });

  if (!contract) {
    res.status(404).json({ error: "NOT_FOUND", message: "Contrato no encontrado." });
    return;
  }

  const signedAt = new Date();
  const evidenceHash = sha256(
    JSON.stringify({
      contractId: contract.id,
      contractNumber: contract.contractNumber,
      signerName: parsed.data.signerName,
      method: parsed.data.method,
      deviceId: device.id,
      ipAddress: device.ipAddress,
      signedAt: signedAt.toISOString(),
    })
  );

  const signature = await prisma.signatureRecord.create({
    data: {
      contractId: contract.id,
      userId,
      deviceId: device.id,
      signerName: parsed.data.signerName,
      signerDoc: parsed.data.signerDoc,
      signerEmail: parsed.data.signerEmail,
      method: parsed.data.method,
      signatureType: "SIMPLE_ELECTRONIC",
      signatureImageData: parsed.data.signatureImageData,
      evidenceHash,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      signedAt,
    },
  });

  const sub = await prisma.subscription.findUnique({
    where: { userId },
    include: { plan: true },
  });

  const pdfFileName = contract.pdfStorageKey || `${contract.contractNumber}-${contract.id}.pdf`;
  const clauses = Array.isArray(contract.clausesJson)
    ? (contract.clausesJson as Array<{ title: string; body: string }>)
    : [];

  await generateContractPdfFile(pdfFileName, {
    contractNumber: contract.contractNumber,
    title: contract.title,
    companyName: contract.company.businessName,
    companyRuc: contract.company.ruc,
    companyAddress: contract.company.address,
    companyPhone: contract.company.phone,
    companyEmail: contract.company.email,
    primaryColor: contract.company.primaryColor,
    clientName: contract.clientName,
    clientDocType: contract.clientDocType,
    clientDocNumber: contract.clientDocNumber,
    clientEmail: contract.clientEmail,
    serviceType: contract.serviceType,
    serviceDescription: contract.serviceDescription,
    amount: Number(contract.amount).toFixed(2),
    currency: contract.currency,
    durationMonths: contract.durationMonths,
    clauses,
    hasWatermark: sub?.plan.hasWatermark ?? true,
    signature: {
      signerName: signature.signerName,
      signedAt: signedAt.toISOString(),
      evidenceHash,
    },
  });

  const updated = await prisma.contract.update({
    where: { id: contract.id },
    data: { status: "SIGNED", pdfStorageKey: pdfFileName },
  });

  await recordAuditLog({
    userId,
    deviceId: device.id,
    action: "CONTRACT_SIGNED",
    resourceType: "Contract",
    resourceId: contract.id,
    ipAddress: device.ipAddress,
    userAgent: device.userAgent,
    metadata: { evidenceHash, signatureType: "SIMPLE_ELECTRONIC" },
  });

  res.json({
    contract: { ...updated, amount: Number(updated.amount) },
    signature,
  });
});

export default router;

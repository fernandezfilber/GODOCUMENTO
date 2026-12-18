import fs from "fs";
import path from "path";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { randomToken, sha256 } from "../lib/crypto";
import { decodeSignatureImage, generateContractPdfFile } from "../lib/pdf";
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
import {
  isSigningInviteValid,
  SIGNING_INVITE_TTL_MS,
} from "../services/signingInvites";
import { incrementUsageBelowLimit } from "../services/usageQuota";
import { getCompanyAccess } from "../services/companyAccess";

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

const signContractSchema = z
  .object({
    signerName: z.string().trim().min(2).max(160),
    signerDoc: z.string().trim().max(40).optional(),
    signerEmail: z.string().trim().email().optional(),
    method: z.enum(["DRAW", "UPLOAD", "AUTO"]),
    signatureImageData: z
      .string()
      .max(400_000)
      .refine((value) => decodeSignatureImage(value) !== null, {
        message: "La firma debe ser una imagen PNG o JPG válida.",
      })
      .optional(),
  })
  .superRefine((data, context) => {
    if (data.method !== "AUTO" && !data.signatureImageData) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["signatureImageData"],
        message: "Debes proporcionar la imagen de tu firma.",
      });
    }
  });

async function createSigningInvite(contract: {
  id: string;
  clientName: string;
  clientEmail: string;
}) {
  const rawToken = randomToken(24);
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + SIGNING_INVITE_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.signingInvite.updateMany({
      where: { contractId: contract.id, usedAt: null },
      data: { usedAt: createdAt },
    });

    await tx.signingInvite.create({
      data: {
        contractId: contract.id,
        tokenHash: sha256(rawToken),
        signerName: contract.clientName,
        signerEmail: contract.clientEmail,
        createdAt,
        expiresAt,
      },
    });
  });

  return {
    signUrl: `${env.FRONTEND_URL}/firmar/${rawToken}`,
    expiresAt,
  };
}

async function regenerateContractPdf(
  contractId: string,
  companyId: string
): Promise<string> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, companyId },
    include: {
      company: true,
      signatures: { orderBy: { signedAt: "asc" } },
    },
  });
  if (!contract) {
    throw new Error("CONTRACT_NOT_FOUND_FOR_PDF");
  }

  const clientEmail = contract.clientEmail.trim().toLowerCase();
  const hasClientSignature = contract.signatures.some(
    (signature) => signature.signerEmail?.trim().toLowerCase() === clientEmail
  );
  const hasCompanySignature = contract.signatures.some(
    (signature) => signature.signerEmail?.trim().toLowerCase() !== clientEmail
  );
  const status = hasClientSignature && hasCompanySignature ? "SIGNED" : "PENDING_SIGNATURE";
  if (contract.status !== status) {
    await prisma.contract.update({
      where: { id: contract.id },
      data: { status },
    });
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: contract.company.userId },
    include: { plan: true },
  });
  const pdfFileName =
    contract.pdfStorageKey || `${contract.contractNumber}-${contract.id}.pdf`;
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
    hasWatermark: subscription?.plan.hasWatermark ?? true,
    signatures: contract.signatures.map((signature) => ({
      signerName: signature.signerName,
      signedAt: signature.signedAt.toISOString(),
      evidenceHash: signature.evidenceHash,
      signerEmail: signature.signerEmail,
      signatureImageData: signature.signatureImageData,
      method: signature.method,
    })),
  });

  if (contract.pdfStorageKey !== pdfFileName) {
    await prisma.contract.update({
      where: { id: contract.id },
      data: { pdfStorageKey: pdfFileName },
    });
  }

  return path.resolve(env.STORAGE_DIR, "pdfs", pdfFileName);
}

async function getContractScope(userId: string): Promise<{ companyId: string } | { userId: string }> {
  const access = await getCompanyAccess(userId);
  return access ? { companyId: access.company.id } : { userId };
}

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
  const scope = await getContractScope(req.auth!.userId);
  const search = typeof req.query.q === "string" ? req.query.q.trim() : "";
  const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "ALL";
  const sort = req.query.sort === "oldest" ? "asc" : "desc";

  const where: Record<string, unknown> = { ...scope };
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
    orderBy: { createdAt: sort },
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
  const companyAccess = await getCompanyAccess(userId);
  const billingUserId = companyAccess?.ownerId ?? userId;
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
    const signingInvite =
      existingByKey.status === "PENDING_SIGNATURE"
        ? await createSigningInvite(existingByKey)
        : null;

    res.status(200).json({
      deduplicated: true,
      contract: { ...existingByKey, amount: Number(existingByKey.amount) },
      signingInvite,
    });
    return;
  }

  // 2. Acquire Redis distributed lock to stop parallel double-submit races
  const lockKey = `contract_gen:${billingUserId}`;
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
        where: { userId: billingUserId },
        include: { plan: true },
      });

      if (!subscription || subscription.status !== "ACTIVE") {
        throw new Error("NO_ACTIVE_SUBSCRIPTION");
      }

      const usage = await tx.usagePeriod.upsert({
        where: { userId_periodKey: { userId: billingUserId, periodKey } },
        update: {},
        create: {
          userId: billingUserId,
          periodKey,
          contractsGenerated: 0,
          conversionsRun: 0,
          storageUsedBytes: BigInt(0),
        },
      });

      if (usage.contractsGenerated >= subscription.plan.maxContractsPerMonth) {
        throw new Error("QUOTA_EXCEEDED");
      }

      const contractQuotaClaimed = await incrementUsageBelowLimit(
        (args) => tx.usagePeriod.updateMany(args),
        usage.id,
        "contractsGenerated",
        subscription.plan.maxContractsPerMonth
      );
      if (!contractQuotaClaimed) {
        throw new Error("QUOTA_EXCEEDED");
      }

      let company = companyAccess
        ? await tx.company.findUnique({ where: { id: companyAccess.company.id } })
        : await tx.company.findUnique({ where: { userId } });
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
    });

    const updatedContract = await prisma.contract.update({
      where: { id: result.contract.id },
      data: { pdfStorageKey: pdfFileName },
    });

    if (result.plan.code !== "FREE") {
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
        where: { userId_periodKey: { userId: billingUserId, periodKey } },
        data: { storageUsedBytes: { increment: BigInt(pdfMeta.sizeBytes) } },
      });
    }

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

    const signingInvite = await createSigningInvite(updatedContract);

    res.status(201).json({
      deduplicated: false,
      contract: {
        ...updatedContract,
        amount: Number(updatedContract.amount),
      },
      signingInvite,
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
  const scope = await getContractScope(req.auth!.userId);
  const contract = await prisma.contract.findFirst({
    where: { id: String(req.params.id), ...scope },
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
  const scope = await getContractScope(req.auth!.userId);
  const contract = await prisma.contract.findFirst({
    where: { id: String(req.params.id), ...scope },
    select: { id: true, contractNumber: true, companyId: true },
  });

  if (!contract) {
    res.status(404).json({ error: "PDF_NOT_FOUND", message: "PDF no disponible." });
    return;
  }

  const fullPath = await regenerateContractPdf(contract.id, contract.companyId);

  res.removeHeader("X-Frame-Options");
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
  const scope = await getContractScope(userId);

  const contract = await prisma.contract.findFirst({
    where: { id: String(req.params.id), ...scope },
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
      signerEmail: null,
      method: parsed.data.method,
      signatureType: "SIMPLE_ELECTRONIC",
      signatureImageData: parsed.data.signatureImageData,
      evidenceHash,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      signedAt,
    },
  });

  await regenerateContractPdf(contract.id, contract.companyId);
  const updated = await prisma.contract.findUniqueOrThrow({
    where: { id: contract.id },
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

router.delete("/:id", requireAuth, async (req, res) => {
  const scope = await getContractScope(req.auth!.userId);
  const contract = await prisma.contract.findFirst({
    where: { id: String(req.params.id), ...scope },
  });

  if (!contract) {
    res.status(404).json({ error: "NOT_FOUND", message: "Contrato no encontrado." });
    return;
  }

  await prisma.contract.delete({ where: { id: contract.id } });
  if (contract.pdfStorageKey) {
    const fullPath = path.resolve(env.STORAGE_DIR, "pdfs", path.basename(contract.pdfStorageKey));
    fs.promises.unlink(fullPath).catch(() => {});
  }

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "CONTRACT_DELETED",
    resourceType: "Contract",
    resourceId: contract.id,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.json({ ok: true });
});

router.post("/:id/invite", requireAuth, async (req, res) => {
  const scope = await getContractScope(req.auth!.userId);
  const contract = await prisma.contract.findFirst({
    where: { id: String(req.params.id), ...scope },
  });

  if (!contract) {
    res.status(404).json({ error: "NOT_FOUND", message: "Contrato no encontrado." });
    return;
  }

  const signingInvite = await createSigningInvite(contract);

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "SIGNING_INVITE_CREATED",
    resourceType: "Contract",
    resourceId: contract.id,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.status(201).json({
    ...signingInvite,
  });
});

router.get("/invite/:token", async (req, res) => {
  const invite = await prisma.signingInvite.findUnique({
    where: { tokenHash: sha256(String(req.params.token)) },
    include: {
      contract: {
        include: { company: true, signatures: true },
      },
    },
  });

  if (!invite || !isSigningInviteValid(invite)) {
    res.status(404).json({
      error: "INVITE_INVALID",
      message: "El enlace de firma no es válido, ya fue utilizado o expiró.",
    });
    return;
  }

  res.json({
    invite: {
      signerName: invite.signerName,
      signerEmail: invite.signerEmail,
      expiresAt: invite.expiresAt,
    },
    contract: {
      id: invite.contract.id,
      contractNumber: invite.contract.contractNumber,
      title: invite.contract.title,
      clientName: invite.contract.clientName,
      amount: Number(invite.contract.amount),
      currency: invite.contract.currency,
      durationMonths: invite.contract.durationMonths,
      clausesJson: invite.contract.clausesJson,
      company: {
        businessName: invite.contract.company.businessName,
        ruc: invite.contract.company.ruc,
        primaryColor: invite.contract.company.primaryColor,
      },
    },
  });
});

router.post("/invite/:token/sign", async (req, res) => {
  const parsed = signContractSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos de firma inválidos.",
    });
    return;
  }

  const invite = await prisma.signingInvite.findUnique({
    where: { tokenHash: sha256(String(req.params.token)) },
    include: { contract: { include: { company: true } } },
  });

  const signedAt = new Date();
  if (!invite || !isSigningInviteValid(invite, signedAt)) {
    res.status(404).json({
      error: "INVITE_INVALID",
      message: "El enlace de firma expiró o ya fue utilizado.",
    });
    return;
  }

  const device = req.device!;
  const contract = invite.contract;
  const evidenceHash = sha256(
    JSON.stringify({
      contractId: contract.id,
      inviteId: invite.id,
      signerName: parsed.data.signerName,
      deviceId: device.id,
      ipAddress: device.ipAddress,
      signedAt: signedAt.toISOString(),
    })
  );

  const signature = await prisma.$transaction(async (tx) => {
    const claimedInvite = await tx.signingInvite.updateMany({
      where: {
        id: invite.id,
        usedAt: null,
        expiresAt: { gt: signedAt },
        createdAt: { gt: new Date(signedAt.getTime() - SIGNING_INVITE_TTL_MS) },
      },
      data: { usedAt: signedAt },
    });

    if (claimedInvite.count !== 1) {
      return null;
    }

    const sig = await tx.signatureRecord.create({
      data: {
        contractId: contract.id,
        userId: contract.userId,
        deviceId: device.id,
        signerName: parsed.data.signerName,
        signerDoc: parsed.data.signerDoc,
        signerEmail: invite.signerEmail,
        method: parsed.data.method,
        signatureType: "SIMPLE_ELECTRONIC",
        signatureImageData: parsed.data.signatureImageData,
        evidenceHash,
        ipAddress: device.ipAddress,
        userAgent: device.userAgent,
        signedAt,
      },
    });

    return sig;
  });

  if (!signature) {
    res.status(404).json({
      error: "INVITE_INVALID",
      message: "El enlace de firma expiró o ya fue utilizado.",
    });
    return;
  }

  await regenerateContractPdf(contract.id, contract.companyId);

  await recordAuditLog({
    userId: contract.userId,
    deviceId: device.id,
    action: "CONTRACT_SIGNED_VIA_INVITE",
    resourceType: "Contract",
    resourceId: contract.id,
    ipAddress: device.ipAddress,
    userAgent: device.userAgent,
    metadata: { evidenceHash, inviteId: invite.id },
  });

  res.json({ ok: true, evidenceHash, signedAt });
});

export default router;

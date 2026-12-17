import { Router } from "express";
import { z } from "zod";
import { sha256 } from "../lib/crypto";
import { prisma } from "../lib/prisma";
import { acquireLock, releaseLock } from "../lib/redis";
import { requireAuth } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";
import { currentPeriodKey } from "../services/session";

const router = Router();

const conversionSchema = z.object({
  tool: z.enum([
    "PDF_TO_WORD",
    "PDF_TO_EXCEL",
    "PDF_TO_PPT",
    "WORD_TO_PDF",
    "IMAGE_TO_PDF",
    "MERGE_PDF",
    "SPLIT_PDF",
    "COMPRESS_PDF",
    "PROTECT_PDF",
    "UNLOCK_PDF",
    "OCR_PDF",
  ]),
  inputFileName: z.string().trim().min(3).max(255),
  inputSizeBytes: z.coerce.number().int().min(1).max(50 * 1024 * 1024).default(102400),
});

router.get("/", requireAuth, async (req, res) => {
  const jobs = await prisma.conversionJob.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  res.json({
    jobs: jobs.map((j) => ({
      ...j,
      inputSizeBytes: Number(j.inputSizeBytes),
    })),
  });
});

router.post("/", requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const device = req.device!;
  const idempotencyKey =
    typeof req.headers["idempotency-key"] === "string"
      ? req.headers["idempotency-key"].trim()
      : "";

  if (!idempotencyKey || idempotencyKey.length < 8) {
    res.status(400).json({
      error: "IDEMPOTENCY_KEY_REQUIRED",
      message: "Se requiere clave de idempotencia.",
    });
    return;
  }

  const parsed = conversionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos inválidos",
    });
    return;
  }

  const existing = await prisma.conversionJob.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey } },
  });
  if (existing) {
    res.json({
      deduplicated: true,
      job: { ...existing, inputSizeBytes: Number(existing.inputSizeBytes) },
    });
    return;
  }

  const lockKey = `conv_gen:${userId}`;
  const acquired = await acquireLock(lockKey, 10);
  if (!acquired) {
    res.status(409).json({
      error: "CONVERSION_IN_PROGRESS",
      message: "Ya hay una conversión en proceso.",
    });
    return;
  }

  try {
    const periodKey = currentPeriodKey();
    const extMap: Record<string, string> = {
      PDF_TO_WORD: ".docx",
      PDF_TO_EXCEL: ".xlsx",
      PDF_TO_PPT: ".pptx",
      WORD_TO_PDF: ".pdf",
      IMAGE_TO_PDF: ".pdf",
      MERGE_PDF: "_unido.pdf",
      SPLIT_PDF: "_dividido.pdf",
      COMPRESS_PDF: "_comprimido.pdf",
      PROTECT_PDF: "_protegido.pdf",
      UNLOCK_PDF: "_desbloqueado.pdf",
      OCR_PDF: "_ocr.pdf",
    };

    const baseName = parsed.data.inputFileName.replace(/\.[^.]+$/, "");
    const outputFileName = `${baseName}${extMap[parsed.data.tool] || ".pdf"}`;

    const job = await prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.findUnique({
        where: { userId },
        include: { plan: true },
      });
      if (!sub || sub.status !== "ACTIVE") {
        throw new Error("NO_ACTIVE_SUBSCRIPTION");
      }

      const usage = await tx.usagePeriod.upsert({
        where: { userId_periodKey: { userId, periodKey } },
        update: {},
        create: { userId, periodKey },
      });

      if (usage.conversionsRun >= sub.plan.maxConversionsPerMonth) {
        throw new Error("QUOTA_EXCEEDED");
      }

      const createdJob = await tx.conversionJob.create({
        data: {
          userId,
          deviceId: device.id,
          tool: parsed.data.tool,
          status: "COMPLETED",
          inputFileName: parsed.data.inputFileName,
          outputFileName,
          inputSizeBytes: BigInt(parsed.data.inputSizeBytes),
          idempotencyKey,
          completedAt: new Date(),
        },
      });

      await tx.documentFile.create({
        data: {
          userId,
          deviceId: device.id,
          folder: "CONVERTED",
          fileName: outputFileName,
          mimeType: "application/octet-stream",
          sizeBytes: BigInt(parsed.data.inputSizeBytes),
          storageKey: `converted/${createdJob.id}-${outputFileName}`,
          sha256Hash: sha256(`${createdJob.id}:${outputFileName}`),
        },
      });

      await tx.usagePeriod.update({
        where: { id: usage.id },
        data: {
          conversionsRun: { increment: 1 },
          storageUsedBytes: { increment: BigInt(parsed.data.inputSizeBytes) },
        },
      });

      return createdJob;
    });

    await recordAuditLog({
      userId,
      deviceId: device.id,
      action: "CONVERSION_EXECUTED",
      resourceType: "ConversionJob",
      resourceId: job.id,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { tool: parsed.data.tool, outputFileName },
    });

    res.status(201).json({
      deduplicated: false,
      job: { ...job, inputSizeBytes: Number(job.inputSizeBytes) },
    });
  } catch (err) {
    if (err instanceof Error && err.message === "QUOTA_EXCEEDED") {
      res.status(403).json({
        error: "QUOTA_EXCEEDED",
        message: "Alcanzaste el límite de conversiones mensuales de tu plan.",
      });
      return;
    }
    throw err;
  } finally {
    await releaseLock(lockKey);
  }
});

export default router;

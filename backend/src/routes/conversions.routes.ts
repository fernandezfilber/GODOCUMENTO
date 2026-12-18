import fs from "fs";
import path from "path";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { ConversionToolType, processConversionFiles } from "../lib/converter";
import { randomToken, sha256 } from "../lib/crypto";
import { prisma } from "../lib/prisma";
import { acquireLock, releaseLock } from "../lib/redis";
import { requireAuth } from "../middleware/auth";
import { uploadMemory } from "../middleware/upload";
import { recordAuditLog } from "../services/audit";
import { currentPeriodKey } from "../services/session";
import { expireConversionFile } from "../services/temporaryFiles";
import { incrementUsageBelowLimit } from "../services/usageQuota";

const router = Router();

const conversionBodySchema = z.object({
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
  pageRange: z.string().max(60).optional(),
  protectPassword: z.string().max(64).optional(),
});

router.get("/", requireAuth, async (req, res) => {
  const jobs = await prisma.conversionJob.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  await Promise.all(jobs.map((job) => expireConversionFile(job)));
  const now = new Date();

  res.json({
    jobs: jobs.map((job) => ({
      ...job,
      outputStorageKey:
        job.expiresAt && job.expiresAt <= now ? null : job.outputStorageKey,
      inputSizeBytes: Number(job.inputSizeBytes),
      outputSizeBytes: Number(job.outputSizeBytes),
    })),
  });
});

router.post("/", requireAuth, uploadMemory.array("files", 10), async (req, res) => {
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

  const parsed = conversionBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Herramienta o parámetros inválidos.",
    });
    return;
  }

  const uploadedFiles = (req.files as Express.Multer.File[]) || [];
  if (uploadedFiles.length === 0) {
    res.status(400).json({
      error: "FILES_REQUIRED",
      message: "Debes adjuntar al menos un archivo válido para procesar.",
    });
    return;
  }

  const existing = await prisma.conversionJob.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey } },
  });
  if (existing) {
    res.json({
      deduplicated: true,
      job: {
        ...existing,
        inputSizeBytes: Number(existing.inputSizeBytes),
        outputSizeBytes: Number(existing.outputSizeBytes),
      },
    });
    return;
  }

  const lockKey = `conv_gen:${userId}`;
  const acquired = await acquireLock(lockKey, 20);
  if (!acquired) {
    res.status(409).json({
      error: "CONVERSION_IN_PROGRESS",
      message: "Ya hay una conversión en proceso. Espera un momento.",
    });
    return;
  }

  let uncommittedOutputKey: string | null = null;
  try {
    const periodKey = currentPeriodKey();
    const totalInputBytes = uploadedFiles.reduce((sum, f) => sum + f.size, 0);

    // Check quota before heavy processing
    const [sub, usage] = await Promise.all([
      prisma.subscription.findUnique({ where: { userId }, include: { plan: true } }),
      prisma.usagePeriod.upsert({
        where: { userId_periodKey: { userId, periodKey } },
        update: {},
        create: { userId, periodKey },
      }),
    ]);

    if (!sub || sub.status !== "ACTIVE") {
      res.status(403).json({ error: "NO_ACTIVE_SUBSCRIPTION", message: "Sin suscripción activa." });
      return;
    }

    if (usage.conversionsRun >= sub.plan.maxConversionsPerMonth) {
      res.status(403).json({
        error: "QUOTA_EXCEEDED",
        message: "Alcanzaste el límite de conversiones mensuales de tu plan.",
      });
      return;
    }
    const isFreePlan = sub.plan.code === "FREE";

    const tempJobId = randomToken(10);
    const processed = await processConversionFiles({
      jobId: tempJobId,
      tool: parsed.data.tool as ConversionToolType,
      files: uploadedFiles.map((f) => ({
        originalname: f.originalname,
        mimetype: f.mimetype,
        buffer: f.buffer,
      })),
      pageRange: parsed.data.pageRange,
      protectPassword: parsed.data.protectPassword,
    });
    uncommittedOutputKey = processed.storageKey;
    const freeDownloadExpiresAt = isFreePlan
      ? new Date(Date.now() + 24 * 60 * 60 * 1000)
      : null;

    const job = await prisma.$transaction(async (tx) => {
      const conversionQuotaClaimed = await incrementUsageBelowLimit(
        (args) => tx.usagePeriod.updateMany(args),
        usage.id,
        "conversionsRun",
        sub.plan.maxConversionsPerMonth
      );
      if (!conversionQuotaClaimed) {
        throw new Error("QUOTA_EXCEEDED");
      }

      const createdJob = await tx.conversionJob.create({
        data: {
          userId,
          deviceId: device.id,
          tool: parsed.data.tool,
          status: "COMPLETED",
          inputFileName: uploadedFiles.map((f) => f.originalname).join(", ").slice(0, 250),
          outputFileName: processed.outputFileName,
          outputStorageKey: processed.storageKey,
          outputMimeType: processed.mimeType,
          inputSizeBytes: BigInt(totalInputBytes),
          outputSizeBytes: BigInt(processed.sizeBytes),
          idempotencyKey,
          expiresAt: freeDownloadExpiresAt,
          completedAt: new Date(),
        },
      });

      if (!isFreePlan) {
        await tx.documentFile.create({
          data: {
            userId,
            deviceId: device.id,
            folder: "CONVERTED",
            fileName: processed.outputFileName,
            mimeType: processed.mimeType,
            sizeBytes: BigInt(processed.sizeBytes),
            storageKey: `converted/${processed.storageKey}`,
            sha256Hash: sha256(`${createdJob.id}:${processed.storageKey}`),
          },
        });
      }

      if (!isFreePlan) {
        await tx.usagePeriod.update({
          where: { id: usage.id },
          data: { storageUsedBytes: { increment: BigInt(processed.sizeBytes) } },
        });
      }

      return createdJob;
    });
    uncommittedOutputKey = null;

    await recordAuditLog({
      userId,
      deviceId: device.id,
      action: "CONVERSION_EXECUTED",
      resourceType: "ConversionJob",
      resourceId: job.id,
      ipAddress: device.ipAddress,
      userAgent: device.userAgent,
      metadata: { tool: parsed.data.tool, outputFileName: processed.outputFileName },
    });

    res.status(201).json({
      deduplicated: false,
      job: {
        ...job,
        inputSizeBytes: Number(job.inputSizeBytes),
        outputSizeBytes: Number(job.outputSizeBytes),
      },
    });
  } catch (err) {
    if (uncommittedOutputKey) {
      const outputPath = path.resolve(
        env.STORAGE_DIR,
        "converted",
        path.basename(uncommittedOutputKey)
      );
      try {
        await fs.promises.unlink(outputPath);
      } catch (cleanupError) {
        if (
          !(cleanupError instanceof Error && "code" in cleanupError && cleanupError.code === "ENOENT")
        ) {
          console.error("[Conversions] Failed to remove uncommitted output:", cleanupError);
          res.status(500).json({
            error: "CONVERSION_CLEANUP_FAILED",
            message: "No se pudo limpiar el archivo temporal de conversión.",
          });
          return;
        }
      }
    }

    if (err instanceof Error && err.message === "QUOTA_EXCEEDED") {
      res.status(403).json({
        error: "QUOTA_EXCEEDED",
        message: "Alcanzaste el límite de conversiones mensuales de tu plan.",
      });
      return;
    }

    const message = err instanceof Error ? err.message : "No se pudo procesar el archivo.";
    res.status(400).json({ error: "CONVERSION_FAILED", message });
  } finally {
    await releaseLock(lockKey);
  }
});

router.get("/:id/download", requireAuth, async (req, res) => {
  const job = await prisma.conversionJob.findFirst({
    where: { id: String(req.params.id), userId: req.auth!.userId },
  });

  if (!job) {
    res.status(404).json({ error: "NOT_FOUND", message: "Archivo convertido no disponible." });
    return;
  }

  if (job.expiresAt && job.expiresAt <= new Date()) {
    await expireConversionFile(job);
    res.status(410).json({
      error: "DOWNLOAD_EXPIRED",
      message: "El enlace de descarga gratuito expiró después de 24 horas.",
    });
    return;
  }

  if (!job.outputStorageKey) {
    res.status(404).json({ error: "NOT_FOUND", message: "Archivo convertido no disponible." });
    return;
  }

  const safeName = path.basename(job.outputStorageKey);
  const fullPath = path.resolve(env.STORAGE_DIR, "converted", safeName);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "FILE_MISSING", message: "Archivo no encontrado en disco." });
    return;
  }

  res.setHeader("Content-Type", job.outputMimeType || "application/octet-stream");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${job.outputFileName || safeName}"`
  );
  fs.createReadStream(fullPath).pipe(res);
});

export default router;

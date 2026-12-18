import fs from "fs";
import path from "path";
import { Router } from "express";
import { env } from "../config/env";
import { randomToken, sha256 } from "../lib/crypto";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { uploadMemory } from "../middleware/upload";
import { currentPeriodKey } from "../services/session";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    include: { plan: { select: { code: true } } },
  });
  if (!subscription || subscription.status !== "ACTIVE" || subscription.plan.code === "FREE") {
    res.json({
      storageUnavailable: true,
      counts: { CONTRACTS: 0, CONVERTED: 0, SIGNATURES: 0, OTHER: 0 },
      files: [],
    });
    return;
  }

  const folder = typeof req.query.folder === "string" ? req.query.folder.toUpperCase() : "ALL";
  const q = typeof req.query.q === "string" ? req.query.q.trim() : "";

  const where: Record<string, unknown> = { userId };
  if (["CONTRACTS", "CONVERTED", "SIGNATURES", "OTHER"].includes(folder)) {
    where.folder = folder;
  }
  if (q) {
    where.fileName = { contains: q };
  }

  const [files, grouped] = await Promise.all([
    prisma.documentFile.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 80,
    }),
    prisma.documentFile.groupBy({
      by: ["folder"],
      where: { userId },
      _count: { id: true },
    }),
  ]);

  const counts = {
    CONTRACTS: 0,
    CONVERTED: 0,
    SIGNATURES: 0,
    OTHER: 0,
  };
  for (const g of grouped) {
    counts[g.folder] = g._count.id;
  }

  res.json({
    counts,
    files: files.map((f) => ({
      ...f,
      sizeBytes: Number(f.sizeBytes),
    })),
  });
});

router.post("/upload", requireAuth, uploadMemory.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) {
    res.status(400).json({ error: "FILE_REQUIRED", message: "Selecciona un archivo para subir." });
    return;
  }

  const userId = req.auth!.userId;
  const subscription = await prisma.subscription.findUnique({
    where: { userId },
    include: { plan: { select: { code: true } } },
  });
  if (!subscription || subscription.status !== "ACTIVE" || subscription.plan.code === "FREE") {
    res.status(403).json({
      error: "STORAGE_UNAVAILABLE",
      message: "El plan Gratis no incluye biblioteca ni almacenamiento de archivos.",
    });
    return;
  }

  const folderRaw = typeof req.body.folder === "string" ? req.body.folder.toUpperCase() : "OTHER";
  const folder = ["CONTRACTS", "CONVERTED", "SIGNATURES", "OTHER"].includes(folderRaw)
    ? (folderRaw as "CONTRACTS" | "CONVERTED" | "SIGNATURES" | "OTHER")
    : "OTHER";

  const uploadsDir = path.resolve(env.STORAGE_DIR, "uploads");
  await fs.promises.mkdir(uploadsDir, { recursive: true });

  const safeOriginal = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
  const diskName = `${randomToken(8)}-${safeOriginal}`;
  await fs.promises.writeFile(path.join(uploadsDir, diskName), file.buffer);

  const periodKey = currentPeriodKey();
  const created = await prisma.$transaction(async (tx) => {
    const doc = await tx.documentFile.create({
      data: {
        userId,
        deviceId: req.device!.id,
        folder,
        fileName: file.originalname.slice(0, 255),
        mimeType: file.mimetype || "application/octet-stream",
        sizeBytes: BigInt(file.size),
        storageKey: `uploads/${diskName}`,
        sha256Hash: sha256(file.buffer.toString("base64")),
      },
    });

    await tx.usagePeriod.upsert({
      where: { userId_periodKey: { userId, periodKey } },
      update: { storageUsedBytes: { increment: BigInt(file.size) } },
      create: { userId, periodKey, storageUsedBytes: BigInt(file.size) },
    });

    return doc;
  });

  res.status(201).json({
    file: { ...created, sizeBytes: Number(created.sizeBytes) },
  });
});

router.get("/:id/download", requireAuth, async (req, res) => {
  const subscription = await prisma.subscription.findUnique({
    where: { userId: req.auth!.userId },
    include: { plan: { select: { maxStorageBytes: true } } },
  });
  if (
    !subscription ||
    subscription.status !== "ACTIVE" ||
    subscription.plan.maxStorageBytes <= BigInt(0)
  ) {
    res.status(403).json({
      error: "STORAGE_UNAVAILABLE",
      message: "El plan Gratis no incluye acceso a la biblioteca de archivos.",
    });
    return;
  }

  const file = await prisma.documentFile.findFirst({
    where: { id: String(req.params.id), userId: req.auth!.userId },
  });

  if (!file) {
    res.status(404).json({ error: "NOT_FOUND", message: "Archivo no encontrado." });
    return;
  }

  let fullPath = path.resolve(env.STORAGE_DIR, file.storageKey);
  if (!file.storageKey.includes("/") && !file.storageKey.includes("\\")) {
    fullPath = path.resolve(env.STORAGE_DIR, "pdfs", path.basename(file.storageKey));
  }

  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "FILE_MISSING", message: "Archivo no encontrado en disco." });
    return;
  }

  res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
  res.setHeader("Content-Disposition", `attachment; filename="${file.fileName}"`);
  fs.createReadStream(fullPath).pipe(res);
});

router.delete("/:id", requireAuth, async (req, res) => {
  const file = await prisma.documentFile.findFirst({
    where: { id: String(req.params.id), userId: req.auth!.userId },
  });

  if (!file) {
    res.status(404).json({ error: "NOT_FOUND", message: "Archivo no encontrado." });
    return;
  }

  await prisma.documentFile.delete({ where: { id: file.id } });
  const fullPath = file.storageKey.includes("/")
    ? path.resolve(env.STORAGE_DIR, file.storageKey)
    : path.resolve(env.STORAGE_DIR, "pdfs", path.basename(file.storageKey));
  fs.promises.unlink(fullPath).catch(() => {});

  res.json({ ok: true });
});

export default router;

import fs from "fs";
import path from "path";
import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env";
import { randomToken } from "../lib/crypto";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { uploadMemory } from "../middleware/upload";
import { recordAuditLog } from "../services/audit";
import { getCompanyAccess } from "../services/companyAccess";

const router = Router();

const companySchema = z.object({
  businessName: z.string().trim().min(2).max(200),
  tradeName: z.string().trim().max(200).optional().nullable(),
  ruc: z.string().trim().min(8).max(20),
  address: z.string().trim().max(255).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  primaryColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Color hexadecimal inválido")
    .default("#1D4ED8"),
  representativeName: z.string().trim().max(150).optional().nullable(),
  representativeDoc: z.string().trim().max(30).optional().nullable(),
  numberingPrefix: z
    .string()
    .trim()
    .min(2)
    .max(12)
    .regex(/^[A-Za-z0-9-]+$/, "Prefijo alfanumérico inválido")
    .default("GD"),
  city: z.string().trim().max(100).default("Lima"),
  currency: z.enum(["PEN", "USD"]).default("PEN"),
});

router.get("/", requireAuth, async (req, res) => {
  const access = await getCompanyAccess(req.auth!.userId);
  res.json({ company: access?.company ?? null });
});

router.put("/", requireAuth, async (req, res) => {
  const parsed = companySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos de empresa inválidos",
    });
    return;
  }

  const access = await getCompanyAccess(req.auth!.userId);
  const company = access
    ? await prisma.company.update({
        where: { id: access.company.id },
        data: parsed.data,
      })
    : await prisma.company.upsert({
        where: { userId: req.auth!.userId },
        update: parsed.data,
        create: {
          userId: req.auth!.userId,
          ...parsed.data,
        },
      });

  await recordAuditLog({
    userId: req.auth!.userId,
    deviceId: req.device!.id,
    action: "COMPANY_UPDATED",
    resourceType: "Company",
    resourceId: company.id,
    ipAddress: req.device!.ipAddress,
    userAgent: req.device!.userAgent,
  });

  res.json({ company });
});

router.post("/logo", requireAuth, uploadMemory.single("logo"), async (req, res) => {
  const file = req.file;
  if (!file || !["image/png", "image/jpeg", "image/jpg"].includes(file.mimetype)) {
    res.status(400).json({
      error: "INVALID_LOGO",
      message: "Sube una imagen JPG o PNG válida.",
    });
    return;
  }

  const access = await getCompanyAccess(req.auth!.userId);
  const subscription = access?.subscription;
  if (
    !access ||
    !subscription ||
    subscription.status !== "ACTIVE" ||
    subscription.plan.maxStorageBytes <= BigInt(0)
  ) {
    res.status(403).json({
      error: "STORAGE_UNAVAILABLE",
      message: "El plan Gratis no incluye almacenamiento para logos.",
    });
    return;
  }

  const logosDir = path.resolve(env.STORAGE_DIR, "logos");
  await fs.promises.mkdir(logosDir, { recursive: true });
  const ext = file.mimetype === "image/png" ? ".png" : ".jpg";
  const fileName = `${access.ownerId}-${randomToken(6)}${ext}`;
  await fs.promises.writeFile(path.join(logosDir, fileName), file.buffer);

  const company = await prisma.company.update({
    where: { id: access.company.id },
    data: { logoUrl: fileName },
  });

  res.json({ company, logoUrl: `/api/company/logo` });
});

router.get("/logo", requireAuth, async (req, res) => {
  const access = await getCompanyAccess(req.auth!.userId);
  const subscription = access?.subscription;
  if (
    !access ||
    !subscription ||
    subscription.status !== "ACTIVE" ||
    subscription.plan.maxStorageBytes <= BigInt(0)
  ) {
    res.status(403).json({
      error: "STORAGE_UNAVAILABLE",
      message: "El plan Gratis no incluye almacenamiento para logos.",
    });
    return;
  }

  if (!access?.company.logoUrl) {
    res.status(404).json({ error: "NO_LOGO" });
    return;
  }

  const fullPath = path.resolve(
    env.STORAGE_DIR,
    "logos",
    path.basename(access.company.logoUrl)
  );
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: "LOGO_MISSING" });
    return;
  }

  res.sendFile(fullPath);
});

export default router;

import { Router } from "express";
import { z } from "zod";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";
import { recordAuditLog } from "../services/audit";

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
  const company = await prisma.company.findUnique({
    where: { userId: req.auth!.userId },
  });
  res.json({ company });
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

  const company = await prisma.company.upsert({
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

export default router;

import { Router } from "express";
import { z } from "zod";
import { verifyAccessToken } from "../lib/jwt";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";

const router = Router();

const ticketSchema = z.object({
  email: z.string().trim().email("Correo inválido"),
  subject: z.string().trim().min(4, "Asunto muy corto").max(180),
  message: z.string().trim().min(10, "Describe tu consulta con más detalle").max(2000),
});

router.get("/tickets", requireAuth, async (req, res) => {
  const tickets = await prisma.supportTicket.findMany({
    where: { userId: req.auth!.userId },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  res.json({ tickets });
});

router.post("/tickets", async (req, res) => {
  const parsed = ticketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "VALIDATION_ERROR",
      message: parsed.error.issues[0]?.message || "Datos inválidos",
    });
    return;
  }

  let userId: string | null = null;
  const token = req.cookies?.gd_access as string | undefined;
  if (token) {
    try {
      const payload = verifyAccessToken(token);
      if (payload.deviceId === req.device?.id) {
        userId = payload.sub;
      }
    } catch {
      userId = null;
    }
  }

  const ticket = await prisma.supportTicket.create({
    data: {
      userId,
      email: parsed.data.email,
      subject: parsed.data.subject,
      message: parsed.data.message,
      status: "OPEN",
    },
  });

  res.status(201).json({ ticket });
});

export default router;

import { Router } from "express";
import { prisma } from "../lib/prisma";
import { requireAuth } from "../middleware/auth";

const router = Router();

router.get("/", requireAuth, async (req, res) => {
  const userId = req.auth!.userId;
  const folder = typeof req.query.folder === "string" ? req.query.folder.toUpperCase() : "ALL";

  const where: Record<string, unknown> = { userId };
  if (["CONTRACTS", "CONVERTED", "SIGNATURES", "OTHER"].includes(folder)) {
    where.folder = folder;
  }

  const [files, grouped] = await Promise.all([
    prisma.documentFile.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 60,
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

export default router;

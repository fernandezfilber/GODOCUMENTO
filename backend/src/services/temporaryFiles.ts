import fs from "fs";
import path from "path";
import { env } from "../config/env";
import { prisma } from "../lib/prisma";

interface ExpiringConversion {
  id: string;
  outputStorageKey: string | null;
  expiresAt: Date | null;
}

export async function expireConversionFile(job: ExpiringConversion): Promise<boolean> {
  if (!job.outputStorageKey || !job.expiresAt || job.expiresAt > new Date()) {
    return false;
  }

  const filePath = path.resolve(
    env.STORAGE_DIR,
    "converted",
    path.basename(job.outputStorageKey)
  );
  try {
    await fs.promises.unlink(filePath);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }

  await prisma.conversionJob.updateMany({
    where: {
      id: job.id,
      outputStorageKey: job.outputStorageKey,
      expiresAt: { lte: new Date() },
    },
    data: { outputStorageKey: null },
  });
  return true;
}

export async function cleanupExpiredConversionFiles(): Promise<void> {
  const jobs = await prisma.conversionJob.findMany({
    where: {
      expiresAt: { lte: new Date() },
      outputStorageKey: { not: null },
    },
    select: { id: true, outputStorageKey: true, expiresAt: true },
    take: 100,
  });

  for (const job of jobs) {
    await expireConversionFile(job);
  }
}

export function startTemporaryFileCleanup(): void {
  const cleanup = () => {
    void cleanupExpiredConversionFiles().catch((error: unknown) => {
      console.error("[TemporaryFiles] Failed to remove expired conversions:", error);
    });
  };

  cleanup();
  const timer = setInterval(cleanup, 10 * 60 * 1000);
  timer.unref();
}

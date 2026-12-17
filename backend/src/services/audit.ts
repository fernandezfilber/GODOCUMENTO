import { prisma } from "../lib/prisma";

interface AuditInput {
  userId?: string | null;
  deviceId?: string | null;
  action: string;
  resourceType?: string;
  resourceId?: string;
  ipAddress: string;
  userAgent: string;
  metadata?: Record<string, unknown>;
}

export async function recordAuditLog(input: AuditInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        deviceId: input.deviceId ?? null,
        action: input.action,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
        ipAddress: input.ipAddress.slice(0, 64),
        userAgent: input.userAgent.slice(0, 512),
        metadataJson: input.metadata ? (input.metadata as object) : undefined,
      },
    });
  } catch (err) {
    console.error("[AuditLog] Failed to persist audit entry:", err);
  }
}

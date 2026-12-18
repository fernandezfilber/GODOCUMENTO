export type UsageQuotaField = "contractsGenerated" | "conversionsRun";

export interface UsageQuotaUpdateArgs {
  where: {
    id: string;
    contractsGenerated?: { lt: number };
    conversionsRun?: { lt: number };
  };
  data: {
    contractsGenerated?: { increment: number };
    conversionsRun?: { increment: number };
  };
}

type UsagePeriodUpdater = (args: UsageQuotaUpdateArgs) => Promise<{ count: number }>;

export async function incrementUsageBelowLimit(
  updateMany: UsagePeriodUpdater,
  usageId: string,
  field: UsageQuotaField,
  limit: number
): Promise<boolean> {
  const result = await updateMany({
    where: { id: usageId, [field]: { lt: limit } },
    data: { [field]: { increment: 1 } },
  });
  return result.count === 1;
}

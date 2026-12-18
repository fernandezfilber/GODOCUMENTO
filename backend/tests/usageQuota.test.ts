import { describe, expect, it } from "vitest";
import {
  incrementUsageBelowLimit,
  UsageQuotaField,
  UsageQuotaUpdateArgs,
} from "../src/services/usageQuota";

function createAtomicUsageUpdater(
  usage: Record<UsageQuotaField, number>
): (args: UsageQuotaUpdateArgs) => Promise<{ count: number }> {
  return async ({ where, data }) => {
    const field = data.contractsGenerated ? "contractsGenerated" : "conversionsRun";
    const limit = where[field]?.lt;
    if (limit === undefined || usage[field] >= limit) return { count: 0 };
    usage[field] += data[field]?.increment ?? 0;
    return { count: 1 };
  };
}

describe("monthly usage quota claims", () => {
  it.each([
    ["contractsGenerated", 2],
    ["conversionsRun", 3],
  ] as const)("caps %s at %i monthly claims", async (field, limit) => {
    const usage = {
      contractsGenerated: field === "contractsGenerated" ? limit - 1 : 0,
      conversionsRun: field === "conversionsRun" ? limit - 1 : 0,
    };
    const updateMany = createAtomicUsageUpdater(usage);

    const claims = await Promise.all([
      incrementUsageBelowLimit(updateMany, "period-1", field, limit),
      incrementUsageBelowLimit(updateMany, "period-1", field, limit),
    ]);

    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(usage[field]).toBe(limit);
  });

  it("rejects a claim once the stored usage has reached the limit", async () => {
    const updateMany = createAtomicUsageUpdater({
      contractsGenerated: 2,
      conversionsRun: 3,
    });

    await expect(
      incrementUsageBelowLimit(updateMany, "period-1", "conversionsRun", 3)
    ).resolves.toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { hasActiveEnterprisePlan } from "../src/services/companyAccess";

const activeEnterprise = {
  status: "ACTIVE",
  currentPeriodEnd: new Date(Date.now() + 60_000),
  plan: { code: "ENTERPRISE" },
};

describe("Enterprise team access", () => {
  it("allows an active Enterprise subscription", () => {
    expect(hasActiveEnterprisePlan(activeEnterprise)).toBe(true);
  });

  it("rejects other plans, inactive subscriptions, and expired periods", () => {
    expect(
      hasActiveEnterprisePlan({
        ...activeEnterprise,
        plan: { code: "PRO" },
      })
    ).toBe(false);
    expect(
      hasActiveEnterprisePlan({
        ...activeEnterprise,
        status: "CANCELED",
      })
    ).toBe(false);
    expect(
      hasActiveEnterprisePlan({
        ...activeEnterprise,
        currentPeriodEnd: new Date(Date.now() - 60_000),
      })
    ).toBe(false);
    expect(hasActiveEnterprisePlan(null)).toBe(false);
  });
});

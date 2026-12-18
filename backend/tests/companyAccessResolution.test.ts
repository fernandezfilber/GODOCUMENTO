import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMock = vi.hoisted(() => ({
  companyFindUnique: vi.fn(),
  subscriptionFindUnique: vi.fn(),
  membershipFindUnique: vi.fn(),
}));

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    company: { findUnique: prismaMock.companyFindUnique },
    subscription: { findUnique: prismaMock.subscriptionFindUnique },
    companyTeamMember: { findUnique: prismaMock.membershipFindUnique },
  },
}));

import { getCompanyAccess } from "../src/services/companyAccess";

describe("team company access resolution", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses the active Enterprise team even when a member has a personal company", async () => {
    const personalCompany = {
      id: "personal-company",
      userId: "member-user",
      user: { id: "member-user", email: "member@example.com", fullName: "Member" },
      teamMembers: [],
    };
    const teamCompany = {
      id: "team-company",
      userId: "owner-user",
      user: { id: "owner-user", email: "owner@example.com", fullName: "Owner" },
      teamMembers: [],
    };
    prismaMock.companyFindUnique.mockResolvedValue(personalCompany);
    prismaMock.subscriptionFindUnique
      .mockResolvedValueOnce({
        status: "ACTIVE",
        currentPeriodEnd: new Date(Date.now() + 60_000),
        plan: { code: "FREE" },
      })
      .mockResolvedValueOnce({
        status: "ACTIVE",
        currentPeriodEnd: new Date(Date.now() + 60_000),
        plan: { code: "ENTERPRISE" },
      });
    prismaMock.membershipFindUnique.mockResolvedValue({
      acceptedAt: new Date(),
      company: teamCompany,
    });

    const access = await getCompanyAccess("member-user");

    expect(access?.role).toBe("MEMBER");
    expect(access?.company.id).toBe("team-company");
    expect(access?.ownerId).toBe("owner-user");
  });
});

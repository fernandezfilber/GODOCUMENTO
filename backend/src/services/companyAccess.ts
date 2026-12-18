import { prisma } from "../lib/prisma";

interface SubscriptionWithPlan {
  status: string;
  currentPeriodEnd: Date;
  plan: { code: string };
}

export async function getCompanyAccess(userId: string) {
  const ownedCompany = await prisma.company.findUnique({
    where: { userId },
    include: {
      user: { select: { id: true, email: true, fullName: true } },
      teamMembers: {
        where: { acceptedAt: { not: null } },
        select: { id: true, email: true, acceptedAt: true },
      },
    },
  });
  const ownedSubscription = await prisma.subscription.findUnique({
    where: { userId },
    include: { plan: true },
  });

  if (ownedCompany && hasActiveEnterprisePlan(ownedSubscription)) {
    return {
      company: ownedCompany,
      ownerId: userId,
      role: "OWNER" as const,
      subscription: ownedSubscription,
    };
  }

  const membership = await prisma.companyTeamMember.findUnique({
    where: { userId },
    include: {
      company: {
        include: {
          user: { select: { id: true, email: true, fullName: true } },
          teamMembers: {
            where: { acceptedAt: { not: null } },
            select: { id: true, email: true, acceptedAt: true },
          },
        },
      },
    },
  });

  if (!membership || !membership.acceptedAt) {
    return ownedCompany
      ? {
          company: ownedCompany,
          ownerId: userId,
          role: "OWNER" as const,
          subscription: ownedSubscription,
        }
      : null;
  }

  const subscription = await prisma.subscription.findUnique({
    where: { userId: membership.company.userId },
    include: { plan: true },
  });
  if (
    !subscription ||
    subscription.status !== "ACTIVE" ||
    subscription.plan.code !== "ENTERPRISE" ||
    subscription.currentPeriodEnd <= new Date()
  ) {
    return ownedCompany
      ? {
          company: ownedCompany,
          ownerId: userId,
          role: "OWNER" as const,
          subscription: ownedSubscription,
        }
      : null;
  }

  return {
    company: membership.company,
    ownerId: membership.company.userId,
    role: "MEMBER" as const,
    subscription,
  };
}

export function hasActiveEnterprisePlan(
  subscription: SubscriptionWithPlan | null
): boolean {
  return Boolean(
    subscription &&
      subscription.status === "ACTIVE" &&
      subscription.plan.code === "ENTERPRISE" &&
      subscription.currentPeriodEnd > new Date()
  );
}

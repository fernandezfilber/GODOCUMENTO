"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string | null;
  googleVerified: boolean;
  googleEmail?: string | null;
  role: "USER" | "ADMIN";
}

export interface PlanInfo {
  code: string;
  name: string;
  pricePen: number;
  maxContractsPerMonth: number;
  maxConversionsPerMonth: number;
  maxStorageBytes: number;
  hasWatermark: boolean;
}

export interface UsageInfo {
  periodKey: string;
  contractsGenerated: number;
  conversionsRun: number;
  storageUsedBytes: number;
}

export interface CompanyInfo {
  id: string;
  businessName: string;
  tradeName?: string | null;
  ruc: string;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  primaryColor: string;
  representativeName?: string | null;
  numberingPrefix: string;
  city: string;
  currency: string;
}

export interface DeviceInfo {
  id: string;
  label: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  plan: PlanInfo | null;
  contractPlan: PlanInfo | null;
  companyPlan: { code: string; maxStorageBytes: number } | null;
  companyRole: "OWNER" | "MEMBER" | null;
  canManageTeam: boolean;
  usage: UsageInfo | null;
  company: CompanyInfo | null;
  currentDevice: DeviceInfo | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  backendReachable: boolean;
  refreshSession: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  plan: null,
  contractPlan: null,
  companyPlan: null,
  companyRole: null,
  canManageTeam: false,
  usage: null,
  company: null,
  currentDevice: null,
  isLoading: true,
  isAuthenticated: false,
  backendReachable: true,
  refreshSession: async () => {},
  logout: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [plan, setPlan] = useState<PlanInfo | null>(null);
  const [contractPlan, setContractPlan] = useState<PlanInfo | null>(null);
  const [companyPlan, setCompanyPlan] = useState<{
    code: string;
    maxStorageBytes: number;
  } | null>(null);
  const [companyRole, setCompanyRole] = useState<"OWNER" | "MEMBER" | null>(null);
  const [canManageTeam, setCanManageTeam] = useState(false);
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [company, setCompany] = useState<CompanyInfo | null>(null);
  const [currentDevice, setCurrentDevice] = useState<DeviceInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [backendReachable, setBackendReachable] = useState(true);

  const refreshSession = useCallback(async () => {
    setIsLoading(true);
    try {
      const deviceRes = await apiFetch<{ device: DeviceInfo }>("/auth/device-status");
      setCurrentDevice(deviceRes.device);
      setBackendReachable(true);

      const meRes = await apiFetch<{
        user: AuthUser;
        plan: PlanInfo | null;
        contractPlan: PlanInfo | null;
        companyPlan: { code: string; maxStorageBytes: number } | null;
        companyRole: "OWNER" | "MEMBER" | null;
        canManageTeam: boolean;
        usage: UsageInfo;
        company: CompanyInfo | null;
        currentDevice: DeviceInfo;
      }>("/auth/me");

      setUser(meRes.user);
      setPlan(meRes.plan);
      setContractPlan(meRes.contractPlan);
      setCompanyPlan(meRes.companyPlan);
      setCompanyRole(meRes.companyRole);
      setCanManageTeam(meRes.canManageTeam);
      setUsage(meRes.usage);
      setCompany(meRes.company);
      setCurrentDevice(meRes.currentDevice);
    } catch (err) {
      setUser(null);
      setPlan(null);
      setContractPlan(null);
      setCompanyPlan(null);
      setCompanyRole(null);
      setCanManageTeam(false);
      setUsage(null);
      setCompany(null);
      if (err instanceof TypeError) {
        setBackendReachable(false);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } finally {
      setUser(null);
      setPlan(null);
      setContractPlan(null);
      setCompanyPlan(null);
      setCompanyRole(null);
      setCanManageTeam(false);
      setUsage(null);
      setCompany(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        plan,
        contractPlan,
        companyPlan,
        companyRole,
        canManageTeam,
        usage,
        company,
        currentDevice,
        isLoading,
        isAuthenticated: Boolean(user),
        backendReachable,
        refreshSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

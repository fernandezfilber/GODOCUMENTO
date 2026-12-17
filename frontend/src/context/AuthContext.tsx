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
        usage: UsageInfo;
        company: CompanyInfo | null;
        currentDevice: DeviceInfo;
      }>("/auth/me");

      setUser(meRes.user);
      setPlan(meRes.plan);
      setUsage(meRes.usage);
      setCompany(meRes.company);
      setCurrentDevice(meRes.currentDevice);
    } catch (err) {
      setUser(null);
      setPlan(null);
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
      setUsage(null);
      setCompany(null);
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        plan,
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

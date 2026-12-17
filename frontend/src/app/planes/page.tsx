"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Crown } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";

interface PlanCatalogItem {
  id: string;
  code: string;
  name: string;
  pricePen: number;
  maxContractsPerMonth: number;
  maxConversionsPerMonth: number;
  maxStorageBytes: number;
  hasWatermark: boolean;
  customBranding: boolean;
  isPopular: boolean;
}

const FALLBACK_PLANS: PlanCatalogItem[] = [
  {
    id: "1",
    code: "FREE",
    name: "Gratis",
    pricePen: 0,
    maxContractsPerMonth: 3,
    maxConversionsPerMonth: 5,
    maxStorageBytes: 100 * 1024 * 1024,
    hasWatermark: true,
    customBranding: false,
    isPopular: false,
  },
  {
    id: "2",
    code: "PERSONAL",
    name: "Personal",
    pricePen: 19.9,
    maxContractsPerMonth: 30,
    maxConversionsPerMonth: 50,
    maxStorageBytes: 2 * 1024 * 1024 * 1024,
    hasWatermark: false,
    customBranding: false,
    isPopular: false,
  },
  {
    id: "3",
    code: "PRO",
    name: "Profesional",
    pricePen: 39.9,
    maxContractsPerMonth: 150,
    maxConversionsPerMonth: 200,
    maxStorageBytes: 10 * 1024 * 1024 * 1024,
    hasWatermark: false,
    customBranding: true,
    isPopular: true,
  },
  {
    id: "4",
    code: "ENTERPRISE",
    name: "Empresa",
    pricePen: 79.9,
    maxContractsPerMonth: 1000,
    maxConversionsPerMonth: 1000,
    maxStorageBytes: 50 * 1024 * 1024 * 1024,
    hasWatermark: false,
    customBranding: true,
    isPopular: false,
  },
];

export default function PlansPage() {
  const router = useRouter();
  const { plan: activePlan, isAuthenticated, refreshSession } = useAuth();
  const [plans, setPlans] = useState<PlanCatalogItem[]>(FALLBACK_PLANS);
  const [message, setMessage] = useState<string | null>(null);
  const [switching, setSwitching] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ plans: PlanCatalogItem[] }>("/plans")
      .then((res) => {
        if (res.plans.length > 0) setPlans(res.plans);
      })
      .catch(() => {});
  }, []);

  const handleSelectPlan = async (planCode: string) => {
    if (!isAuthenticated) {
      router.push("/login");
      return;
    }
    setSwitching(planCode);
    setMessage(null);
    try {
      const res = await apiFetch<{ plan: PlanCatalogItem }>("/plans/select", {
        method: "POST",
        body: JSON.stringify({ planCode }),
      });
      await refreshSession();
      setMessage(`Plan actualizado a ${res.plan.name}.`);
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "No se pudo cambiar de plan.");
    } finally {
      setSwitching(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Planes Premium</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Comienza gratis y amplía contratos, conversiones y almacenamiento cuando lo necesites
        </p>
      </div>

      {message && (
        <div className="rounded-2xl bg-brand-50 px-4 py-3 text-sm font-semibold text-brand-800">
          {message}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => {
          const isCurrent = activePlan?.code === p.code;
          const storageLabel =
            p.maxStorageBytes >= 1024 * 1024 * 1024
              ? `${Math.round(p.maxStorageBytes / (1024 * 1024 * 1024))} GB`
              : `${Math.round(p.maxStorageBytes / (1024 * 1024))} MB`;

          return (
            <div
              key={p.code}
              className={`relative flex flex-col justify-between rounded-3xl border bg-white p-5 shadow-sm ${
                p.isPopular ? "border-amber-400 ring-2 ring-amber-100" : "border-slate-200"
              }`}
            >
              {p.isPopular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-amber-400 px-3 py-0.5 text-[11px] font-extrabold text-slate-900">
                  <Crown className="h-3 w-3" /> Más Popular
                </span>
              )}

              <div className="space-y-4">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{p.name}</h2>
                  <p className="mt-2 text-2xl font-extrabold text-brand-700">
                    S/ {p.pricePen.toFixed(2)}
                    <span className="text-xs font-medium text-slate-500"> / mes</span>
                  </p>
                </div>

                <ul className="space-y-2 text-xs text-slate-700">
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {p.maxContractsPerMonth} contratos/mes
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {p.maxConversionsPerMonth} conversiones
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {storageLabel} almacenamiento
                  </li>
                  <li className="flex items-center gap-2">
                    <Check className="h-4 w-4 text-emerald-600" />
                    {p.hasWatermark ? "Con marca de agua" : "Sin marca de agua"}
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={isCurrent || switching === p.code}
                onClick={() => handleSelectPlan(p.code)}
                className={`mt-5 w-full rounded-2xl py-3 text-sm font-bold transition ${
                  isCurrent
                    ? "bg-emerald-50 text-emerald-700 cursor-default"
                    : p.isPopular
                    ? "bg-brand-700 text-white hover:bg-brand-800"
                    : "border border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100"
                }`}
              >
                {isCurrent
                  ? "Plan actual"
                  : switching === p.code
                  ? "Activando..."
                  : "Seleccionar"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

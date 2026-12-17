"use client";

import React, { useEffect, useState } from "react";
import { Activity, CheckCircle2, FileText, HardDrive, RefreshCw } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

interface StatsPayload {
  summary: {
    totalContracts: number;
    signedContracts: number;
    pendingContracts: number;
    totalConversions: number;
    storageUsedBytes: number;
  };
  weeklySeries: Array<{ label: string; contracts: number; signed: number }>;
  recentActivity: Array<{ id: string; action: string; createdAt: string }>;
}

export default function StatisticsPage() {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState<StatsPayload | null>(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    apiFetch<StatsPayload>("/plans/stats")
      .then(setData)
      .catch(() => {});
  }, [isAuthenticated]);

  const maxBar = Math.max(
    1,
    ...(data?.weeklySeries.map((s) => Math.max(s.contracts, s.signed)) || [1])
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Estadísticas</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Consumo mensual, documentos firmados y registro de actividad de seguridad
        </p>
      </div>

      <AuthGate>
        <div className="grid grid-cols-2 gap-3.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <FileText className="h-5 w-5 text-brand-700" />
            <p className="mt-2 text-2xl font-extrabold">{data?.summary.totalContracts ?? 0}</p>
            <p className="text-xs font-semibold text-slate-500">Contratos</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <p className="mt-2 text-2xl font-extrabold">{data?.summary.signedContracts ?? 0}</p>
            <p className="text-xs font-semibold text-slate-500">Firmados</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <RefreshCw className="h-5 w-5 text-sky-600" />
            <p className="mt-2 text-2xl font-extrabold">{data?.summary.totalConversions ?? 0}</p>
            <p className="text-xs font-semibold text-slate-500">Conversiones</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <HardDrive className="h-5 w-5 text-amber-600" />
            <p className="mt-2 text-2xl font-extrabold">
              {((data?.summary.storageUsedBytes ?? 0) / (1024 * 1024)).toFixed(1)} MB
            </p>
            <p className="text-xs font-semibold text-slate-500">Almacenamiento</p>
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Actividad semanal</h2>
          <div className="grid grid-cols-4 gap-3 items-end h-40 pt-4">
            {(data?.weeklySeries || [
              { label: "Sem 1", contracts: 0, signed: 0 },
              { label: "Sem 2", contracts: 0, signed: 0 },
              { label: "Sem 3", contracts: 0, signed: 0 },
              { label: "Sem 4", contracts: 0, signed: 0 },
            ]).map((bar) => (
              <div key={bar.label} className="flex flex-col items-center gap-2 h-full justify-end">
                <div className="flex items-end gap-1.5 h-28">
                  <div
                    className="w-4 rounded-t-lg bg-brand-600 transition-all"
                    style={{ height: `${Math.max(10, (bar.contracts / maxBar) * 100)}%` }}
                    title={`Contratos: ${bar.contracts}`}
                  />
                  <div
                    className="w-4 rounded-t-lg bg-emerald-500 transition-all"
                    style={{ height: `${Math.max(10, (bar.signed / maxBar) * 100)}%` }}
                    title={`Firmados: ${bar.signed}`}
                  />
                </div>
                <span className="text-xs font-semibold text-slate-500">{bar.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-brand-700" />
            <h2 className="text-sm font-bold text-slate-900">Registro reciente de seguridad y uso</h2>
          </div>
          {data?.recentActivity.length ? (
            <div className="space-y-2">
              {data.recentActivity.map((ev) => (
                <div
                  key={ev.id}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs"
                >
                  <span className="font-bold text-slate-800">{ev.action}</span>
                  <span className="text-slate-500">
                    {new Date(ev.createdAt).toLocaleString("es-PE")}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">Sin eventos recientes.</p>
          )}
        </div>
      </AuthGate>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Filter,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

interface ContractItem {
  id: string;
  contractNumber: string;
  title: string;
  clientName: string;
  serviceType: string;
  amount: number;
  currency: string;
  status: "DRAFT" | "PENDING_SIGNATURE" | "SIGNED" | "EXPIRED" | "ARCHIVED";
  createdAt: string;
}

const STATUS_BADGES: Record<string, { label: string; cls: string }> = {
  SIGNED: { label: "Firmado", cls: "bg-emerald-50 text-emerald-700" },
  PENDING_SIGNATURE: { label: "Pendiente", cls: "bg-amber-50 text-amber-700" },
  DRAFT: { label: "Borrador", cls: "bg-slate-100 text-slate-600" },
  EXPIRED: { label: "Vencido", cls: "bg-red-50 text-red-700" },
  ARCHIVED: { label: "Archivado", cls: "bg-slate-100 text-slate-500" },
};

export default function ContractsPage() {
  const { isAuthenticated, companyRole } = useAuth();
  const [contracts, setContracts] = useState<ContractItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (statusFilter !== "ALL") params.set("status", statusFilter);
    params.set("sort", sortOrder);

    apiFetch<{ contracts: ContractItem[] }>(`/contracts?${params.toString()}`)
      .then((res) => setContracts(res.contracts))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [isAuthenticated, search, statusFilter, sortOrder]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            {companyRole === "MEMBER" ? "Contratos del equipo" : "Mis Contratos"}
          </h1>
          <p className="text-xs sm:text-sm text-slate-500">
            Consulta, previsualiza o envía contratos para firma
          </p>
        </div>
        <Link href="/contratos/nuevo" className="btn-primary py-2.5 px-4 text-sm shrink-0">
          <FilePlus2 className="h-4 w-4" />
          Nuevo
        </Link>
      </div>

      <AuthGate
        title="Accede a tu biblioteca de contratos"
        description="Inicia sesión o regístrate para ver tus contratos guardados y generar nuevos documentos."
      >
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
              <input
                type="search"
                placeholder="Buscar contrato, número o cliente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="input-field pl-11 py-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              className="btn-secondary px-4 py-3 text-sm"
              aria-label="Mostrar filtros"
            >
              <SlidersHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Filtros</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {[
                { key: "ALL", label: "Todos" },
                { key: "SIGNED", label: "Firmados" },
                { key: "PENDING_SIGNATURE", label: "Pendientes" },
                { key: "DRAFT", label: "Borradores" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setStatusFilter(opt.key)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    statusFilter === opt.key
                      ? "bg-brand-700 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {(showFilters || true) && (
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700"
                aria-label="Ordenar contratos"
              >
                <option value="newest">Recientes</option>
                <option value="oldest">Más antiguos</option>
              </select>
            )}
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">Cargando contratos...</div>
        ) : contracts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
            <Filter className="mx-auto h-8 w-8 text-slate-400" />
            <p className="font-bold text-slate-800">Aún no tienes contratos registrados</p>
            <p className="text-sm text-slate-500">
              Crea tu primer contrato profesional en 3 pasos sencillos.
            </p>
            <Link href="/contratos/nuevo" className="btn-primary inline-flex text-sm">
              <FilePlus2 className="h-4 w-4" />
              Crear primer contrato
            </Link>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {contracts.map((c) => {
              const badge = STATUS_BADGES[c.status] || STATUS_BADGES.DRAFT;
              return (
                <Link
                  key={c.id}
                  href={`/contratos/${c.id}`}
                  className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-brand-300"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-slate-900">
                        {c.contractNumber}
                      </p>
                      <p className="truncate text-sm font-semibold text-slate-700">
                        {c.clientName}
                      </p>
                      <p className="truncate text-xs text-slate-500 mt-0.5">{c.title}</p>
                      <div className="mt-2 flex items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}
                        >
                          {c.status === "SIGNED" ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Clock className="h-3 w-3" />
                          )}
                          {badge.label}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {new Date(c.createdAt).toLocaleDateString("es-PE")}
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-bold text-brand-700 shrink-0">
                    {c.currency} {c.amount.toFixed(2)}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </AuthGate>
    </div>
  );
}

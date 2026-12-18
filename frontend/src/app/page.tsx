"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Building2,
  CheckCircle2,
  Crown,
  FilePlus2,
  FileText,
  FolderOpen,
  HardDrive,
  HelpCircle,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wrench,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";

interface StatsSummary {
  totalContracts: number;
  signedContracts: number;
  pendingContracts: number;
  totalConversions: number;
  storageUsedBytes: number;
}

export default function HomePage() {
  const {
    user,
    plan,
    contractPlan,
    companyRole,
    usage,
    isAuthenticated,
    currentDevice,
  } = useAuth();
  const effectiveContractPlan = companyRole === "MEMBER" ? contractPlan : plan;
  const [stats, setStats] = useState<StatsSummary | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setStats(null);
      return;
    }
    apiFetch<{ summary: StatsSummary }>("/plans/stats")
      .then((res) => setStats(res.summary))
      .catch(() => {});
  }, [isAuthenticated]);

  const storageMb = (
    (stats?.storageUsedBytes ?? usage?.storageUsedBytes ?? 0) /
    (1024 * 1024)
  ).toFixed(1);

  return (
    <div className="space-y-6">
      {/* Blue Hero Greeting Card matching prototype */}
      <section className="rounded-3xl bg-gradient-to-r from-brand-700 to-brand-600 p-6 text-white shadow-md">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-100">
              Centro de documentos · goDocumento
            </p>
            <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">
              {isAuthenticated && user
                ? `Hola, ${user.fullName.split(" ")[0]}`
                : "Crea y firma contratos online en Perú"}
            </h1>
            <p className="mt-1 text-sm text-brand-100">
              {isAuthenticated
                ? `Plan ${companyRole === "MEMBER" ? "Empresa (equipo)" : effectiveContractPlan?.name || "Gratis"} · ${usage?.contractsGenerated ?? 0}/${
                    effectiveContractPlan?.maxContractsPerMonth ?? 2
                  } contratos usados este mes`
                : "Crea, firma, organiza y convierte documentos desde tu móvil o PC"}
            </p>
          </div>

          {!isAuthenticated ? (
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-2xl bg-white px-5 py-3 text-sm font-bold text-brand-700 shadow-sm hover:bg-brand-50"
              >
                <ShieldCheck className="h-4 w-4" />
                Iniciar sesión
              </Link>
              <Link
                href="/registro"
                className="inline-flex items-center gap-2 rounded-2xl bg-brand-800/70 px-5 py-3 text-sm font-bold text-white hover:bg-brand-800"
              >
                Crear cuenta
              </Link>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-2xl bg-white/15 px-4 py-2 text-xs font-semibold backdrop-blur">
              <ShieldCheck className="h-4 w-4 text-emerald-300" />
              {currentDevice ? `Dispositivo seguro: ${currentDevice.label}` : "Sesión protegida"}
            </div>
          )}
        </div>
      </section>

      {!isAuthenticated && (
        <section className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <Lock className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-bold">Acceso protegido por registro y dispositivo</p>
            <p className="text-xs sm:text-sm text-amber-800 mt-0.5">
              Para generar contratos o convertir archivos PDF primero debes iniciar sesión o crear una
              cuenta verificada.
            </p>
          </div>
        </section>
      )}

      {/* 4 Summary Cards matching prototype */}
      <section className="grid grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <FileText className="h-5 w-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">
            {isAuthenticated ? stats?.totalContracts ?? usage?.contractsGenerated ?? 0 : "—"}
          </p>
          <p className="text-xs font-semibold text-slate-500">Contratos</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">
            {isAuthenticated ? stats?.signedContracts ?? 0 : "—"}
          </p>
          <p className="text-xs font-semibold text-slate-500">Firmados</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <RefreshCw className="h-5 w-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">
            {isAuthenticated ? stats?.totalConversions ?? usage?.conversionsRun ?? 0 : "—"}
          </p>
          <p className="text-xs font-semibold text-slate-500">Conversiones</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <HardDrive className="h-5 w-5" />
          </div>
          <p className="mt-3 text-2xl font-extrabold text-slate-900">
            {isAuthenticated ? `${storageMb} MB` : "—"}
          </p>
          <p className="text-xs font-semibold text-slate-500">Usados</p>
        </div>
      </section>

      {/* Accesos rápidos - Large Touch Cards */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">Accesos rápidos</h2>
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
          <Link
            href="/contratos/nuevo"
            className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:border-brand-300 hover:bg-brand-50/40 active:scale-[0.98]"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              <FilePlus2 className="h-6 w-6" />
            </div>
            <span className="text-sm font-bold text-slate-800">Nuevo Contrato</span>
          </Link>

          <Link
            href="/convertir"
            className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:border-sky-300 hover:bg-sky-50/40 active:scale-[0.98]"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
              <RefreshCw className="h-6 w-6" />
            </div>
            <span className="text-sm font-bold text-slate-800">Convertir PDF</span>
          </Link>

          <Link
            href="/archivos"
            className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:border-emerald-300 hover:bg-emerald-50/40 active:scale-[0.98]"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <FolderOpen className="h-6 w-6" />
            </div>
            <span className="text-sm font-bold text-slate-800">Mis Documentos</span>
          </Link>

          <Link
            href="/empresa"
            className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:border-amber-300 hover:bg-amber-50/40 active:scale-[0.98]"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
              <Building2 className="h-6 w-6" />
            </div>
            <span className="text-sm font-bold text-slate-800">Mi Empresa</span>
          </Link>
        </div>
      </section>

      {/* Secondary Modules Grid */}
      <section className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          href="/herramientas-pdf"
          className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Wrench className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Herramientas PDF</p>
            <p className="text-xs text-slate-500">Unir, dividir, comprimir, OCR</p>
          </div>
        </Link>

        <Link
          href="/planes"
          className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <Crown className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Planes Premium</p>
            <p className="text-xs text-slate-500">Amplía contratos y espacio</p>
          </div>
        </Link>

        <Link
          href="/estadisticas"
          className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
            <BarChart3 className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Estadísticas</p>
            <p className="text-xs text-slate-500">Historial y actividad</p>
          </div>
        </Link>

        <Link
          href="/ayuda"
          className="flex items-center gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-300"
        >
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">Centro de Ayuda</p>
            <p className="text-xs text-slate-500">Preguntas frecuentes y soporte</p>
          </div>
        </Link>
      </section>

      {!isAuthenticated && (
        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-xl font-extrabold text-slate-900">
            Documentos digitales para profesionales y negocios
          </h2>
          <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
            Con goDocumento puedes preparar contratos de prestación de servicios, registrar la firma
            electrónica simple de la empresa y del cliente, y descargar el documento en PDF. También
            tienes herramientas para unir, dividir y comprimir archivos PDF.
          </p>
          <p className="mt-3 max-w-3xl text-xs leading-5 text-slate-500">
            La firma electrónica simple registra evidencia de la acción y no equivale a una firma
            digital con certificado emitido por una entidad acreditada.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/registro" className="btn-primary">
              Crear cuenta
            </Link>
            <Link href="/planes" className="btn-secondary">
              Ver planes
            </Link>
            <Link href="/herramientas-pdf" className="btn-secondary">
              Explorar herramientas PDF
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

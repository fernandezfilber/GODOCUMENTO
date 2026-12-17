"use client";

import React from "react";
import Link from "next/link";
import { Lock, Laptop, ShieldCheck, UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";

interface AuthGateProps {
  title?: string;
  description?: string;
  children: React.ReactNode;
}

/**
 * Enforces that no document generation or conversion UI is accessible
 * until the user registers or logs in on a recognized device.
 */
export function AuthGate({
  title = "Inicia sesión para generar documentos",
  description = "Por seguridad y control de cuotas, debes registrarte o iniciar sesión en este dispositivo antes de crear contratos o procesar archivos.",
  children,
}: AuthGateProps) {
  const { isAuthenticated, isLoading, currentDevice } = useAuth();

  if (isLoading) {
    return (
      <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-brand-100 border-t-brand-700" />
        <p className="mt-4 text-sm font-medium text-slate-600">
          Verificando sesión y dispositivo...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm text-center space-y-5">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
          <Lock className="h-8 w-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-bold text-slate-900">{title}</h2>
          <p className="text-sm text-slate-600 leading-relaxed">{description}</p>
        </div>

        {currentDevice && (
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-4 py-1.5 text-xs font-semibold text-emerald-700">
            <Laptop className="h-4 w-4" />
            Dispositivo reconocido: {currentDevice.label}
          </div>
        )}

        <div className="grid gap-3 pt-2 sm:grid-cols-2">
          <Link href="/login" className="btn-primary w-full">
            <ShieldCheck className="h-5 w-5" />
            Iniciar sesión
          </Link>
          <Link href="/registro" className="btn-secondary w-full">
            <UserPlus className="h-5 w-5" />
            Crear cuenta
          </Link>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

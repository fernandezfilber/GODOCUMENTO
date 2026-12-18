"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, KeyRound, Mail } from "lucide-react";
import { BrandLogo } from "@/components/AppShell";
import { apiFetch, ApiError } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; devPreviewCode?: string }>(
        "/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email }),
        }
      );
      if (res.devPreviewCode) {
        setDevCode(res.devPreviewCode);
      }
      setStep(2);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo solicitar el código.");
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await apiFetch("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ email, code, newPassword }),
      });
      setStep(3);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Código inválido o expirado.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-brand-50 via-white to-brand-50">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-lg space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/login"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 text-slate-600"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <BrandLogo />
          <div className="w-9" />
        </div>

        {step === 1 && (
          <form onSubmit={handleRequestCode} className="space-y-4">
            <div className="text-center space-y-1">
              <h1 className="text-xl font-extrabold text-slate-900">Recuperar contraseña</h1>
              <p className="text-xs text-slate-500">
                Ingresa tu correo registrado para generar un código de verificación
              </p>
            </div>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
              <input
                type="email"
                required
                placeholder="Correo electrónico"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field pl-12"
              />
            </div>
            {error && (
              <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </p>
            )}
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? "Enviando..." : "Enviar código"}
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleReset} className="space-y-4">
            <div className="text-center space-y-1">
              <h1 className="text-xl font-extrabold text-slate-900">Ingresa tu código</h1>
              <p className="text-xs text-slate-500">Enviado para {email}</p>
            </div>
            {devCode && (
              <div className="rounded-2xl bg-amber-50 px-4 py-2.5 text-center text-xs font-bold text-amber-800">
                Modo desarrollo · Código generado: {devCode}
              </div>
            )}
            <input
              type="text"
              required
              maxLength={6}
              placeholder="Código de 6 dígitos"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="input-field text-center tracking-widest font-bold"
            />
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Nueva contraseña (mín. 8 caracteres y números)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field pl-12"
              />
            </div>
            {error && (
              <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
                {error}
              </p>
            )}
            <button type="submit" disabled={loading} className="btn-primary w-full">
              {loading ? "Guardando..." : "Restablecer contraseña"}
            </button>
          </form>
        )}

        {step === 3 && (
          <div className="text-center space-y-4">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
            <h1 className="text-xl font-extrabold text-slate-900">Contraseña actualizada</h1>
            <p className="text-sm text-slate-600">
              Todas las sesiones anteriores fueron cerradas por seguridad.
            </p>
            <Link href="/login" className="btn-primary w-full">
              Ir a iniciar sesión
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

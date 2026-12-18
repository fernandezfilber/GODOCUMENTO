"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Laptop, Lock, Mail, ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/AppShell";
import { GoogleAuthButton } from "@/components/GoogleAuthButton";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";
import { getSafeAuthRedirect } from "@/lib/authRedirect";

export default function LoginPage() {
  const router = useRouter();
  const { refreshSession, currentDevice } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      await refreshSession();
      router.push(getSafeAuthRedirect());
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo iniciar sesión. Intenta nuevamente."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-brand-50 via-white to-brand-50">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <BrandLogo />
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
            <ShieldCheck className="h-9 w-9" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">Bienvenido</h1>
            <p className="text-sm text-slate-500 mt-1">
              Ingresa a tu cuenta para crear, firmar y convertir documentos
            </p>
          </div>
          {currentDevice && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <Laptop className="h-3.5 w-3.5" />
              Dispositivo: {currentDevice.label}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <Mail className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
            <input
              type="email"
              required
              autoComplete="email"
              placeholder="Correo electrónico"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input-field pl-12"
            />
          </div>

          <div className="relative">
            <Lock className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
            <input
              type={showPassword ? "text" : "password"}
              required
              autoComplete="current-password"
              placeholder="Contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field pl-12 pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-4 top-3.5 text-slate-400 hover:text-slate-600"
              aria-label="Mostrar u ocultar contraseña"
            >
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>

          {error && (
            <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Verificando..." : "Ingresar"}
          </button>
        </form>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-200 w-full" />
          <span className="bg-white px-3 text-xs font-semibold text-slate-400 uppercase">
            o verifica con
          </span>
          <div className="border-t border-slate-200 w-full" />
        </div>

        <GoogleAuthButton label="Continuar con Google verificado" />

        <div className="text-center space-y-2 pt-1 text-sm">
          <p>
            <Link
              href="/olvide-contrasena"
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </Link>
          </p>
          <p className="text-slate-500">
            ¿No tienes cuenta?{" "}
            <Link href="/registro" className="font-bold text-brand-700 hover:underline">
              Crear cuenta
            </Link>
          </p>
          <p>
            <Link href="/" className="text-xs font-medium text-slate-400 hover:text-slate-600">
              Volver al inicio
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}

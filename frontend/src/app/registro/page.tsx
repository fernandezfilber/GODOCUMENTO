"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Laptop, Lock, Mail, User } from "lucide-react";
import { BrandLogo } from "@/components/AppShell";
import { GoogleAuthButton } from "@/components/GoogleAuthButton";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";
import { getSafeAuthRedirect } from "@/lib/authRedirect";

export default function RegisterPage() {
  const router = useRouter();
  const { refreshSession, currentDevice } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acceptedTerms) {
      setError("Debes aceptar los Términos y Condiciones.");
      return;
    }

    setError(null);
    setLoading(true);
    try {
      await apiFetch("/auth/register", {
        method: "POST",
        body: JSON.stringify({ fullName, email, password }),
      });
      await refreshSession();
      router.push(getSafeAuthRedirect());
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "No se pudo completar el registro. Verifica tus datos."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-b from-brand-50 via-white to-brand-50">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 shadow-lg space-y-6">
        <div className="flex flex-col items-center text-center space-y-2">
          <BrandLogo />
          <h1 className="text-2xl font-extrabold text-slate-900 pt-2">Crear tu cuenta</h1>
          <p className="text-sm text-slate-500">
            Empieza a disfrutar de todas nuestras herramientas con seguridad por dispositivo
          </p>
          {currentDevice && (
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <Laptop className="h-3.5 w-3.5" />
              Dispositivo vinculado: {currentDevice.label}
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="relative">
            <User className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
            <input
              type="text"
              required
              minLength={2}
              placeholder="Nombre completo"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="input-field pl-12"
            />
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

          <div className="relative">
            <Lock className="pointer-events-none absolute left-4 top-4 h-5 w-5 text-slate-400" />
            <input
              type={showPassword ? "text" : "password"}
              required
              minLength={8}
              placeholder="Contraseña (mín. 8 caracteres y números)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input-field pl-12 pr-12"
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="absolute right-4 top-3.5 text-slate-400 hover:text-slate-600"
              aria-label="Mostrar contraseña"
            >
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-700"
            />
            <span>
              Al registrarte aceptas nuestros{" "}
              <Link href="/ayuda" className="font-semibold text-brand-700 underline">
                Términos, Condiciones y Privacidad
              </Link>
            </span>
          </label>

          {error && (
            <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </div>
          )}

          <button type="submit" disabled={loading} className="btn-primary w-full">
            {loading ? "Creando cuenta..." : "Registrarse"}
          </button>
        </form>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-slate-200 w-full" />
          <span className="bg-white px-3 text-xs font-semibold text-slate-400 uppercase">
            o regístrate con
          </span>
          <div className="border-t border-slate-200 w-full" />
        </div>

        <GoogleAuthButton label="Verificar cuenta con Google" />

        <p className="text-center text-sm text-slate-500">
          ¿Ya tienes una cuenta?{" "}
          <Link href="/login" className="font-bold text-brand-700 hover:underline">
            Iniciar sesión
          </Link>
        </p>
      </div>
    </div>
  );
}

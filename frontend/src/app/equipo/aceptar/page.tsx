"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { ApiError, apiFetch } from "@/lib/api";

export default function AcceptTeamInvitationPage() {
  const router = useRouter();
  const { isAuthenticated, isLoading, refreshSession } = useAuth();
  const [token, setToken] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedCompany, setAcceptedCompany] = useState<string | null>(null);

  useEffect(() => {
    setToken(new URLSearchParams(window.location.search).get("token") || "");
  }, []);

  const returnPath = token
    ? `/equipo/aceptar?token=${encodeURIComponent(token)}`
    : "/equipo/aceptar";
  const loginUrl = `/login?redirect=${encodeURIComponent(returnPath)}`;
  const registerUrl = `/registro?redirect=${encodeURIComponent(returnPath)}`;

  const acceptInvitation = async () => {
    setAccepting(true);
    setError(null);
    try {
      const result = await apiFetch<{ company: { name: string } }>("/team/accept", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      await refreshSession();
      setAcceptedCompany(result.company.name);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo aceptar la invitación."
      );
    } finally {
      setAccepting(false);
    }
  };

  if (!token && !error) {
    return <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">El enlace de invitación no es válido.</p>;
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-extrabold text-slate-900">Invitación a un equipo</h1>
      {acceptedCompany ? (
        <>
          <p className="text-sm text-emerald-800">
            Ya formas parte del equipo de {acceptedCompany}. La empresa y sus contratos están disponibles en tu cuenta.
          </p>
          <button type="button" onClick={() => router.push("/contratos")} className="btn-primary w-full">
            Ver contratos compartidos
          </button>
        </>
      ) : isLoading ? (
        <p className="text-sm text-slate-500">Verificando tu sesión...</p>
      ) : isAuthenticated ? (
        <>
          <p className="text-sm text-slate-600">
            Acepta con la cuenta cuyo correo recibió esta invitación.
          </p>
          <button
            type="button"
            onClick={() => void acceptInvitation()}
            disabled={accepting}
            className="btn-primary w-full"
          >
            {accepting ? "Aceptando..." : "Aceptar invitación"}
          </button>
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">
            Inicia sesión o crea una cuenta con el correo al que enviaron la invitación.
          </p>
          <Link className="btn-primary w-full" href={loginUrl}>Iniciar sesión</Link>
          <Link className="btn-secondary w-full" href={registerUrl}>Crear cuenta</Link>
        </>
      )}
      {error && (
        <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

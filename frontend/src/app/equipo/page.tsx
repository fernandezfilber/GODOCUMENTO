"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Mail, UserMinus, Users } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { ApiError, apiFetch } from "@/lib/api";

interface TeamMember {
  id: string;
  email: string;
  fullName: string | null;
  status: "ACTIVE" | "PENDING";
  createdAt: string;
}

interface TeamPayload {
  company: { id: string; businessName: string };
  role: "OWNER" | "MEMBER";
  owner: { email: string; fullName: string };
  members: TeamMember[];
}

export default function TeamPage() {
  const { canManageTeam, isAuthenticated, companyRole } = useAuth();
  const [team, setTeam] = useState<TeamPayload | null>(null);
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    setLoading(true);
    try {
      setTeam(await apiFetch<TeamPayload>("/team"));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo cargar el equipo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) void loadTeam();
  }, [isAuthenticated, loadTeam]);

  const inviteMember = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      await apiFetch("/team/invitations", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setEmail("");
      setMessage("Invitación enviada por correo. El enlace vence en 7 días.");
      await loadTeam();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo enviar la invitación."
      );
    } finally {
      setSaving(false);
    }
  };

  const removeMember = async (member: TeamMember) => {
    const action = member.status === "PENDING" ? "cancelar esta invitación" : "quitar a esta persona del equipo";
    if (!window.confirm(`¿Quieres ${action}?`)) return;
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/team/members/${encodeURIComponent(member.id)}`, {
        method: "DELETE",
      });
      setMessage("Equipo actualizado.");
      await loadTeam();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo actualizar el equipo.");
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Equipo de Empresa</h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Comparte la empresa y sus contratos con usuarios ilimitados del plan Empresa.
        </p>
      </div>

      <AuthGate>
        {error && (
          <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
            {error}
          </div>
        )}
        {message && (
          <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">
            {message}
          </div>
        )}

        {canManageTeam && team && (
          <form
            onSubmit={inviteMember}
            className="flex flex-col gap-3 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row"
          >
            <label className="sr-only" htmlFor="team-email">Correo de la persona</label>
            <input
              id="team-email"
              type="email"
              required
              maxLength={255}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="correo@empresa.com"
              className="input-field flex-1"
            />
            <button type="submit" disabled={saving} className="btn-primary shrink-0">
              <Mail className="h-4 w-4" />
              {saving ? "Enviando..." : "Invitar por correo"}
            </button>
          </form>
        )}

        {companyRole === "MEMBER" && (
          <div className="rounded-2xl bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-800">
            El propietario administra las invitaciones y la suscripción del equipo.
          </div>
        )}

        {team && (
          <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center gap-3 border-b border-slate-100 p-5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900">{team.company.businessName}</h2>
                <p className="text-xs text-slate-500">Propietario: {team.owner.fullName}</p>
              </div>
            </div>
            <ul className="divide-y divide-slate-100">
              <li className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{team.owner.fullName}</p>
                  <p className="truncate text-xs text-slate-500">{team.owner.email}</p>
                </div>
                <span className="shrink-0 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold text-brand-700">
                  Propietario
                </span>
              </li>
              {team.members.map((member) => (
                <li key={member.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {member.fullName || member.email}
                    </p>
                    <p className="truncate text-xs text-slate-500">{member.email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold ${
                        member.status === "ACTIVE"
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {member.status === "ACTIVE" ? "Activo" : "Pendiente"}
                    </span>
                    {canManageTeam && (
                      <button
                        type="button"
                        onClick={() => void removeMember(member)}
                        className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-700"
                        aria-label={`Quitar a ${member.email} del equipo`}
                      >
                        <UserMinus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!loading && !team && !error && (
          <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            Completa primero los datos de tu empresa para crear el equipo.
          </p>
        )}
        {loading && <p className="text-sm text-slate-500">Cargando equipo...</p>}
      </AuthGate>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import { Search, ShieldCheck, UserRoundCheck } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { ApiError, apiFetch } from "@/lib/api";

type BillingPeriod = "MONTHLY" | "ANNUAL";

interface ManagedUser {
  id: string;
  fullName: string;
  email: string;
  role: "USER" | "ADMIN";
  createdAt: string;
  subscription: {
    status: string;
    billingPeriod: BillingPeriod;
    currentPeriodEnd: string;
    plan: { code: string; name: string };
  } | null;
}

export default function AdministrationPage() {
  const { user, isAuthenticated } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [query, setQuery] = useState("");
  const [planCode, setPlanCode] = useState("PRO");
  const [billingPeriod, setBillingPeriod] = useState<BillingPeriod>("MONTHLY");
  const [loading, setLoading] = useState(false);
  const [granting, setGranting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const isAdmin = isAuthenticated && user?.role === "ADMIN";

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    const params = new URLSearchParams();
    if (query.trim()) params.set("q", query.trim());
    setLoading(true);
    setError(null);
    apiFetch<{ users: ManagedUser[] }>(`/plans/admin/users?${params.toString()}`)
      .then((result) => {
        if (active) setUsers(result.users);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : "No se pudieron cargar los usuarios.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin, query]);

  const grantSubscription = async (target: ManagedUser) => {
    const actionLabel =
      planCode === "FREE"
        ? "quitar el acceso Premium"
        : `asignar ${planCode} por ${billingPeriod === "ANNUAL" ? "un año" : "un mes"}`;
    if (
      !window.confirm(
        `¿Quieres ${actionLabel} a ${target.fullName} (${target.email})?`
      )
    ) {
      return;
    }

    setGranting(target.id);
    setError(null);
    setMessage(null);
    try {
      await apiFetch(`/plans/admin/users/${encodeURIComponent(target.id)}/subscription`, {
        method: "POST",
        body: JSON.stringify({ planCode, billingPeriod }),
      });
      setMessage(
        planCode === "FREE"
          ? `Acceso Premium retirado a ${target.email}.`
          : `Acceso ${planCode} asignado a ${target.email}.`
      );
      const params = new URLSearchParams();
      if (query.trim()) params.set("q", query.trim());
      const result = await apiFetch<{ users: ManagedUser[] }>(
        `/plans/admin/users?${params.toString()}`
      );
      setUsers(result.users);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "No se pudo asignar el acceso al usuario."
      );
    } finally {
      setGranting(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
          Administración de usuarios
        </h1>
        <p className="text-xs text-slate-500 sm:text-sm">
          Busca cuentas y asigna o renueva suscripciones manualmente.
        </p>
      </div>

      <AuthGate
        title="Inicia sesión como administrador"
        description="El acceso de administración está limitado a las cuentas autorizadas."
      >
        {!isAdmin ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">
            <ShieldCheck className="mb-2 h-5 w-5" />
            Esta cuenta no tiene permisos de administración. Configura su correo en
            ADMIN_EMAILS y verifica ese correo con Google antes de iniciar sesión.
          </div>
        ) : (
          <div className="space-y-4">
            <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <UserRoundCheck className="h-5 w-5 text-brand-700" />
                <h2 className="text-sm font-bold text-slate-900">Asignar acceso Premium</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">
                  Plan
                  <select
                    value={planCode}
                    onChange={(event) => setPlanCode(event.target.value)}
                    className="input-field mt-1 text-sm"
                  >
                    <option value="FREE">Gratis (retirar Premium)</option>
                    <option value="PERSONAL">Personal</option>
                    <option value="PRO">Profesional</option>
                    <option value="ENTERPRISE">Empresa</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">
                  Periodo
                  <select
                    value={billingPeriod}
                    onChange={(event) => setBillingPeriod(event.target.value as BillingPeriod)}
                    className="input-field mt-1 text-sm"
                    disabled={planCode === "FREE"}
                  >
                    <option value="MONTHLY">Mensual</option>
                    <option value="ANNUAL">Anual</option>
                  </select>
                </label>
              </div>
            </section>

            <div className="relative">
              <Search className="pointer-events-none absolute left-4 top-3.5 h-5 w-5 text-slate-400" />
              <input
                type="search"
                placeholder="Buscar por nombre o correo..."
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                className="input-field py-3 pl-11 text-sm"
              />
            </div>

            {message && (
              <p className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800" role="status">
                {message}
              </p>
            )}
            {error && (
              <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700" role="alert">
                {error}
              </p>
            )}

            {loading ? (
              <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500">
                Cargando usuarios...
              </div>
            ) : users.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                No se encontraron usuarios.
              </div>
            ) : (
              <div className="space-y-3">
                {users.map((target) => (
                  <article
                    key={target.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-extrabold text-slate-900">
                          {target.fullName}
                          {target.role === "ADMIN" && (
                            <span className="ml-2 rounded-full bg-brand-50 px-2 py-0.5 text-[10px] font-bold text-brand-700">
                              Admin
                            </span>
                          )}
                        </p>
                        <p className="truncate text-xs text-slate-500">{target.email}</p>
                        <p className="mt-1 text-xs text-slate-600">
                          {target.subscription
                            ? `${target.subscription.plan.name} · ${
                                target.subscription.billingPeriod === "ANNUAL" ? "Anual" : "Mensual"
                              } · vence ${new Date(
                                target.subscription.currentPeriodEnd
                              ).toLocaleDateString("es-PE")}`
                            : "Sin suscripción"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={granting === target.id}
                        onClick={() => grantSubscription(target)}
                        className="btn-primary shrink-0 py-2.5 text-sm"
                      >
                        {granting === target.id
                          ? "Guardando..."
                          : planCode === "FREE"
                          ? "Retirar Premium"
                          : "Asignar / renovar"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
            <p className="text-xs text-slate-500">
              Se muestran hasta 50 cuentas. Si no encuentras una persona, busca por su correo
              completo.
            </p>
          </div>
        )}
      </AuthGate>
    </div>
  );
}

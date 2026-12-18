"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Bell,
  CheckCircle2,
  Crown,
  Edit3,
  KeyRound,
  Laptop,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";

interface UserDeviceItem {
  deviceId: string;
  label: string;
  trusted: boolean;
  isCurrent: boolean;
  revokedAt: string | null;
  lastSeenAt: string;
}

export default function AccountPage() {
  const router = useRouter();
  const { user, plan, isAuthenticated, logout, refreshSession } = useAuth();
  const [devices, setDevices] = useState<UserDeviceItem[]>([]);
  const [fullName, setFullName] = useState("");
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [expiryAlertsEnabled, setExpiryAlertsEnabled] = useState(true);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  const loadDevices = () => {
    apiFetch<{ devices: UserDeviceItem[] }>("/auth/devices")
      .then((res) => setDevices(res.devices))
      .catch(() => {});
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadDevices();
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (user) {
      setFullName(user.fullName || "");
      const u = user as unknown as {
        notificationsEnabled?: boolean;
        expiryAlertsEnabled?: boolean;
      };
      if (typeof u.notificationsEnabled === "boolean") {
        setNotificationsEnabled(u.notificationsEnabled);
      }
      if (typeof u.expiryAlertsEnabled === "boolean") {
        setExpiryAlertsEnabled(u.expiryAlertsEnabled);
      }
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    await apiFetch("/auth/profile", {
      method: "PUT",
      body: JSON.stringify({ fullName, notificationsEnabled, expiryAlertsEnabled }),
    });
    await refreshSession();
    setProfileMsg("Perfil y notificaciones actualizados.");
  };

  const handleRevokeDevice = async (deviceId: string, isCurrent: boolean) => {
    await apiFetch(`/auth/devices/${deviceId}/revoke`, { method: "POST" });
    if (isCurrent) {
      await refreshSession();
      router.push("/login");
    } else {
      loadDevices();
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    try {
      const res = await apiFetch<{ message: string }>("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setPwMsg(res.message);
      setCurrentPassword("");
      setNewPassword("");
    } catch (err) {
      setPwErr(err instanceof ApiError ? err.message : "No se pudo actualizar la contraseña.");
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Mi Cuenta y Seguridad</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Gestiona tu perfil, notificaciones, dispositivos reconocidos y sesiones activas
        </p>
      </div>

      <AuthGate
        title="Accede a tu perfil y seguridad"
        description="Inicia sesión o regístrate para administrar tus dispositivos vinculados y contraseña."
      >
        {user && (
          <div className="space-y-4">
            {user.role === "ADMIN" && (
              <Link
                href="/administracion"
                className="flex items-center justify-between rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm font-bold text-brand-800"
              >
                Administración de usuarios y suscripciones
                <span aria-hidden="true">→</span>
              </Link>
            )}
            {/* Profile Summary */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3.5">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-700 text-lg font-extrabold text-white">
                  {user.fullName
                    .split(" ")
                    .map((p) => p[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </div>
                <div>
                  <p className="text-base font-extrabold text-slate-900">{user.fullName}</p>
                  <p className="text-xs text-slate-500">{user.email}</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-bold text-brand-700">
                      <Crown className="h-3 w-3" /> Plan {plan?.name || "Gratis"}
                    </span>
                    {user.googleVerified ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" /> Google Verificado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                        <ShieldCheck className="h-3 w-3" /> Cuenta estándar
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <Link href="/planes" className="btn-secondary py-2.5 px-4 text-xs">
                Cambiar plan
              </Link>
            </div>

            {/* Edit Profile & Notifications */}
            <form
              onSubmit={handleSaveProfile}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex items-center gap-2">
                <Edit3 className="h-5 w-5 text-brand-700" />
                <h2 className="text-base font-bold text-slate-900">Editar perfil y notificaciones</h2>
              </div>

              <input
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nombre completo"
                className="input-field text-sm"
              />

              <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 cursor-pointer">
                <span className="flex items-center gap-2">
                  <Bell className="h-4 w-4 text-brand-700" />
                  Notificaciones de firmas y conversiones
                </span>
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => setNotificationsEnabled(e.target.checked)}
                  className="h-4 w-4 rounded text-brand-700"
                />
              </label>

              <label className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3 text-xs font-semibold text-slate-700 cursor-pointer">
                <span>Alertas de contratos próximos a vencer</span>
                <input
                  type="checkbox"
                  checked={expiryAlertsEnabled}
                  onChange={(e) => setExpiryAlertsEnabled(e.target.checked)}
                  className="h-4 w-4 rounded text-brand-700"
                />
              </label>

              {profileMsg && (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  {profileMsg}
                </p>
              )}

              <button type="submit" className="btn-secondary w-full text-sm">
                Guardar preferencias
              </button>
            </form>

            {/* Recognized Devices Section */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center gap-2">
                <Laptop className="h-5 w-5 text-brand-700" />
                <h2 className="text-base font-bold text-slate-900">Dispositivos reconocidos</h2>
              </div>
              <p className="text-xs text-slate-500">
                Cada sesión de goDocumento está vinculada criptográficamente al dispositivo. Si no
                reconoces alguno, revócalo inmediatamente.
              </p>

              <div className="space-y-2.5">
                {devices.map((d) => (
                  <div
                    key={d.deviceId}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50 p-3.5"
                  >
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {d.label}{" "}
                        {d.isCurrent && (
                          <span className="ml-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
                            Este dispositivo
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        Último acceso: {new Date(d.lastSeenAt).toLocaleString("es-PE")}
                        {d.revokedAt && " · Revocado"}
                      </p>
                    </div>
                    {!d.revokedAt && (
                      <button
                        type="button"
                        onClick={() => handleRevokeDevice(d.deviceId, d.isCurrent)}
                        className="inline-flex items-center gap-1 rounded-xl bg-red-50 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Revocar
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Change Password */}
            <form
              onSubmit={handlePasswordChange}
              className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-brand-700" />
                <h2 className="text-base font-bold text-slate-900">Cambiar contraseña</h2>
              </div>
              <input
                type="password"
                placeholder="Contraseña actual (si aplica)"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="input-field text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                placeholder="Nueva contraseña (mín. 8 caracteres y números)"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="input-field text-sm"
              />
              {pwMsg && (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
                  {pwMsg}
                </p>
              )}
              {pwErr && (
                <p className="flex items-center gap-1.5 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  <ShieldAlert className="h-4 w-4" />
                  {pwErr}
                </p>
              )}
              <button type="submit" className="btn-secondary w-full text-sm">
                Actualizar contraseña
              </button>
            </form>

            {/* Logout */}
            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push("/login");
              }}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 py-3.5 text-sm font-bold text-red-700 hover:bg-red-100"
            >
              <LogOut className="h-5 w-5" />
              Cerrar sesión en este dispositivo
            </button>
          </div>
        )}
      </AuthGate>
    </div>
  );
}

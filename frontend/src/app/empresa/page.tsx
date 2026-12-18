"use client";

import React, { useEffect, useState } from "react";
import { Building2, Camera, CheckCircle2, Users } from "lucide-react";
import Link from "next/link";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL, apiFetch, ApiError } from "@/lib/api";

const COLORS = ["#1D4ED8", "#0F766E", "#DC2626", "#7C3AED", "#0F172A"];

export default function CompanyPage() {
  const { company, companyPlan, canManageTeam, isAuthenticated, refreshSession } = useAuth();
  const canSaveLogo = Boolean(companyPlan && companyPlan.maxStorageBytes > 0);
  const [businessName, setBusinessName] = useState("");
  const [ruc, setRuc] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [numberingPrefix, setNumberingPrefix] = useState("GD");
  const [primaryColor, setPrimaryColor] = useState("#1D4ED8");
  const [logoVersion, setLogoVersion] = useState(0);
  const [hasLogo, setHasLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (company) {
      setBusinessName(company.businessName || "");
      setRuc(company.ruc || "");
      setPhone(company.phone || "");
      setEmail(company.email || "");
      setAddress(company.address || "");
      setNumberingPrefix(company.numberingPrefix || "GD");
      setPrimaryColor(company.primaryColor || "#1D4ED8");
      setHasLogo(Boolean((company as { logoUrl?: string | null }).logoUrl));
    }
  }, [company]);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setSavedMsg(null);
    const formData = new FormData();
    formData.append("logo", file);
    try {
      await apiFetch("/company/logo", { method: "POST", body: formData });
      setHasLogo(true);
      setLogoVersion((v) => v + 1);
      await refreshSession();
      setSavedMsg("Logo de empresa actualizado.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo subir el logo.");
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) return;
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      await apiFetch("/company", {
        method: "PUT",
        body: JSON.stringify({
          businessName,
          ruc,
          phone: phone || null,
          email: email || null,
          address: address || null,
          numberingPrefix,
          primaryColor,
        }),
      });
      await refreshSession();
      setSavedMsg("Datos de empresa guardados correctamente.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudieron guardar los cambios.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Mi Empresa</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Personaliza el logo, RUC, numeración y color de tus contratos
        </p>
      </div>
      {canManageTeam && companyPlan?.code === "ENTERPRISE" && (
        <Link
          href="/equipo"
          className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm font-bold text-brand-700"
        >
          <Users className="h-4 w-4" />
          Administrar equipo
        </Link>
      )}

      <AuthGate>
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
        >
          {/* Logo Upload matching prototype */}
          {canSaveLogo ? (
            <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-5 cursor-pointer hover:border-brand-400">
              {hasLogo ? (
                <img
                  src={`${API_BASE_URL}/company/logo?v=${logoVersion}`}
                  alt="Logo de empresa"
                  className="h-16 w-auto rounded-xl object-contain"
                />
              ) : (
                <div
                  className="flex h-12 w-12 items-center justify-center rounded-2xl text-white"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Camera className="h-6 w-6" />
                </div>
              )}
              <span className="text-xs font-bold text-brand-700">Subir logo (JPG o PNG)</span>
              <input
                type="file"
                accept="image/png,image/jpeg"
                onChange={handleLogoUpload}
                className="hidden"
              />
            </label>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              El plan Gratis no guarda logos.{" "}
              <a href="/planes" className="font-bold underline">
                Ver planes con almacenamiento
              </a>
            </div>
          )}

          <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-3.5">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
              style={{ backgroundColor: primaryColor }}
            >
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">
                {businessName || "Tu Empresa S.A.C."}
              </p>
              <p className="text-xs text-slate-500">RUC: {ruc || "00000000000"}</p>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">
              Nombre o Razón Social
            </label>
            <input
              type="text"
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">RUC</label>
              <input
                type="text"
                required
                value={ruc}
                onChange={(e) => setRuc(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Prefijo numeración
              </label>
              <input
                type="text"
                required
                value={numberingPrefix}
                onChange={(e) => setNumberingPrefix(e.target.value.toUpperCase())}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">Teléfono</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-600">
                Correo corporativo
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-600">Dirección</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label className="mb-2 block text-xs font-bold text-slate-600">Color principal</label>
            <div className="flex gap-3">
              {COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setPrimaryColor(hex)}
                  className={`h-9 w-9 rounded-full border-2 transition ${
                    primaryColor === hex ? "scale-110 border-slate-900" : "border-transparent"
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Seleccionar color ${hex}`}
                />
              ))}
            </div>
          </div>

          {savedMsg && (
            <div className="flex items-center gap-2 rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              {savedMsg}
            </div>
          )}
          {error && (
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
              {error}
            </p>
          )}

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? "Guardando..." : "Guardar cambios"}
          </button>
        </form>
      </AuthGate>
    </div>
  );
}

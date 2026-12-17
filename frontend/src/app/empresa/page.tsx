"use client";

import React, { useEffect, useState } from "react";
import { Building2, CheckCircle2 } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";

const COLORS = ["#1D4ED8", "#0F766E", "#DC2626", "#7C3AED", "#0F172A"];

export default function CompanyPage() {
  const { company, isAuthenticated, refreshSession } = useAuth();
  const [businessName, setBusinessName] = useState("");
  const [ruc, setRuc] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [numberingPrefix, setNumberingPrefix] = useState("GD");
  const [primaryColor, setPrimaryColor] = useState("#1D4ED8");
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
    }
  }, [company]);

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
          Personaliza el encabezado, RUC, numeración y color de tus contratos
        </p>
      </div>

      <AuthGate>
        <form
          onSubmit={handleSave}
          className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-3 rounded-2xl bg-slate-50 p-4">
            <div
              className="flex h-12 w-12 items-center justify-center rounded-2xl text-white"
              style={{ backgroundColor: primaryColor }}
            >
              <Building2 className="h-6 w-6" />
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
            <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>
          )}

          <button type="submit" disabled={saving} className="btn-primary w-full">
            {saving ? "Guardando..." : "Guardar cambios"}
          </button>
        </form>
      </AuthGate>
    </div>
  );
}

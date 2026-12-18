"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, FileCheck2, ShieldAlert } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { apiFetch, ApiError } from "@/lib/api";
import { createIdempotencyKey } from "@/lib/device";

interface TemplateOption {
  id: string;
  code: string;
  name: string;
  description: string;
  defaultClausesJson: Array<{ title: string; body: string }>;
}

const DRAFT_KEY = "gd_contract_wizard_draft_v1";
const SIGNING_INVITE_KEY = "gd_new_contract_signing_invite_v1";

export default function NewContractPage() {
  const router = useRouter();
  const { isAuthenticated, plan, contractPlan, companyRole, usage, refreshSession } = useAuth();
  const effectiveContractPlan = companyRole === "MEMBER" ? contractPlan : plan;
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);

  const [templateCode, setTemplateCode] = useState("INTERNET_SERVICE");
  const [title, setTitle] = useState("Contrato de Prestación de Servicio de Internet");
  const [clientName, setClientName] = useState("");
  const [clientDocType, setClientDocType] = useState<"DNI" | "RUC" | "CE" | "PASAPORTE">("DNI");
  const [clientDocNumber, setClientDocNumber] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [serviceType, setServiceType] = useState("Prestación de Servicio de Internet");
  const [serviceDescription, setServiceDescription] = useState("");
  const [amount, setAmount] = useState("120.00");
  const [currency, setCurrency] = useState<"PEN" | "USD">("PEN");
  const [durationMonths, setDurationMonths] = useState("12");
  const [clauses, setClauses] = useState<Array<{ title: string; body: string }>>([
    {
      title: "1. Objeto del Contrato",
      body: "LA EMPRESA se obliga a prestar al CLIENTE el servicio contratado conforme a las especificaciones acordadas.",
    },
    {
      title: "2. Condiciones del Servicio",
      body: "El servicio estará disponible de forma continua salvo mantenimientos programados o fuerza mayor.",
    },
  ]);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Stable idempotency key per wizard draft + single-use server ticket prevents reload duplication
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());

  useEffect(() => {
    apiFetch<{ templates: TemplateOption[] }>("/contracts/templates")
      .then((res) => {
        if (res.templates.length > 0) {
          setTemplates(res.templates);
        }
      })
      .catch(() => {});
  }, []);

  // Auto-save form draft locally (mobile-first rule) without generating anything on reload
  useEffect(() => {
    const saved = window.sessionStorage.getItem(DRAFT_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.clientName) setClientName(parsed.clientName);
        if (parsed.clientDocNumber) setClientDocNumber(parsed.clientDocNumber);
        if (parsed.clientEmail) setClientEmail(parsed.clientEmail);
        if (parsed.amount) setAmount(parsed.amount);
        if (parsed.idempotencyKey) idempotencyKeyRef.current = parsed.idempotencyKey;
      } catch {
        // ignore invalid draft
      }
    }
  }, []);

  useEffect(() => {
    window.sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({
        clientName,
        clientDocNumber,
        clientEmail,
        amount,
        idempotencyKey: idempotencyKeyRef.current,
      })
    );
  }, [clientName, clientDocNumber, clientEmail, amount]);

  const handleTemplateChange = (code: string) => {
    setTemplateCode(code);
    const tpl = templates.find((t) => t.code === code);
    if (tpl) {
      setTitle(`Contrato de ${tpl.name}`);
      setServiceType(tpl.name);
      if (Array.isArray(tpl.defaultClausesJson) && tpl.defaultClausesJson.length > 0) {
        setClauses(tpl.defaultClausesJson);
      }
    }
  };

  const handleGenerate = async () => {
    if (!isAuthenticated || submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      // 1. Obtain a single-use Redis generation ticket bound to user + device
      const ticketRes = await apiFetch<{ ticket: string }>("/contracts/generation-ticket", {
        method: "POST",
      });

      // 2. Submit with Idempotency-Key + single-use ticket
      const res = await apiFetch<{
        contract: { id: string };
        signingInvite: { signUrl: string; expiresAt: string } | null;
      }>("/contracts", {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          generationTicket: ticketRes.ticket,
          templateCode,
          title,
          clientName,
          clientDocType,
          clientDocNumber,
          clientEmail,
          serviceType,
          serviceDescription,
          amount: Number(amount),
          currency,
          durationMonths: Number(durationMonths),
          clauses,
        }),
      });

      window.sessionStorage.removeItem(DRAFT_KEY);
      idempotencyKeyRef.current = createIdempotencyKey();
      if (res.signingInvite) {
        window.sessionStorage.setItem(
          SIGNING_INVITE_KEY,
          JSON.stringify({
            contractId: res.contract.id,
            signUrl: res.signingInvite.signUrl,
            expiresAt: res.signingInvite.expiresAt,
          })
        );
      }
      await refreshSession();
      router.push(`/contratos/${res.contract.id}`);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "No se pudo generar el contrato. Revisa los datos e intenta otra vez."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => (step > 1 ? setStep((s) => (s - 1) as 1 | 2) : router.back())}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
          aria-label="Volver"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">Nuevo Contrato</h1>
          <p className="text-xs text-slate-500">Formulario guiado por pasos · Protección anti-recarga</p>
        </div>
      </div>

      <AuthGate
        title="Regístrate o inicia sesión para generar contratos"
        description="Por seguridad y control de cuotas, nadie puede generar documentos de forma anónima ni recargando la página."
      >
        {/* Stepper Header matching prototype */}
        <div className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-3">
          {[
            { num: 1, label: "Datos" },
            { num: 2, label: "Servicio" },
            { num: 3, label: "Confirmar" },
          ].map((item) => {
            const active = step === item.num;
            const done = step > item.num;
            return (
              <div
                key={item.num}
                className={`flex items-center justify-center gap-2 rounded-xl py-2 text-xs font-bold ${
                  active
                    ? "bg-brand-700 text-white"
                    : done
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-slate-50 text-slate-400"
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px]">
                  {done ? "✓" : item.num}
                </span>
                <span>{item.label}</span>
              </div>
            );
          })}
        </div>

        {/* Step 1: Client Data */}
        {step === 1 && (
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Datos del Cliente</h2>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600">
                Tipo de Contrato / Plantilla
              </label>
              <select
                value={templateCode}
                onChange={(e) => handleTemplateChange(e.target.value)}
                className="input-field"
              >
                {templates.length > 0 ? (
                  templates.map((t) => (
                    <option key={t.code} value={t.code}>
                      {t.name}
                    </option>
                  ))
                ) : (
                  <option value="INTERNET_SERVICE">Prestación de Servicio de Internet</option>
                )}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600">
                Nombre completo del cliente
              </label>
              <input
                type="text"
                placeholder="Ej. Ana García López"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-600">Tipo Doc.</label>
                <select
                  value={clientDocType}
                  onChange={(e) =>
                    setClientDocType(e.target.value as "DNI" | "RUC" | "CE" | "PASAPORTE")
                  }
                  className="input-field"
                >
                  <option value="DNI">DNI</option>
                  <option value="RUC">RUC</option>
                  <option value="CE">CE</option>
                  <option value="PASAPORTE">PAS</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="mb-1.5 block text-xs font-bold text-slate-600">
                  Número de documento
                </label>
                <input
                  type="text"
                  placeholder="71452678"
                  value={clientDocNumber}
                  onChange={(e) => setClientDocNumber(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600">
                Correo electrónico del cliente
              </label>
              <input
                type="email"
                placeholder="ana@email.com"
                value={clientEmail}
                onChange={(e) => setClientEmail(e.target.value)}
                className="input-field"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (!clientName.trim() || !clientDocNumber.trim() || !clientEmail.includes("@")) {
                  setError("Completa el nombre, documento y correo válido del cliente.");
                  return;
                }
                setError(null);
                setStep(2);
              }}
              className="btn-primary w-full"
            >
              Siguiente
              <ArrowRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Step 2: Service & Pricing */}
        {step === 2 && (
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900">Condiciones del Servicio</h2>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600">
                Título del documento
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-600">Moneda</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as "PEN" | "USD")}
                  className="input-field"
                >
                  <option value="PEN">S/ PEN</option>
                  <option value="USD">$ USD</option>
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-600">Monto</label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-bold text-slate-600">Meses</label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={durationMonths}
                  onChange={(e) => setDurationMonths(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-slate-600">
                Descripción adicional (opcional)
              </label>
              <textarea
                rows={3}
                placeholder="Velocidad de plan, dirección de instalación o detalle técnico..."
                value={serviceDescription}
                onChange={(e) => setServiceDescription(e.target.value)}
                className="input-field"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button type="button" onClick={() => setStep(1)} className="btn-secondary w-full">
                Atrás
              </button>
              <button type="button" onClick={() => setStep(3)} className="btn-primary w-full">
                Revisar
                <ArrowRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Review & Protected Generation */}
        {step === 3 && (
          <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <FileCheck2 className="h-6 w-6" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">Confirmar y generar PDF</h2>
                <p className="text-xs text-slate-500">
                  Consumo actual: {usage?.contractsGenerated ?? 0} de{" "}
                  {effectiveContractPlan?.maxContractsPerMonth ?? 2} contratos este mes
                </p>
                <p className="text-xs text-slate-500">
                  Al generar, se creará un enlace único de firma válido por 15 minutos. Podrás
                  compartirlo con el cliente o abrirlo aquí para que firme en este teléfono.
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-slate-50 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500">Título:</span>
                <span className="font-bold text-slate-900 text-right">{title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-bold text-slate-900">{clientName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{clientDocType}:</span>
                <span className="font-semibold text-slate-800">{clientDocNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Importe:</span>
                <span className="font-bold text-brand-700">
                  {currency} {Number(amount || 0).toFixed(2)} ({durationMonths} meses)
                </span>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-2xl bg-emerald-50 p-3.5 text-xs text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 mt-0.5" />
              <span>
                Este envío usa un ticket único de servidor y clave de idempotencia: recargar la
                página no duplicará el contrato ni consumirá cuota extra.
              </span>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-2xl bg-red-50 p-3.5 text-sm font-medium text-red-700">
                <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setStep(2)} className="btn-secondary w-full">
                Editar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleGenerate}
                className="btn-primary w-full"
              >
                {submitting ? "Generando..." : "Generar Contrato"}
              </button>
            </div>
          </div>
        )}

        {error && step !== 3 && (
          <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </p>
        )}
      </AuthGate>
    </div>
  );
}

"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Download, PenTool, ShieldCheck } from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { useAuth } from "@/context/AuthContext";
import { API_BASE_URL, apiFetch } from "@/lib/api";

interface ContractDetail {
  id: string;
  contractNumber: string;
  title: string;
  clientName: string;
  clientDocType: string;
  clientDocNumber: string;
  clientEmail: string;
  serviceType: string;
  serviceDescription: string;
  amount: number;
  currency: string;
  durationMonths: number;
  status: string;
  clausesJson: Array<{ title: string; body: string }>;
  company: {
    businessName: string;
    ruc: string;
    primaryColor: string;
  };
  signatures: Array<{
    id: string;
    signerName: string;
    signedAt: string;
    evidenceHash: string;
    method: string;
  }>;
}

export default function ContractPreviewPage() {
  const params = useParams<{ id: string }>();
  const { isAuthenticated } = useAuth();
  const [contract, setContract] = useState<ContractDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !params?.id) return;
    apiFetch<{ contract: ContractDetail }>(`/contracts/${params.id}`)
      .then((res) => setContract(res.contract))
      .catch(() => setError("No se encontró el contrato o no tienes acceso."));
  }, [isAuthenticated, params?.id]);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/contratos"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 sm:text-xl">
              Vista Previa de Contrato
            </h1>
            <p className="text-xs text-slate-500">{contract?.contractNumber || "Documento"}</p>
          </div>
        </div>
      </div>

      <AuthGate>
        {error ? (
          <div className="rounded-2xl bg-red-50 p-6 text-center text-sm font-medium text-red-700">
            {error}
          </div>
        ) : !contract ? (
          <div className="rounded-2xl bg-white p-8 text-center text-sm text-slate-500">
            Cargando documento...
          </div>
        ) : (
          <div className="space-y-4">
            {/* Document Card matching Prototype */}
            <div className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-8 shadow-sm space-y-5">
              <div
                className="rounded-2xl p-4 text-white"
                style={{ backgroundColor: contract.company.primaryColor || "#1D4ED8" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-base font-extrabold">{contract.company.businessName}</p>
                    <p className="text-xs opacity-90">RUC: {contract.company.ruc}</p>
                  </div>
                  <span className="rounded-xl bg-white/20 px-3 py-1 text-xs font-bold">
                    {contract.contractNumber}
                  </span>
                </div>
              </div>

              <div className="text-center">
                <h2 className="text-lg font-extrabold uppercase text-slate-900">
                  {contract.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Cliente: {contract.clientName} · {contract.clientDocType} {contract.clientDocNumber}
                </p>
              </div>

              <div className="space-y-3">
                {Array.isArray(contract.clausesJson) &&
                  contract.clausesJson.map((cl, idx) => (
                    <div key={idx} className="rounded-2xl bg-brand-50/50 p-3.5">
                      <p className="text-xs font-extrabold text-brand-800">{cl.title}</p>
                      <p className="mt-1 text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {cl.body}
                      </p>
                    </div>
                  ))}
              </div>

              {contract.signatures.length > 0 && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 space-y-1">
                  <div className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                    Firmado electrónicamente por {contract.signatures[0].signerName}
                  </div>
                  <p className="text-xs text-emerald-700">
                    Fecha: {new Date(contract.signatures[0].signedAt).toLocaleString("es-PE")} ·
                    Evidencia: {contract.signatures[0].evidenceHash.slice(0, 18)}...
                  </p>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="grid gap-3 sm:grid-cols-2">
              <a
                href={`${API_BASE_URL}/contracts/${contract.id}/pdf`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary w-full"
              >
                <Download className="h-5 w-5" />
                Descargar PDF
              </a>
              <Link
                href={`/contratos/${contract.id}/firmar`}
                className="btn-secondary w-full border-brand-200 text-brand-700"
              >
                <PenTool className="h-5 w-5" />
                {contract.status === "SIGNED" ? "Agregar otra firma" : "Firmar documento"}
              </Link>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-slate-500">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Documento privado protegido por autenticación y dispositivo
            </div>
          </div>
        )}
      </AuthGate>
    </div>
  );
}

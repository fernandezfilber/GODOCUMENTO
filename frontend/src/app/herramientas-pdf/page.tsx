"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Crown,
  FileInput,
  Lock,
  Minimize2,
  ScanText,
  Scissors,
  Unlock,
} from "lucide-react";
import { AuthGate } from "@/components/AuthGate";
import { apiFetch, ApiError } from "@/lib/api";
import { createIdempotencyKey } from "@/lib/device";

const TOOLS = [
  { id: "MERGE_PDF", name: "Unir PDF", desc: "Combina varios PDF", icon: FileInput, color: "bg-red-50 text-red-600" },
  { id: "SPLIT_PDF", name: "Dividir PDF", desc: "Separa páginas", icon: Scissors, color: "bg-sky-50 text-sky-600" },
  { id: "COMPRESS_PDF", name: "Comprimir PDF", desc: "Reduce tamaño", icon: Minimize2, color: "bg-emerald-50 text-emerald-600" },
  { id: "PROTECT_PDF", name: "Proteger PDF", desc: "Agrega contraseña", icon: Lock, color: "bg-brand-50 text-brand-700" },
  { id: "UNLOCK_PDF", name: "Desbloquear PDF", desc: "Quita clave autorizada", icon: Unlock, color: "bg-amber-50 text-amber-600" },
  { id: "OCR_PDF", name: "OCR Texto", desc: "Reconoce texto escaneado", icon: ScanText, color: "bg-purple-50 text-purple-600" },
];

export default function PdfToolsPage() {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const runQuickTool = async (toolId: string, toolName: string) => {
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ job: { outputFileName: string } }>("/conversions", {
        method: "POST",
        headers: { "Idempotency-Key": createIdempotencyKey() },
        body: JSON.stringify({
          tool: toolId,
          inputFileName: `documento_${toolId.toLowerCase()}.pdf`,
          inputSizeBytes: 204800,
        }),
      });
      setStatusMsg(`${toolName} completado: ${res.job.outputFileName}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Error al ejecutar herramienta.");
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Herramientas PDF</h1>
        <p className="text-xs sm:text-sm text-slate-500">
          Organiza, comprime, protege o aplica OCR a tus documentos
        </p>
      </div>

      <AuthGate
        title="Inicia sesión para usar Herramientas PDF"
        description="Necesitas una cuenta activa para procesar y guardar archivos PDF."
      >
        {statusMsg && (
          <div className="rounded-2xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => runQuickTool(tool.id, tool.name)}
                className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-slate-200 bg-white p-5 text-center shadow-sm transition hover:border-brand-300 active:scale-[0.98]"
              >
                <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${tool.color}`}>
                  <Icon className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">{tool.name}</p>
                  <p className="text-[11px] text-slate-500">{tool.desc}</p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Premium Plan Banner matching prototype */}
        <div className="rounded-3xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-5 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-600">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <p className="text-base font-extrabold text-slate-900">Plan Premium</p>
            <p className="text-xs text-slate-600">
              Accede a mayor capacidad de procesamiento y 50 GB de almacenamiento
            </p>
          </div>
          <Link
            href="/planes"
            className="inline-flex items-center justify-center rounded-2xl bg-amber-500 px-6 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-amber-600"
          >
            Mejorar Plan
          </Link>
        </div>
      </AuthGate>
    </div>
  );
}
